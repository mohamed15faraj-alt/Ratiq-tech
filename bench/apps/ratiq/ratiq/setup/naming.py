"""Install the master data used by the custom document IDs.

The document schema (the ``Ratiq Naming Rule`` child table and the settings
toggle) is part of the app's DocType JSON.  This module only adds the extra
field on ERPNext's ``Item Group`` and can be re-run safely after every migrate.
"""

from __future__ import annotations

import frappe
from frappe.custom.doctype.custom_field.custom_field import create_custom_fields

NAMING_CUSTOM_FIELDS = {
	"Item Group": [
		{
			"fieldname": "custom_short_code",
			"fieldtype": "Data",
			"label": "Short Code",
			"insert_after": "item_group_name",
			"length": 8,
			"in_standard_filter": 1,
			"description": (
				"2-8 letter code used in Item IDs, for example COM for Computers "
				"or LAP for Laptops.  Derived from the name when left blank."
			),
		}
	]
}


def install_naming() -> None:
	"""Create/refresh the naming support fields.  Idempotent."""
	create_custom_fields(NAMING_CUSTOM_FIELDS, ignore_validate=True)
	frappe.clear_cache(doctype="Item Group")
