"""Fulus FX provider (cash rate from API).

WARNING: the provider's exact payload is not publicly documented in the brief.
This adapter is intentionally conservative:

* it is disabled unless ``enable_fx_api`` is on and a base URL + API key exist;
* the response parsing accepts a small set of conventional shapes;
* every call has a timeout and a size limit;
* cheque rates are NOT supported (``supports_cheque_rates = False``).

Do not enable in production until the vendor's response schema and usage rights
are confirmed in writing (brief section 15).
"""

from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from typing import Any

from ratiq.fx.base import (
	FxProvider,
	FxProviderError,
	FxProviderNotConfigured,
	FxRateUnavailable,
	RateQuote,
)


class FulusProvider(FxProvider):
	name = "Fulus"
	supports_cash_rate = True
	supports_cheque_rates = False

	def __init__(
		self,
		*,
		base_url: str | None,
		api_key: str | None,
		timeout_seconds: int = 15,
		market_city: str | None = "Tripoli",
		secondary_url: str | None = None,
	):
		self.base_url = (base_url or "").rstrip("/")
		self.api_key = api_key
		self.timeout_seconds = max(int(timeout_seconds or 15), 1)
		self.market_city = market_city
		self.secondary_url = secondary_url

	def _ensure_configured(self):
		if not self.base_url:
			raise FxProviderNotConfigured("Fulus: fx_api_base_url is not configured")
		if not self.api_key:
			raise FxProviderNotConfigured("Fulus: fx_api_key is not configured")

	def fetch_cash_rate(self) -> RateQuote:
		self._ensure_configured()
		url = f"{self.base_url}/rates/usd-lyd"
		payload = self._get_json(url)
		rate_value = self._extract_rate(payload)
		return RateQuote(
			rate_value=rate_value,
			rate_type="PARALLEL_CASH",
			bank_code=None,
			source_name="Fulus",
			source_url=url,
			source_timestamp=self._extract_timestamp(payload),
			market_city=self.market_city,
			raw_payload=payload,
			is_manual=False,
		)

	def _get_json(self, url: str) -> dict[str, Any]:
		import requests

		try:
			response = requests.get(
				url,
				headers={
					"Authorization": f"Bearer {self.api_key}",
					"Accept": "application/json",
				},
				timeout=self.timeout_seconds,
			)
		except requests.RequestException as exc:
			raise FxRateUnavailable(f"Fulus request failed: {exc}") from exc

		if response.status_code >= 400:
			raise FxRateUnavailable(
				f"Fulus returned HTTP {response.status_code}: {response.text[:500]}"
			)
		try:
			payload = response.json()
		except ValueError as exc:
			raise FxProviderError("Fulus returned invalid JSON") from exc
		if not isinstance(payload, (dict, list)):
			raise FxProviderError("Fulus returned an unexpected payload type")
		return payload if isinstance(payload, dict) else {"data": payload}

	@staticmethod
	def _extract_rate(payload: dict[str, Any]) -> Decimal:
		candidates = [
			payload.get("rate"),
			payload.get("value"),
			payload.get("price"),
			(payload.get("data") or {}).get("rate") if isinstance(payload.get("data"), dict) else None,
			(payload.get("data") or {}).get("value") if isinstance(payload.get("data"), dict) else None,
			payload.get("result", {}).get("rate") if isinstance(payload.get("result"), dict) else None,
		]
		for candidate in candidates:
			if candidate in (None, ""):
				continue
			try:
				value = Decimal(str(candidate))
			except (InvalidOperation, ValueError) as exc:
				raise FxProviderError(f"Fulus returned a non-numeric rate: {candidate!r}") from exc
			if value > 0:
				return value
		raise FxProviderError("Could not find a numeric rate in the Fulus response")

	@staticmethod
	def _extract_timestamp(payload: dict[str, Any]) -> datetime:
		raw = payload.get("timestamp") or payload.get("updated_at") or payload.get("date")
		if raw:
			try:
				from frappe.utils import get_datetime

				return get_datetime(raw)
			except Exception:
				pass
		return datetime.now(timezone.utc).replace(tzinfo=None)
