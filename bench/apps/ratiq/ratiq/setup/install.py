"""Idempotent installation helpers for the ratiq app.

Only *configuration* is created here. No demo data, no company: the company is
created by :mod:`ratiq.setup.site_setup` so that a fresh bench can be
bootstrapped in a predictable order.
"""

from __future__ import annotations

import frappe
from frappe import _
from frappe.custom.doctype.custom_field.custom_field import create_custom_fields

ROLES = (
	"Product Manager",
	"Pricing Manager",
	"Pricing Approver",
	"Warehouse Manager",
	"Customer Service",
	"Delivery Officer",
	"Finance Officer",
	"Finance Manager",
	"Management",
)

CUSTOM_FIELDS = {
	"Item": [
		{
			"fieldname": "ratiq_pricing_section",
			"fieldtype": "Section Break",
			"label": "Ratiq Pricing",
			"insert_after": "custom_sec_catalogue_end",
			"collapsible": 0,
		},
		{
			"fieldname": "usd_unit_cost",
			"fieldtype": "Currency",
			"label": "USD Unit Cost",
			"options": "USD",
			"insert_after": "ratiq_pricing_section",
			"description": "Supplier cost reference in USD. Not the purchase price in LYD.",
		},
		{
			"fieldname": "allocated_local_cost_lyd",
			"fieldtype": "Currency",
			"label": "Allocated Local Cost (LYD)",
			"options": "LYD",
			"insert_after": "usd_unit_cost",
			"description": "Per-unit freight, customs and handling not included in the USD supplier cost.",
		},
		{
			"fieldname": "allocated_variable_opex_lyd",
			"fieldtype": "Currency",
			"label": "Allocated Variable Opex (LYD)",
			"options": "LYD",
			"insert_after": "allocated_local_cost_lyd",
			"description": "Per-unit variable operating cost used by the price floor.",
		},
		{
			"fieldname": "price_override_active",
			"fieldtype": "Check",
			"label": "Price Override Active",
			"insert_after": "allocated_variable_opex_lyd",
			"read_only": 1,
		},
		{
			"fieldname": "price_override_value",
			"fieldtype": "Currency",
			"label": "Price Override Value (LYD)",
			"options": "LYD",
			"insert_after": "price_override_active",
			"read_only": 1,
		},
	],
	"Sales Order": [
		{
			"fieldname": "ratiq_order_section",
			"fieldtype": "Section Break",
			"label": "Ratiq",
			"insert_after": "delivery_date",
			"collapsible": 1,
		},
		{
			"fieldname": "payment_method",
			"fieldtype": "Select",
			"label": "Payment Method",
			"options": "\nCOD\nBank Transfer",
			"insert_after": "ratiq_order_section",
			"in_standard_filter": 1,
		},
		{
			"fieldname": "payment_reference",
			"fieldtype": "Data",
			"label": "Payment Reference",
			"insert_after": "payment_method",
			"unique": 1,
			"no_copy": 1,
			"search_index": 1,
		},
		{
			"fieldname": "payment_deadline",
			"fieldtype": "Datetime",
			"label": "Payment Deadline",
			"insert_after": "payment_reference",
		},
		{
			"fieldname": "delivery_zone",
			"fieldtype": "Link",
			"label": "Delivery Zone",
			"options": "Delivery Zone",
			"insert_after": "payment_deadline",
		},
		{
			"fieldname": "delivery_fee",
			"fieldtype": "Currency",
			"label": "Delivery Fee (LYD)",
			"options": "LYD",
			"insert_after": "delivery_zone",
		},
		{
			"fieldname": "cod_amount_due",
			"fieldtype": "Currency",
			"label": "COD Amount Due (LYD)",
			"options": "LYD",
			"insert_after": "delivery_fee",
			"read_only": 1,
		},
		{
			"fieldname": "address_snapshot",
			"fieldtype": "Long Text",
			"label": "Address Snapshot (JSON)",
			"insert_after": "cod_amount_due",
			"read_only": 1,
			"no_copy": 1,
		},
		{
			"fieldname": "order_stage",
			"fieldtype": "Select",
			"label": "Order Stage",
			"options": "Draft\nPending Payment\nConfirmed\nPicking\nDispatched\nDelivered\nClosed\nExpired\nCancelled\nDelivery Failed\nReturned",
			"default": "Draft",
			"insert_after": "address_snapshot",
			"allow_on_submit": 1,
			"in_standard_filter": 1,
			"no_copy": 1,
		},
		{
			"fieldname": "otp_verified",
			"fieldtype": "Check",
			"label": "Phone OTP Verified",
			"insert_after": "order_stage",
			"read_only": 1,
		},
		{
			"fieldname": "pricing_rule_version",
			"fieldtype": "Int",
			"label": "Pricing Rule Version",
			"insert_after": "otp_verified",
			"read_only": 1,
		},
		{
			"fieldname": "client_order_id",
			"fieldtype": "Data",
			"label": "Client Order ID",
			"insert_after": "pricing_rule_version",
			"unique": 1,
			"no_copy": 1,
			"read_only": 1,
			"search_index": 1,
		},
	],
	"Sales Order Item": [
		{
			"fieldname": "price_snapshot",
			"fieldtype": "Link",
			"label": "Price Snapshot",
			"options": "Price Snapshot",
			"insert_after": "rate",
			"read_only": 1,
			"no_copy": 1,
		},
		{
			"fieldname": "fx_cash_rate_used",
			"fieldtype": "Float",
			"label": "FX Cash Rate Used",
			"precision": "6",
			"insert_after": "price_snapshot",
			"read_only": 1,
			"no_copy": 1,
		},
		{
			"fieldname": "fx_cheque_rate_used",
			"fieldtype": "Float",
			"label": "FX Cheque Rate Used",
			"precision": "6",
			"insert_after": "fx_cash_rate_used",
			"read_only": 1,
			"no_copy": 1,
		},
	],
	"Customer": [
		{
			"fieldname": "ratiq_verification_section",
			"fieldtype": "Section Break",
			"label": "Phone Verification",
			"insert_after": "customer_primary_address",
			"collapsible": 1,
		},
		{
			"fieldname": "phone_verified",
			"fieldtype": "Check",
			"label": "Phone Verified",
			"insert_after": "ratiq_verification_section",
			"read_only": 1,
		},
		{
			"fieldname": "phone_verified_at",
			"fieldtype": "Datetime",
			"label": "Phone Verified At",
			"insert_after": "phone_verified",
			"read_only": 1,
		},
		{
			"fieldname": "phone_otp_hash",
			"fieldtype": "Data",
			"label": "Phone OTP Hash",
			"insert_after": "phone_verified_at",
			"hidden": 1,
			"no_copy": 1,
		},
		{
			"fieldname": "phone_otp_expiry",
			"fieldtype": "Datetime",
			"label": "Phone OTP Expiry",
			"insert_after": "phone_otp_hash",
			"hidden": 1,
		},
		{
			"fieldname": "phone_otp_attempts",
			"fieldtype": "Int",
			"label": "Phone OTP Attempts",
			"insert_after": "phone_otp_expiry",
			"hidden": 1,
			"default": "0",
		},
		{
			"fieldname": "preferred_language",
			"fieldtype": "Select",
			"label": "Preferred Language",
			"options": "ar\nen",
			"insert_after": "phone_otp_attempts",
			"default": "ar",
		},
	],
	"Delivery Note": [
		{
			"fieldname": "ratiq_courier_section",
			"fieldtype": "Section Break",
			"label": "Courier",
			"insert_after": "customer",
			"collapsible": 1,
		},
		{
			"fieldname": "courier_provider",
			"fieldtype": "Data",
			"label": "Courier Provider",
			"insert_after": "ratiq_courier_section",
			"read_only": 1,
		},
		{
			"fieldname": "courier_shipment_ref",
			"fieldtype": "Data",
			"label": "Courier Shipment Ref",
			"insert_after": "courier_provider",
			"read_only": 1,
			"no_copy": 1,
			"search_index": 1,
		},
		{
			"fieldname": "courier_tracking_no",
			"fieldtype": "Data",
			"label": "Courier Tracking No",
			"insert_after": "courier_shipment_ref",
			"read_only": 1,
			"no_copy": 1,
		},
		{
			"fieldname": "courier_status",
			"fieldtype": "Data",
			"label": "Courier Status",
			"insert_after": "courier_tracking_no",
			"read_only": 1,
		},
		{
			"fieldname": "courier_last_sync",
			"fieldtype": "Datetime",
			"label": "Courier Last Sync",
			"insert_after": "courier_status",
			"read_only": 1,
		},
	],
	"Payment Entry": [
		{
			"fieldname": "ratiq_payment_section",
			"fieldtype": "Section Break",
			"label": "Ratiq",
			"insert_after": "remarks",
			"collapsible": 1,
		},
		{
			"fieldname": "ratiq_payment_reference",
			"fieldtype": "Data",
			"label": "Ratiq Payment Reference",
			"insert_after": "ratiq_payment_section",
			"search_index": 1,
			"read_only": 1,
		},
		{
			"fieldname": "ratiq_sales_order",
			"fieldtype": "Link",
			"label": "Sales Order",
			"options": "Sales Order",
			"insert_after": "ratiq_payment_reference",
			"read_only": 1,
		},
		{
			"fieldname": "ratiq_verified_by",
			"fieldtype": "Link",
			"label": "Verified By",
			"options": "User",
			"insert_after": "ratiq_sales_order",
			"read_only": 1,
		},
		{
			"fieldname": "ratiq_verified_at",
			"fieldtype": "Datetime",
			"label": "Verified At",
			"insert_after": "ratiq_verified_by",
			"read_only": 1,
		},
	],
	"Bank Transaction": [
		{
			"fieldname": "ratiq_payment_reference",
			"fieldtype": "Data",
			"label": "Ratiq Payment Reference",
			"insert_after": "reference_number",
			"search_index": 1,
		},
		{
			"fieldname": "ratiq_sales_order",
			"fieldtype": "Link",
			"label": "Sales Order",
			"options": "Sales Order",
			"insert_after": "ratiq_payment_reference",
			"read_only": 1,
		},
		{
			"fieldname": "ratiq_match_status",
			"fieldtype": "Select",
			"label": "Match Status",
			"options": "\nUnmatched\nMatched\nException",
			"insert_after": "ratiq_sales_order",
			"read_only": 1,
			"in_standard_filter": 1,
		},
		{
			"fieldname": "ratiq_matched_at",
			"fieldtype": "Datetime",
			"label": "Matched At",
			"insert_after": "ratiq_match_status",
			"read_only": 1,
		},
	],
	"Item Price": [
		{
			"fieldname": "generated_by_price_snapshot",
			"fieldtype": "Link",
			"label": "Generated By Price Snapshot",
			"options": "Price Snapshot",
			"insert_after": "price_list_rate",
			"read_only": 1,
			"no_copy": 1,
		},
	],
}


