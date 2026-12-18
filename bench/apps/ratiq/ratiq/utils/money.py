"""Money helpers.

All money math in this app uses :class:`decimal.Decimal`. Never float.
"""

from __future__ import annotations

from decimal import Decimal, InvalidOperation, ROUND_CEILING, ROUND_HALF_UP

TWO_PLACES = Decimal("0.01")
SIX_PLACES = Decimal("0.000001")
HUNDRED = Decimal("100")


class MoneyError(ValueError):
	"""Raised for invalid monetary input."""


def to_decimal(value, *, field: str = "value") -> Decimal:
	"""Convert ``value`` to Decimal without going through binary float noise.

	``float`` is accepted for convenience at the edges (Frappe stores Float),
	but the value is converted via ``str`` so that ``Decimal`` sees the
	human-readable number instead of the binary representation.
	"""
	if isinstance(value, Decimal):
		return value
	if value is None or value == "":
		return Decimal("0")
	if isinstance(value, bool):
		raise MoneyError(f"{field} must be a number, got a boolean")
	try:
		if isinstance(value, float):
			return Decimal(str(value))
		return Decimal(value)
	except (InvalidOperation, TypeError, ValueError) as exc:
		raise MoneyError(f"{field} is not a valid number: {value!r}") from exc


def quantize(value, places: Decimal = TWO_PLACES, rounding: str = ROUND_HALF_UP) -> Decimal:
	"""Return ``value`` quantized to the given number of decimal places."""
	return to_decimal(value).quantize(places, rounding=rounding)


def round_price(value, *, mode: str = "nearest", step=1) -> Decimal:
	"""Apply the configured rounding policy to a price.

	``nearest``      -> nearest multiple of ``step`` (half away from zero)
	``up_to_multiple`` -> smallest multiple of ``step`` >= value
	"""
	value = to_decimal(value)
	step = to_decimal(step, field="rounding_step")
	if step <= 0:
		raise MoneyError("rounding_step must be greater than zero")

	rounding = ROUND_CEILING if mode == "up_to_multiple" else ROUND_HALF_UP
	units = (value / step).quantize(Decimal("1"), rounding=rounding)
	result = (units * step).quantize(TWO_PLACES, rounding=ROUND_HALF_UP)
	if result == Decimal("-0.00"):
		return Decimal("0.00")
	return result


def format_money(value, currency: str | None = None) -> str:
	value = quantize(value)
	text = f"{value:,.2f}"
	return f"{text} {currency}" if currency else text
