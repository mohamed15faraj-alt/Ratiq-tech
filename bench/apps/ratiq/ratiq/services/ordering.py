"""Cart quoting and order placement.

All prices, fees and totals are recomputed here from the published ``Item
Price`` records. Values sent by the client are never used as authoritative.
"""

from __future__ import annotations

import json
from decimal import Decimal, ROUND_HALF_UP

import frappe
from frappe import _
from frappe.utils import add_days, add_to_date, cint, flt, now_datetime, nowdate

from ratiq.api.common import (
	CANCELLABLE_STAGES,
	PAYMENT_METHODS,
	check_rate_limit,
	current_customer,
	fail,
	iso,
	is_staff,
	money,
	normalize_items,
	not_found,
	order_token,
	verify_order_token,
)
from ratiq.services import catalog

TWO = Decimal("0.01")
STAGE_ORDER = (
	"Draft",
	"Pending Payment",
	"Confirmed",
	"Picking",
	"Dispatched",
	"Delivered",
	"Closed",
)
FINAL_STAGES = ("Delivered", "Closed", "Expired", "Cancelled", "Returned")
STAGE_LABELS = {
	"Draft": "Draft",
	"Pending Payment": "Awaiting payment",
	"Confirmed": "Confirmed",
	"Picking": "Being prepared",
	"Dispatched": "Out for delivery",
	"Delivered": "Delivered",
	"Closed": "Completed",
	"Expired": "Payment expired",
	"Cancelled": "Cancelled",
	"Delivery Failed": "Delivery failed",
	"Returned": "Returned",
}


def _q(value) -> Decimal:
	return Decimal(str(value or 0)).quantize(TWO, rounding=ROUND_HALF_UP)


def _settings():
	return frappe.get_cached_doc("Ratiq Settings")


def _pricing_settings():
	return frappe.get_cached_doc("Pricing Settings")


def _company() -> str:
	company = frappe.defaults.get_global_default("company") or frappe.get_all(
		"Company", pluck="name", limit=1
	)
	if isinstance(company, list):
		company = company[0] if company else None
	if not company:
		fail("site_not_configured", _("No company is configured on this site."))
	return company


def _get_zone(zone: str | None):
	if not zone:
		return None
	row = frappe.db.get_value(
		"Delivery Zone",
		zone,
		[
			"name",
			"zone_name",
			"city",
			"area",
			"serviceable",
			"cod_available",
			"delivery_fee",
			"free_delivery_threshold",
			"eta_days",
		],
		as_dict=True,
	)
	if not row:
		not_found("zone_not_found", _("Delivery zone not found."))
	if not row.serviceable:
		fail("zone_not_serviceable", _("Delivery is not available in this zone."))
	return row


def serialize_zone(zone) -> dict | None:
	if not zone:
		return None
	return {
		"name": zone.name,
		"city": zone.city,
		"area": zone.area,
		"delivery_fee": money(zone.delivery_fee),
		"free_delivery_threshold": money(zone.free_delivery_threshold),
		"eta_days": cint(zone.eta_days),
		"serviceable": bool(zone.serviceable),
		"cod_available": bool(zone.cod_available),
	}


def available_payment_methods(zone=None) -> list[str]:
	settings = _settings()
	methods = []
	if settings.enable_cod and (zone is None or zone.cod_available):
		methods.append("COD")
	if settings.enable_bank_transfer:
		methods.append("Bank Transfer")
	return methods


def _sellable_item(item_code: str) -> dict:
	item = frappe.db.get_value(
		"Item",
		item_code,
		[
			"name",
			"item_name",
			"item_group",
			"brand",
			"image",
			"stock_uom",
			"is_stock_item",
			"has_variants",
			"variant_of",
			"disabled",
			"is_sales_item",
		],
		as_dict=True,
	)
	if not item or item.disabled or not item.is_sales_item:
		not_found("item_unavailable", _("Item {0} is not available.").format(item_code))
	if item.has_variants:
		fail("select_variant", _("Choose a variant of {0} before adding it to the cart.").format(item_code))
	return item