def after_install():
	install_roles()
	install_custom_fields()
	install_settings_defaults()
	ensure_desk_home_page()
	# Real storefront taxonomy (Item Groups + OEM brands) for a fresh site.
	from ratiq.setup.catalogue import sync_taxonomy

	sync_taxonomy()
	frappe.db.commit()
	frappe.logger("ratiq").info("ratiq installed")


def after_migrate():
	# Custom fields and roles are code-defined; re-applying them keeps every
	# site reproducible after a restore or a manual field deletion.
	install_roles()
	install_custom_fields()
	# Keep the canonical Item Group tree and migrate legacy leaf assignments
	# (Item Group moves to the parent, the old leaf becomes a Sub Item Group).
	from ratiq.setup.catalogue import sync_taxonomy

	sync_taxonomy()
	ensure_desk_home_page()
	frappe.clear_cache()


def ensure_desk_home_page():
	"""Keep the Desk navbar visible on every site.

	The setup wizard stores ``desktop:home_page = "setup-wizard"`` while a site
	is being created. If that default is left behind, ``boot.add_home_page``
	returns the Setup Wizard page and the Desk's ``make_nav_bar()`` skips
	building the navbar entirely — no search, profile, help, notifications or
	back button. Reset it once the site is actually set up.
	"""
	if not frappe.is_setup_complete():
		return
	if frappe.db.get_default("desktop:home_page") == "setup-wizard":
		frappe.db.set_default("desktop:home_page", "workspace")


