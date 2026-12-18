"""Payment Entry hooks.

Only the operational stage is touched here. Accounting stays 100% ERPNext.
"""

from __future__ import annotations

import frappe
from frappe.utils import flt


def on_submit(doc, method=None):
	if doc.docstatus != 1 or flt(doc.paid_amount) <= 0:
		return

	orders = set()
	for row in doc.get("references") or []:
		if row.reference_doctype == "Sales Order" and row.reference_name:
			orders.add(row.reference_name)

	if doc.get("ratiq_sales_order"):
		orders.add(doc.ratiq_sales_order)

	for order in orders:
		if not frappe.db.exists("Sales Order", order):
			continue
		current = frappe.db.get_value("Sales Order", order, "order_stage")
		if current in ("Draft", "Pending Payment"):
			frappe.db.set_value(
				"Sales Order", order, "order_stage", "Confirmed", update_modified=False
			)

	if not doc.get("ratiq_sales_order") and len(orders) == 1:
		frappe.db.set_value(
			"Payment Entry",
			doc.name,
			{
				"ratiq_sales_order": next(iter(orders)),
				"ratiq_verified_by": frappe.session.user,
				"ratiq_verified_at": frappe.utils.now_datetime(),
			},
			update_modified=False,
		)
