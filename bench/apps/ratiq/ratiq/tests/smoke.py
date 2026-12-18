"""End-to-end smoke tests for the Ratiq backend.

Run with::

    bench --site shop.localhost execute ratiq.tests.smoke.run
    bench --site shop.localhost execute ratiq.tests.smoke.run_override
    bench --site shop.localhost execute ratiq.tests.smoke.run_override_no_date
    bench --site shop.localhost execute ratiq.tests.smoke.run_order
    bench --site shop.localhost execute ratiq.tests.smoke.run_transfer
    bench --site shop.localhost execute ratiq.tests.smoke.cleanup

The helpers are idempotent: they reuse the smoke item, bank, customer, zone and
approver if they already exist, so the suite can be re-run on a development
site.
"""

from __future__ import annotations

import frappe

from ratiq.fx import service as fx_service
from ratiq.pricing import service as pricing_service

ITEM_CODE = "SMOKE-TEST-ITEM"
BANK = "Smoke Test Bank"
CUSTOMER = "Smoke Customer"
ZONE = "SMOKE-Tripoli"
APPROVER = "pricing.approver@ratiq.local"


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------
def _ensure_approver():
	if not frappe.db.exists("User", APPROVER):
		frappe.get_doc(
			{
				"doctype": "User",
				"email": APPROVER,
				"first_name": "Pricing",
				"last_name": "Approver",
				"send_welcome_email": 0,
				"roles": [{"role": "Pricing Approver"}],
			}
		).insert(ignore_permissions=True)
	else:
		user = frappe.get_doc("User", APPROVER)
		if "Pricing Approver" not in [r.role for r in user.roles]:
			user.append("roles", {"role": "Pricing Approver"})
			user.save(ignore_permissions=True)
	return APPROVER


def _ensure_bank():
	if not frappe.db.exists("Bank", BANK):
		frappe.get_doc({"doctype": "Bank", "bank_name": BANK}).insert(
			ignore_permissions=True
		)
	return BANK


def _ensure_item():
	if frappe.db.exists("Item", ITEM_CODE):
		item = frappe.get_doc("Item", ITEM_CODE)
	else:
		item_group = frappe.db.get_value("Item Group", {"is_group": 0}, "name")
		item = frappe.get_doc(
			{
				"doctype": "Item",
				"item_code": ITEM_CODE,
				"item_name": "Smoke Test Item",
				"item_group": item_group,
				"stock_uom": "Nos",
				"is_sales_item": 1,
				"is_stock_item": 1,
			}
		)
		item.insert(ignore_permissions=True)

	item.usd_unit_cost = 100
	item.allocated_local_cost_lyd = 50
	item.allocated_variable_opex_lyd = 10
	item.is_sales_item = 1
	item.disabled = 0
	item.save(ignore_permissions=True)
	return item.name


def _ensure_customer():
	if not frappe.db.exists("Customer", CUSTOMER):
		frappe.get_doc(
			{
				"doctype": "Customer",
				"customer_name": CUSTOMER,
				"customer_group": "Individual",
				"territory": "Libya",
				"customer_type": "Individual",
			}
		).insert(ignore_permissions=True)
	return CUSTOMER


def _ensure_zone():
	if not frappe.db.exists("Delivery Zone", ZONE):
		frappe.get_doc(
			{
				"doctype": "Delivery Zone",
				"zone_name": ZONE,
				"city": "Tripoli",
				"area": "Smoke Area",
				"serviceable": 1,
				"cod_available": 1,
				"delivery_fee": 15,
				"eta_days": 2,
			}
		).insert(ignore_permissions=True)
	return ZONE


def _ensure_stock(item: str, qty: float = 5):
	settings = frappe.get_cached_doc("Ratiq Settings")
	warehouse = settings.main_warehouse
	actual = (
		frappe.db.get_value(
			"Bin", {"item_code": item, "warehouse": warehouse}, "actual_qty"
		)
		or 0
	)
	if actual >= 1:
		return warehouse

	company = frappe.get_all("Company", pluck="name", limit=1)[0]
	se = frappe.get_doc(
		{
			"doctype": "Stock Entry",
			"stock_entry_type": "Material Receipt",
			"company": company,
			"items": [
				{
					"item_code": item,
					"qty": qty,
					"t_warehouse": warehouse,
					"basic_rate": 710,
				}
			],
		}
	)
	se.insert(ignore_permissions=True)
	se.submit()
	return warehouse


