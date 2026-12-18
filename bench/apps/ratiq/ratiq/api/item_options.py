"""Desk helper: add a new option to an Item select field.

Requirement 8/14: every select field on the Item form needs a create option.
The Item form uses ``Autocomplete`` controls for free-text search; this
endpoint persists the new value into the field definition so subsequent items
see it in the list.
"""

from __future__ import annotations

import frappe
from frappe import _

SELECT_FIELDTYPES = ("Select", "Autocomplete")


def _options_list(value: str | None) -> list[str]:
	return [option.strip() for option in (value or "").splitlines() if option.strip()]


@frappe.whitelist()
def add_item_field_option(fieldname: str, option: str) -> dict:
	if not frappe.has_permission("Item", "write"):
		frappe.throw(_("You are not allowed to edit items."), frappe.PermissionError)

	option = (option or "").strip()
	if not option:
		frappe.throw(_("Enter a value for the new option."))
	if "\n" in option or "\r" in option:
		frappe.throw(_("An option cannot contain line breaks."))

	df = frappe.get_meta("Item").get_field(fieldname)
	if not df or df.fieldtype not in SELECT_FIELDTYPES:
		frappe.throw(_("Field {0} is not a select field.").format(fieldname))

	custom_field = frappe.db.get_value(
		"Custom Field",
		{"dt": "Item", "fieldname": fieldname},
		["name", "options"],
		as_dict=True,
	)

	if custom_field:
		options = _options_list(custom_field.options)
		if option not in options:
			options.append(option)
			frappe.db.set_value(
				"Custom Field",
				custom_field.name,
				"options",
				"\n".join(options),
				update_modified=False,
			)
	else:
		existing = frappe.db.get_value(
			"Property Setter",
			{"doc_type": "Item", "field_name": fieldname, "property": "options"},
			"name",
		)
		current = (
			frappe.db.get_value("Property Setter", existing, "value")
			if existing
			else df.options
		)
		options = _options_list(current)
		if option not in options:
			options.append(option)
			from frappe.custom.doctype.property_setter.property_setter import (
				make_property_setter,
			)

			if existing:
				frappe.db.set_value(
					"Property Setter",
					existing,
					"value",
					"\n".join(options),
					update_modified=False,
				)
			else:
				make_property_setter("Item", fieldname, "options", "\n".join(options), "Text")

	frappe.clear_cache(doctype="Item")
	frappe.db.commit()
	return {"fieldname": fieldname, "options": options}