def build_quote(items, zone=None, payment_method=None, *, rate_limit=True) -> dict:
	if rate_limit:
		check_rate_limit("quote", 120, 60)

	lines = normalize_items(items)
	zone_row = _get_zone(zone)
	methods = available_payment_methods(zone_row)

	if payment_method and payment_method not in methods:
		fail("payment_method_unavailable", _("This payment method is not available for this order."))

	settings = _pricing_settings()
	quote_items = []
	subtotal = Decimal("0.00")

	for line in lines:
		item = _sellable_item(line["item_code"])
		unit_price = catalog.get_price(line["item_code"])
		if unit_price is None:
			fail(
				"price_unavailable",
				_("A published price is not available for {0}.").format(line["item_code"]),
			)
		qty = Decimal(str(line["qty"]))
		line_total = _q(Decimal(str(unit_price)) * qty)
		subtotal += line_total

		available = catalog.get_stock(line["item_code"]) if item.is_stock_item else None
		if item.is_stock_item and flt(available or 0) < line["qty"]:
			fail(
				"out_of_stock",
				_("Only {0} unit(s) of {1} are available.").format(int(flt(available or 0)), item.item_name),
			)

		quote_items.append(
			{
				"item_code": item.name,
				"item_name": item.item_name,
				"image": item.image or None,
				"qty": line["qty"],
				"unit_price": money(unit_price),
				"line_total": money(line_total),
				"available_qty": int(flt(available)) if available is not None else None,
				"in_stock": (flt(available or 0) >= line["qty"]) if item.is_stock_item else True,
			}
		)

	subtotal = _q(subtotal)
	fee = Decimal("0.00")
	fee_waived = False
	if zone_row:
		fee = _q(zone_row.delivery_fee)
		threshold = _q(zone_row.free_delivery_threshold)
		if fee > 0 and threshold > 0 and subtotal >= threshold:
			fee = Decimal("0.00")
			fee_waived = True

	grand_total = _q(subtotal + fee)
	now = now_datetime()
	quote_id = frappe.generate_hash(
		f"{','.join(line['item_code'] + ':' + str(line['qty']) for line in lines)}|{subtotal}|{fee}|{now}",
		16,
	)

	return {
		"quote_id": quote_id,
		"items": quote_items,
		"items_count": sum(line["qty"] for line in quote_items),
		"items_total": money(subtotal),
		"delivery_fee": money(fee),
		"delivery_fee_waived": fee_waived,
		"discount": 0.0,
		"grand_total": money(grand_total),
		"currency": "LYD",
		"zone": serialize_zone(zone_row),
		"payment_method": payment_method or None,
		"payment_methods": methods,
		"eta_days": cint(zone_row.eta_days) if zone_row else None,
		"quoted_at": str(now),
		"expires_at": str(add_to_date(now, minutes=15)),
	}


# ---------------------------------------------------------------------------
# Customer and address
# ---------------------------------------------------------------------------
def _clean(value) -> str | None:
	value = (value or "").strip() if isinstance(value, str) else value
	return value or None


def _ensure_customer(data: dict | None) -> frappe.model.document.Document:
	data = data or {}
	user = frappe.session.user
	user_doc = None
	if user and user != "Guest":
		user_doc = frappe.db.get_value(
			"User", user, ["email", "full_name", "first_name", "mobile_no"], as_dict=True
		)

	email = _clean(data.get("email")) or (user_doc.email if user_doc else None)
	phone = _clean(data.get("phone")) or (user_doc.mobile_no if user_doc else None)
	name = _clean(data.get("name")) or (user_doc.full_name if user_doc else None)

	customer = current_customer() if user_doc else None
	customer_name = customer.name if customer else None

	if not customer_name and (email or phone):
		filters = {"email_id": email} if email else {"mobile_no": phone}
		customer_name = frappe.db.get_value("Customer", filters, "name")

	if not customer_name:
		if not (email or phone):
			fail("customer_required", _("Name, phone or e-mail is required to place an order."))
		if not name and user_doc:
			name = user_doc.full_name or user_doc.first_name
		customer = frappe.get_doc(
			{
				"doctype": "Customer",
				"customer_name": name or phone or email,
				"customer_type": "Individual",
				"customer_group": _clean(data.get("customer_group")) or "Individual",
				"territory": _clean(data.get("territory")) or "Libya",
				"email_id": email,
				"mobile_no": phone,
				"preferred_language": _clean(data.get("language")) or "ar",
			}
		)
		customer.insert(ignore_permissions=True)
		return customer

	customer = frappe.get_doc("Customer", customer_name)
	changed = False
	if email and not customer.email_id:
		customer.email_id = email
		changed = True
	if phone and not customer.mobile_no:
		customer.mobile_no = phone
		changed = True
	if data.get("language") and customer.preferred_language != data.get("language"):
		customer.preferred_language = data["language"]
		changed = True
	if changed:
		customer.save(ignore_permissions=True)
	return customer