def _ensure_settings_bank(bank: str):
	settings = pricing_service.get_settings()
	if settings.selected_cheque_bank != bank:
		settings.selected_cheque_bank = bank
		settings.save(ignore_permissions=True)


def _ensure_fx_rates(approver: str, bank: str):
	"""Record and approve fresh cash + cheque rates."""
	created = []
	for rate_type, value, bank_code in (
		(fx_service.CASH, 6.5, None),
		(fx_service.CHEQUE, 6.8, bank),
	):
		doc = fx_service.record_manual_rate(
			rate_value=value,
			rate_type=rate_type,
			bank_code=bank_code,
			reason="Smoke test rate",
		)
		fx_service.approve_rate(doc.name, approver=approver, reason="Smoke test approval")
		created.append(doc.name)
	return created


# ---------------------------------------------------------------------------
# Pricing
# ---------------------------------------------------------------------------
def run():
	approver = _ensure_approver()
	bank = _ensure_bank()
	item = _ensure_item()
	_ensure_settings_bank(bank)
	created = _ensure_fx_rates(approver, bank)

	result = pricing_service.recalculate_item_price(item)
	snapshot = pricing_service.get_current_snapshot(item)
	item_price = pricing_service.get_selling_price(item)

	out = {
		"rates": created,
		"result": result,
		"snapshot": snapshot.name if snapshot else None,
		"snapshot_is_current": bool(snapshot and snapshot.is_current),
		"published_price": float(item_price) if item_price is not None else None,
		"health": frappe.get_attr("ratiq.api.health.ping")(),
	}
	print(frappe.as_json(out))
	return out


def run_override():
	"""Exercise the price-override maker-checker flow on the smoke item."""
	approver = _ensure_approver()
	item = _ensure_item()

	frappe.set_user("Administrator")
	existing = frappe.get_all(
		"Price Override Log",
		filters={"item": item, "status": "Approved", "applied": 1},
		pluck="name",
	)
	for name in existing:
		log = frappe.get_doc("Price Override Log", name)
		log.status = "Superseded"
		log.save(ignore_permissions=True)

	log = frappe.get_doc(
		{
			"doctype": "Price Override Log",
			"item": item,
			"new_price": 999,
			"reason": "Smoke test override",
			"requested_by": "Administrator",
			"effective_from": frappe.utils.now_datetime(),
		}
	).insert(ignore_permissions=True)

	frappe.set_user(approver)
	log.reload()
	log.status = "Approved"
	log.approver = approver
	log.save(ignore_permissions=True)
	frappe.set_user("Administrator")

	item_doc = frappe.get_doc("Item", item)
	result = pricing_service.recalculate_item_price(item)
	out = {
		"override_log": log.name,
		"item_flag": item_doc.price_override_active,
		"item_value": item_doc.price_override_value,
		"active_override": bool(pricing_service.get_active_override(item)),
		"calculated_price": result["price"],
		"override_applied": result["override_applied"],
	}
	print(frappe.as_json(out))
	return out


def run_override_no_date():
	"""An approved override with no effective date must still drive pricing."""
	approver = _ensure_approver()
	item = _ensure_item()

	frappe.set_user("Administrator")
	log = frappe.get_doc(
		{
			"doctype": "Price Override Log",
			"item": item,
			"new_price": 998,
			"reason": "Smoke test override without a date",
			"requested_by": "Administrator",
		}
	).insert(ignore_permissions=True)

	frappe.set_user(approver)
	log.reload()
	log.status = "Approved"
	log.approver = approver
	log.save(ignore_permissions=True)
	frappe.set_user("Administrator")

	log.reload()
	result = pricing_service.recalculate_item_price(item)
	out = {
		"override_log": log.name,
		"effective_from": str(log.effective_from or ""),
		"calculated_price": result["price"],
		"override_applied": result["override_applied"],
	}
	print(frappe.as_json(out))
	return out


