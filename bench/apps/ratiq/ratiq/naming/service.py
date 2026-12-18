"""Generate and apply the custom Ratiq document IDs.

Wiring
------
``hooks.py`` registers :func:`apply_custom_naming` on the wildcard
``autoname`` document event::

    doc_events = {
        "*": {"autoname": "ratiq.naming.service.apply_custom_naming"},
    }

Frappe calls ``doc.run_method("autoname")`` while it is assigning a new name.
The hook therefore runs for every insert but only changes the name when the
DocType is covered by a naming rule, so system DocTypes keep their native
naming untouched.
"""

from __future__ import annotations

from dataclasses import dataclass

import frappe
from frappe.model.naming import make_autoname
from frappe.utils import cint, now_datetime

from ratiq.naming.registry import (
	DEFAULT_PREFIXES,
	EXCLUDED_DOCTYPES,
	EXTRA_PREFIXES,
	IGNORED_ITEM_GROUPS,
	ITEM_DOCTYPE,
	ITEM_FALLBACK_PREFIX,
	derive_item_group_code,
	derive_prefix,
	normalize_code,
)

NAMING_RULE_DOCTYPE = "Ratiq Naming Rule"
SETTINGS_DOCTYPE = "Ratiq Settings"

# The format requested in ID_Code_names.md: YYMM then DD + a two-digit counter.
DEFAULT_SEQUENCE_DIGITS = 2
MAX_SEQUENCE_DIGITS = 8


@dataclass(frozen=True)
class NamingRule:
	"""Resolved naming rule for one document type."""

	prefix: str
	sequence_digits: int = DEFAULT_SEQUENCE_DIGITS
	use_item_group_codes: bool = False


# ---------------------------------------------------------------------------
# Hook entry point
# ---------------------------------------------------------------------------
def apply_custom_naming(doc, method: str | None = None) -> None:
	"""Assign the custom ID to ``doc`` when a rule applies.

	This runs from the ``autoname`` document event.  Returning without setting
	``doc.name`` leaves Frappe's native naming in charge.
	"""
	if _should_skip(doc):
		return

	rule = get_rule(doc.doctype)
	if not rule:
		return

	name = generate_name(doc, rule)
	doc.name = name
	_sync_identity_field(doc, name)


def generate_name(doc, rule: NamingRule, at=None) -> str:
	"""Return the next unique name for ``doc`` and advance its daily counter."""
	series = build_series(doc, rule, at=at)
	return make_autoname(series, doc=doc)


def build_series(doc, rule: NamingRule, at=None) -> str:
	"""Build the Frappe naming series used for ``doc``.

	The date is resolved here (instead of using ``.YY..MM..DD.`` placeholders)
	so the same helpers can be used to preview a name for a past date in tests
	and migrations.  ``.##`` is the counter; ``make_autoname`` keeps it in
	``tabSeries`` keyed by the complete prefix, which resets automatically
	when the day changes.
	"""
	at = at or now_datetime()
	segments: list[str] = []

	group_segments = item_group_codes(doc) if rule.use_item_group_codes else []
	if group_segments:
		# Item IDs are COM-LAP-2612-0601: the group codes replace the generic
		# ITM prefix.
		segments.extend(group_segments)
	elif rule.prefix:
		segments.append(normalize_code(rule.prefix, fallback=rule.prefix))

	# YYMM is a single segment, e.g. 2612 for December 2026.
	segments.append(at.strftime("%y%m"))

	prefix = "-".join(segment for segment in segments if segment)
	digits = _sequence_digits(rule)
	return f"{prefix}-{at.strftime('%d')}.{'#' * digits}"


def _sequence_digits(rule: NamingRule) -> int:
	return max(1, min(MAX_SEQUENCE_DIGITS, cint(rule.sequence_digits) or DEFAULT_SEQUENCE_DIGITS))


# ---------------------------------------------------------------------------
# Rule resolution
# ---------------------------------------------------------------------------
def get_rule(doctype: str) -> NamingRule | None:
	"""Return the rule for ``doctype``, or ``None`` to keep native naming."""
	if doctype in EXCLUDED_DOCTYPES:
		return None

	meta = frappe.get_meta(doctype)
	# Child tables, single DocTypes and virtual DocTypes are not independent
	# business documents and must keep their internal names.
	if meta.istable or meta.issingle or getattr(meta, "is_virtual", 0):
		return None

	# Autoincrement rows (e.g. some log DocTypes) depend on the database
	# sequence.  Leave them alone.
	if (meta.autoname or "").lower() == "autoincrement":
		return None

	configured = _configured_rules().get(doctype)
	if configured:
		return configured

	if doctype == ITEM_DOCTYPE:
		return NamingRule(
			prefix=ITEM_FALLBACK_PREFIX,
			use_item_group_codes=True,
		)

	# A small allow-list for Ratiq DocTypes that use hash names.
	if doctype in EXTRA_PREFIXES:
		return NamingRule(prefix=EXTRA_PREFIXES[doctype])

	# Every standard transaction DocType that uses a naming series gets the
	# date-based ID.  This intentionally excludes ``field:...`` DocTypes
	# (Brand, Item Group, Currency, …) because their name *is* their label.
	if (meta.autoname or "") == "naming_series:":
		prefix = DEFAULT_PREFIXES.get(doctype) or derive_prefix(doctype)
		return NamingRule(prefix=prefix)

	return None