def _address_payload(data: dict) -> dict:
	return {
		"city": _clean(data.get("city")),
		"area": _clean(data.get("area")),
		"street": _clean(data.get("street")),
		"building": _clean(data.get("building")),
		"landmark": _clean(data.get("landmark")),
		"notes": _clean(data.get("notes")),
		"latitude": flt(data.get("latitude")) or None,
		"longitude": flt(data.get("longitude")) or None,
	}


def _ensure_address(customer, data: dict | None, *, use_default: bool = False):
	data = data or {}
	address_id = _clean(data.get("address_id"))

	if address_id:
		address = frappe.get_doc("Address", address_id)
		linked = any(link.link_doctype == "Customer" and link.link_name == customer.name for link in address.links)
		if not linked and customer.customer_primary_address != address.name:
			fail("address_not_found", _("Address not found."))
		return address

	if use_default and customer.customer_primary_address:
		return frappe.get_doc("Address", customer.customer_primary_address)

	payload = _address_payload(data)
	if not payload["city"] or not payload["street"]:
		fail("invalid_address", _("City and street are required."))

	address = frappe.get_doc(
		{
			"doctype": "Address",
			"address_title": _clean(data.get("label")) or customer.customer_name,
			"address_type": "Shipping",
			"address_line1": payload["street"],
			"address_line2": payload["building"] or payload["landmark"],
			"city": payload["city"],
			"county": payload["area"],
			"country": "Libya",
			"phone": customer.mobile_no,
			"email_id": customer.email_id,
			"is_shipping_address": 1,
			"is_primary_address": 1 if not customer.customer_primary_address else 0,
			"links": [{"link_doctype": "Customer", "link_name": customer.name}],
		}
	)
	address.insert(ignore_permissions=True)

	if not customer.customer_primary_address:
		customer.db_set("customer_primary_address", address.name, update_modified=False)
	return address


# ---------------------------------------------------------------------------
# Order placement
# ---------------------------------------------------------------------------
def _payment_reference() -> str:
	for _attempt in range(6):
		reference = "RAT-" + frappe.generate_hash(length=10).upper()
		if not frappe.db.exists("Sales Order", {"payment_reference": reference}):
			return reference
	fail("reference_failed", _("Could not allocate a payment reference. Please try again."))


def _delivery_account(company: str) -> str:
	settings = _settings()
	account = settings.delivery_charge_account
	if account:
		return account
	account = frappe.db.get_value("Company", company, "default_income_account")
	if account:
		return account
	abbr = frappe.db.get_value("Company", company, "abbr")
	return f"Sales - {abbr}" if abbr else "Sales"


def _snapshot_map(item_codes: list[str]) -> dict:
	from ratiq.pricing import service as pricing

	return {code: pricing.get_current_snapshot(code) for code in item_codes}


