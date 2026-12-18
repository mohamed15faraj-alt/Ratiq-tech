"""Unit tests for the pure pricing engine.

These tests do not need a database or a Frappe site.

Run with::

    bench --site shop.localhost run-tests --module ratiq.tests.test_pricing_engine

or, without a site::

    env/bin/python -m unittest ratiq.tests.test_pricing_engine
"""

from __future__ import annotations

import unittest
from decimal import Decimal

from ratiq.pricing.engine import (
	FxRate,
	ItemCosts,
	MissingRateError,
	PricingError,
	PricingRules,
	calculate_price,
)


def D(value: str) -> Decimal:
	return Decimal(value)


CASH = FxRate(rate=D("10.10"), rate_type="PARALLEL_CASH", snapshot="FXS-CASH")
CHEQUE = FxRate(rate=D("10.30"), rate_type="BANK_CHEQUE", snapshot="FXS-CHEQUE", bank_code="Test Bank")


class TestWorkedExample(unittest.TestCase):
	"""Section 2.3 of the brief is a required fixture."""

	def test_worked_example(self):
		result = calculate_price(
			item=ItemCosts(
				item_code="SKU-1",
				usd_unit_cost=D("140.00"),
				allocated_local_cost_lyd=D("0"),
			),
			cash_fx=CASH,
			cheque_fx=CHEQUE,
			settings=PricingRules(
				cash_markup_pct=D("10"),
				transfer_markup_pct=D("20"),
				blend_weight_cash=D("0.5"),
				target_contribution_margin_pct=D("0"),
				rounding_mode="nearest",
				rounding_step=D("1"),
			),
		)

		self.assertEqual(result.cash_price_raw, D("1555.40"))
		self.assertEqual(result.transfer_price_raw, D("1730.40"))
		self.assertEqual(result.blended_raw, D("1642.90"))
		self.assertEqual(result.final_price_unrounded, D("1642.90"))
		self.assertEqual(result.final_price_displayed, D("1643.00"))
		self.assertFalse(result.floor_applied)
		self.assertFalse(result.override_applied)

	def test_blend_weight_one_returns_cash_price(self):
		result = calculate_price(
			item=ItemCosts(item_code="SKU-1", usd_unit_cost=D("140")),
			cash_fx=CASH,
			cheque_fx=CHEQUE,
			settings=PricingRules(blend_weight_cash=D("1")),
		)
		self.assertEqual(result.blended_raw, D("1555.40"))

	def test_blend_weight_zero_returns_transfer_price(self):
		result = calculate_price(
			item=ItemCosts(item_code="SKU-1", usd_unit_cost=D("140")),
			cash_fx=CASH,
			cheque_fx=CHEQUE,
			settings=PricingRules(blend_weight_cash=D("0")),
		)
		self.assertEqual(result.blended_raw, D("1730.40"))


class TestFloorAndRounding(unittest.TestCase):
	def test_floor_overrides_blended(self):
		# Landed = 140*10.10 = 1414; + 100 opex = 1514; /(1-0.30) = 2162.86
		result = calculate_price(
			item=ItemCosts(
				item_code="SKU-2",
				usd_unit_cost=D("140"),
				allocated_variable_opex_lyd=D("100"),
			),
			cash_fx=CASH,
			cheque_fx=CHEQUE,
			settings=PricingRules(target_contribution_margin_pct=D("30")),
		)
		self.assertTrue(result.floor_applied)
		self.assertEqual(result.final_price_unrounded, result.floor_price)
		self.assertAlmostEqual(float(result.floor_price), 2162.86, places=2)

	def test_round_to_nearest_five(self):
		result = calculate_price(
			item=ItemCosts(item_code="SKU-3", usd_unit_cost=D("140")),
			cash_fx=CASH,
			cheque_fx=CHEQUE,
			settings=PricingRules(rounding_mode="nearest", rounding_step=D("5")),
		)
		self.assertEqual(result.final_price_displayed, D("1645.00"))

	def test_round_up_to_multiple_five(self):
		result = calculate_price(
			item=ItemCosts(item_code="SKU-3", usd_unit_cost=D("140")),
			cash_fx=CASH,
			cheque_fx=CHEQUE,
			settings=PricingRules(rounding_mode="up_to_multiple", rounding_step=D("5")),
		)
		self.assertEqual(result.final_price_displayed, D("1645.00"))

	def test_unrounded_value_is_kept(self):
		result = calculate_price(
			item=ItemCosts(item_code="SKU-3", usd_unit_cost=D("140")),
			cash_fx=CASH,
			cheque_fx=CHEQUE,
			settings=PricingRules(rounding_mode="nearest", rounding_step=D("5")),
		)
		self.assertEqual(result.final_price_unrounded, D("1642.90"))
		self.assertNotEqual(result.final_price_unrounded, result.final_price_displayed)


class TestOverride(unittest.TestCase):
	def test_item_override_applied(self):
		result = calculate_price(
			item=ItemCosts(
				item_code="SKU-4",
				usd_unit_cost=D("140"),
				price_override_active=True,
				price_override_value=D("1999"),
			),
			cash_fx=CASH,
			cheque_fx=CHEQUE,
			settings=PricingRules(),
		)
		self.assertTrue(result.override_applied)
		self.assertEqual(result.final_price_displayed, D("1999.00"))

	def test_explicit_override_wins(self):
		result = calculate_price(
			item=ItemCosts(item_code="SKU-4", usd_unit_cost=D("140")),
			cash_fx=CASH,
			cheque_fx=CHEQUE,
			settings=PricingRules(),
			override_price=D("2500"),
		)
		self.assertTrue(result.override_applied)
		self.assertEqual(result.final_price_displayed, D("2500.00"))


class TestValidation(unittest.TestCase):
	def test_missing_rate(self):
		with self.assertRaises(MissingRateError):
			calculate_price(
				item=ItemCosts(item_code="SKU-1", usd_unit_cost=D("140")),
				cash_fx=None,
				cheque_fx=CHEQUE,
				settings=PricingRules(),
			)

	def test_invalid_weight(self):
		with self.assertRaises(PricingError):
			calculate_price(
				item=ItemCosts(item_code="SKU-1", usd_unit_cost=D("140")),
				cash_fx=CASH,
				cheque_fx=CHEQUE,
				settings=PricingRules(blend_weight_cash=D("1.5")),
			)

	def test_invalid_margin(self):
		with self.assertRaises(PricingError):
			calculate_price(
				item=ItemCosts(item_code="SKU-1", usd_unit_cost=D("140")),
				cash_fx=CASH,
				cheque_fx=CHEQUE,
				settings=PricingRules(target_contribution_margin_pct=D("100")),
			)

	def test_float_inputs_become_decimal(self):
		result = calculate_price(
			item={"item_code": "SKU-1", "usd_unit_cost": 140.0},
			cash_fx={"rate_value": 10.10},
			cheque_fx={"rate_value": 10.30},
			settings={"cash_markup_pct": 10, "transfer_markup_pct": 20, "blend_weight_cash": 0.5},
		)
		self.assertEqual(result.final_price_displayed, D("1643.00"))


if __name__ == "__main__":
	unittest.main()
