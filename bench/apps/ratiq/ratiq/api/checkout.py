"""Cart quote and order placement (guest or signed-in customer)."""

from __future__ import annotations

import frappe

from ratiq.api.common import as_bool, as_json
from ratiq.services import ordering


@frappe.whitelist(allow_guest=True, methods=["POST", "GET"])
def quote(items=None, zone=None, payment_method=None):
	"""Recompute prices, stock and delivery fee for the current cart.

	``items`` is ``[{"item_code": "...", "qty": 1}, ...]`` (JSON string or list).
	The response is advisory: :func:`place_order` recomputes everything.
	"""
	return ordering.build_quote(
		as_json(items),
		zone=zone,
		payment_method=(payment_method or "").strip() or None,
	)


@frappe.whitelist(allow_guest=True, methods=["POST"])
def place_order(
	items=None,
	payment_method=None,
	zone=None,
	customer=None,
	address=None,
	notes=None,
	idempotency_key=None,
	language=None,
	otp_verified=0,
):
	"""Create and submit a Sales Order after re-validating the whole cart.

	Send ``customer`` and ``address`` as objects (or JSON strings). Reuse the
	same ``idempotency_key`` when retrying a network failure: the existing order
	is returned instead of creating a duplicate.
	"""
	return ordering.place_order(
		items=as_json(items),
		payment_method=payment_method,
		zone=zone,
		customer=as_json(customer),
		address=as_json(address),
		notes=notes,
		idempotency_key=idempotency_key,
		language=language,
		otp_verified=as_bool(otp_verified),
	)
