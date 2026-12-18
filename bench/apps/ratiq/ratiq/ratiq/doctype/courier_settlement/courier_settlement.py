from __future__ import annotations

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt, now_datetime


class CourierSettlement(Document):
	def validate(self):
		self._recalculate_totals()
		self._validate_maker_checker()

	def _recalculate_totals(self):
		cod_due = cod_collected = fees = remitted = 0.0
		for row in self.items or []:
			row.variance = flt(row.cod_collected) - flt(row.courier_fee) - flt(row.remitted)
			row.matched = 1 if abs(flt(row.variance)) < 0.01 else 0
			cod_due += flt(row.cod_due)
			cod_collected += flt(row.cod_collected)
			fees += flt(row.courier_fee)
			remitted += flt(row.remitted)

		self.shipments_count = len(self.items or [])
		self.cod_due = cod_due
		self.cod_collected = cod_collected
		self.delivery_fees = fees
		expected = cod_collected - fees - flt(self.other_deductions)
		self.variance = expected - flt(self.amount_remitted)

	def _validate_maker_checker(self):
		if self.approval_status != "Approved":
			return
		if not set(frappe.get_roles()) & {"Finance Manager", "System Manager"}:
			frappe.throw(
				_("Only a Finance Manager can approve a courier settlement"),
				frappe.PermissionError,
			)
		approver = self.approved_by or frappe.session.user
		if self.owner and approver == self.owner:
			frappe.throw(
				_("Maker-checker: the settlement creator cannot approve it"),
				frappe.PermissionError,
			)
		if not self.approved_at:
			self.approved_at = now_datetime()

	def before_submit(self):
		if self.approval_status != "Approved":
			frappe.throw(_("A courier settlement must be approved before it is submitted"))

	def on_submit(self):
		# Payment Entry posting is handled by courier.settlement.post_settlement_payment
		# so that it can be retried safely if accounts are not configured yet.
		from ratiq.courier.settlement import post_settlement_payment

		post_settlement_payment(self)
