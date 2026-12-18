"""Price calculation, snapshot creation and catalogue publication."""

from __future__ import annotations

from decimal import Decimal

import frappe
from frappe import _
from frappe.utils import flt, now_datetime

from ratiq.fx import service as fx_service
from ratiq.pricing.engine import (
	FxRate,
	ItemCosts,
	PriceResult,
	PricingError,
	calculate_price,
)
from ratiq.setup.install import ensure_price_list


def get_settings():
	return frappe.get_cached_doc("Pricing Settings")


def get_active_override(item_code: str):
	from ratiq.ratiq.doctype.price_override_log.price_override_log import (
		get_active_override as _get,
	)

	return _get(item_code)


def build_item_costs(item_code: str, override_row=None) -> ItemCosts:
	item = frappe.db.get_value(
		"Item",
		item_code,
		[
			"name",
			"item_name",
			"usd_unit_cost",
			"allocated_local_cost_lyd",
			"allocated_variable_opex_lyd",
		],
		as_dict=True,
	)
	if not item:
		raise PricingError(_("Item {0} does not exist").format(item_code))

	override_value = flt(override_row.new_price) if override_row else None
	if override_value:
		price_override_active = True
		price_override_value = Decimal(str(override_value))
	elif item.price_override_active and flt(item.price_override_value) > 0:
		# The Item mirrors the last approved override. Use it as a fallback so a
		# manually-set or legacy override still drives pricing.
		price_override_active = True
		price_override_value = Decimal(str(item.price_override_value))
	else:
		price_override_active = False
		price_override_value = None

	return ItemCosts(
		item_code=item.name,
		usd_unit_cost=Decimal(str(item.usd_unit_cost or 0)),
		allocated_local_cost_lyd=Decimal(str(item.allocated_local_cost_lyd or 0)),
		allocated_variable_opex_lyd=Decimal(str(item.allocated_variable_opex_lyd or 0)),
		price_override_active=price_override_active,
		price_override_value=price_override_value,
	)


def calculate_item_price(
	item_code: str,
	*,
	settings=None,
	at=None,
	allow_stale: bool = False,
	override_row=None,
) -> PriceResult:
	settings = settings or get_settings()
	rates = fx_service.get_pricing_rates(settings, at=at, allow_stale=allow_stale)
	override_row = override_row if override_row is not None else get_active_override(item_code)

	result = calculate_price(
		item=build_item_costs(item_code, override_row),
		cash_fx=FxRate(rate=rates.cash_rate, snapshot=rates.cash.name, rate_type="PARALLEL_CASH"),
		cheque_fx=FxRate(
			rate=rates.cheque_rate,
			snapshot=rates.cheque.name,
			rate_type="BANK_CHEQUE",
			bank_code=rates.cheque.bank_code,
		),
		settings=settings,
	)
	return result


def create_price_snapshot(result: PriceResult, *, settings=None) -> frappe.model.document.Document:
	settings = settings or get_settings()
	price_list = settings.price_list or ensure_price_list()

	frappe.db.set_value(
		"Price Snapshot",
		{"item": result.item_code, "is_current": 1, "docstatus": 1},
		"is_current",
		0,
		update_modified=False,
	)

	doc = frappe.get_doc(
		{
			"doctype": "Price Snapshot",
			"item": result.item_code,
			"selling_price_list": price_list,
			"is_current": 1,
			"usd_cost": float(result.usd_cost),
			"local_cost": float(result.local_cost),
			"variable_opex": float(result.variable_opex),
			"cash_markup": float(result.cash_markup),
			"transfer_markup": float(result.transfer_markup),
			"blend_weight": float(result.blend_weight),
			"rule_version": result.rule_version,
			"calculated_at": now_datetime(),
			"cash_fx_snapshot": result.cash_fx_snapshot,
			"cheque_fx_snapshot": result.cheque_fx_snapshot,
			"cash_rate": float(result.cash_rate),
			"cheque_rate": float(result.cheque_rate),
			"cash_price_raw": float(result.cash_price_raw),
			"transfer_price_raw": float(result.transfer_price_raw),
			"blended_raw": float(result.blended_raw),
			"floor_price": float(result.floor_price),
			"final_price_unrounded": float(result.final_price_unrounded),
			"final_price_displayed": float(result.final_price_displayed),
			"floor_applied": 1 if result.floor_applied else 0,
			"override_applied": 1 if result.override_applied else 0,
			"notes": "\n".join(result.warnings) or None,
		}
	)
	doc.insert(ignore_permissions=True)
	doc.submit()
	return doc


