"""Newsletter subscription (footer form)."""

from __future__ import annotations

import frappe
from frappe import _
from frappe.utils import now_datetime, validate_email_address

from ratiq.api.common import check_rate_limit, client_ip, fail


def _request_meta() -> tuple[str | None, str | None]:
	if hasattr(frappe.local, "request") and frappe.local.request:
		return client_ip(), (frappe.local.request.headers.get("User-Agent") or "")[:500]
	return None, None


@frappe.whitelist(allow_guest=True, methods=["POST"])
def subscribe(email, full_name=None, language="ar", source="footer"):
	"""Subscribe an e-mail address. Idempotent for already-subscribed addresses."""
	check_rate_limit("newsletter", 10, 60)
	email = (email or "").strip().lower()
	validate_email_address(email, throw=True)
	if language not in ("ar", "en"):
		language = "ar"

	ip, user_agent = _request_meta()
	existing = frappe.db.get_value(
		"Newsletter Subscriber", {"email": email}, ["name", "status"], as_dict=True
	)
	if existing:
		if existing.status == "Unsubscribed":
			doc = frappe.get_doc("Newsletter Subscriber", existing.name)
			doc.status = "Subscribed"
			doc.subscribed_at = now_datetime()
			doc.source = source
			doc.save(ignore_permissions=True)
			return {"subscribed": True, "already_subscribed": False}
		return {"subscribed": True, "already_subscribed": True}

	doc = frappe.get_doc(
		{
			"doctype": "Newsletter Subscriber",
			"email": email,
			"full_name": (full_name or "").strip() or None,
			"language": language,
			"status": "Subscribed",
			"source": (source or "footer")[:140],
			"subscribed_at": now_datetime(),
			"ip_address": ip,
			"user_agent": user_agent,
		}
	)
	doc.insert(ignore_permissions=True)
	return {"subscribed": True, "already_subscribed": False}


@frappe.whitelist(allow_guest=True, methods=["POST"])
def unsubscribe(email):
	"""Unsubscribe an e-mail address (safe to call repeatedly)."""
	check_rate_limit("newsletter", 10, 60)
	email = (email or "").strip().lower()
	if not email:
		fail("invalid_argument", _("Email is required."))
	name = frappe.db.get_value("Newsletter Subscriber", {"email": email}, "name")
	if not name:
		return {"unsubscribed": True, "found": False}
	doc = frappe.get_doc("Newsletter Subscriber", name)
	doc.status = "Unsubscribed"
	doc.unsubscribed_at = now_datetime()
	doc.save(ignore_permissions=True)
	return {"unsubscribed": True, "found": True}
