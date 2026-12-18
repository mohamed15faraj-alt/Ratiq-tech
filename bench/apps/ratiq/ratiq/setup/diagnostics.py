"""Diagnostics for the initial install (safe to run any time)."""

from __future__ import annotations

import frappe


def inspect():
	print("site:", frappe.local.site)
	print("installed:", frappe.get_installed_apps())
	print("app_modules:", dict(frappe.local.app_modules))
	print("module_app:", dict(frappe.local.module_app))
	print("modules:", frappe.get_all("Module Def", filters={"app_name": "ratiq"}, fields=["name", "app_name"]))
	rows = frappe.get_all(
		"DocType",
		filters={"module": "Ratiq"},
		fields=["name", "module", "custom", "issingle", "istable"],
		order_by="name",
	)
	print("ratiq doctypes:", len(rows))
	for row in rows:
		print(" -", row)
	print("price settings exists:", frappe.db.exists("DocType", "Pricing Settings"))
	orphan = frappe.get_all(
		"DocType",
		filters={"name": ("like", "%Settings%"), "module": ("is", "not set")},
		fields=["name", "module"],
		limit=10,
	)
	print("doctypes with no module:", orphan)
	return {"installed": frappe.get_installed_apps(), "doctypes": len(rows)}
