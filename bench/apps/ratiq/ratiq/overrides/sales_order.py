"""Sales Order lifecycle for COD and bank-transfer orders.

The order stage is stored in the custom ``order_stage`` field:

	Draft -> Pending Payment (bank transfer)  -> Confirmed
	      -> Confirmed (COD)                  -> Picking -> Dispatched
	      -> Delivered -> Closed
	      -> Expired / Cancelled / Delivery Failed / Returned

ERPNext already owns the accounting lifecycle (docstatus); ``order_stage`` is an
operational label used by the OMS, courier and support teams, so it is written
with ``db_set`` and is safe to change after submit.
"""

from __future__ import annotations

import frappe
from frappe import _
from frappe.utils import add_to_date, flt, now_datetime

PAYMENT_METHODS = ("COD", "Bank Transfer")


def validate_sales_order(doc, method=None):
	settings = frappe.get_cached_doc("Ratiq Settings")

	if settings.enable_stock_reservation and doc.docstatus == 0:
		doc.reserve_stock = 1
		for row in doc.get("items") or []:
			row.reserve_stock = 1

	payment_method = doc.get("payment_method")
	if payment_method and payment_method not in PAYMENT_METHODS:
		frappe.throw(
			_("Payment Method must be one of {0}").format(", ".join(PAYMENT_METHODS))
		)

	if payment_method == "COD":
		_validate_cod_zone(doc)

	if doc.get("payment_method") == "Bank Transfer" and doc.docstatus == 0:
		hours = int(settings.bank_transfer_deadline_hours or 72)
		if not doc.get("payment_deadline"):
			doc.payment_deadline = add_to_date(now_datetime(), hours=hours)


def before_submit(doc, method=None):
	if not doc.get("payment_method"):
		frappe.throw(_("Select a Payment Method before submitting the order"))

	if doc.payment_method == "Bank Transfer" and not doc.get("payment_deadline"):
		settings = frappe.get_cached_doc("Ratiq Settings")
		doc.payment_deadline = add_to_date(
			now_datetime(), hours=int(settings.bank_transfer_deadline_hours or 72)
		)


def on_submit(doc, method=None):
	stage = "Pending Payment" if doc.get("payment_method") == "Bank Transfer" else "Confirmed"
	db_set_stage(doc.name, stage)
	if doc.get("payment_method") == "COD":
		frappe.db.set_value(
			"Sales Order",
			doc.name,
			"cod_amount_due",
			flt(doc.grand_total),
			update_modified=False,
		)


def on_cancel(doc, method=None):
	db_set_stage(doc.name, "Cancelled")


def db_set_stage(order: str, stage: str):
	"""Write ``order_stage`` without triggering ERPNext's own validations."""
	frappe.db.set_value(
		"Sales Order",
		order,
		"order_stage",
		stage,
		update_modified=False,
	)


def _validate_cod_zone(doc):
	zone_name = doc.get("delivery_zone")
	if not zone_name:
		return
	zone = frappe.db.get_value(
		"Delivery Zone",
		zone_name,
		["serviceable", "cod_available", "delivery_fee"],
		as_dict=True,
	)
	if not zone:
		frappe.throw(_("Delivery Zone {0} does not exist").format(zone_name))
	if not zone.serviceable:
		frappe.throw(_("Delivery Zone {0} is not serviceable").format(zone_name))
	if not zone.cod_available:
		frappe.throw(
			_("Cash on Delivery is not available in {0}").format(zone_name)
		)
