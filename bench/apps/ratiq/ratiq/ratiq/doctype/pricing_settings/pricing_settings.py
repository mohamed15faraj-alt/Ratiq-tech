from __future__ import annotations

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt

SENSITIVE_FIELDS = (
	"cash_markup_pct",
	"transfer_markup_pct",
	"blend_weight_cash",
	"target_contribution_margin_pct",
	"rounding_mode",
	"rounding_step",
	"selected_cheque_bank",
	"max_rate_age_minutes",
	"anomaly_threshold_pct",
	"min_rate_value",
	"max_rate_value",
	"auto_approve_within_threshold",
	"price_list",
	"floor_cost_basis",
)


class PricingSettings(Document):
	def validate(self):
		self._validate_ranges()
		self._validate_bank_requirement()
		self._validate_price_list()
		self._guard_sensitive_changes()
		if not self.rule_version:
			self.rule_version = 1

	def _validate_ranges(self):
		if flt(self.cash_markup_pct) < 0 or flt(self.transfer_markup_pct) < 0:
			frappe.throw(_("Markups cannot be negative"))
		if not (0 <= flt(self.blend_weight_cash) <= 1):
			frappe.throw(_("Blend Weight (Cash) must be between 0 and 1"))
		if not (0 <= flt(self.target_contribution_margin_pct) < 100):
			frappe.throw(_("Target Contribution Margin must be >= 0 and < 100%"))
		if flt(self.rounding_step) <= 0:
			frappe.throw(_("Rounding Step must be greater than zero"))
		if int(self.max_rate_age_minutes or 0) < 1:
			frappe.throw(_("Max Rate Age must be at least 1 minute"))
		if flt(self.min_rate_value) <= 0 or flt(self.max_rate_value) <= flt(self.min_rate_value):
			frappe.throw(_("Minimum and maximum plausible rates are not valid"))
		if flt(self.anomaly_threshold_pct) < 0:
			frappe.throw(_("Anomaly Threshold cannot be negative"))

	def _validate_bank_requirement(self):
		if not self.selected_cheque_bank:
			# Not an error: the brief says publishing must be blocked, not that
			# settings cannot be saved. The publishing service enforces this.
			return

	def _validate_price_list(self):
		if not self.price_list:
			frappe.throw(_("Selling Price List is required"))
		currency = frappe.db.get_value("Price List", self.price_list, "currency")
		if currency and currency != "LYD":
			frappe.throw(
				_("Selling Price List {0} must use LYD (found {1})").format(
					frappe.bold(self.price_list), frappe.bold(currency)
				)
			)

	def _guard_sensitive_changes(self):
		if self.is_new():
			return
		changed = [field for field in SENSITIVE_FIELDS if self.has_value_changed(field)]
		if not changed:
			return
		if not set(frappe.get_roles()) & {"Pricing Approver", "System Manager"}:
			frappe.throw(
				_(
					"Changing pricing rules requires the Pricing Approver role (Pricing Manager cannot approve their own rule change)."
				),
				frappe.PermissionError,
			)
		self.rule_version = int(self.rule_version or 0) + 1
		frappe.msgprint(
			_("Pricing rules changed. Rule Version is now {0}.").format(self.rule_version),
			alert=True,
		)
