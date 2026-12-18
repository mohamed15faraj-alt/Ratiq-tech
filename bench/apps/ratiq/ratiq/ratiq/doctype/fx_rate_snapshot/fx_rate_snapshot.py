from __future__ import annotations

from datetime import timedelta

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import add_to_date, flt, get_datetime, now_datetime

ALLOWED_PAIRS = {"USD/LYD"}


class FXRateSnapshot(Document):
	def validate(self):
		self.currency_pair = (self.currency_pair or "USD/LYD").strip().upper()
		if self.currency_pair not in ALLOWED_PAIRS:
			frappe.throw(
				_("Unsupported currency pair {0}. Only USD/LYD is used for pricing.").format(
					frappe.bold(self.currency_pair)
				)
			)

		if flt(self.rate_value) <= 0:
			frappe.throw(_("Rate Value must be greater than zero"))

		if self.rate_type == "BANK_CHEQUE" and not self.bank_code:
			frappe.throw(_("Bank is required for a BANK_CHEQUE rate"))
		if self.rate_type == "PARALLEL_CASH":
			self.bank_code = None

		if not self.source_timestamp:
			frappe.throw(_("Source Timestamp is required"))
		if get_datetime(self.source_timestamp) > now_datetime() + timedelta(minutes=30):
			frappe.throw(_("Source Timestamp cannot be in the future"))

		if not self.fetched_at:
			self.fetched_at = now_datetime()

		if self.approval_status == "Approved" and not self._can_approve():
			frappe.throw(
				_("Only a Pricing Approver can mark a rate as Approved."),
				frappe.PermissionError,
			)

		if self.is_manual and not (self.manual_reason or "").strip():
			frappe.throw(_("Please state why this rate was entered manually"))

		self._set_previous_rate_and_anomaly()

	def _can_approve(self) -> bool:
		roles = set(frappe.get_roles())
		return bool(roles & {"Pricing Approver", "System Manager"})

	def _set_previous_rate_and_anomaly(self):
		filters = {
			"rate_type": self.rate_type,
			"approval_status": "Approved",
			"docstatus": 1,
		}
		if self.rate_type == "BANK_CHEQUE":
			filters["bank_code"] = self.bank_code
		previous = frappe.get_all(
			"FX Rate Snapshot",
			filters=filters,
			fields=["name", "rate_value"],
			order_by="source_timestamp desc, creation desc",
			limit=1,
			ignore_permissions=True,
		)
		if not previous:
			self.previous_rate = 0
			self.anomaly_pct = 0
			return

		previous_rate = flt(previous[0].rate_value)
		if previous_rate:
			self.previous_rate = previous_rate
			self.anomaly_pct = abs(flt(self.rate_value) - previous_rate) / previous_rate * 100
		else:
			self.previous_rate = 0
			self.anomaly_pct = 0

	def before_submit(self):
		if self.approval_status not in {"Pending", "Approved"}:
			frappe.throw(
				_("Only Pending or Approved rates can be submitted (current: {0})").format(
					self.approval_status
				)
			)
		if not self.valid_from:
			self.valid_from = now_datetime()

	def on_cancel(self):
		frappe.throw(
			_("FX Rate Snapshots are immutable audit records and cannot be cancelled."),
			frappe.ValidationError,
		)

	def on_trash(self):
		if not self.flags.in_delete:
			frappe.throw(_("FX Rate Snapshots cannot be deleted."), frappe.ValidationError)

	def validity_end(self, settings=None):
		"""Return the datetime after which this rate is considered stale."""
		settings = settings or frappe.get_cached_doc("Pricing Settings")
		minutes = int(settings.max_rate_age_minutes or 60)
		base = get_datetime(self.source_timestamp) or get_datetime(self.fetched_at)
		return add_to_date(base, minutes=minutes)
