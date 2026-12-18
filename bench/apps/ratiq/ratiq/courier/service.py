"""Courier orchestration: outbox, idempotency, webhooks, tracking."""

from __future__ import annotations

import hashlib
import hmac
from typing import Any

import frappe
from frappe import _
from frappe.utils import get_datetime, now_datetime

from ratiq.courier.base import (
	CourierAdapter,
	CourierTimeout,
	ProviderRef,
)
from ratiq.courier.manual import ManualCourierAdapter

STATUS_MAP = {
	"booked": "Booked",
	"picked_up": "Picked Up",
	"pickedup": "Picked Up",
	"in_transit": "In Transit",
	"out_for_delivery": "Out for Delivery",
	"delivered": "Delivered",
	"delivery_failed": "Delivery Failed",
	"failed": "Delivery Failed",
	"returned": "Returned",
	"cancelled": "Cancelled",
	"canceled": "Cancelled",
}


def get_commerce_settings():
	return frappe.get_cached_doc("Ratiq Settings")


def get_adapter(settings=None) -> CourierAdapter:
	settings = settings or get_commerce_settings()
	provider = settings.courier_provider or "Manual"
	if provider == "Manual":
		return ManualCourierAdapter()
	raise frappe.ValidationError(
		_("Courier provider {0} is not implemented yet").format(provider)
	)


# ---------------------------------------------------------------------------
# Outbox / shipment creation
# ---------------------------------------------------------------------------
def build_shipment_payload(delivery_note) -> dict[str, Any]:
	sales_order = _linked_sales_order(delivery_note)
	cod_amount = 0.0
	payment_method = None
	if sales_order:
		cod_amount = float(
			frappe.db.get_value("Sales Order", sales_order, "cod_amount_due") or 0
		)
		payment_method = frappe.db.get_value("Sales Order", sales_order, "payment_method")

	return {
		"merchant_order_id": sales_order or delivery_note.name,
		"merchant_reference": delivery_note.name,
		"recipient": _recipient_details(delivery_note),
		"parcel": {
			"reference": delivery_note.name,
			"description": f"Delivery Note {delivery_note.name}",
			"items": [
				{"item_code": row.item_code, "qty": row.qty}
				for row in (delivery_note.items or [])
			],
		},
		"collection": {
			"method": "COD" if payment_method == "COD" else "PREPAID",
			"amount": cod_amount,
			"currency": "LYD",
		},
		"delivery_notes": delivery_note.get("instructions") or "",
	}


def _linked_sales_order(delivery_note) -> str | None:
	for row in delivery_note.items or []:
		if row.get("against_sales_order"):
			return row.against_sales_order
	return None


def _recipient_details(delivery_note) -> dict[str, Any]:
	address = None
	if delivery_note.get("shipping_address_name"):
		address = frappe.get_doc("Address", delivery_note.shipping_address_name)
	elif delivery_note.get("customer_address"):
		address = frappe.get_doc("Address", delivery_note.customer_address)

	if not address:
		return {}

	return {
		"name": delivery_note.get("customer_name") or delivery_note.get("customer"),
		"phone": address.get("phone") or delivery_note.get("contact_mobile"),
		"city": address.get("city"),
		"address": "\n".join(
			filter(None, [address.get("address_line1"), address.get("address_line2")])
		),
		"notes": address.get("instructions"),
		"latitude": address.get("custom_latitude") or None,
		"longitude": address.get("custom_longitude") or None,
	}


def queue_shipment(delivery_note_name: str):
	"""Queue a shipment exactly once per Delivery Note (idempotent)."""
	key = f"courier-shipment:{delivery_note_name}"
	existing = frappe.db.get_value("Integration Outbox", {"idempotency_key": key}, "name")
	if existing:
		return frappe.get_doc("Integration Outbox", existing)

	dn = frappe.get_doc("Delivery Note", delivery_note_name)
	doc = frappe.get_doc(
		{
			"doctype": "Integration Outbox",
			"event_type": "courier.create_shipment",
			"status": "Queued",
			"idempotency_key": key,
			"reference_doctype": "Delivery Note",
			"reference_name": dn.name,
			"payload": frappe.as_json(build_shipment_payload(dn)),
			"next_attempt_at": now_datetime(),
		}
	)
	doc.insert(ignore_permissions=True)
	return doc


