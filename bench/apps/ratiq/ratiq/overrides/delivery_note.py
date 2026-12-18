"""Delivery Note hooks: dispatch the order and hand the parcel to the courier."""

from __future__ import annotations

import frappe
from frappe import _


def on_submit(doc, method=None):
	for order in _linked_sales_orders(doc):
		_set_order_stage(order, "Dispatched")

	if doc.get("courier_shipment_ref") or not doc.get("items"):
		return

	# Queueing is idempotent per Delivery Note and never blocks the dispatch.
	try:
		from ratiq.courier.service import queue_shipment

		queue_shipment(doc.name)
	except Exception:  # noqa: BLE001
		frappe.log_error(
			_("Could not queue courier shipment for {0}").format(doc.name),
			frappe.get_traceback(),
		)


def _linked_sales_orders(doc) -> set[str]:
	orders = set()
	for row in doc.get("items") or []:
		if row.get("against_sales_order"):
			orders.add(row.against_sales_order)
	return orders


def _set_order_stage(order: str, stage: str):
	# ``order_stage`` is flagged ``allow_on_submit``; db_set avoids a full
	# re-validation of the submitted Sales Order.
	frappe.db.set_value(
		"Sales Order", order, "order_stage", stage, update_modified=False
	)