def install_roles():
	for role in ROLES:
		if frappe.db.exists("Role", role):
			continue
		frappe.get_doc(
			{
				"doctype": "Role",
				"role_name": role,
				"desk_access": 1,
				"is_custom": 1,
			}
		).insert(ignore_permissions=True, ignore_if_duplicate=True)


def install_custom_fields():
	# Catalog facets first: the Ratiq Pricing section is anchored after the
	# catalogue closing break, so that break must already exist.
	from ratiq.setup.item_catalog import install_item_catalog

	install_item_catalog()
	create_custom_fields(CUSTOM_FIELDS, ignore_validate=True)

	# Item Group short codes used by the custom document IDs.
	from ratiq.setup.naming import install_naming

	install_naming()


def install_settings_defaults():
	# The price list is a Link target, so it must exist before Pricing Settings
	# (whose default value points at "Standard Selling") can be saved.
	ensure_price_list()

	settings = frappe.get_single("Pricing Settings")
	if not settings.rule_version:
		settings.rounding_mode = settings.rounding_mode or "nearest"
		settings.rounding_step = settings.rounding_step or 1
		settings.blend_weight_cash = settings.blend_weight_cash or 0.5
		settings.cash_markup_pct = settings.cash_markup_pct or 10
		settings.transfer_markup_pct = settings.transfer_markup_pct or 20
		settings.price_list = settings.price_list or "Standard Selling"
		settings.rule_version = 1
		settings.flags.ignore_permissions = True
		settings.save(ignore_permissions=True)

	commerce = frappe.get_single("Ratiq Settings")
	if not commerce.notes:
		commerce.enable_cod = 1
		commerce.enable_bank_transfer = 1
		commerce.bank_transfer_deadline_hours = 72
		commerce.flags.ignore_permissions = True
		commerce.save(ignore_permissions=True)


def ensure_price_list() -> str:
	"""Return the configured selling price list, creating it in LYD if needed."""
	settings = frappe.get_single("Pricing Settings")
	price_list = settings.price_list or "Standard Selling"
	if not frappe.db.exists("Price List", price_list):
		frappe.get_doc(
			{
				"doctype": "Price List",
				"price_list_name": price_list,
				"selling": 1,
				"buying": 0,
				"enabled": 1,
				"currency": "LYD",
			}
		).insert(ignore_permissions=True)
	return price_list