def publish_item_price(result: PriceResult, snapshot_name: str | None = None, *, settings=None):
	settings = settings or get_settings()
	if not settings.price_publication_enabled:
		return None
	price_list = settings.price_list or ensure_price_list()

	existing = frappe.get_all(
		"Item Price",
		filters={
			"item_code": result.item_code,
			"price_list": price_list,
			"selling": 1,
		},
		or_filters=[["customer", "is", "not set"], ["customer", "=", ""]],
		pluck="name",
		limit=1,
	)
	existing = existing[0] if existing else None
	values = {
		"price_list_rate": float(result.final_price_displayed),
		"currency": "LYD",
		"generated_by_price_snapshot": snapshot_name,
		"valid_from": now_datetime().date(),
	}
	if existing:
		doc = frappe.get_doc("Item Price", existing)
		for key, value in values.items():
			doc.set(key, value)
		doc.save(ignore_permissions=True)
	else:
		doc = frappe.get_doc(
			{
				"doctype": "Item Price",
				"item_code": result.item_code,
				"price_list": price_list,
				"selling": 1,
				"uom": frappe.db.get_value("Item", result.item_code, "stock_uom"),
				**values,
			}
		)
		doc.insert(ignore_permissions=True)
	return doc


def recalculate_item_price(
	item_code: str,
	*,
	publish: bool = True,
	settings=None,
	allow_stale: bool = False,
):
	settings = settings or get_settings()
	result = calculate_item_price(item_code, settings=settings, allow_stale=allow_stale)
	snapshot = create_price_snapshot(result, settings=settings)
	item_price = publish_item_price(result, snapshot.name, settings=settings)
	return {
		"item_code": item_code,
		"snapshot": snapshot.name,
		"item_price": item_price.name if item_price else None,
		"price": float(result.final_price_displayed),
		"blended": float(result.blended_raw),
		"floor": float(result.floor_price),
		"floor_applied": result.floor_applied,
		"override_applied": result.override_applied,
		"warnings": list(result.warnings),
	}


def get_sellable_items():
	return frappe.get_all(
		"Item",
		filters={"disabled": 0, "is_sales_item": 1},
		fields=["name", "item_name"],
		order_by="name",
		ignore_permissions=True,
	)


def recalculate_catalogue_prices(
	*,
	publish: bool = True,
	settings=None,
	allow_stale: bool = False,
):
	"""Recalculate every sellable item. One item failure never blocks the rest."""
	settings = settings or get_settings()

	try:
		fx_service.get_pricing_rates(settings, allow_stale=allow_stale)
	except (fx_service.MissingRateError, fx_service.StaleRateError) as exc:
		fx_service.mark_prices_stale(str(exc))
		return {
			"status": "blocked",
			"reason": str(exc),
			"published": 0,
			"failed": 0,
		}

	summary = {"status": "ok", "published": 0, "failed": 0, "skipped": 0, "errors": []}
	for item in get_sellable_items():
		savepoint = f"ratiq_price_{item.name}".replace("-", "_").replace(".", "_")
		frappe.db.savepoint(savepoint)
		try:
			result = calculate_item_price(item.name, settings=settings, allow_stale=allow_stale)
			snapshot = create_price_snapshot(result, settings=settings)
			if publish:
				publish_item_price(result, snapshot.name, settings=settings)
			summary["published"] += 1
		except PricingError as exc:
			frappe.db.rollback(save_point=savepoint)
			summary["failed"] += 1
			summary["errors"].append({"item": item.name, "error": str(exc)})
			frappe.log_error(
				f"Price recalculation failed for {item.name}: {exc}",
				"ratiq.pricing",
			)
		except Exception as exc:  # noqa: BLE001
			frappe.db.rollback(save_point=savepoint)
			summary["failed"] += 1
			summary["errors"].append({"item": item.name, "error": str(exc)})
			frappe.log_error(
				f"Unexpected price recalculation failure for {item.name}",
				frappe.get_traceback(),
			)

	if summary["published"]:
		frappe.db.set_value(
			"Pricing Settings",
			"Pricing Settings",
			{
				"last_successful_publish": now_datetime(),
				"prices_stale": 0,
				"last_fx_error": "",
			},
			update_modified=False,
		)
		fx_service.clear_prices_stale()
	return summary


