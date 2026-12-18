"""FX rate lifecycle: record, validate, approve, supersede, use for pricing."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta
from decimal import Decimal

import frappe
from frappe import _
from frappe.utils import add_to_date, flt, get_datetime, now_datetime

from ratiq.fx.base import (
	FxProviderError,
	FxRateUnavailable,
	RateQuote,
)
from ratiq.fx.fulus import FulusProvider
from ratiq.pricing.engine import MissingRateError, PricingError

CASH = "PARALLEL_CASH"
CHEQUE = "BANK_CHEQUE"


class StaleRateError(PricingError):
	"""The latest approved rate is older than the configured maximum age."""


@dataclass
class PricingRates:
	cash: frappe._dict
	cheque: frappe._dict

	@property
	def cash_rate(self) -> Decimal:
		return Decimal(str(self.cash.rate_value))

	@property
	def cheque_rate(self) -> Decimal:
		return Decimal(str(self.cheque.rate_value))


def get_settings():
	return frappe.get_cached_doc("Pricing Settings")


def get_commerce_settings():
	return frappe.get_cached_doc("Ratiq Settings")


def get_last_approved(rate_type: str, bank_code: str | None = None, at=None):
	filters = {
		"rate_type": rate_type,
		"approval_status": "Approved",
		"docstatus": 1,
	}
	if rate_type == CHEQUE and bank_code:
		filters["bank_code"] = bank_code
	at = at or now_datetime()
	rows = frappe.get_all(
		"FX Rate Snapshot",
		filters=filters,
		fields=[
			"name",
			"rate_value",
			"source_timestamp",
			"fetched_at",
			"valid_from",
			"valid_until",
			"bank_code",
			"approval_status",
			"is_auto_approved",
		],
		order_by="source_timestamp desc, creation desc",
		limit=10,
		ignore_permissions=True,
	)
	for row in rows:
		if row.valid_from and get_datetime(row.valid_from) > get_datetime(at):
			continue
		if row.valid_until and get_datetime(row.valid_until) < get_datetime(at):
			continue
		return frappe._dict(row)
	return None


def is_stale(snapshot, settings=None, at=None) -> bool:
	if not snapshot:
		return True
	settings = settings or get_settings()
	at = at or now_datetime()
	source_timestamp = (
		snapshot.get("source_timestamp")
		if isinstance(snapshot, dict)
		else getattr(snapshot, "source_timestamp", None)
	)
	fetched_at = (
		snapshot.get("fetched_at")
		if isinstance(snapshot, dict)
		else getattr(snapshot, "fetched_at", None)
	)
	base = get_datetime(source_timestamp) or get_datetime(fetched_at)
	return get_datetime(at) > add_to_date(
		base, minutes=int(settings.max_rate_age_minutes or 60)
	)


def get_pricing_rates(settings=None, at=None, allow_stale: bool = False) -> PricingRates:
	"""Return the approved rates that should drive pricing right now.

	Raises:
	    MissingRateError: a required rate (or the selected cheque bank) is absent.
	    StaleRateError: the latest approved rate is older than allowed.
	"""
	settings = settings or get_settings()
	at = at or now_datetime()

	cash = get_last_approved(CASH, at=at)
	if not cash:
		raise MissingRateError(
			_("No approved PARALLEL_CASH rate is available. Prices cannot be recalculated.")
		)

	if not settings.selected_cheque_bank:
		raise MissingRateError(
			_(
				"No cheque bank is selected in Pricing Settings. Select the bank whose cheque rate drives pricing before publishing."
			)
		)

	cheque = get_last_approved(CHEQUE, bank_code=settings.selected_cheque_bank, at=at)
	if not cheque:
		raise MissingRateError(
			_(
				"No approved BANK_CHEQUE rate for {0}. Prices cannot be recalculated and the cash rate will not be substituted."
			).format(frappe.bold(settings.selected_cheque_bank))
		)

	if not allow_stale:
		for name, snapshot in (("cash", cash), ("cheque", cheque)):
			if is_stale(snapshot, settings, at=at):
				raise StaleRateError(
					_(
						"The approved {0} FX rate ({1}) is older than {2} minutes. Last approved prices are kept and flagged stale."
					).format(name, snapshot.name, settings.max_rate_age_minutes)
				)

	return PricingRates(cash=cash, cheque=cheque)


def validate_quote(quote: RateQuote, settings=None):
	settings = settings or get_settings()
	rate = flt(quote.rate_value)
	if rate <= 0:
		raise PricingError(_("FX rate must be greater than zero"))
	if rate < flt(settings.min_rate_value) or rate > flt(settings.max_rate_value):
		raise PricingError(
			_("FX rate {0} is outside the plausible range {1} - {2}").format(
				rate, settings.min_rate_value, settings.max_rate_value
			)
		)
	if quote.rate_type == CHEQUE and not quote.bank_code:
		raise PricingError(_("A bank is required for a cheque rate"))

	if quote.source_timestamp and get_datetime(quote.source_timestamp) > now_datetime() + timedelta(
		minutes=30
	):
		raise PricingError(_("FX source timestamp cannot be in the future"))

	if not quote.is_manual and quote.source_timestamp:
		if is_stale({"source_timestamp": quote.source_timestamp}, settings):
			raise PricingError(
				_("Provider returned a rate older than {0} minutes").format(
					settings.max_rate_age_minutes
				)
			)

	previous = get_last_approved(quote.rate_type, quote.bank_code)
	anomaly_pct = 0.0
	if previous and flt(previous.rate_value):
		anomaly_pct = abs(rate - flt(previous.rate_value)) / flt(previous.rate_value) * 100

	return {
		"anomaly_pct": anomaly_pct,
		"previous_rate": flt(previous.rate_value) if previous else 0,
		"within_threshold": anomaly_pct <= flt(settings.anomaly_threshold_pct),
		"previous": previous,
	}


def record_rate(quote: RateQuote, *, auto_approve: bool | None = None):
	"""Validate and store a rate. Returns the submitted FX Rate Snapshot."""
	settings = get_settings()
	check = validate_quote(quote, settings)

	if auto_approve is None:
		auto_approve = bool(
			settings.auto_approve_within_threshold
			and not quote.is_manual
			and check["within_threshold"]
		)
	if quote.is_manual:
		auto_approve = False

	doc = frappe.get_doc(
		{
			"doctype": "FX Rate Snapshot",
			"rate_type": quote.rate_type,
			"bank_code": quote.bank_code,
			"currency_pair": "USD/LYD",
			"rate_value": float(quote.rate_value),
			"market_city": quote.market_city,
			"source_name": quote.source_name,
			"source_url": quote.source_url,
			"source_timestamp": get_datetime(quote.source_timestamp) or now_datetime(),
			"fetched_at": now_datetime(),
			"raw_payload": frappe.as_json(quote.raw_payload) if quote.raw_payload else None,
			"is_manual": 1 if quote.is_manual else 0,
			"manual_reason": (quote.raw_payload or {}).get("manual_reason") if quote.is_manual else None,
			"approval_status": "Pending",
		}
	)
	doc.insert(ignore_permissions=True)
	doc.submit()

	if auto_approve:
		_approve(doc.name, approver="Administrator", auto=True, trigger_recalc=True)
		doc.reload()
	return doc


def record_manual_rate(
	*,
	rate_value,
	rate_type: str,
	bank_code: str | None = None,
	source_timestamp=None,
	market_city: str | None = None,
	reason: str | None = None,
	source_name: str | None = None,
):
	if rate_type == CHEQUE and not bank_code:
		frappe.throw(_("Bank is required for a cheque rate"))

	quote = RateQuote(
		rate_value=Decimal(str(rate_value)),
		rate_type=rate_type,
		bank_code=bank_code,
		source_name=source_name or "Manual entry",
		source_timestamp=get_datetime(source_timestamp) or now_datetime(),
		market_city=market_city,
		raw_payload={"manual_reason": reason},
		is_manual=True,
	)
	doc = record_rate(quote, auto_approve=False)
	return doc


def approve_rate(name: str, approver: str | None = None, reason: str | None = None):
	"""Approve a pending snapshot (maker-checker enforced)."""
	return _approve(name, approver=approver, auto=False, reason=reason, trigger_recalc=True)


def _approve(name, *, approver=None, auto=False, reason=None, trigger_recalc=True):
	doc = frappe.get_doc("FX Rate Snapshot", name)
	if doc.docstatus != 1:
		frappe.throw(_("Only submitted FX rates can be approved"))
	if doc.approval_status == "Approved":
		return doc
	if doc.approval_status != "Pending":
		frappe.throw(
			_("Cannot approve an FX rate with status {0}").format(doc.approval_status)
		)

	approver = approver or frappe.session.user
	if not auto:
		if not set(frappe.get_roles(approver)) & {"Pricing Approver", "System Manager"}:
			frappe.throw(
				_("Only a Pricing Approver can approve an FX rate"), frappe.PermissionError
			)
		if doc.owner and doc.owner == approver:
			frappe.throw(
				_("Maker-checker: the person who entered a rate cannot approve it"),
				frappe.PermissionError,
			)
		if doc.rate_type == CHEQUE and not doc.bank_code:
			frappe.throw(_("Cheque rate has no bank"))

	# Supersede the currently approved rate for the same key.
	old_filters = {
		"name": ("!=", doc.name),
		"rate_type": doc.rate_type,
		"approval_status": "Approved",
		"docstatus": 1,
	}
	if doc.rate_type == CHEQUE:
		old_filters["bank_code"] = doc.bank_code
	for old in frappe.get_all("FX Rate Snapshot", filters=old_filters, pluck="name"):
		frappe.db.set_value(
			"FX Rate Snapshot",
			old,
			{
				"approval_status": "Superseded",
				"valid_until": now_datetime(),
			},
			update_modified=False,
		)

	set_values = {
		"approval_status": "Approved",
		"approved_by": approver,
		"approved_at": now_datetime(),
		"valid_from": doc.valid_from or now_datetime(),
		"valid_until": None,
		"is_auto_approved": 1 if auto else 0,
	}
	if reason:
		set_values["notes"] = reason
	frappe.db.set_value("FX Rate Snapshot", doc.name, set_values, update_modified=False)
	doc.reload()

	frappe.get_doc(
		{
			"doctype": "Comment",
			"comment_type": "Info",
			"reference_doctype": doc.doctype,
			"reference_name": doc.name,
			"content": _("Rate approved by {0}{1}").format(
				approver, " (auto-approved within threshold)" if auto else ""
			),
		}
	).insert(ignore_permissions=True)

	if trigger_recalc and get_settings().publish_on_new_rate:
		frappe.enqueue(
			"ratiq.pricing.service.recalculate_catalogue_prices",
			queue="long",
			timeout=1800,
			job_id=f"recalc-prices-{doc.name}",
			deduplicate=True,
		)
	return doc


def reject_rate(name: str, reason: str, rejector: str | None = None):
	doc = frappe.get_doc("FX Rate Snapshot", name)
	if doc.approval_status != "Pending":
		frappe.throw(_("Only Pending rates can be rejected"))
	rejector = rejector or frappe.session.user
	if not set(frappe.get_roles(rejector)) & {"Pricing Approver", "System Manager"}:
		frappe.throw(_("Only a Pricing Approver can reject a rate"), frappe.PermissionError)
	frappe.db.set_value(
		"FX Rate Snapshot",
		doc.name,
		{
			"approval_status": "Rejected",
			"rejection_reason": reason,
			"approved_by": rejector,
			"approved_at": now_datetime(),
		},
		update_modified=False,
	)
	doc.reload()
	return doc


def mark_prices_stale(reason: str):
	settings = get_settings()
	frappe.db.set_value(
		"Pricing Settings",
		"Pricing Settings",
		{"prices_stale": 1, "last_fx_error": reason[:2000]},
		update_modified=False,
	)
	frappe.db.set_value(
		"Price Snapshot",
		{"is_current": 1},
		"is_stale",
		1,
		update_modified=False,
	)
	notify_roles(
		settings,
		subject=_("Pricing is stale: required FX rates are unavailable"),
		message=reason,
	)


def clear_prices_stale():
	frappe.db.set_value(
		"Pricing Settings",
		"Pricing Settings",
		{"prices_stale": 0, "last_fx_error": ""},
		update_modified=False,
	)
	frappe.db.set_value(
		"Price Snapshot",
		{"is_current": 1},
		"is_stale",
		0,
		update_modified=False,
	)


def notify_roles(settings, *, subject: str, message: str, doctype=None, docname=None):
	commerce = get_commerce_settings()
	roles = commerce.get_alert_roles() or ["Pricing Approver", "Finance Manager"]
	users = frappe.get_all(
		"Has Role",
		filters={"role": ("in", roles), "parenttype": "User"},
		pluck="parent",
		distinct=True,
		ignore_permissions=True,
	)
	active = frappe.get_all(
		"User",
		filters={"name": ("in", users or ["__none__"]), "enabled": 1},
		pluck="name",
		ignore_permissions=True,
	)
	for user in active:
		try:
			frappe.get_doc(
				{
					"doctype": "Notification Log",
					"for_user": user,
					"type": "Alert",
					"subject": subject,
					"email_content": message,
					"document_type": doctype,
					"document_name": docname,
				}
			).insert(ignore_permissions=True)
		except Exception:
			frappe.log_error("Failed to send pricing notification", frappe.get_traceback())
	return active


def build_provider(settings=None) -> FulusProvider | None:
	settings = settings or get_settings()
	if not settings.enable_fx_api:
		return None
	provider_name = settings.fx_api_provider or "Manual"
	if provider_name != "Fulus":
		return None
	return FulusProvider(
		base_url=settings.fx_api_base_url,
		api_key=settings.get_password("fx_api_key", raise_exception=False),
		timeout_seconds=settings.fx_api_timeout_seconds,
		secondary_url=settings.secondary_source_url,
	)


def refresh_fx_rates(force: bool = False):
	"""Scheduled/manual FX refresh. Never overwrites approved history."""
	settings = get_settings()
	provider = build_provider(settings)
	if not provider:
		return {"status": "skipped", "reason": "FX API is disabled or not configured"}

	if not force:
		last = frappe.get_all(
			"FX Rate Snapshot",
			fields=["fetched_at"],
			order_by="fetched_at desc",
			limit=1,
			ignore_permissions=True,
		)
		if last and last[0].fetched_at:
			next_due = add_to_date(
				get_datetime(last[0].fetched_at),
				minutes=int(settings.fx_refresh_minutes or 30),
			)
			if get_datetime(now_datetime()) < get_datetime(next_due):
				return {"status": "skipped", "reason": "not due yet"}

	results = {"status": "ok", "cash": None, "cheque": None, "errors": []}

	try:
		quote = provider.fetch_cash_rate()
		doc = record_rate(quote)
		results["cash"] = {"name": doc.name, "status": doc.approval_status}
	except (FxProviderError, FxRateUnavailable, Exception) as exc:
		message = f"Cash FX refresh failed: {exc}"
		results["errors"].append(message)
		frappe.log_error(message, "ratiq.fx.refresh")
		_mark_stale_if_unusable(message)

	if settings.enable_cheque_api:
		try:
			bank = settings.selected_cheque_bank
			quote = provider.fetch_cheque_rate(bank)
			doc = record_rate(quote)
			results["cheque"] = {"name": doc.name, "status": doc.approval_status}
		except (FxProviderError, FxRateUnavailable, Exception) as exc:
			message = f"Cheque FX refresh failed: {exc}"
			results["errors"].append(message)
			frappe.log_error(message, "ratiq.fx.refresh")
			_mark_stale_if_unusable(message)

	if results["errors"]:
		results["status"] = "partial" if results["cash"] or results["cheque"] else "failed"
		notify_roles(
			settings,
			subject=_("FX refresh finished with errors"),
			message="\n".join(results["errors"]),
		)
	return results


def _mark_stale_if_unusable(error: str):
	try:
		get_pricing_rates()
	except (MissingRateError, StaleRateError):
		mark_prices_stale(error)


def get_dashboard_rates():
	settings = get_settings()
	rows = frappe.get_all(
		"FX Rate Snapshot",
		filters={"docstatus": 1},
		fields=[
			"name",
			"rate_type",
			"bank_code",
			"rate_value",
			"approval_status",
			"source_name",
			"source_timestamp",
			"fetched_at",
			"approved_by",
			"is_auto_approved",
		],
		order_by="source_timestamp desc",
		limit=20,
		ignore_permissions=True,
	)
	for row in rows:
		row["is_stale"] = is_stale(row, settings)
		row["age_minutes"] = (
			int((now_datetime() - get_datetime(row.source_timestamp)).total_seconds() / 60)
			if row.source_timestamp
			else None
		)
	return rows