def place_order(
	*,
	items,
	payment_method=None,
	zone=None,
	customer=None,
	address=None,
	notes=None,
	idempotency_key=None,
	language=None,
	otp_verified=False,
) -> dict:
	check_rate_limit("place_order", 20, 60)

	settings = _settings()
	user = frappe.session.user
	if user in (None, "Guest") and not settings.allow_guest_checkout:
		fail("guest_checkout_disabled", _("Please sign in to place an order."), frappe.AuthenticationError)

	customer_data = customer or {}
	if language and not customer_data.get("language"):
		customer_data["language"] = language

	payment_method = (payment_method or "").strip()
	if not payment_method:
		fail("payment_method_required", _("Select a payment method."))
	if payment_method not in PAYMENT_METHODS:
		fail("invalid_payment_method", _("Unknown payment method."))

	quote = build_quote(items, zone=zone, payment_method=payment_method, rate_limit=False)
	if not zone:
		fail("zone_required", _("Select a delivery zone."))

	idempotency_key = _clean(idempotency_key)
	if idempotency_key:
		existing = frappe.db.get_value(
			"Sales Order", {"client_order_id": idempotency_key}, "name"
		)
		if existing:
			order = frappe.get_doc("Sales Order", existing)
			payload = serialize_order(order)
			payload["tracking_token"] = order_token(order.name)
			payload["idempotent"] = True
			return payload

	customer_doc = _ensure_customer(customer_data)
	delivery_address = _ensure_address(customer_doc, address, use_default=not address)

	if payment_method == "COD":
		if settings.require_otp_for_cod:
			threshold = flt(settings.high_value_threshold_lyd)
			if not threshold or flt(quote["grand_total"]) >= threshold:
				verified = bool(otp_verified) or bool(
					frappe.cache.get_value(_otp_verified_key(customer_doc.mobile_no))
				) or bool(customer_doc.phone_verified)
				if not verified:
					fail("otp_required", _("Verify your phone number to confirm this order."))

	company = _company()
	delivery_date = add_days(nowdate(), cint(quote["eta_days"] or 2))
	item_codes = [line["item_code"] for line in quote["items"]]
	snapshots = _snapshot_map(item_codes)
	pricing_settings = _pricing_settings()

	order_rows = []
	for line in quote["items"]:
		snapshot = snapshots.get(line["item_code"])
		order_rows.append(
			{
				"item_code": line["item_code"],
				"qty": line["qty"],
				"rate": line["unit_price"],
				"price_list_rate": line["unit_price"],
				"delivery_date": delivery_date,
				"price_snapshot": snapshot.name if snapshot else None,
				"fx_cash_rate_used": snapshot.cash_rate if snapshot else None,
				"fx_cheque_rate_used": snapshot.cheque_rate if snapshot else None,
			}
		)

	taxes = []
	if flt(quote["delivery_fee"]) > 0:
		taxes.append(
			{
				"charge_type": "Actual",
				"account_head": _delivery_account(company),
				"description": _("Delivery"),
				"tax_amount": flt(quote["delivery_fee"]),
				"category": "Total",
			}
		)

	address_snapshot = _address_payload(address or {})
	if delivery_address:
		address_snapshot.update(
			{
				"address_id": delivery_address.name,
				"city": address_snapshot.get("city") or delivery_address.city,
				"street": address_snapshot.get("street") or delivery_address.address_line1,
			}
		)

	so = frappe.get_doc(
		{
			"doctype": "Sales Order",
			"customer": customer_doc.name,
			"customer_address": delivery_address.name if delivery_address else None,
			"shipping_address_name": delivery_address.name if delivery_address else None,
			"contact_email": customer_doc.email_id,
			"contact_phone": customer_doc.mobile_no,
			"company": company,
			"transaction_date": nowdate(),
			"delivery_date": delivery_date,
			"currency": "LYD",
			"conversion_rate": 1,
			"selling_price_list": pricing_settings.price_list or "Standard Selling",
			"price_list_currency": "LYD",
			"plc_conversion_rate": 1,
			"payment_method": payment_method,
			"delivery_zone": zone,
			"delivery_fee": flt(quote["delivery_fee"]),
			"address_snapshot": json.dumps(address_snapshot, ensure_ascii=False),
			"client_order_id": idempotency_key or None,
			"pricing_rule_version": pricing_settings.rule_version,
			"otp_verified": 1 if otp_verified else 0,
			"remarks": _clean(notes),
			"items": order_rows,
			"taxes": taxes,
		}
	)
	if payment_method == "Bank Transfer":
		so.payment_reference = _payment_reference()

	# ERPNext validates the Item permission while pricing the order. Guests and
	# Website Users do not have desk Item permissions, so the document is created
	# under a trusted integration user and the session is restored immediately.
	actor = frappe.session.user
	service_user = frappe.conf.get("ratiq_order_service_user") or "Administrator"
	previous_ignore = frappe.flags.ignore_permissions
	frappe.flags.ignore_permissions = True
	try:
		if actor != service_user:
			frappe.set_user(service_user)
		so.insert(ignore_permissions=True)
		so.submit()
	finally:
		frappe.set_user(actor)
		frappe.flags.ignore_permissions = previous_ignore
	so.reload()

	payload = serialize_order(so)
	payload["tracking_token"] = order_token(so.name)
	if payment_method == "Bank Transfer":
		payload["payment_instructions"] = _instructions(so)
	return payload


