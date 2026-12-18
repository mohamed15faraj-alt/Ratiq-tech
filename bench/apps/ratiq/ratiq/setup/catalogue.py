"""Seed the real Ratiq catalogue taxonomy (Item Groups + Brands).

The taxonomy mirrors the TypeScript registry shared by the storefront and the
middleware (``ERPNEXT_ITEM_GROUPS`` / ``ERPNEXT_BRANDS``).  ``catalogue_taxonomy.json``
next to this module is generated from that registry, so the ERPNext master data,
the storefront navigation and the BFF all agree.

Run on an existing site::

    bench --site shop.localhost execute ratiq.setup.catalogue.sync_taxonomy

To wipe the test catalogue and start from a clean taxonomy::

    bench --site shop.localhost execute ratiq.setup.catalogue.rebuild_catalogue \
        --kwargs '{"confirm": True}'

``reset_catalogue(confirm=True)`` deletes the items and their transactions,
then ``sync_taxonomy`` recreates the canonical tree.
"""

from __future__ import annotations

import json
from pathlib import Path

import frappe

TAXONOMY_FILE = Path(__file__).with_name("catalogue_taxonomy.json")
DEFAULT_PARENT = "All Item Groups"

# Standard ERPNext Item Groups that must never be removed by the taxonomy sync.
DEFAULT_GROUPS = frozenset(
	{
		"All Item Groups",
		"Products",
		"Raw Material",
		"Services",
		"Sub Assemblies",
		"Consumable",
	}
)

# Transactional documents that can reference an Item.  A full catalogue reset
# cancels and deletes these before deleting the Item master itself.
TRANSACTION_DOCTYPES = (
	"Quotation",
	"Sales Order",
	"Delivery Note",
	"Sales Invoice",
	"Purchase Order",
	"Purchase Receipt",
	"Purchase Invoice",
	"Stock Entry",
	"Stock Reconciliation",
	"Material Request",
)


def load_taxonomy() -> dict:
	return json.loads(TAXONOMY_FILE.read_text(encoding="utf-8"))


def sync_taxonomy() -> dict:
	"""Create/refresh every Item Group and Brand; safe to run repeatedly."""
	frappe.flags.ignore_permissions = True
	taxonomy = load_taxonomy()

	groups = taxonomy.get("itemGroups", [])
	brands = taxonomy.get("brands", [])

	created_groups, updated_groups = _sync_groups(groups)
	created_brands = _sync_brands(brands)
	# Items keep the leaf Item Group the user picks (default ERPNext
	# behaviour).  The old leaf -> parent + Sub Item Group migration is no
	# longer applied, so a later migrate cannot move new items.
	migrated_items: list[str] = []
	valid_names = {group["erpGroupName"] for group in groups}
	retired_groups = _retire_unknown_groups(valid_names)

	frappe.db.commit()
	frappe.clear_cache()
	return {
		"item_groups": len(groups),
		"brands": len(brands),
		"groups_created": created_groups,
		"groups_updated": updated_groups,
		"groups_retired": retired_groups,
		"items_migrated": migrated_items,
		"brands_created": created_brands,
	}


def _sync_groups(groups: list[dict]) -> tuple[list[str], list[str]]:
	# Parents must exist before children.  Sort by tree depth so the seed also
	# works when the taxonomy grows to three levels.
	by_name = {group["erpGroupName"]: group for group in groups}

	def depth(group: dict) -> int:
		level = 0
		parent = group.get("parentGroup")
		seen: set[str] = set()
		while parent and parent not in seen and parent in by_name:
			seen.add(parent)
			level += 1
			parent = by_name[parent].get("parentGroup")
		return level

	created: list[str] = []
	updated: list[str] = []

	for group in sorted(groups, key=depth):
		name = group["erpGroupName"]
		parent = group.get("parentGroup") or DEFAULT_PARENT
		is_group = 1 if group.get("isGroup") else 0

		if frappe.db.exists("Item Group", name):
			doc = frappe.get_doc("Item Group", name)
			if doc.parent_item_group != parent or int(doc.is_group or 0) != is_group:
				updated.append(name)
		else:
			doc = frappe.new_doc("Item Group")
			doc.item_group_name = name
			created.append(name)

		# A canonical leaf may still contain legacy marketing children.  Move
		# them to the new parent first so ERPNext's nested-set validation does
		# not reject the group when it is flipped to a leaf.  The stale groups
		# are retired right after this pass (or removed by a full reset).
		if not is_group and frappe.db.exists("Item Group", {"parent_item_group": name}):
			for child in frappe.get_all(
				"Item Group", filters={"parent_item_group": name}, pluck="name"
			):
				if child == name:
					continue
				child_doc = frappe.get_doc("Item Group", child)
				child_doc.parent_item_group = parent
				child_doc.save(ignore_permissions=True)

		doc.parent_item_group = parent
		doc.is_group = is_group
		# Short code used by the date-based Item IDs (COM-LAP-2612-0601).
		if frappe.get_meta("Item Group").has_field("custom_short_code"):
			doc.custom_short_code = group.get("code") or ""
		doc.save(ignore_permissions=True)

		# The taxonomy may deliberately leave a code blank (the setup spec
		# lists five groups without one).  ``Item Group.validate`` derives a
		# fallback code from the name, so clear it after save to keep the
		# taxonomy's explicit blank.  Item ID generation still falls back to a
		# derived code at read time, so this does not change naming.
		if (
			not group.get("code")
			and frappe.get_meta("Item Group").has_field("custom_short_code")
		):
			frappe.db.set_value(
				"Item Group", name, "custom_short_code", "", update_modified=False
			)

	return created, updated


