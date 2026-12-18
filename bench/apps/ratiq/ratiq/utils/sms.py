"""Outbound SMS hook.

No SMS provider is assumed. Configure ``ratiq_sms_url`` in the site config to a
small webhook that accepts ``{"to": "...", "message": "...", "sender": "..."}``
and returns 2xx. ``ratiq_sms_token`` is sent as a bearer token when present.

If no URL is configured the message is logged and the caller falls back to
returning a development code (only when ``developer_mode`` is enabled).
"""

from __future__ import annotations

import frappe

try:  # requests is a Frappe dependency, but keep the import defensive
	import requests
except Exception:  # noqa: BLE001
	requests = None


def _mask(phone: str) -> str:
	phone = str(phone or "")
	if len(phone) <= 4:
		return "***"
	return phone[:3] + "*" * max(1, len(phone) - 6) + phone[-3:]


def send_sms(phone: str, message: str) -> dict:
	url = frappe.conf.get("ratiq_sms_url")
	if not url:
		frappe.logger("ratiq").info(
			"SMS not configured; message for %s was not sent.", _mask(phone)
		)
		return {"sent": False, "reason": "not_configured"}

	if requests is None:
		return {"sent": False, "reason": "requests_unavailable"}

	headers = {"Content-Type": "application/json"}
	token = frappe.conf.get("ratiq_sms_token")
	if token:
		headers["Authorization"] = f"Bearer {token}"

	try:
		response = requests.post(
			url,
			json={
				"to": phone,
				"message": message,
				"sender": frappe.conf.get("ratiq_sms_sender") or "Ratiq",
			},
			headers=headers,
			timeout=float(frappe.conf.get("ratiq_sms_timeout") or 10),
		)
	except Exception:  # noqa: BLE001
		frappe.log_error(
			title="SMS delivery failed",
			message=f"Phone: {_mask(phone)}\n{frappe.get_traceback()}",
		)
		return {"sent": False, "reason": "network_error"}

	if 200 <= response.status_code < 300:
		return {"sent": True}

	frappe.log_error(
		title="SMS provider rejected message",
		message=f"Phone: {_mask(phone)}\nStatus: {response.status_code}\nBody: {response.text[:500]}",
	)
	return {"sent": False, "reason": "provider_error"}
