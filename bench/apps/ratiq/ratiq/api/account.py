"""Customer profile and saved-address book."""

from __future__ import annotations

import frappe
from frappe import _
from frappe.utils import flt

from ratiq.api.common import (
	as_bool,
	current_customer,
	fail,
	not_found,
	require_login,
)


def _customer_doc():
	require_login()
	customer = current_customer()
	if not customer:
		fail("customer_profile_missing", _("No customer profile is linked to this account."))
	return frappe.get_doc("Customer", customer.name)


def _linked(address, customer_name: str) -> bool:
	return any(
		link.link_doctype == "Customer" and link.link_name == customer_name
		for link in address.links
	)


def _clear_other_primary(customer_name: str, keep: str) -> None:
	frappe.db.sql(
		"""
		update `tabAddress` a
		  join `tabDynamic Link` dl
		    on dl.parent = a.name
		   and dl.parenttype = 'Address'
		   and dl.link_doctype = 'Customer'
		   and dl.link_name = %(customer)s
		   set a.is_primary_address = 0
		 where a.name != %(keep)s
		""",
		{"customer": customer_name, "keep": keep},
	)


def _serialize(address) -> dict:
	return {
		"name": address.name,
		"label": address.address_title,
		"city": address.city,
		"area": address.county,
		"street": address.address_line1,
		"building": address.address_line2,
		"landmark": None,
		"country": address.country,
		"phone": address.phone,
		"email": address.email_id,
		"is_default": bool(address.is_primary_address),
		"is_shipping": bool(address.is_shipping_address),
	}


@frappe.whitelist(methods=["GET"])
def get_profile():
	"""Profile summary for the account page."""
	customer = _customer_doc()
	user = frappe.session.user
	user_doc = frappe.db.get_value(
		"User", user, ["email", "full_name", "first_name", "mobile_no", "language"], as_dict=True
	)
	addresses = list_addresses()["items"]
	return {
		"user": {
			"email": user_doc.email,
			"full_name": user_doc.full_name or user_doc.first_name,
			"phone": user_doc.mobile_no,
			"language": user_doc.language,
		},
		"customer": {
			"name": customer.name,
			"customer_name": customer.customer_name,
			"email": customer.email_id,
			"phone": customer.mobile_no,
			"preferred_language": customer.preferred_language,
			"phone_verified": bool(customer.phone_verified),
		},
		"addresses": addresses,
		"orders_count": frappe.db.count(
			"Sales Order", {"customer": customer.name, "docstatus": 1}
		),
	}


@frappe.whitelist(methods=["GET"])
def list_addresses():
	customer = _customer_doc()
	linked = frappe.db.sql(
		"""
		select a.name
		  from `tabAddress` a
		  join `tabDynamic Link` dl
		    on dl.parent = a.name
		   and dl.parenttype = 'Address'
		   and dl.link_doctype = 'Customer'
		   and dl.link_name = %(customer)s
		 order by a.is_primary_address desc, a.modified desc
		""",
		{"customer": customer.name},
		as_dict=True,
	)
	items = []
	for row in linked:
		items.append(_serialize(frappe.get_doc("Address", row.name)))
	return {"items": items}


@frappe.whitelist(methods=["POST"])
def create_address(
	label=None,
	city=None,
	street=None,
	building=None,
	area=None,
	landmark=None,
	phone=None,
	notes=None,
	latitude=None,
	longitude=None,
	is_default=0,
):
	"""Add an address to the signed-in customer's address book."""
	customer = _customer_doc()
	city = (city or "").strip()
	street = (street or "").strip()
	if not city or not street:
		fail("invalid_address", _("City and street are required."))

	make_default = as_bool(is_default) or not customer.customer_primary_address
	address = frappe.get_doc(
		{
			"doctype": "Address",
			"address_title": (label or "").strip() or customer.customer_name,
			"address_type": "Shipping",
			"address_line1": street,
			"address_line2": (building or landmark or "").strip() or None,
			"city": city,
			"county": (area or "").strip() or None,
			"country": "Libya",
			"phone": (phone or customer.mobile_no or "").strip() or None,
			"email_id": customer.email_id,
			"is_shipping_address": 1,
			"is_primary_address": 1 if make_default else 0,
			"links": [{"link_doctype": "Customer", "link_name": customer.name}],
		}
	)
	address.insert(ignore_permissions=True)
	if make_default:
		_clear_other_primary(customer.name, address.name)
		customer.db_set("customer_primary_address", address.name, update_modified=False)
	return _serialize(address)


def _owned_address(name: str, customer_name: str):
	address = frappe.get_doc("Address", name)
	if not _linked(address, customer_name):
		not_found("address_not_found", _("Address not found."))
	return address


@frappe.whitelist(methods=["POST"])
def update_address(
	name,
	label=None,
	city=None,
	street=None,
	building=None,
	area=None,
	landmark=None,
	phone=None,
	notes=None,
	latitude=None,
	longitude=None,
	is_default=None,
):
	"""Update one of the signed-in customer's addresses."""
	customer = _customer_doc()
	address = _owned_address(name, customer.name)

	if label is not None:
		address.address_title = label.strip() or customer.customer_name
	if street is not None:
		if not street.strip():
			fail("invalid_address", _("Street is required."))
		address.address_line1 = street.strip()
	if city is not None:
		if not city.strip():
			fail("invalid_address", _("City is required."))
		address.city = city.strip()
	if area is not None:
		address.county = area.strip() or None
	if building is not None or landmark is not None:
		address.address_line2 = (building or landmark or "").strip() or None
	if phone is not None:
		address.phone = phone.strip() or None
	if is_default is not None and as_bool(is_default):
		address.is_primary_address = 1
	address.save(ignore_permissions=True)
	if address.is_primary_address:
		_clear_other_primary(customer.name, address.name)
		customer.db_set("customer_primary_address", address.name, update_modified=False)
	return _serialize(address)


@frappe.whitelist(methods=["POST"])
def delete_address(name):
	"""Delete an address that is not referenced by any Sales Order."""
	customer = _customer_doc()
	address = _owned_address(name, customer.name)

	in_use = frappe.db.exists(
		"Sales Order",
		{"customer_address": address.name, "docstatus": ("<", 2)},
	) or frappe.db.exists(
		"Sales Order",
		{"shipping_address_name": address.name, "docstatus": ("<", 2)},
	)
	if in_use:
		fail("address_in_use", _("This address is used by an order and cannot be deleted."))

	if customer.customer_primary_address == address.name:
		customer.db_set("customer_primary_address", None, update_modified=False)
	address.delete(ignore_permissions=True)
	return {"deleted": True, "name": name}
