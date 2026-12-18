"""Store-wide bootstrap context for the storefront SPA."""

from __future__ import annotations

import frappe

from ratiq.api.common import is_staff, money, user_roles
from ratiq.services import catalog
from ratiq.services import ordering


def _brand_name() -> str:
	if frappe.conf.get("ratiq_brand_name"):
		return frappe.conf.get("ratiq_brand_name")
	company = frappe.defaults.get_global_default("company") or frappe.get_all(
		"Company", pluck="name", limit=1
	)
	if isinstance(company, list):
		company = company[0] if company else None
	return company or "Ratiq"


def _currency() -> dict:
	symbol = frappe.db.get_value("Currency", "LYD", "symbol") or "LYD"
	return {
		"code": "LYD",
		"symbol": symbol,
		"decimal_places": 2,
		"format": "1,234.00 LYD",
	}


@frappe.whitelist(allow_guest=True, methods=["GET"])
def get_context():
	"""One call for brand, currency, features, payment data, policies and nav.

	Safe for guests. Secrets (API keys, webhook secrets, FX internals and item
	costs) are never included.
	"""
	settings = frappe.get_cached_doc("Ratiq Settings")
	pricing = frappe.get_cached_doc("Pricing Settings")
	categories = catalog.get_categories(include_empty=False)

	user = frappe.session.user
	authenticated = bool(user and user != "Guest")
	customer = None
	if authenticated:
		row = frappe.db.get_value(
			"Customer",
			{"email_id": frappe.db.get_value("User", user, "email") or user},
			["name", "customer_name", "email_id", "mobile_no"],
			as_dict=True,
		)
		if row:
			customer = {
				"name": row.name,
				"customer_name": row.customer_name,
				"email": row.email_id,
				"phone": row.mobile_no,
			}

	return {
		"brand": {
			"name": _brand_name(),
			"logo": frappe.conf.get("ratiq_brand_logo") or None,
			"tagline": frappe.conf.get("ratiq_brand_tagline") or None,
		},
		"company": frappe.defaults.get_global_default("company") or None,
		"currency": _currency(),
		"locales": {
			"default": frappe.db.get_single_value("System Settings", "language") or "ar",
			"supported": ["ar", "en"],
			"rtl": ["ar"],
			"direction": {"ar": "rtl", "en": "ltr"},
		},
		"features": {
			"cod": bool(settings.enable_cod),
			"bank_transfer": bool(settings.enable_bank_transfer),
			"guest_checkout": bool(settings.allow_guest_checkout),
			"otp_required_for_cod": bool(settings.require_otp_for_cod),
			"stock_reservation": bool(settings.enable_stock_reservation),
			"order_expiry": bool(settings.enable_order_expiry),
			"high_value_threshold_lyd": money(settings.high_value_threshold_lyd),
		},
		"payment": {
			"methods": ordering.available_payment_methods(None),
			"cod": {
				"enabled": bool(settings.enable_cod),
				"otp_required": bool(settings.require_otp_for_cod),
			},
			"bank_transfer": {
				"enabled": bool(settings.enable_bank_transfer),
				"beneficiary": settings.bank_transfer_beneficiary_name,
				"bank_name": settings.bank_transfer_bank_name,
				"account_number": settings.bank_transfer_account_number,
				"iban": settings.bank_transfer_iban,
				"swift": settings.bank_transfer_swift,
				"deadline_hours": int(settings.bank_transfer_deadline_hours or 0),
				"configured": bool(
					settings.bank_transfer_beneficiary_name
					and settings.bank_transfer_bank_name
					and (settings.bank_transfer_account_number or settings.bank_transfer_iban)
				),
			},
		},
		"support": {
			"email": settings.support_email,
			"phone": settings.support_phone,
		},
		"policies": {
			"return_window_days": int(settings.return_window_days or 0),
			"warranty_terms": settings.warranty_terms,
			"refused_delivery_policy": settings.refused_delivery_policy,
			"delivery_damage_policy": settings.delivery_damage_policy,
		},
		"navigation": {
			"categories": categories["tree"],
			"flat_categories": categories["items"],
		},
		"pricing": {
			"prices_stale": bool(pricing.prices_stale),
			"last_successful_publish": str(pricing.last_successful_publish)
			if pricing.last_successful_publish
			else None,
			"rule_version": int(pricing.rule_version or 0),
		},
		"otp": {
			"length": int(settings.otp_length or 6),
			"validity_minutes": int(settings.otp_validity_minutes or 10),
		},
		"session": {
			"user": user,
			"authenticated": authenticated,
			"staff": is_staff() if authenticated else False,
			"roles": user_roles() if authenticated else [],
			"customer": customer,
		},
	}