# ---------------------------------------------------------------------------
# Serialisation and access control
# ---------------------------------------------------------------------------
def _tracking(order_name: str) -> dict | None:
	rows = frappe.db.sql(
		"""
		select parent
		  from `tabDelivery Note Item`
		 where against_sales_order = %(order)s or so_detail in (
		       select name from `tabSales Order Item` where parent = %(order)s)
		 limit 1
		""",
		{"order": order_name},
		as_dict=True,
	)
	if not rows:
		return None
	dn = frappe.db.get_value(
		"Delivery Note",
		rows[0].parent,
		[
			"name",
			"status",
			"courier_provider",
			"courier_tracking_no",
			"courier_status",
			"courier_last_sync",
		],
		as_dict=True,
	)
	if not dn:
		return None
	return {
		"delivery_note": dn.name,
		"status": dn.status,
		"provider": dn.courier_provider or None,
		"tracking_no": dn.courier_tracking_no or None,
		"courier_status": dn.courier_status or None,
		"last_sync": iso(dn.courier_last_sync),
	}


def _address_from_snapshot(value) -> dict:
	if not value:
		return {}
	try:
		data = json.loads(value) if isinstance(value, str) else value
	except (TypeError, ValueError):
		return {}
	return data if isinstance(data, dict) else {}


def serialize_order(so, *, include_internal: bool = False) -> dict:
	stage = so.get("order_stage") or so.get("status") or "Draft"
	items = []
	for row in so.get("items") or []:
		item = {
			"item_code": row.item_code,
			"item_name": row.item_name,
			"qty": float(row.qty or 0),
			"unit_price": money(row.rate),
			"line_total": money(row.amount),
			"image": frappe.db.get_value("Item", row.item_code, "image"),
		}
		if include_internal:
			item.update(
				{
					"price_snapshot": row.get("price_snapshot"),
					"fx_cash_rate_used": row.get("fx_cash_rate_used"),
					"fx_cheque_rate_used": row.get("fx_cheque_rate_used"),
					"cost_center": row.get("cost_center"),
				}
			)
		items.append(item)

	payload = {
		"order": so.name,
		"order_stage": stage,
		"stage_label": STAGE_LABELS.get(stage, stage),
		"erpnext_status": so.get("status"),
		"docstatus": so.docstatus,
		"payment_method": so.get("payment_method"),
		"currency": so.get("currency") or "LYD",
		"items": items,
		"items_count": sum(item["qty"] for item in items),
		"items_total": money(so.get("net_total")),
		"delivery_fee": money(so.get("delivery_fee")),
		"discount": money(so.get("discount_amount")),
		"grand_total": money(so.get("grand_total")),
		"cod_amount_due": money(so.get("cod_amount_due")),
		"payment_reference": so.get("payment_reference"),
		"payment_deadline": iso(so.get("payment_deadline")),
		"transaction_date": iso(so.get("transaction_date")),
		"delivery_date": iso(so.get("delivery_date")),
		"delivery_zone": so.get("delivery_zone"),
		"address": _address_from_snapshot(so.get("address_snapshot")),
		"customer": {
			"name": so.get("customer_name"),
			"email": so.get("contact_email") or None,
			"phone": so.get("contact_phone") or None,
		},
		"can_cancel": so.docstatus == 1 and stage in CANCELLABLE_STAGES,
		"is_final": stage in FINAL_STAGES,
		"tracking": _tracking(so.name),
		"created_at": iso(so.get("creation")),
		"updated_at": iso(so.get("modified")),
	}
	if include_internal:
		payload["company"] = so.get("company")
		payload["customer_id"] = so.get("customer")
		payload["client_order_id"] = so.get("client_order_id")
		payload["otp_verified"] = bool(so.get("otp_verified"))
		payload["taxes"] = [
			{
				"description": tax.description,
				"account_head": tax.account_head,
				"amount": money(tax.tax_amount),
			}
			for tax in (so.get("taxes") or [])
		]
	return payload


