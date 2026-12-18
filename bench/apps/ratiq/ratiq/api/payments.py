"""Payment instructions for bank-transfer orders."""

from __future__ import annotations

import frappe

from ratiq.services import ordering


@frappe.whitelist(allow_guest=True, methods=["GET"])
def get_instructions(order, token=None):
	"""Approved beneficiary details plus the payment reference and deadline.

	This endpoint never marks an order as paid. Finance confirms the bank credit.
	"""
	return ordering.payment_instructions(order, token=token)