def get_current_snapshot(item_code: str):
	snapshot = frappe.get_all(
		"Price Snapshot",
		filters={"item": item_code, "is_current": 1, "docstatus": 1},
		fields=["name"],
		order_by="calculated_at desc",
		limit=1,
		ignore_permissions=True,
	)
	return frappe.get_doc("Price Snapshot", snapshot[0].name) if snapshot else None


def get_selling_price(item_code: str, *, settings=None) -> Decimal | None:
	"""The price used for checkout/cart (published Item Price)."""
	settings = settings or get_settings()
	price_list = settings.price_list or ensure_price_list()
	rate = frappe.get_all(
		"Item Price",
		filters={
			"item_code": item_code,
			"price_list": price_list,
			"selling": 1,
		},
		or_filters=[["customer", "is", "not set"], ["customer", "=", ""]],
		pluck="price_list_rate",
		limit=1,
	)
	rate = rate[0] if rate else None
	if rate is None:
		return None
	return Decimal(str(rate))


def get_pricing_dashboard():
	settings = get_settings()
	rates = fx_service.get_dashboard_rates()
	try:
		usable = fx_service.get_pricing_rates(settings, allow_stale=False)
		usable_state = "ok"
	except (fx_service.MissingRateError, fx_service.StaleRateError) as exc:
		usable = None
		usable_state = str(exc)

	current_prices = frappe.db.count("Price Snapshot", {"is_current": 1, "docstatus": 1})
	stale_prices = frappe.db.count("Price Snapshot", {"is_current": 1, "is_stale": 1})
	missing_cost = frappe.db.count(
		"Item",
		{"disabled": 0, "is_sales_item": 1, "usd_unit_cost": ("<=", 0)},
	)
	recent_errors = frappe.get_all(
		"Error Log",
		filters={"method": ("like", "%ratiq%")},
		fields=["name", "method", "error", "creation"],
		order_by="creation desc",
		limit=5,
		ignore_permissions=True,
	)
	return {
		"settings": {
			"rule_version": settings.rule_version,
			"cash_markup_pct": settings.cash_markup_pct,
			"transfer_markup_pct": settings.transfer_markup_pct,
			"blend_weight_cash": settings.blend_weight_cash,
			"target_contribution_margin_pct": settings.target_contribution_margin_pct,
			"rounding_mode": settings.rounding_mode,
			"rounding_step": settings.rounding_step,
			"selected_cheque_bank": settings.selected_cheque_bank,
			"price_list": settings.price_list,
			"prices_stale": bool(settings.prices_stale),
			"last_successful_publish": str(settings.last_successful_publish or ""),
			"last_fx_error": settings.last_fx_error,
		},
		"rates": rates,
		"rates_state": {"status": "ok" if usable else "blocked", "message": usable_state},
		"prices": {
			"current": current_prices,
			"stale": stale_prices,
			"items_missing_usd_cost": missing_cost,
		},
		"recent_errors": recent_errors,
	}