def process_outbox(limit: int = 20):
	settings = get_commerce_settings()
	rows = frappe.get_all(
		"Integration Outbox",
		filters={
			"status": "Queued",
			"next_attempt_at": ("<=", now_datetime()),
		},
		pluck="name",
		order_by="next_attempt_at asc",
		limit=limit,
		ignore_permissions=True,
	)
	results = {"processed": 0, "sent": 0, "retried": 0, "dead": 0}
	for name in rows:
		outbox = frappe.get_doc("Integration Outbox", name)
		outbox.db_set("status", "Sending", update_modified=False)
		try:
			_send(outbox)
			outbox.db_set(
				{
					"status": "Sent",
					"sent_at": now_datetime(),
					"last_error": "",
				},
				update_modified=False,
			)
			results["sent"] += 1
		except CourierTimeout as exc:
			outbox.schedule_retry(str(exc), max_retries=settings.courier_max_retries)
			results["retried"] += 1
		except Exception as exc:  # noqa: BLE001
			outbox.schedule_retry(str(exc), max_retries=settings.courier_max_retries)
			results["retried" if outbox.status == "Queued" else "dead"] += 1
		results["processed"] += 1
	frappe.db.commit()
	return results


def _send(outbox):
	adapter = get_adapter()
	dn = frappe.get_doc("Delivery Note", outbox.reference_name)
	payload = frappe.parse_json(outbox.payload or "{}")

	try:
		ref: ProviderRef = adapter.create_shipment(dn)
	except CourierTimeout:
		# Timeout after the provider may have accepted: query by our reference
		# before retrying, so a duplicate shipment is never created.
		existing = adapter.find_existing_shipment(payload.get("merchant_reference"))
		if existing:
			ref = existing
		else:
			raise
	except Exception:
		# Same safety net for ambiguous 5xx errors.
		existing = adapter.find_existing_shipment(payload.get("merchant_reference"))
		if existing:
			ref = existing
		else:
			raise

	dn.db_set(
		{
			"courier_provider": ref.provider,
			"courier_shipment_ref": ref.reference,
			"courier_tracking_no": ref.tracking_no,
			"courier_status": ref.status,
			"courier_last_sync": now_datetime(),
		},
		update_modified=False,
	)
	outbox.db_set(
		"response",
		frappe.as_json(
			{
				"provider": ref.provider,
				"reference": ref.reference,
				"tracking_no": ref.tracking_no,
				"raw": ref.raw,
			}
		),
		update_modified=False,
	)


def sync_tracking(delivery_note_name: str):
	adapter = get_adapter()
	dn = frappe.get_doc("Delivery Note", delivery_note_name)
	reference = dn.get("courier_shipment_ref") or dn.get("courier_tracking_no")
	if not reference:
		frappe.throw(_("Delivery Note has no courier reference to track"))
	info = adapter.get_tracking(reference)
	dn.db_set(
		{
			"courier_status": info.status,
			"courier_tracking_no": info.tracking_no or dn.courier_tracking_no,
			"courier_last_sync": now_datetime(),
		},
		update_modified=False,
	)
	return info


# ---------------------------------------------------------------------------
# Webhook
# ---------------------------------------------------------------------------
def verify_signature(raw_body: bytes, signature: str | None, secret: str) -> bool:
	if not signature:
		return False
	signature = signature.strip()
	if signature.lower().startswith("sha256="):
		signature = signature.split("=", 1)[1]
	expected = hmac.new(secret.encode(), raw_body, hashlib.sha256).hexdigest()
	return hmac.compare_digest(expected, signature)


