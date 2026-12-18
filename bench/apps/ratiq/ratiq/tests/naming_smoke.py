"""Smoke tests for the custom document IDs from ``ID_Code_names.md``.

Run with::

    bench --site shop.localhost execute ratiq.tests.naming_smoke.preview
    bench --site shop.localhost execute ratiq.tests.naming_smoke.run
    bench --site shop.localhost execute ratiq.tests.naming_smoke.run_catalog_item

The helpers create temporary documents, verify their generated names against
the date-based scheme, then remove them again.  They are safe to re-run.
"""

from __future__ import annotations

import re

import frappe

from ratiq.naming.service import NamingRule, build_series

CUSTOMER_NAME = "Ratiq Naming Smoke Customer"
ITEM_NAME = "Ratiq Naming Smoke Item"
CATALOG_ITEM_NAME = "Ratiq Naming Smoke Laptop"
ITEM_GROUP = "Products"


def preview() -> dict:
	"""Show the series that will be used for the main document families."""
	item_doc = frappe._dict(
		doctype="Item",
		item_group="Laptops",
	)
	monitor_doc = frappe._dict(
		doctype="Item",
		item_group="Monitors",
	)
	return {
		"item_laptop": build_series(
			item_doc, NamingRule(prefix="ITM", use_item_group_codes=True)
		),
		"item_monitor": build_series(
			monitor_doc, NamingRule(prefix="ITM", use_item_group_codes=True)
		),
		"sales_invoice": build_series(
			frappe._dict(doctype="Sales Invoice"), NamingRule(prefix="SIV")
		),
		"purchase_invoice": build_series(
			frappe._dict(doctype="Purchase Invoice"), NamingRule(prefix="PIN")
		),
	}


def run() -> dict:
	"""Create a Customer and a generic Item and assert their generated IDs."""
	_cleanup()

	customer = frappe.get_doc(
		{
			"doctype": "Customer",
			"customer_name": CUSTOMER_NAME,
			"customer_group": "Individual",
			"customer_type": "Individual",
		}
	).insert(ignore_permissions=True)

	item = frappe.get_doc(
		{
			"doctype": "Item",
			"item_code": "",
			"item_name": ITEM_NAME,
			"item_group": ITEM_GROUP,
			"stock_uom": "Unit",
		}
	).insert(ignore_permissions=True)

	try:
		assert re.fullmatch(r"CUS-\d{4}-\d{4}", customer.name), customer.name
		assert re.fullmatch(r"PRO-\d{4}-\d{4}", item.name), item.name
		assert item.item_code == item.name, (item.name, item.item_code)

		# The counter must advance within the same day and prefix.
		second = frappe.get_doc(
			{
				"doctype": "Customer",
				"customer_name": CUSTOMER_NAME + " 2",
				"customer_group": "Individual",
				"customer_type": "Individual",
			}
		).insert(ignore_permissions=True)

		assert second.name != customer.name, (customer.name, second.name)
		assert second.name.rsplit("-", 1)[-1] != customer.name.rsplit("-", 1)[-1]

		return {
			"preview": preview(),
			"customer": customer.name,
			"customer_second": second.name,
			"item": item.name,
			"item_code": item.item_code,
		}
	finally:
		_cleanup()


def run_catalog_item() -> dict:
	"""Create a Computers → Laptops item and check the COM-LAP prefix."""
	name = CATALOG_ITEM_NAME
	for existing in frappe.get_all("Item", filters={"item_name": name}, pluck="name"):
		frappe.delete_doc("Item", existing, force=1, ignore_permissions=True)

	item = frappe.get_doc(
		{
			"doctype": "Item",
			"item_code": "",
			"item_name": name,
			"item_group": "Laptops",
			"stock_uom": "Unit",
		}
	)
	# The full catalogue facets are exercised by the item catalog tests; this
	# helper only checks the ID format.
	item.flags.ignore_validate = True
	item.insert(ignore_permissions=True)

	try:
		assert re.fullmatch(r"COM-LAP-\d{4}-\d{4}", item.name), item.name
		return {"laptop_item": item.name, "item_code": item.item_code}
	finally:
		frappe.delete_doc("Item", item.name, force=1, ignore_permissions=True)


