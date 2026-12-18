from __future__ import annotations

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import cint


class RatiqSettings(Document):
	def on_update(self):
		# The naming engine caches the optional per-DocType overrides for the
		# duration of a request; drop that cache when the table changes.
		from ratiq.naming.service import clear_rule_cache

		clear_rule_cache()

	def validate(self):
		if not (self.enable_cod or self.enable_bank_transfer):
			frappe.throw(_("At least one payment method must be enabled"))

		if cint(self.bank_transfer_deadline_hours) < 1:
			frappe.throw(_("Payment Deadline must be at least 1 hour"))
		if cint(self.otp_validity_minutes) < 1:
			frappe.throw(_("OTP Validity must be at least 1 minute"))
		if cint(self.otp_max_attempts) < 1:
			frappe.throw(_("Max OTP Attempts must be at least 1"))
		if cint(self.otp_length) not in (4, 5, 6, 7, 8):
			frappe.throw(_("OTP Length must be between 4 and 8 digits"))
		if cint(self.return_window_days) < 0:
			frappe.throw(_("Return Window cannot be negative"))
		if cint(self.courier_timeout_seconds) < 1:
			frappe.throw(_("Courier Timeout must be at least 1 second"))
		if cint(self.courier_max_retries) < 0:
			frappe.throw(_("Courier Max Retries cannot be negative"))

	def get_alert_roles(self) -> list[str]:
		return [role.strip() for role in (self.ops_alert_roles or "").split(",") if role.strip()]
