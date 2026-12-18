"""Default prefixes and helpers for the Ratiq document IDs.

Format
------
``<PREFIX>-<YYMM>-<DD><NN>`` for ordinary documents, for example::

    SIV-2612-0601     first Sales Invoice created on 6 December 2026
    PIN-2612-0602     second Purchase Invoice created the same day

Items add the parent Item Group and the first selected Sub Item Group::

    COM-LAP-2612-0601 first laptop created on 6 December 2026

* ``PREFIX`` – 2-6 letter document code (``SIV``, ``PIN``, ``CUS`` …)
* ``YYMM``   – two-digit year followed by the two-digit month
* ``DD``     – two-digit day of the month
* ``NN``     – per-day counter, starting at ``01``

The counter lives in Frappe's ``tabSeries`` table (the same mechanism used by
standard naming series), so it is transactional and safe under concurrent
inserts.  A new ``YYMM``/``DD`` combination automatically starts at ``01``.

Every DocType that uses ``naming_series:`` gets a default prefix from
:data:`DEFAULT_PREFIXES`; unknown ``naming_series`` DocTypes get a generated
prefix from :func:`derive_prefix`.  DocTypes with a user-entered identity
(``field:…`` autoname such as ``Item Group`` or ``Brand``) are deliberately
left untouched.  ``Item`` is special-cased because its ID contains the
catalogue codes.

Additional DocTypes can be enabled individually from
*Ratiq Settings → Document Naming → Naming Rules*.
"""

from __future__ import annotations

import re

# Item is handled separately: its ID is built from Item Group codes.
ITEM_DOCTYPE = "Item"

# DocTypes that must never be renamed by the wildcard hook.  They either use
# the document name as a technical key or are maintained by Frappe itself.
EXCLUDED_DOCTYPES = frozenset(
	{
		"DocType",
		"DocField",
		"DocPerm",
		"Custom Field",
		"Property Setter",
		"Patch Log",
		"Version",
		"Activity Log",
		"Error Log",
		"Scheduled Job Log",
		"User",
		"Role",
		"Module Def",
		"Translation",
		"Language",
		"Session",
		"File",
		"Email Queue",
		"Communication",
		"Notification Log",
		"ToDo",
		"Auto Repeat",
	}
)

# Prefixes for every standard ERPNext DocType that uses ``naming_series:``
# at the time of writing.  Keeping them explicit (instead of deriving all of
# them) gives the readable SIV / PIN / SOR style IDs requested in
# ``ID_Code_names.md``.
DEFAULT_PREFIXES: dict[str, str] = {
	"Asset": "AST",
	"Asset Capitalization": "ACP",
	"Asset Depreciation Schedule": "ADS",
	"Asset Maintenance Log": "AML",
	"Asset Repair": "ARP",
	"Asset Shift Allocation": "ASA",
	"Bank Transaction": "BTX",
	"Blanket Order": "BLO",
	"Budget": "BGT",
	"Campaign": "CMP",
	"Cashier Closing": "CCL",
	"Closing Stock Balance": "CSB",
	"Courier Settlement": "CST",
	"Customer": "CUS",
	"Delivery Note": "DLN",
	"Delivery Trip": "DTR",
	"Downtime Entry": "DTE",
	"Driver": "DRV",
	"Dunning": "DUN",
	"Employee": "EMP",
	"FX Rate Snapshot": "FXR",
	"Installation Note": "INN",
	"Issue": "ISS",
	"Job Card": "JBC",
	"Journal Entry": "JEV",
	"Landed Cost Voucher": "LCV",
	"Lead": "LED",
	"Maintenance Schedule": "MTS",
	"Maintenance Visit": "MTV",
	"Material Request": "MTR",
	"Opportunity": "OPP",
	"Payment Entry": "PAY",
	"Payment Order": "PMO",
	"Payment Request": "PRQ",
	"Pick List": "PKL",
	"POS Invoice": "PSI",
	"Price Override Log": "POL",
	"Price Snapshot": "PSN",
	"Pricing Rule": "PRR",
	"Production Plan": "PPL",
	"Project": "PRJ",
	"Project Update": "PUP",
	"Purchase Invoice": "PIN",
	"Purchase Order": "POR",
	"Purchase Receipt": "PRC",
	"Quality Inspection": "QIN",
	"Quotation": "QTN",
	"Request for Quotation": "RFQ",
	"Sales Invoice": "SIV",
	"Sales Order": "SOR",
	"Shareholder": "SHH",
	"Stock Entry": "STE",
	"Stock Reconciliation": "SRC",
	"Subcontracting Order": "SCO",
	"Subcontracting Receipt": "SCR",
	"Supplier": "SUP",
	"Supplier Quotation": "SUQ",
	"Supplier Scorecard Period": "SSP",
	"Timesheet": "TMS",
	"Warranty Claim": "WCL",
	"Work Order": "WOR",
}

# Additional Ratiq DocTypes that do not use ``naming_series:`` but are safe to
# rename (they have no ``field:`` identity column).  They are opt-in by being
# listed here; admins can also add more from Ratiq Settings.
EXTRA_PREFIXES: dict[str, str] = {
	"Courier Webhook Event": "CWE",
	"Integration Outbox": "IOB",
	"Newsletter Subscriber": "NLS",
}

# Prefix used when an Item has no usable Item Group code.
ITEM_FALLBACK_PREFIX = "ITM"

# Item Groups that should not contribute a segment to an Item ID.
IGNORED_ITEM_GROUPS = frozenset({"All Item Groups"})


def derive_prefix(doctype: str) -> str:
	"""Return a deterministic 3-6 character prefix for an unknown DocType.

	The prefix only has to be unique *within* a DocType (the rest of the ID
	contains the date), so collisions between different DocTypes are harmless.
	"""
	words = re.findall(r"[A-Za-z0-9]+", doctype or "")
	if not words:
		return "DOC"

	initials = "".join(word[0] for word in words).upper()
	if len(initials) >= 3:
		return initials[:3]

	# Pad short acronyms with the remaining letters of the first word, e.g.
	# "Budget" -> "BUD", "POS Invoice" -> "POS".
	first = words[0].upper()
	return (initials + first[len(initials) :]).ljust(3, "X")[:3]


def normalize_code(value: str | None, *, fallback: str = "") -> str:
	"""Normalise an Item Group short code to ``A-Z0-9``."""
	cleaned = re.sub(r"[^A-Za-z0-9]", "", value or "").upper()
	return cleaned[:8] or fallback


def derive_item_group_code(name: str | None) -> str:
	"""Fallback code for an Item Group without an explicit short code."""
	normalised = normalize_code(name)
	if not normalised:
		return ""
	return normalised[:3].ljust(3, "X")