def _configured_rules() -> dict[str, NamingRule]:
	"""Read the optional per-DocType overrides from Ratiq Settings once."""
	cached = getattr(frappe.local, "_ratiq_naming_rules", None)
	if cached is not None:
		return cached

	rules: dict[str, NamingRule] = {}
	try:
		if frappe.db.exists("DocType", NAMING_RULE_DOCTYPE) and frappe.db.exists(
			"DocType", SETTINGS_DOCTYPE
		):
			rows = frappe.get_all(
				NAMING_RULE_DOCTYPE,
				filters={"parenttype": SETTINGS_DOCTYPE, "parentfield": "naming_rules", "enabled": 1},
				fields=["document_type", "prefix", "sequence_digits", "use_item_group_codes"],
			)
			for row in rows:
				if not row.document_type or not (row.prefix or "").strip():
					continue
				rules[row.document_type] = NamingRule(
					prefix=row.prefix.strip(),
					sequence_digits=cint(row.sequence_digits) or DEFAULT_SEQUENCE_DIGITS,
					use_item_group_codes=bool(cint(row.use_item_group_codes)),
				)
	except Exception:
		# Naming must never make ordinary inserts fail because the optional
		# configuration table has not been migrated yet.
		frappe.log_error(
			title="Ratiq naming: could not read naming rules",
			message=frappe.get_traceback(),
		)
		rules = {}

	frappe.local._ratiq_naming_rules = rules
	return rules


def clear_rule_cache() -> None:
	"""Drop the per-request rule cache (used after settings are saved)."""
	frappe.local._ratiq_naming_rules = None
	frappe.local._ratiq_naming_enabled = None


# ---------------------------------------------------------------------------
# Item Group codes
# ---------------------------------------------------------------------------
def item_group_codes(doc) -> list[str]:
	"""Return the Item Group segments for an Item ID.

	``Computers`` + ``Laptops`` becomes ``["COM", "LAP"]``.  For a top-level
	leaf group such as ``Monitors`` the single code is used.  A leaf selected
	directly under a coded parent also expands to both codes.
	"""
	group = (doc.get("item_group") or "").strip()
	if not group or group in IGNORED_ITEM_GROUPS:
		return []

	sub_group = _first_sub_group(doc)
	group_code = get_item_group_code(group)

	if sub_group:
		sub_code = get_item_group_code(sub_group)
		return [code for code in (group_code, sub_code) if code]

	parent = frappe.db.get_value("Item Group", group, "parent_item_group")
	if parent and parent not in IGNORED_ITEM_GROUPS:
		parent_code = get_item_group_code(parent)
		if parent_code:
			return [code for code in (parent_code, group_code) if code]

	return [group_code] if group_code else []


def set_item_group_code(doc, method: str | None = None) -> None:
	"""Keep the Item Group Short Code populated and normalised."""
	if not frappe.get_meta("Item Group").has_field("custom_short_code"):
		return
	code = normalize_code(doc.get("custom_short_code"))
	if not code:
		code = derive_item_group_code(doc.get("item_group_name"))
	doc.custom_short_code = code


def get_item_group_code(name: str | None) -> str:
	"""Return the stored short code, falling back to a derived 3-letter code."""
	if not name:
		return ""

	cache = getattr(frappe.local, "_ratiq_item_group_codes", None)
	if cache is None:
		cache = {}
		frappe.local._ratiq_item_group_codes = cache
	if name in cache:
		return cache[name]

	code = ""
	try:
		if frappe.get_meta("Item Group").has_field("custom_short_code"):
			code = frappe.db.get_value("Item Group", name, "custom_short_code") or ""
	except Exception:
		code = ""

	code = normalize_code(code) or derive_item_group_code(name)
	cache[name] = code
	return code


def _first_sub_group(doc) -> str:
	for row in doc.get("custom_sub_item_groups") or []:
		group = (row.get("item_group") or "").strip()
		if group:
			return group
	return ""


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def custom_naming_enabled() -> bool:
	"""True unless the feature was explicitly switched off in Ratiq Settings."""
	cached = getattr(frappe.local, "_ratiq_naming_enabled", None)
	if cached is not None:
		return cached

	try:
		if not frappe.db.exists("DocType", SETTINGS_DOCTYPE):
			enabled = True
		else:
			# ``get_single_value`` casts an unset Check to 0, so read the raw
			# table value to distinguish "never saved" from an explicit untick.
			value = frappe.db.get_value(
				"Singles",
				{"doctype": SETTINGS_DOCTYPE, "field": "enable_custom_naming"},
				"value",
			)
			enabled = True if value is None else bool(cint(value))
	except Exception:
		enabled = True

	frappe.local._ratiq_naming_enabled = enabled
	return enabled


def _should_skip(doc) -> bool:
	if not custom_naming_enabled():
		return True

	# Installation, patches, migrations and data imports must keep the names
	# supplied by the installer / import file.  The rule applies to normal user
	# inserts.
	for flag in ("in_install", "in_patch", "in_migrate", "in_import"):
		if getattr(frappe.flags, flag, False):
			return True

	if getattr(doc.flags, "ignore_ratiq_naming", False):
		return True

	# Amended documents get the ``-1`` suffix from Frappe; do not rename them.
	if getattr(doc, "amended_from", None):
		return True

	return False


def _sync_identity_field(doc, name: str) -> None:
	"""Keep a ``field:...`` identity column in step with the new name."""
	if doc.doctype == ITEM_DOCTYPE:
		# Item.autoname() copies item_code to name.  We replace the name, so
		# item_code must follow or the Item would have two different IDs.
		doc.item_code = name
		return

	autoname = (doc.meta.autoname or "").lower()
	if not autoname.startswith("field:"):
		return

	fieldname = doc.meta.autoname[6:]
	if not (doc.get(fieldname) or "").strip():
		doc.set(fieldname, name)
