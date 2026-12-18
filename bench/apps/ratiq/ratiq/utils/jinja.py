"""Jinja helpers exposed to portal and email templates."""

from __future__ import annotations

from frappe.utils import fmt_money


def format_lyd(value, precision: int = 2) -> str:
	"""Format a number as Libyan dinar, e.g. ``1,250.00 LYD``."""
	return fmt_money(value, precision=precision, currency="LYD")