def sync_brands() -> list[str]:
	"""Create the real brand master list only (no Item Group changes)."""
	frappe.flags.ignore_permissions = True
	taxonomy = load_taxonomy()
	created = _sync_brands(taxonomy.get("brands", []))
	frappe.db.commit()
	frappe.clear_cache()
	return created


def _sync_brands(brands: list[dict]) -> list[str]:
	created: list[str] = []
	for brand in brands:
		name = brand["erpBrandName"]
		if frappe.db.exists("Brand", name):
			continue
		frappe.get_doc({"doctype": "Brand", "brand": name}).insert(
			ignore_permissions=True
		)
		created.append(name)
	return created


def _retire_unknown_groups(valid_names: set[str]) -> list[str]:
	"""Delete Item Groups that are not part of the canonical taxonomy.

	Deletion is bottom-up: a parent is only removed after all of its children
	are gone.  Groups that still contain items or children are left untouched
	so a partial migration can never destroy live data.
	"""
	keep = set(valid_names) | DEFAULT_GROUPS
	retired: list[str] = []
	groups = frappe.get_all(
		"Item Group", fields=["name", "parent_item_group"], limit_page_length=0
	)

	changed = True
	while changed:
		changed = False
		for group in list(groups):
			name = group["name"]
			if name in keep:
				continue
			if frappe.db.exists("Item", {"item_group": name}):
				continue
			if frappe.db.exists("Item Group", {"parent_item_group": name}):
				continue
			try:
				frappe.delete_doc(
					"Item Group",
					name,
					force=1,
					ignore_permissions=True,
					delete_permanently=True,
				)
			except Exception:
				frappe.log_error(
					frappe.get_traceback(),
					f"ratiq: could not retire Item Group {name}",
				)
				continue
			retired.append(name)
			groups = [row for row in groups if row["name"] != name]
			changed = True

	return retired


def reset_catalogue(confirm: bool = False) -> dict:
	"""Delete every Item and its stock/transaction connections.

	This is intentionally destructive.  It is meant for a development site that
	needs a fresh start before the new taxonomy is seeded.
	"""
	if not confirm:
		frappe.throw(
			"reset_catalogue is destructive. Pass confirm=True to continue."
		)

	frappe.flags.ignore_permissions = True

	transactions = _delete_transactions()

	# Ledgers and cached stock rows can block Item deletion.
	frappe.db.delete("Stock Ledger Entry", {})
	frappe.db.delete("Payment Ledger Entry", {})
	frappe.db.delete("Bin", {})
	frappe.db.delete("Item Price", {})
	frappe.db.delete("Pricing Rule Item Code", {})
	frappe.db.delete("Item Sub Group", {})
	frappe.db.delete("Serial No", {})
	frappe.db.delete("Batch", {})

	items = frappe.get_all("Item", pluck="name", limit_page_length=0)
	for name in items:
		frappe.delete_doc(
			"Item",
			name,
			force=1,
			ignore_permissions=True,
			delete_permanently=True,
		)

	# Remove every non-default Item Group so sync_taxonomy can rebuild cleanly.
	groups_removed = _retire_unknown_groups(set())

	frappe.db.commit()
	frappe.clear_cache()
	return {
		"transactions": transactions,
		"items": len(items),
		"item_groups_removed": groups_removed,
	}


def rebuild_catalogue(confirm: bool = False) -> dict:
	"""Reset the catalogue, then seed the canonical taxonomy."""
	reset = reset_catalogue(confirm=confirm)
	synced = sync_taxonomy()
	return {"reset": reset, "sync": synced}


def _delete_transactions() -> dict[str, list[str]]:
	"""Cancel and delete transactional documents that reference Items."""
	deleted: dict[str, list[str]] = {}

	for doctype in TRANSACTION_DOCTYPES:
		if not frappe.db.exists("DocType", doctype):
			continue
		names = frappe.get_all(doctype, pluck="name", limit_page_length=0)
		if not names:
			continue

		for name in names:
			doc = frappe.get_doc(doctype, name)
			if doc.docstatus == 1:
				doc.cancel()
			for ledger_doctype in ("Stock Ledger Entry", "GL Entry", "Payment Ledger Entry"):
				if frappe.db.exists("DocType", ledger_doctype):
					frappe.db.delete(
						ledger_doctype,
						{"voucher_type": doctype, "voucher_no": name},
					)
			frappe.delete_doc(
				doctype,
				name,
				force=1,
				ignore_permissions=True,
				delete_permanently=True,
			)
			deleted.setdefault(doctype, []).append(name)

	return deleted