def handle_webhook(
	*,
	provider: str,
	raw_body: bytes,
	payload: dict,
	signature: str | None,
	headers: dict | None = None,
):
	settings = get_commerce_settings()
	secret = settings.get_password("courier_webhook_secret", raise_exception=False)
	if not secret:
		frappe.throw(
			_("Courier webhook secret is not configured; refusing unsigned events"),
			frappe.PermissionError,
		)
	if not verify_signature(raw_body, signature, secret):
		frappe.throw(_("Invalid courier webhook signature"), frappe.PermissionError)

	event_id = (
		payload.get("provider_event_id")
		or payload.get("event_id")
		or payload.get("id")
		or frappe.generate_hash(frappe.as_json(payload), 20)
	)
	if frappe.db.exists("Courier Webhook Event", {"provider_event_id": event_id}):
		return {"status": "duplicate", "provider_event_id": event_id, "processed": True}

	event = frappe.get_doc(
		{
			"doctype": "Courier Webhook Event",
			"provider": provider,
			"provider_event_id": event_id,
			"signature_valid": 1,
			"payload": frappe.as_json(payload),
			"headers": frappe.as_json(_sanitise_headers(headers or {})),
		}
	)
	event.insert(ignore_permissions=True)

	try:
		_apply_webhook_payload(payload)
		event.db_set({"processed": 1, "processing_error": ""}, update_modified=False)
		result = {"status": "processed", "provider_event_id": event_id}
	except Exception as exc:  # noqa: BLE001
		event.db_set("processing_error", str(exc)[:1000], update_modified=False)
		frappe.log_error(
			f"Courier webhook processing failed: {exc}",
			frappe.get_traceback(),
		)
		result = {"status": "error", "provider_event_id": event_id, "error": str(exc)}

	frappe.db.commit()
	return result


def _sanitise_headers(headers: dict) -> dict:
	allowed = {
		"content-type",
		"user-agent",
		"x-signature",
		"x-courier-signature",
		"x-event-id",
	}
	return {k: v for k, v in headers.items() if k.lower() in allowed}


def _apply_webhook_payload(payload: dict):
	tracking_no = (
		payload.get("tracking_no")
		or payload.get("tracking_number")
		or payload.get("awb")
		or (payload.get("shipment") or {}).get("tracking_no")
	)
	reference = (
		payload.get("merchant_reference")
		or payload.get("reference")
		or (payload.get("shipment") or {}).get("reference")
	)
	raw_status = str(
		payload.get("status")
		or (payload.get("shipment") or {}).get("status")
		or ""
	).lower()
	status = STATUS_MAP.get(raw_status, raw_status.title() if raw_status else "Unknown")

	filters = []
	if tracking_no:
		filters.append({"courier_tracking_no": tracking_no})
	if reference:
		filters.append({"courier_shipment_ref": reference})
	if not filters:
		raise ValueError("Webhook payload has neither tracking number nor reference")

	delivery_note = None
	for filter_set in filters:
		name = frappe.db.get_value("Delivery Note", filter_set, "name")
		if name:
			delivery_note = frappe.get_doc("Delivery Note", name)
			break

	if not delivery_note:
		raise ValueError("No Delivery Note matches this courier event")

	delivery_note.db_set(
		{
			"courier_status": status,
			"courier_tracking_no": tracking_no or delivery_note.courier_tracking_no,
			"courier_last_sync": now_datetime(),
		},
		update_modified=False,
	)
	_update_order_stage(delivery_note, status)


def _update_order_stage(delivery_note, status: str):
	sales_order = _linked_sales_order(delivery_note)
	if not sales_order:
		return
	stage = {
		"Delivered": "Delivered",
		"Delivery Failed": "Delivery Failed",
		"Returned": "Returned",
		"Cancelled": "Cancelled",
		"Out for Delivery": "Dispatched",
		"In Transit": "Dispatched",
		"Picked Up": "Dispatched",
	}.get(status)
	if not stage:
		return
	from ratiq.services.orders import set_order_stage

	try:
		set_order_stage(sales_order, stage, ignore_transition_rules=True)
	except Exception:
		frappe.log_error(
			f"Could not update order stage for {sales_order} to {stage}",
			frappe.get_traceback(),
		)
