"""Customer order history, guest tracking and cancellation."""

from __future__ import annotations

import frappe

from ratiq.api.common import (
	check_rate_limit,
	current_customer,
	paginate,
	page_meta,
	require_login,
)
from ratiq.services import ordering


@frappe.whitelist(allow_guest=True, methods=["GET"])
def track(order, token=None):
	"""Track an order. Guests must pass the ``tracking_token`` returned by
	``checkout.place_order``; signed-in customers can omit it.
	"""
	check_rate_limit("track", 60, 60)
	return ordering.get_order(order, token=token)


@frappe.whitelist(methods=["GET"])
def my_orders(page=1, page_size=20):
	"""Paginated order history for the signed-in customer."""
	require_login()
	customer = current_customer()
	if not customer:
		return {"items": [], "meta": page_meta(0, 1, 20)}

	page, page_size, offset = paginate(page, page_size)
	filters = {"customer": customer.name, "docstatus": 1}
	names = frappe.get_all(
		"Sales Order",
		filters=filters,
		pluck="name",
		order_by="transaction_date desc, creation desc",
		limit_start=offset,
		limit_page_length=page_size,
		ignore_permissions=True,
	)
	total = frappe.db.count("Sales Order", filters)
	items = []
	for name in names:
		so = frappe.get_doc("Sales Order", name)
		items.append(ordering.serialize_order(so))
	return {"items": items, "meta": page_meta(total, page, page_size)}


@frappe.whitelist(methods=["GET"])
def my_order(order):
	"""One order belonging to the signed-in customer."""
	require_login()
	return ordering.get_order(order)


@frappe.whitelist(allow_guest=True, methods=["POST"])
def cancel(order, token=None, reason=None):
	"""Cancel an order while it is still cancellable.

	Guests must pass the ``tracking_token``. Staff can cancel any order through
	``admin.set_order_stage``.
	"""
	check_rate_limit("cancel", 10, 60)
	return ordering.cancel_order(order, token=token, reason=reason)
