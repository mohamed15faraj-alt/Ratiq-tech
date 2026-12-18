"""Manual FX provider.

Manual rates are the safe default: Finance enters the rate in the desk and a
second person approves it. There is no network call here.
"""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal

from ratiq.fx.base import FxProvider, FxRateUnavailable, RateQuote


class ManualProvider(FxProvider):
	name = "Manual"
	supports_cash_rate = False
	supports_cheque_rates = False

	def fetch_cash_rate(self) -> RateQuote:
		raise FxRateUnavailable(
			"Manual provider: enter the cash rate in FX Rate Snapshot and have it approved."
		)

	def fetch_cheque_rate(self, bank_code: str | None = None) -> RateQuote:
		raise FxRateUnavailable(
			"Manual provider: enter the bank-cheque rate in FX Rate Snapshot and have it approved."
		)


def build_manual_quote(
	*,
	rate_value,
	rate_type: str,
	source_name: str = "Manual entry",
	source_timestamp: datetime | None = None,
	bank_code: str | None = None,
	market_city: str | None = None,
	source_url: str | None = None,
	raw_payload: dict | None = None,
) -> RateQuote:
	"""Helper for the manual-entry API/service."""
	return RateQuote(
		rate_value=Decimal(str(rate_value)),
		rate_type=rate_type,
		bank_code=bank_code,
		source_name=source_name,
		source_url=source_url,
		source_timestamp=source_timestamp or datetime.now(),
		market_city=market_city,
		raw_payload=raw_payload,
		is_manual=True,
	)
