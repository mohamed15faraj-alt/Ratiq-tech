from __future__ import annotations

import frappe
from frappe import _
from frappe.model.document import Document


class DeliveryZone(Document):
	def validate(self):
		self.zone_name = (self.zone_name or "").strip()
		self.city = (self.city or "").strip()
		if not self.zone_name:
			frappe.throw(_("Zone Name is required"))
		if self.delivery_fee is None:
			self.delivery_fee = 0
		if self.delivery_fee < 0:
			frappe.throw(_("Delivery Fee cannot be negative"))
		if (self.free_delivery_threshold or 0) < 0:
			frappe.throw(_("Free Delivery Above cannot be negative"))

	def as_api_dict(self) -> dict:
		return {
			"name": self.name,
			"zone_name": self.zone_name,
			"city": self.city,
			"area": self.area,
			"serviceable": bool(self.serviceable),
			"cod_available": bool(self.cod_available),
			"delivery_fee": float(self.delivery_fee or 0),
			"free_delivery_threshold": float(self.free_delivery_threshold or 0),
			"eta_days": self.eta_days or 0,
		}
