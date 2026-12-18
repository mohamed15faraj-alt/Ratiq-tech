from __future__ import annotations

import frappe
from frappe.model.document import Document


class CourierWebhookEvent(Document):
	def before_insert(self):
		if not self.received_at:
			from frappe.utils import now_datetime

			self.received_at = now_datetime()

	def validate(self):
		# Hard idempotency: provider_event_id is unique at DB level.
		if frappe.db.exists(
			"Courier Webhook Event",
			{"provider_event_id": self.provider_event_id, "name": ("!=", self.name or "")},
		):
			frappe.throw(
				f"Duplicate courier webhook event: {self.provider_event_id}", frappe.DuplicateEntryError
			)
