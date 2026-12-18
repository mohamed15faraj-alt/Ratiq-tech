"""Scheduled jobs.

Every job is defensive: a missing rate, an unconfigured courier or an empty
catalogue must never crash the scheduler. Failures are logged and surfaced
through Notification Log for the operations roles.
"""

from __future__ import annotations

import frappe
from frappe import _
from frappe.utils import now_datetime


def refresh_fx_rates_scheduled():
	"""Fetch and validate the cash (and optionally cheque) rate."""
	from ratiq.fx import service as fx_service

	return fx_service.refresh_fx_rates()


def expire_unpaid_transfers():
	"""Move bank-transfer orders past their payment deadline to Expired.

	The order is *not* cancelled: stock may already be reserved and finance may
	still receive the transfer after the deadline. Operations decide whether to
	cancel, re-confirm or release it from the desk.
	"""
	settings = frappe.get_cached_doc("Ratiq Settings")
	if not settings.enable_order_expiry:
		return {"expired": 0, "skipped": "order expiry disabled"}

	now = now_datetime()
	orders = frappe.get_all(
		"Sales Order",
		filters={
			"docstatus": 1,
			"payment_method": "Bank Transfer",
			"order_stage": "Pending Payment",
			"payment_deadline": ("<", now),
		},
		pluck="name",
		limit=500,
		ignore_permissions=True,
	)
	for order in orders:
		frappe.db.set_value(
			"Sales Order", order, "order_stage", "Expired", update_modified=False
		)
	if orders:
		frappe.logger("ratiq").info(
			"Expired %s unpaid bank-transfer orders", len(orders)
		)
	return {"expired": len(orders)}


def process_integration_outbox():
	"""Send queued courier/API events with retry + dead-letter handling."""
	from ratiq.courier.service import process_outbox

	return process_outbox()


def expire_price_overrides():
	"""Expire approved overrides whose ``effective_to`` has passed."""
	now = now_datetime()
	rows = frappe.get_all(
		"Price Override Log",
		filters={
			"status": "Approved",
			"applied": 1,
			"effective_to": ("<", now),
		},
		pluck="name",
		limit=200,
		ignore_permissions=True,
	)
	for name in rows:
		try:
			doc = frappe.get_doc("Price Override Log", name)
			doc.flags.ignore_permissions = True
			doc.status = "Expired"
			doc.save(ignore_permissions=True)
		except Exception:  # noqa: BLE001
			frappe.log_error(
				_("Could not expire Price Override Log {0}").format(name),
				frappe.get_traceback(),
			)
	return {"expired": len(rows)}


def alert_stale_prices():
	"""Flag prices stale when the approved FX rates are no longer usable."""
	from ratiq.fx import service as fx_service

	settings = fx_service.get_settings()
	if settings.prices_stale:
		return {"status": "already_stale"}

	try:
		fx_service.get_pricing_rates(settings, allow_stale=False)
	except (fx_service.MissingRateError, fx_service.StaleRateError) as exc:
		fx_service.mark_prices_stale(str(exc))
		return {"status": "stale", "reason": str(exc)}
	return {"status": "ok"}


def reconcile_cod_receivables():
	"""Report the COD receivable balance still held by couriers."""
	from ratiq.courier.settlement import cod_receivable_balance

	balance = cod_receivable_balance()
	frappe.logger("ratiq").info("COD receivable balance: %s", balance)
	return balance


def daily_operations_digest():
	"""One daily notification with the numbers operations look at first."""
	counts = {
		"pending_payment": frappe.db.count(
			"Sales Order", {"order_stage": "Pending Payment", "docstatus": 1}
		),
		"to_dispatch": frappe.db.count(
			"Sales Order", {"order_stage": "Confirmed", "docstatus": 1}
		),
		"failed_deliveries": frappe.db.count(
			"Sales Order", {"order_stage": "Delivery Failed", "docstatus": 1}
		),
		"outbox_backlog": frappe.db.count(
			"Integration Outbox", {"status": ("in", ("Queued", "Failed"))}
		),
	}
	settings = frappe.get_cached_doc("Ratiq Settings")
	roles = settings.get_alert_roles() or ["Management"]
	message = "\n".join(f"{key}: {value}" for key, value in counts.items())

	for user in _users_with_roles(roles):
		frappe.get_doc(
			{
				"doctype": "Notification Log",
				"for_user": user,
				"type": "Alert",
				"subject": _("Daily operations digest"),
				"email_content": message,
			}
		).insert(ignore_permissions=True)
	return counts


def recalculate_catalogue_prices_scheduled():
	"""Weekly full recalculation. Publishes only when enabled in settings."""
	from ratiq.pricing.service import (
		get_settings,
		recalculate_catalogue_prices,
	)

	settings = get_settings()
	if not settings.price_publication_enabled:
		return {"status": "skipped", "reason": "price publication disabled"}
	return recalculate_catalogue_prices(publish=True)


def _users_with_roles(roles) -> list[str]:
	users = frappe.get_all(
		"Has Role",
		filters={"role": ("in", roles), "parenttype": "User"},
		pluck="parent",
		distinct=True,
		ignore_permissions=True,
	)
	if not users:
		return []
	return frappe.get_all(
		"User",
		filters={"name": ("in", users), "enabled": 1},
		pluck="name",
		ignore_permissions=True,
	)
