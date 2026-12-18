from __future__ import annotations

import frappe
from frappe.model.document import Document
from frappe.utils import add_to_date, now_datetime


class IntegrationOutbox(Document):
	def before_insert(self):
		if not self.next_attempt_at:
			self.next_attempt_at = now_datetime()
		if not self.correlation_id:
			self.correlation_id = frappe.generate_hash(length=12)

	def validate(self):
		if self.status == "Queued" and not self.next_attempt_at:
			self.next_attempt_at = now_datetime()

	def schedule_retry(self, error: str, max_retries: int | None = None):
		self.retry_count = int(self.retry_count or 0) + 1
		self.last_error = (error or "")[:100000]
		limit = int(max_retries or self.max_retries or 5)
		if self.retry_count >= limit:
			self.status = "Dead Letter"
			self.next_attempt_at = None
		else:
			self.status = "Queued"
			# Exponential backoff: 1, 2, 4, 8 ... minutes (capped at 60).
			minutes = min(2 ** (self.retry_count - 1), 60)
			self.next_attempt_at = add_to_date(now_datetime(), minutes=minutes)
		self.save(ignore_permissions=True)
