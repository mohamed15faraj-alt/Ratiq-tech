"""Shared helpers for the storefront and admin HTTP API.

Every public function in this package is a whitelisted Frappe method and is
documented in ``API_CONTRACT.md`` at the repository root.

Conventions
-----------
* Successful calls return a JSON object inside Frappe's ``message`` envelope.
* Errors use ``frappe.throw`` with a stable ``[error_code]`` prefix inside the
  message, so the frontend can map them to localised strings.
* Money is returned as a number in LYD with two decimals. The backend never
  trusts prices, fees or totals sent by a client.
"""

from __future__ import annotations

import hashlib
import hmac
import json

import frappe
from frappe import _
from frappe.utils import cint, flt, nowdate

CURRENCY = "LYD"
DEFAULT_PAGE_SIZE = 20
MAX_PAGE_SIZE = 100

PAYMENT_METHODS = ("COD", "Bank Transfer")

ORDER_STAGES = (
	"Draft",
	"Pending Payment",
	"Confirmed",
	"Picking",
	"Dispatched",
	"Delivered",
	"Closed",
	"Expired",
	"Cancelled",
	"Delivery Failed",
	"Returned",
)

#: Roles allowed to use the admin API.  Administrator always passes.
STAFF_ROLES = (
	"System Manager",
	"Management",
	"Product Manager",
	"Pricing Manager",
	"Pricing Approver",
	"Warehouse Manager",
	"Customer Service",
	"Delivery Officer",
	"Finance Officer",
	"Finance Manager",
)

#: A customer who may cancel an order without staff help.
CANCELLABLE_STAGES = ("Draft", "Pending Payment", "Confirmed", "Picking")


# ---------------------------------------------------------------------------
# Errors
# ---------------------------------------------------------------------------
def fail(code: str, message: str, exc=frappe.ValidationError):
	"""Raise a translated error with a stable machine-readable code.

	The frontend receives ``"[code] message"`` in ``_server_messages`` and the
	exception class in ``exc_type`` (HTTP 417 for validation errors, 401/403/404/
	429 for the others).
	"""
	frappe.throw(f"[{code}] {message}", exc)


def not_found(code: str, message: str):
	fail(code, message, frappe.DoesNotExistError)


# ---------------------------------------------------------------------------
# Request parsing
# ---------------------------------------------------------------------------
def as_bool(value, default: bool = False) -> bool:
	if value is None or value == "":
		return default
	if isinstance(value, bool):
		return value
	return str(value).strip().lower() in {"1", "true", "yes", "on", "y"}


def as_json(value):
	"""Accept a JSON string, a dict or a list and return the decoded value."""
	if value is None or value == "":
		return None
	if isinstance(value, str):
		try:
			return json.loads(value)
		except (TypeError, ValueError):
			fail("invalid_argument", _("Expected valid JSON."))
	return value


def as_list(value) -> list:
	value = as_json(value)
	if value is None:
		return []
	if not isinstance(value, list):
		fail("invalid_argument", _("Expected a JSON list."))
	return value


def normalize_items(items) -> list[dict]:
	"""Validate and merge cart lines into ``[{item_code, qty}, ...]``."""
	items = as_list(items)
	if not items:
		fail("invalid_cart", _("The cart is empty."))

	merged: dict[str, float] = {}
	order: list[str] = []
	for row in items:
		if not isinstance(row, dict):
			fail("invalid_cart", _("Each cart line must be an object."))
		item_code = str(row.get("item_code") or row.get("item") or "").strip()
		if not item_code:
			fail("invalid_cart", _("Every cart line needs an item_code."))
		try:
			qty = flt(row.get("qty") or 0)
		except (TypeError, ValueError):
			fail("invalid_qty", _("Quantity must be a number."))
		if qty <= 0:
			fail("invalid_qty", _("Quantity must be greater than zero."))
		if qty > 999:
			fail("invalid_qty", _("Quantity is too large for one order."))
		if item_code not in merged:
			order.append(item_code)
		merged[item_code] = round(merged.get(item_code, 0) + qty, 3)

	return [{"item_code": code, "qty": merged[code]} for code in order]


def paginate(page=None, page_size=None) -> tuple[int, int, int]:
	page = max(1, cint(page) or 1)
	page_size = min(max(1, cint(page_size) or DEFAULT_PAGE_SIZE), MAX_PAGE_SIZE)
	return page, page_size, (page - 1) * page_size


