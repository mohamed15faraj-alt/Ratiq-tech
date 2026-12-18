from __future__ import annotations

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt, get_datetime, now_datetime


class PriceOverrideLog(Document):
	def before_insert(self):
		self.requested_by = self.requested_by or frappe.session.user
		self.status = "Pending"

	def validate(self):
		if flt(self.new_price) <= 0:
			frappe.throw(_("New Price must be greater than zero"))
		if self.effective_to and self.effective_from:
			if get_datetime(self.effective_to) <= get_datetime(self.effective_from):
				frappe.throw(_("Effective To must be after Effective From"))

		if self.status == "Approved":
			self._validate_maker_checker()

	def on_update(self):
		changed = False
		if self.status == "Approved" and not self.applied:
			self._apply()
			changed = True
		elif self.status in {"Rejected", "Expired", "Superseded"} and self.applied:
			self._revert()
			changed = True
		if changed:
			self._republish()

	def _validate_maker_checker(self):
		roles = set(frappe.get_roles())
		if not roles & {"Pricing Approver", "System Manager"}:
			frappe.throw(_("Only a Pricing Approver can approve a price override"), frappe.PermissionError)

		requester = self.requested_by or self.owner
		approver = self.approver or frappe.session.user
		if requester and approver and requester == approver:
			frappe.throw(
				_("Maker-checker: the person requesting a price override cannot approve it"),
				frappe.PermissionError,
			)

	def _apply(self):
		old_price = frappe.db.get_value("Item Price", {"item_code": self.item, "selling": 1, "price_list": frappe.db.get_single_value("Pricing Settings", "price_list")}, "price_list_rate")
		effective_from = self.effective_from or now_datetime()
		frappe.db.set_value(
			"Item",
			self.item,
			{
				"price_override_active": 1,
				"price_override_value": flt(self.new_price),
			},
			update_modified=False,
		)
		frappe.db.set_value(
			"Price Override Log",
			self.name,
			{
				"old_price": old_price or self.old_price,
				"applied": 1,
				"approver": self.approver or frappe.session.user,
				"approved_at": self.approved_at or now_datetime(),
				"effective_from": effective_from,
			},
			update_modified=False,
		)
		# Supersede any other approved override for this item.
		frappe.db.set_value(
			"Price Override Log",
			{"item": self.item, "status": "Approved", "name": ("!=", self.name)},
			{"status": "Superseded", "applied": 0},
			update_modified=False,
		)

	def _revert(self):
		# Another approved override may still be in force; only clear the item
		# flags when this log was the one driving them.
		still_applied = frappe.get_all(
			"Price Override Log",
			filters={
				"item": self.item,
				"status": "Approved",
				"applied": 1,
				"name": ("!=", self.name),
			},
			pluck="name",
			limit=1,
			ignore_permissions=True,
		)
		if not still_applied:
			frappe.db.set_value(
				"Item",
				self.item,
				{"price_override_active": 0, "price_override_value": 0},
				update_modified=False,
			)
		frappe.db.set_value(
			"Price Override Log", self.name, "applied", 0, update_modified=False
		)

	def _republish(self):
		"""Refresh the published price so the catalogue never lags the override."""
		try:
			from ratiq.pricing import service as pricing_service

			pricing_service.recalculate_item_price(self.item)
		except Exception:  # noqa: BLE001 - approval must not fail on republish
			frappe.log_error(
				frappe.get_traceback(),
				f"ratiq: republish failed after override {self.name}",
			)

	def on_trash(self):
		frappe.throw(_("Price Override Logs are audit records and cannot be deleted."))


def get_active_override(item_code: str, at=None):
	"""Return the approved override effective at ``at`` (default: now)."""
	at = at or now_datetime()
	rows = frappe.get_all(
		"Price Override Log",
		filters={
			"item": item_code,
			"status": "Approved",
			"applied": 1,
		},
		or_filters=[
			["effective_from", "<=", at],
			["effective_from", "is", "not set"],
		],
		fields=["name", "new_price", "effective_from", "effective_to"],
		order_by="effective_from desc",
		limit=5,
		ignore_permissions=True,
	)
	for row in rows:
		if not row.effective_to or get_datetime(row.effective_to) >= get_datetime(at):
			return row
	return None
