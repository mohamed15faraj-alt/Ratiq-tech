"""Bank Transaction hook: match a transfer reference to a Sales Order.

Bank TXT/CSV imports and open banking feeds both land in ``Bank Transaction``.
The customer writes the order's ``payment_reference`` in the transfer
description; this hook links the transaction back to the order and moves the
order to ``Confirmed`` so the support team can release it.

Matching is deliberately conservative: no fuzzy matching, no guessing. Anything
unmatched stays ``Unmatched`` for a human to resolve in the bank reconciliation
tool.
"""

from __future__ import annotations

import frappe
from frappe.utils import flt, now_datetime


def on_update(doc, method=None):
	if flt(doc.get("deposit")) <= 0:
		return

	reference = (doc.get("ratiq_payment_reference") or "").strip()
	if not reference:
		reference = (doc.get("description") or "").strip()
	if not reference:
		return

	order = frappe.db.get_value("Sales Order", {"payment_reference": reference}, "name")
	if not order:
		frappe.db.set_value(
			"Bank Transaction",
			doc.name,
			"ratiq_match_status",
			"Unmatched",
			update_modified=False,
		)
		return

	values = {
		"ratiq_payment_reference": reference,
		"ratiq_sales_order": order,
		"ratiq_match_status": "Matched",
		"ratiq_matched_at": now_datetime(),
	}
	frappe.db.set_value("Bank Transaction", doc.name, values, update_modified=False)

	if frappe.db.get_value("Sales Order", order, "order_stage") == "Pending Payment":
		frappe.db.set_value(
			"Sales Order", order, "order_stage", "Confirmed", update_modified=False
		)