def _can_access(so, token: str | None = None) -> bool:
	if is_staff():
		return True
	if token and verify_order_token(so.name, token):
		return True
	user = frappe.session.user
	if user and user != "Guest":
		if so.owner == user:
			return True
		customer = current_customer(user)
		if customer and customer.name == so.customer:
			return True
	return False


def get_order(name: str, token: str | None = None, *, include_internal: bool = False) -> dict:
	name = (name or "").strip()
	if not name:
		fail("invalid_argument", _("Order name is required."))
	if not frappe.db.exists("Sales Order", name):
		not_found("order_not_found", _("Order not found."))
	so = frappe.get_doc("Sales Order", name)
	if not _can_access(so, token):
		fail("forbidden", _("You cannot view this order."), frappe.PermissionError)
	payload = serialize_order(so, include_internal=include_internal)
	payload["tracking_token"] = order_token(so.name) if token or so.docstatus else None
	return payload


def _instructions(so) -> dict:
	settings = _settings()
	deadline = so.get("payment_deadline")
	expired = bool(deadline and now_datetime() > deadline)
	stage = so.get("order_stage")
	configured = all(
		[
			settings.bank_transfer_beneficiary_name,
			settings.bank_transfer_bank_name,
			settings.bank_transfer_account_number or settings.bank_transfer_iban,
		]
	)
	return {
		"method": "Bank Transfer",
		"configured": configured,
		"beneficiary": settings.bank_transfer_beneficiary_name,
		"bank_name": settings.bank_transfer_bank_name,
		"account_number": settings.bank_transfer_account_number,
		"iban": settings.bank_transfer_iban,
		"swift": settings.bank_transfer_swift,
		"reference": so.get("payment_reference"),
		"amount": money(so.get("grand_total")),
		"currency": so.get("currency") or "LYD",
		"deadline": iso(deadline),
		"deadline_hours": cint(settings.bank_transfer_deadline_hours),
		"expired": expired,
		"status": "paid" if stage not in ("Draft", "Pending Payment", "Expired") else (
			"expired" if stage == "Expired" or expired else "pending"
		),
		"note": _("The order is confirmed only after Finance verifies the bank credit."),
	}


def payment_instructions(name: str, token: str | None = None) -> dict:
	if not frappe.db.exists("Sales Order", name):
		not_found("order_not_found", _("Order not found."))
	so = frappe.get_doc("Sales Order", name)
	if not _can_access(so, token):
		fail("forbidden", _("You cannot view this order."), frappe.PermissionError)
	if so.get("payment_method") != "Bank Transfer":
		fail("no_payment_instructions", _("This order does not use bank transfer."))
	return {"order": so.name, **_instructions(so)}


def cancel_order(name: str, token: str | None = None, reason: str | None = None) -> dict:
	so = frappe.get_doc("Sales Order", name)
	if not _can_access(so, token):
		fail("forbidden", _("You cannot cancel this order."), frappe.PermissionError)
	if so.docstatus != 1:
		fail("not_cancellable", _("This order cannot be cancelled."))
	stage = so.get("order_stage")
	if stage not in CANCELLABLE_STAGES:
		fail("not_cancellable", _("This order has already been dispatched."))
	so.flags.ignore_permissions = True
	so.cancel()
	so.reload()
	payload = serialize_order(so)
	payload["tracking_token"] = order_token(so.name)
	return payload


# ---------------------------------------------------------------------------
# OTP helpers (used by the auth API)
# ---------------------------------------------------------------------------
def _otp_verified_key(phone: str) -> str:
	return frappe.cache.make_key(f"ratiq:otp-verified:{phone}")
