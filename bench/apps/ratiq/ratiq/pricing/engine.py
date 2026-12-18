"""Pure pricing engine (no DB, no network).

Implements the "one price per product" rule from the implementation brief:

	Cash Price      = (USD_cost * Cash_rate    + Local_Cost) * (1 + cash_markup)
	Transfer Price  = (USD_cost * Cheque_rate  + Local_Cost) * (1 + transfer_markup)
	Blended Price   = w * Cash Price + (1 - w) * Transfer Price
	Floor Price     = (Landed + Variable_Opex) / (1 - target_margin)
	Selling Price   = round( max(Blended, Floor) )

Everything is Decimal. The function is pure so it can be unit-tested without
a Frappe site.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from decimal import Decimal, ROUND_HALF_UP
from typing import Any, Mapping

from ratiq.utils.money import (
	HUNDRED,
	MoneyError,
	quantize,
	round_price,
	to_decimal,
)


class PricingError(ValueError):
	"""Raised when a price cannot be calculated."""


class MissingRateError(PricingError):
	"""A required FX rate is missing."""


@dataclass(frozen=True)
class FxRate:
	"""One approved FX snapshot used for pricing."""

	rate: Decimal
	rate_type: str = "PARALLEL_CASH"
	bank_code: str | None = None
	snapshot: str | None = None


@dataclass(frozen=True)
class ItemCosts:
	"""Cost inputs that come from the Item master."""

	item_code: str = ""
	usd_unit_cost: Decimal = Decimal("0")
	allocated_local_cost_lyd: Decimal = Decimal("0")
	allocated_variable_opex_lyd: Decimal = Decimal("0")
	price_override_active: bool = False
	price_override_value: Decimal | None = None


@dataclass(frozen=True)
class PricingRules:
	"""Configurable pricing rules (Pricing Settings)."""

	cash_markup_pct: Decimal = Decimal("10")
	transfer_markup_pct: Decimal = Decimal("20")
	blend_weight_cash: Decimal = Decimal("0.5")
	target_contribution_margin_pct: Decimal = Decimal("0")
	rounding_mode: str = "nearest"
	rounding_step: Decimal = Decimal("1")
	rule_version: int = 0


@dataclass(frozen=True)
class PriceResult:
	"""Full audit record produced by :func:`calculate_price`."""

	item_code: str
	usd_cost: Decimal
	local_cost: Decimal
	variable_opex: Decimal
	cash_rate: Decimal
	cheque_rate: Decimal
	cash_markup: Decimal
	transfer_markup: Decimal
	blend_weight: Decimal
	cash_price_raw: Decimal
	transfer_price_raw: Decimal
	blended_raw: Decimal
	floor_price: Decimal
	final_price_unrounded: Decimal
	final_price_displayed: Decimal
	floor_applied: bool
	override_applied: bool
	rule_version: int = 0
	cash_fx_snapshot: str | None = None
	cheque_fx_snapshot: str | None = None
	warnings: tuple[str, ...] = field(default_factory=tuple)

	def to_dict(self) -> dict[str, Any]:
		data = asdict(self)
		for key, value in data.items():
			if isinstance(value, Decimal):
				data[key] = str(value)
			elif isinstance(value, tuple):
				data[key] = list(value)
		return data


def _get(obj, name: str, default=None):
	if obj is None:
		return default
	if isinstance(obj, Mapping):
		return obj.get(name, default)
	return getattr(obj, name, default)


def _normalise_item(item=None, item_code: str | None = None) -> ItemCosts:
	if isinstance(item, ItemCosts):
		item = ItemCosts(
			item_code=item.item_code or item_code or "",
			usd_unit_cost=to_decimal(item.usd_unit_cost, field="usd_unit_cost"),
			allocated_local_cost_lyd=to_decimal(
				item.allocated_local_cost_lyd, field="allocated_local_cost_lyd"
			),
			allocated_variable_opex_lyd=to_decimal(
				item.allocated_variable_opex_lyd, field="allocated_variable_opex_lyd"
			),
			price_override_active=bool(item.price_override_active),
			price_override_value=(
				to_decimal(item.price_override_value, field="price_override_value")
				if item.price_override_value not in (None, "")
				else None
			),
		)
		return item

	if item is None:
		return ItemCosts(item_code=item_code or "")

	override_value = _get(item, "price_override_value")
	return ItemCosts(
		item_code=_get(item, "item_code") or _get(item, "name") or item_code or "",
		usd_unit_cost=to_decimal(_get(item, "usd_unit_cost", 0), field="usd_unit_cost"),
		allocated_local_cost_lyd=to_decimal(
			_get(item, "allocated_local_cost_lyd", 0), field="allocated_local_cost_lyd"
		),
		allocated_variable_opex_lyd=to_decimal(
			_get(item, "allocated_variable_opex_lyd", 0), field="allocated_variable_opex_lyd"
		),
		price_override_active=bool(_get(item, "price_override_active", 0)),
		price_override_value=(
			to_decimal(override_value, field="price_override_value")
			if override_value not in (None, "")
			else None
		),
	)


def _normalise_rules(settings=None) -> PricingRules:
	if isinstance(settings, PricingRules):
		return settings
	if settings is None:
		return PricingRules()
	return PricingRules(
		cash_markup_pct=to_decimal(_get(settings, "cash_markup_pct", 10), field="cash_markup_pct"),
		transfer_markup_pct=to_decimal(
			_get(settings, "transfer_markup_pct", 20), field="transfer_markup_pct"
		),
		blend_weight_cash=to_decimal(
			_get(settings, "blend_weight_cash", 0.5), field="blend_weight_cash"
		),
		target_contribution_margin_pct=to_decimal(
			_get(settings, "target_contribution_margin_pct", 0),
			field="target_contribution_margin_pct",
		),
		rounding_mode=_get(settings, "rounding_mode", "nearest") or "nearest",
		rounding_step=to_decimal(_get(settings, "rounding_step", 1), field="rounding_step"),
		rule_version=int(_get(settings, "rule_version", 0) or 0),
	)


def _normalise_rate(rate, expected_type: str) -> FxRate:
	if rate is None:
		raise MissingRateError(f"Missing {expected_type} FX rate")
	if isinstance(rate, FxRate):
		value = rate.rate
		return FxRate(
			rate=to_decimal(value, field=f"{expected_type}_rate"),
			rate_type=rate.rate_type or expected_type,
			bank_code=rate.bank_code,
			snapshot=rate.snapshot,
		)

	value = _get(rate, "rate_value", _get(rate, "rate", rate))
	return FxRate(
		rate=to_decimal(value, field=f"{expected_type}_rate"),
		rate_type=_get(rate, "rate_type", expected_type) or expected_type,
		bank_code=_get(rate, "bank_code"),
		snapshot=_get(rate, "name", _get(rate, "snapshot")),
	)


def _round_raw(value: Decimal) -> Decimal:
	return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def calculate_price(
	item=None,
	cash_fx=None,
	cheque_fx=None,
	settings=None,
	*,
	item_code: str | None = None,
	override_price=None,
) -> PriceResult:
	"""Calculate the blended selling price for one item.

	:param item: :class:`ItemCosts`, a Mapping, or any object exposing the
	    Item cost fields.
	:param cash_fx: :class:`FxRate`, Mapping, or object with ``rate_value``.
	:param cheque_fx: same, for the bank-cheque leg.
	:param settings: :class:`PricingRules`, Mapping or Pricing Settings doc.
	:param item_code: optional code override / convenience for empty item.
	:param override_price: an *approved* override price. If given it replaces
	    the computed price (the caller is responsible for approval checks).
	"""
	costs = _normalise_item(item, item_code=item_code)
	rules = _normalise_rules(settings)
	cash = _normalise_rate(cash_fx, "PARALLEL_CASH")
	cheque = _normalise_rate(cheque_fx, "BANK_CHEQUE")

	if cash.rate <= 0:
		raise PricingError("Cash FX rate must be greater than zero")
	if cheque.rate <= 0:
		raise PricingError("Cheque FX rate must be greater than zero")
	if costs.usd_unit_cost < 0:
		raise PricingError("USD cost cannot be negative")
	if costs.allocated_local_cost_lyd < 0:
		raise PricingError("Allocated local cost cannot be negative")
	if costs.allocated_variable_opex_lyd < 0:
		raise PricingError("Allocated variable opex cannot be negative")
	if rules.cash_markup_pct < 0 or rules.transfer_markup_pct < 0:
		raise PricingError("Markups cannot be negative")
	if not (Decimal("0") <= rules.blend_weight_cash <= Decimal("1")):
		raise PricingError("blend_weight_cash must be between 0 and 1")
	if not (Decimal("0") <= rules.target_contribution_margin_pct < HUNDRED):
		raise PricingError("Target contribution margin must be >= 0 and < 100%")
	if rules.rounding_mode not in ("nearest", "up_to_multiple"):
		raise PricingError(f"Unknown rounding mode: {rules.rounding_mode}")

	cash_price = (costs.usd_unit_cost * cash.rate + costs.allocated_local_cost_lyd) * (
		1 + rules.cash_markup_pct / HUNDRED
	)
	transfer_price = (costs.usd_unit_cost * cheque.rate + costs.allocated_local_cost_lyd) * (
		1 + rules.transfer_markup_pct / HUNDRED
	)

	w = rules.blend_weight_cash
	blended = (w * cash_price) + ((1 - w) * transfer_price)

	# Replacement-cost view at the cash rate (brief section 15 default).
	landed = costs.usd_unit_cost * cash.rate + costs.allocated_local_cost_lyd
	floor = (landed + costs.allocated_variable_opex_lyd) / (
		1 - rules.target_contribution_margin_pct / HUNDRED
	)

	final_unrounded = max(blended, floor)
	floor_applied = floor > blended

	override_applied = False
	if override_price not in (None, ""):
		override_value = to_decimal(override_price, field="override_price")
		if override_value <= 0:
			raise PricingError("Price override must be greater than zero")
		final_unrounded = override_value
		override_applied = True
	elif costs.price_override_active and costs.price_override_value not in (None, ""):
		if costs.price_override_value <= 0:
			raise PricingError("Item price override must be greater than zero")
		final_unrounded = costs.price_override_value
		override_applied = True

	warnings: list[str] = []
	if costs.usd_unit_cost == 0:
		warnings.append("Item has no USD cost; prices are based on local cost only")
	if floor_applied:
		warnings.append(
			"Floor price is above the blended price; contribution floor applied"
		)

	return PriceResult(
		item_code=costs.item_code or item_code or "",
		usd_cost=_round_raw(costs.usd_unit_cost),
		local_cost=_round_raw(costs.allocated_local_cost_lyd),
		variable_opex=_round_raw(costs.allocated_variable_opex_lyd),
		cash_rate=cash.rate,
		cheque_rate=cheque.rate,
		cash_markup=rules.cash_markup_pct,
		transfer_markup=rules.transfer_markup_pct,
		blend_weight=w,
		cash_price_raw=_round_raw(cash_price),
		transfer_price_raw=_round_raw(transfer_price),
		blended_raw=_round_raw(blended),
		floor_price=_round_raw(floor),
		final_price_unrounded=_round_raw(final_unrounded),
		final_price_displayed=round_price(
			final_unrounded, mode=rules.rounding_mode, step=rules.rounding_step
		),
		floor_applied=floor_applied,
		override_applied=override_applied,
		rule_version=rules.rule_version,
		cash_fx_snapshot=cash.snapshot,
		cheque_fx_snapshot=cheque.snapshot,
		warnings=tuple(warnings),
	)


# Backwards-compatible alias used by the brief.
calculate = calculate_price


__all__ = [
	"FxRate",
	"ItemCosts",
	"MissingRateError",
	"PriceResult",
	"PricingError",
	"PricingRules",
	"calculate",
	"calculate_price",
]
