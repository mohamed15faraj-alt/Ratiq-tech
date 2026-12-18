from __future__ import annotations

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import now_datetime


class NewsletterSubscriber(Document):
	def validate(self):
		self.email = (self.email or "").strip().lower()
		if not self.email:
			frappe.throw(_("Email is required"))
		if not self.subscribed_at:
			self.subscribed_at = now_datetime()
		if self.status == "Unsubscribed" and not self.unsubscribed_at:
			self.unsubscribed_at = now_datetime()
		if self.status == "Subscribed":
			self.unsubscribed_at = None
