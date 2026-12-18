"""Unauthenticated health endpoint for the storefront and uptime checks.

The storefront needs a cheap way to know the backend is up and which catalogue
rules are in force. Nothing sensitive is returned: no prices, no customer data.
"""

from __future__ import annotations

import frappe


@frappe.whitelist(allow_guest=True)
def ping():
	"""Return liveness plus the pricing-publication flag."""
	settings = frappe.get_cached_doc("Pricing Settings")
	return {
		"status": "ok",
		"app": "ratiq",
		"site": frappe.local.site,
		"time": frappe.utils.now(),
		"pricing": {
			"publication_enabled": bool(settings.price_publication_enabled),
			"prices_stale": bool(settings.prices_stale),
			"rule_version": settings.rule_version,
			"currency": "LYD",
		},
	}