def page_meta(total: int, page: int, page_size: int) -> dict:
	return {
		"total": int(total),
		"page": page,
		"page_size": page_size,
		"pages": max(1, (int(total) + page_size - 1) // page_size) if total else 0,
		"has_next": page * page_size < int(total),
	}


# ---------------------------------------------------------------------------
# Money / dates
# ---------------------------------------------------------------------------
def money(value, places: int = 2) -> float:
	return round(flt(value or 0), places)


def iso(value):
	if not value:
		return None
	return str(value)


# ---------------------------------------------------------------------------
# Authentication helpers
# ---------------------------------------------------------------------------
def require_login():
	if not frappe.session.user or frappe.session.user == "Guest":
		fail("login_required", _("Please sign in to continue."), frappe.AuthenticationError)
	return frappe.session.user


def current_customer(user: str | None = None):
	"""Return the ERPNext Customer linked to the signed-in user, if any."""
	user = user or frappe.session.user
	if not user or user == "Guest":
		return None

	email = frappe.db.get_value("User", user, "email") or user
	customer = None
	if email:
		customer = frappe.db.get_value(
			"Customer",
			{"email_id": email},
			["name", "customer_name", "email_id", "mobile_no", "preferred_language", "customer_primary_address"],
			as_dict=True,
		)
	if customer:
		return customer

	# Fall back to the user id when it is itself an e-mail address.
	customer = frappe.db.get_value(
		"Customer",
		{"email_id": user},
		["name", "customer_name", "email_id", "mobile_no", "preferred_language", "customer_primary_address"],
		as_dict=True,
	)
	return customer


def user_roles(user: str | None = None) -> list[str]:
	user = user or frappe.session.user
	if not user or user == "Guest":
		return []
	return list(frappe.get_roles(user))


def require_staff(*roles: str) -> str:
	"""Require a signed-in staff user. Administrator bypasses the role check."""
	user = require_login()
	if user == "Administrator":
		return user
	allowed = set(roles or STAFF_ROLES)
	if allowed.isdisjoint(user_roles(user)):
		fail("forbidden", _("You do not have permission to perform this action."), frappe.PermissionError)
	return user


def is_staff(user: str | None = None) -> bool:
	user = user or frappe.session.user
	if user == "Administrator":
		return True
	if not user or user == "Guest":
		return False
	return not set(STAFF_ROLES).isdisjoint(user_roles(user))


# ---------------------------------------------------------------------------
# Rate limiting (Redis backed, best effort)
# ---------------------------------------------------------------------------
def client_ip() -> str:
	if hasattr(frappe.local, "request") and frappe.local.request:
		return (
			frappe.local.request.headers.get("X-Forwarded-For", "").split(",")[0].strip()
			or frappe.local.request.remote_addr
			or "unknown"
		)
	return "in-process"


def check_rate_limit(bucket: str, limit: int, window_seconds: int, identifier: str | None = None):
	"""Reject the request with HTTP 429 once ``limit`` hits in the window."""
	ident = identifier or client_ip()
	key = frappe.cache.make_key(f"ratiq:rate:{bucket}:{ident}")
	try:
		current = cint(frappe.cache.get_value(key) or 0)
	except Exception:  # noqa: BLE001 - never fail the request because cache is down
		return
	if current >= limit:
		fail(
			"rate_limited",
			_("Too many attempts. Please wait a few minutes and try again."),
			frappe.TooManyRequestsError,
		)
	try:
		frappe.cache.set_value(key, current + 1, expires_in_sec=window_seconds)
	except Exception:  # noqa: BLE001
		pass


# ---------------------------------------------------------------------------
# Guest order tokens (stateless, HMAC signed)
# ---------------------------------------------------------------------------
def _token_secret() -> bytes:
	secret = (
		frappe.conf.get("encryption_key")
		or frappe.conf.get("secret_key")
		or "ratiq-development-secret"
	)
	return str(secret).encode()


def order_token(order_name: str) -> str:
	return hmac.new(_token_secret(), f"order:{order_name}".encode(), hashlib.sha256).hexdigest()[:40]


def verify_order_token(order_name: str, token: str | None) -> bool:
	if not token:
		return False
	return hmac.compare_digest(order_token(order_name), str(token))


# ---------------------------------------------------------------------------
# Misc
# ---------------------------------------------------------------------------
def storefront_settings():
	return frappe.get_cached_doc("Ratiq Settings")


def pricing_settings():
	return frappe.get_cached_doc("Pricing Settings")


def now_iso():
	from frappe.utils import now_datetime

	return str(now_datetime())


def today():
	return nowdate()
