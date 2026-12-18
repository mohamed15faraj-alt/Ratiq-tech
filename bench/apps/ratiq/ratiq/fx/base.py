"""FX provider abstraction.

The public material referenced by the brief only confirms parallel-market cash
rates. Cheque rates must not be assumed available from any vendor until there
is written confirmation, hence ``supports_cheque_rates`` is part of the
contract and defaults to False.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime
from decimal import Decimal
from typing import Any, ClassVar


class FxProviderError(Exception):
	"""Base error for FX provider failures."""


class FxRateUnavailable(FxProviderError):
	"""The provider (or manual flow) cannot supply this rate right now."""


class FxProviderNotConfigured(FxProviderError):
	"""Missing endpoint, API key or feature flag."""


@dataclass(frozen=True)
class RateQuote:
	"""A normalised quote returned by any provider."""

	rate_value: Decimal
	rate_type: str
	source_name: str
	source_timestamp: datetime
	bank_code: str | None = None
	market_city: str | None = None
	source_url: str | None = None
	raw_payload: dict[str, Any] | None = field(default=None)
	is_manual: bool = False


class FxProvider(ABC):
	name: ClassVar[str] = "base"
	supports_cash_rate: ClassVar[bool] = True
	supports_cheque_rates: ClassVar[bool] = False

	@abstractmethod
	def fetch_cash_rate(self) -> RateQuote:
		"""Return the current parallel-market cash rate (USD/LYD)."""

	def fetch_cheque_rate(self, bank_code: str | None = None) -> RateQuote:
		raise FxRateUnavailable(
			f"{self.name} does not provide bank-specific cheque rates. "
			"Record the cheque rate manually."
		)

	def health_check(self) -> bool:
		return True