# ---------------------------------------------------------------------------
# Orders
# ---------------------------------------------------------------------------
def _build_order(item: str, payment_method: str, **extra):
	import json

	from frappe.utils import add_days, nowdate

	customer = _ensure_customer()
	zone = _ensure_zone()
	_ensure_stock(item)
	pricing_service.recalculate_item_price(item)

	zone_doc = frappe.get_doc("Delivery Zone", zone)
	company = frappe.get_all("Company", pluck="name", limit=1)[0]
	payload = {
		"doctype": "Sales Order",
		"customer": customer,
		"company": company,
		"transaction_date": nowdate(),
		"delivery_date": add_days(nowdate(), 2),
		"selling_price_list": "Standard Selling",
		"price_list_currency": "LYD",
		"plc_conversion_rate": 1,
		"payment_method": payment_method,
		"delivery_zone": zone,
		"delivery_fee": zone_doc.delivery_fee,
		"address_snapshot": json.dumps({"city": "Tripoli", "area": "Smoke Area"}),
		"items": [
			{
				"item_code": item,
				"qty": 1,
				"delivery_date": add_days(nowdate(), 2),
			}
		],
	}
	payload.update(extra)
	so = frappe.get_doc(payload)
	so.insert(ignore_permissions=True)
	so.submit()
	so.reload()
	return so


def run_order():
	"""Create and submit a COD Sales Order using the published price."""
	item = _ensure_item()
	so = _build_order(item, "COD")
	out = {
		"order": so.name,
		"docstatus": so.docstatus,
		"order_stage": so.order_stage,
		"reserve_stock": so.reserve_stock,
		"cod_amount_due": so.cod_amount_due,
		"grand_total": so.grand_total,
		"item_rate": so.items[0].rate,
		"published_price": float(pricing_service.get_selling_price(item)),
	}
	print(frappe.as_json(out))
	return out


def run_transfer():
	"""Create a bank-transfer order, then let the expiry job flag it."""
	from frappe.utils import add_to_date, now_datetime

	from ratiq import tasks

	item = _ensure_item()
	reference = f"SMOKE-TRF-{frappe.generate_hash(length=8).upper()}"
	so = _build_order(
		item, "Bank Transfer", payment_reference=reference
	)
	before = {
		"order": so.name,
		"order_stage": so.order_stage,
		"payment_deadline": str(so.payment_deadline or ""),
		"reference": reference,
	}

	frappe.db.set_value(
		"Sales Order",
		so.name,
		"payment_deadline",
		add_to_date(now_datetime(), hours=-1),
		update_modified=False,
	)
	expired = tasks.expire_unpaid_transfers()
	so.reload()

	out = {
		"before_expiry": before,
		"expiry_job": expired,
		"order_stage_after": so.order_stage,
	}
	print(frappe.as_json(out))
	return out


# ---------------------------------------------------------------------------
# Cleanup
# ---------------------------------------------------------------------------
def cleanup():
	"""Revert smoke overrides and hide the smoke item from the sellable catalogue."""
	frappe.set_user("Administrator")
	logs = frappe.get_all(
		"Price Override Log",
		filters={"item": ITEM_CODE, "status": ("in", ("Approved", "Pending"))},
		pluck="name",
	)
	for name in logs:
		log = frappe.get_doc("Price Override Log", name)
		log.status = "Superseded"
		log.save(ignore_permissions=True)

	if frappe.db.exists("Item", ITEM_CODE):
		item = frappe.get_doc("Item", ITEM_CODE)
		item.price_override_active = 0
		item.price_override_value = 0
		item.is_sales_item = 0
		item.save(ignore_permissions=True)

	# Keep the audit flags consistent: a superseded log is no longer applied.
	frappe.db.set_value(
		"Price Override Log",
		{"item": ITEM_CODE, "status": "Superseded"},
		"applied",
		0,
		update_modified=False,
	)

	out = {"superseded_overrides": logs, "item_disabled_for_sale": ITEM_CODE}
	print(frappe.as_json(out))
	return out
