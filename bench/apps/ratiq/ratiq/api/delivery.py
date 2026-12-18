"""Delivery-zone endpoints."""

from __future__ import annotations

import frappe
from frappe import _

from ratiq.api.common import as_bool, not_found


def _zone_dict(zone) -> dict:
	return {
		"name": zone.name,
		"zone_name": zone.zone_name,
		"city": zone.city,
		"area": zone.area,
		"serviceable": bool(zone.serviceable),
		"cod_available": bool(zone.cod_available),
		"delivery_fee": float(zone.delivery_fee or 0),
		"free_delivery_threshold": float(zone.free_delivery_threshold or 0),
		"eta_days": int(zone.eta_days or 0),
	}


@frappe.whitelist(allow_guest=True, methods=["GET"])
def list_zones(include_unservicable=0):
	"""List delivery zones. The storefront should only show serviceable ones."""
	include_all = as_bool(include_unservicable)
	filters = {} if include_all else {"serviceable": 1}
	zones = frappe.get_all(
		"Delivery Zone",
		filters=filters,
		fields=[
			"name",
			"zone_name",
			"city",
			"area",
			"serviceable",
			"cod_available",
			"delivery_fee",
			"free_delivery_threshold",
			"eta_days",
		],
		order_by="city asc, area asc",
		ignore_permissions=True,
	)
	return {"items": [_zone_dict(zone) for zone in zones]}


@frappe.whitelist(allow_guest=True, methods=["GET"])
def get_zone(name):
	zone = frappe.db.get_value(
		"Delivery Zone",
		name,
		[
			"name",
			"zone_name",
			"city",
			"area",
			"serviceable",
			"cod_available",
			"delivery_fee",
			"free_delivery_threshold",
			"eta_days",
		],
		as_dict=True,
	)
	if not zone:
		not_found("zone_not_found", _("Delivery zone not found."))
	return _zone_dict(zone)
