"""Item validation for the Ratiq pricing model.

Costs are entered as three per-unit values on the Item master:

* ``usd_unit_cost``              supplier cost in USD
* ``allocated_local_cost_lyd``   freight, customs, handling in LYD
* ``allocated_variable_opex_lyd`` per-unit variable opex used by the price floor

All three must be non-negative; the pricing engine rejects negative values, but
catching them at Item save gives the merchandiser a desk-level error instead of
a silent recalculation failure.
"""

from __future__ import annotations

import frappe
from frappe import _
from frappe.utils import flt

from ratiq.overrides.item_catalog import validate_catalog_item

COST_FIELDS = (
	"usd_unit_cost",
	"allocated_local_cost_lyd",
	"allocated_variable_opex_lyd",
)


def validate_item(doc, method=None):
	for field in COST_FIELDS:
		if flt(doc.get(field)) < 0:
			frappe.throw(
				_("{0} cannot be negative").format(_(doc.meta.get_label(field)))
			)

	if doc.get("price_override_active") and flt(doc.get("price_override_value")) <= 0:
		frappe.throw(_("An active price override must be greater than zero"))

	# Keep the list-price field usable even when prices are not published yet.
	if not doc.get("standard_rate") and doc.get("price_override_value"):
		doc.standard_rate = flt(doc.get("price_override_value"))

	# Catalog facet rules (ERPNEXT_ITEM_CATALOG.md §7).
	validate_catalog_item(doc, method)