def _cleanup() -> None:
	frappe.flags.ignore_permissions = True
	for customer in frappe.get_all(
		"Customer", filters={"customer_name": ("like", CUSTOMER_NAME + "%")}, pluck="name"
	):
		frappe.delete_doc("Customer", customer, force=1, ignore_permissions=True)
	for item in frappe.get_all("Item", filters={"item_name": ITEM_NAME}, pluck="name"):
		frappe.delete_doc("Item", item, force=1, ignore_permissions=True)


def run_extra_doctype() -> dict:
	"""Verify the wildcard hook also covers Ratiq's hash-named DocTypes."""
	email = "naming-smoke@ratiq.local"
	for existing in frappe.get_all("Newsletter Subscriber", filters={"email": email}, pluck="name"):
		frappe.delete_doc("Newsletter Subscriber", existing, force=1, ignore_permissions=True)

	subscriber = frappe.get_doc(
		{"doctype": "Newsletter Subscriber", "email": email, "status": "Subscribed"}
	).insert(ignore_permissions=True)
	try:
		assert re.fullmatch(r"NLS-\d{4}-\d{4}", subscriber.name), subscriber.name
		return {"newsletter_subscriber": subscriber.name}
	finally:
		frappe.delete_doc(
			"Newsletter Subscriber", subscriber.name, force=1, ignore_permissions=True
		)


def run_quotation() -> dict:
	"""Create a Quotation to verify the hook on a naming-series transaction."""
	customer = frappe.get_all("Customer", limit=1, pluck="name")
	item = frappe.get_all("Item", limit=1, pluck="name")
	if not customer or not item:
		return {"skipped": "no customer or item"}

	quotation = frappe.get_doc(
		{
			"doctype": "Quotation",
			"quotation_to": "Customer",
			"party_name": customer[0],
			"company": frappe.defaults.get_defaults().get("company")
			or frappe.get_all("Company", limit=1, pluck="name")[0],
			"items": [{"item_code": item[0], "qty": 1, "rate": 100}],
		}
	).insert(ignore_permissions=True)
	try:
		assert re.fullmatch(r"QTN-\d{4}-\d{4}", quotation.name), quotation.name
		return {"quotation": quotation.name}
	finally:
		frappe.delete_doc("Quotation", quotation.name, force=1, ignore_permissions=True)


def audit_coverage() -> dict:
	"""Report naming-series DocTypes that still fall back to a derived prefix."""
	from ratiq.naming.registry import DEFAULT_PREFIXES, derive_prefix

	rows = frappe.get_all(
		"DocType",
		filters={"istable": 0, "issingle": 0, "autoname": "naming_series:"},
		fields=["name"],
		order_by="name asc",
	)
	missing = [r.name for r in rows if r.name not in DEFAULT_PREFIXES]
	return {
		"total": len(rows),
		"explicit": len(rows) - len(missing),
		"derived": {name: derive_prefix(name) for name in missing},
	}


def run_configured_rule() -> dict:
	"""Enable a non-default DocType from Ratiq Settings and verify its ID."""
	from ratiq.naming.service import clear_rule_cache, get_rule

	doctype = "Currency Exchange"
	if get_rule(doctype) is not None:
		return {"skipped": "already covered by a default rule"}

	settings = frappe.get_single("Ratiq Settings")
	settings.append(
		"naming_rules",
		{
			"document_type": doctype,
			"prefix": "CEX",
			"sequence_digits": 2,
			"use_item_group_codes": 0,
			"enabled": 1,
		},
	)
	settings.flags.ignore_permissions = True
	settings.save(ignore_permissions=True)
	clear_rule_cache()

	doc = None
	try:
		assert get_rule(doctype) is not None
		doc = frappe.get_doc(
			{
				"doctype": doctype,
				"date": "2020-01-01",
				"from_currency": "USD",
				"to_currency": "LYD",
				"exchange_rate": 5.5,
				"for_buying": 1,
			}
		).insert(ignore_permissions=True)
		assert re.fullmatch(r"CEX-\d{4}-\d{4}", doc.name), doc.name
		return {"configured_name": doc.name, "rule": str(get_rule(doctype))}
	finally:
		if doc:
			frappe.delete_doc(doctype, doc.name, force=1, ignore_permissions=True)
		# Remove the temporary rule row again.
		settings = frappe.get_single("Ratiq Settings")
		settings.set(
			"naming_rules",
			[row for row in settings.naming_rules if row.document_type != doctype],
		)
		settings.flags.ignore_permissions = True
		settings.save(ignore_permissions=True)
		clear_rule_cache()
