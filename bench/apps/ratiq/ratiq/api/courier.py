"""Courier webhook receiver.

The courier provider posts signed JSON here. Signature verification and event
deduplication live in :mod:`ratiq.courier.service`; this module only
unpacks the HTTP request.
"""

from __future__ import annotations

import frappe

from ratiq.courier import service as courier_service


@frappe.whitelist(allow_guest=True, methods=["POST"])
def webhook():
	raw_body = frappe.request.get_data(cache=True)
	payload = frappe.parse_json(raw_body) if raw_body else {}
	if not isinstance(payload, dict):
		frappe.throw("Webhook payload must be a JSON object", frappe.ValidationError)

	headers = {key: value for key, value in frappe.request.headers.items()}
	signature = (
		headers.get("X-Courier-Signature")
		or headers.get("X-Signature")
		or headers.get("X-Webhook-Signature")
	)
	provider = (
		frappe.form_dict.get("provider")
		or payload.get("provider")
		or frappe.db.get_single_value("Ratiq Settings", "courier_provider")
		or "Manual"
	)

	return courier_service.handle_webhook(
		provider=provider,
		raw_body=raw_body,
		payload=payload,
		signature=signature,
		headers=headers,
	)
