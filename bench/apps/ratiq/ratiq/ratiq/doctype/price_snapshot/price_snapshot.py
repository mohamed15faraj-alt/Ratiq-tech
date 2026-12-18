from __future__ import annotations

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import now_datetime


class PriceSnapshot(Document):
	def validate(self):
		for field in ("cash_price_raw", "transfer_price_raw", "blended_raw", "floor_price"):
			if self.get(field) is None:
				frappe.throw(_("{0} is required").format(_(self.meta.get_label(field))))
		if not self.calculated_at:
			self.calculated_at = now_datetime()
		if self.final_price_displayed is not None and self.final_price_displayed < 0:
			frappe.throw(_("Final price cannot be negative"))

	def on_cancel(self):
		frappe.throw(
			_("Price Snapshots are immutable audit records and cannot be cancelled."),
			frappe.ValidationError,
		)

	def on_trash(self):
		frappe.throw(_("Price Snapshots cannot be deleted."), frappe.ValidationError)

	def as_api_dict(self) -> dict:
		return {
			"name": self.name,
			"item": self.item,
			"item_name": self.item_name,
			"price": float(self.final_price_displayed or 0),
			"price_unrounded": float(self.final_price_unrounded or 0),
			"cash_price": float(self.cash_price_raw or 0),
			"transfer_price": float(self.transfer_price_raw or 0),
			"blended": float(self.blended_raw or 0),
			"floor": float(self.floor_price or 0),
			"cash_rate": float(self.cash_rate or 0),
			"cheque_rate": float(self.cheque_rate or 0),
			"rule_version": self.rule_version,
			"cash_fx_snapshot": self.cash_fx_snapshot,
			"cheque_fx_snapshot": self.cheque_fx_snapshot,
			"calculated_at": str(self.calculated_at or ""),
			"floor_applied": bool(self.floor_applied),
			"override_applied": bool(self.override_applied),
		}
