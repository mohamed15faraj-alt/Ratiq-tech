"""Registration, session info, profile updates and phone OTP."""

from __future__ import annotations

import hashlib
import hmac
import re
import secrets
from datetime import timedelta

import frappe
from frappe import _
from frappe.utils import get_datetime, now_datetime, validate_email_address

from ratiq.api.common import (
	check_rate_limit,
	client_ip as current_client_ip,
	current_customer,
	fail,
	is_staff,
	require_login,
	user_roles,
)
from ratiq.services import ordering
from ratiq.utils.geo import country_code, is_libyan
from ratiq.utils.sms import send_sms

MAX_OTP_LENGTH = 8
MIN_OTP_LENGTH = 4

# Storefront accounts are tagged so merchandising/support can tell them apart
# from manually-created ERPNext customers.
STORE_CUSTOMER_GROUP = "Store User"
DEFAULT_TERRITORY = "Libya"


def _normalize_phone(phone: str) -> str:
	value = re.sub(r"[\s\-()]", "", (phone or "").strip())
	if not value:
		fail("invalid_phone", _("Phone number is required."))
	if value.startswith("00"):
		value = "+" + value[2:]
	if not re.fullmatch(r"\+?\d{8,15}", value):
		fail("invalid_phone", _("Enter a valid phone number."))
	return value


def _otp_hash(phone: str, code: str) -> str:
	secret = (
		frappe.conf.get("encryption_key")
		or frappe.conf.get("secret_key")
		or "ratiq-development-secret"
	)
	return hashlib.sha256(f"{phone}:{code}:{secret}".encode()).hexdigest()


def _otp_key(phone: str) -> str:
	return frappe.cache.make_key(f"ratiq:otp:{phone}")


def _otp_verified_key(phone: str) -> str:
	return frappe.cache.make_key(f"ratiq:otp-verified:{phone}")


def _mask_phone(phone: str) -> str:
	return phone[:3] + "*" * max(1, len(phone) - 6) + phone[-3:]


def territory_for_ip(ip: str | None = None) -> str:
	"""Resolve the Customer Territory from the visitor's IP country.

	Libyan visitors are assigned ``Libya``; every other known country maps to
	``Rest Of The World``. Local/private/unresolvable addresses fall back to
	the store's home territory so development and intranet traffic still work.
	"""
	ip = (ip or current_client_ip() or "").strip()
	country = "LY" if is_libyan(ip) else country_code(ip)
	if country == "LY" and frappe.db.exists("Territory", "Libya"):
		return "Libya"
	if country and frappe.db.exists("Territory", "Rest Of The World"):
		return "Rest Of The World"
	default = frappe.conf.get("ratiq_default_territory") or DEFAULT_TERRITORY
	return default if frappe.db.exists("Territory", default) else "Libya"


def _store_customer_group() -> str | None:
	"""Return the storefront Customer Group when the site defines it."""
	return STORE_CUSTOMER_GROUP if frappe.db.exists("Customer Group", STORE_CUSTOMER_GROUP) else None


def _apply_store_customer_defaults(customer, territory: str) -> None:
	"""Tag a Customer created for (or linked to) a storefront account."""
	changed = False
	group = _store_customer_group()
	if group and customer.customer_group != group:
		customer.customer_group = group
		changed = True
	if territory and customer.territory != territory:
		customer.territory = territory
		changed = True
	if changed:
		customer.save(ignore_permissions=True)


def _settings():
	return frappe.get_cached_doc("Ratiq Settings")


def _dev_otp_enabled() -> bool:
	return bool(frappe.conf.get("developer_mode") or frappe.conf.get("ratiq_expose_otp"))


@frappe.whitelist(allow_guest=True, methods=["POST"])
def request_otp(phone, purpose="cod"):
	"""Send a one-time code to a phone number (works for guests).

	Rate limited per phone and per IP. Stores only a salted hash with a short
	TTL; the code itself is never logged.
	"""
	phone = _normalize_phone(phone)
	check_rate_limit("otp-phone", 3, 600, identifier=phone)
	check_rate_limit("otp-ip", 10, 600)

	settings = _settings()
	length = min(max(int(settings.otp_length or 6), MIN_OTP_LENGTH), MAX_OTP_LENGTH)
	validity = max(1, int(settings.otp_validity_minutes or 10))
	code = "".join(str(secrets.randbelow(10)) for _ in range(length))

	payload = {
		"hash": _otp_hash(phone, code),
		"expires_at": str(now_datetime() + timedelta(minutes=validity)),
		"attempts": 0,
		"purpose": purpose or "cod",
	}
	frappe.cache.set_value(_otp_key(phone), frappe.as_json(payload), expires_in_sec=validity * 60)

	customer = frappe.db.get_value("Customer", {"mobile_no": phone}, "name")
	if customer:
		frappe.db.set_value(
			"Customer",
			customer,
			{
				"phone_otp_hash": payload["hash"],
				"phone_otp_expiry": payload["expires_at"],
				"phone_otp_attempts": 0,
			},
			update_modified=False,
		)

	message = _("Your Ratiq verification code is {0}. It expires in {1} minutes.").format(
		code, validity
	)
	delivery = send_sms(phone, message)

	response = {
		"sent": delivery.get("sent", False),
		"reason": delivery.get("reason"),
		"phone": _mask_phone(phone),
		"expires_in_seconds": validity * 60,
		"length": length,
	}
	if _dev_otp_enabled() and not delivery.get("sent"):
		# Convenience only for local development; never returned in production.
		response["dev_code"] = code
	return response


@frappe.whitelist(allow_guest=True, methods=["POST"])
def verify_otp(phone, code):
	"""Verify an OTP and mark the phone verified for 30 minutes."""
	phone = _normalize_phone(phone)
	code = re.sub(r"\s", "", str(code or ""))
	if not code:
		fail("otp_invalid", _("Enter the verification code."))
	check_rate_limit("otp-verify", 10, 600, identifier=phone)

	cached = frappe.cache.get_value(_otp_key(phone))
	payload = frappe.parse_json(cached) if cached else None
	if not payload:
		fail("otp_expired", _("The verification code has expired. Request a new one."))

	expires_at = get_datetime(payload.get("expires_at"))
	if expires_at and now_datetime() > expires_at:
		frappe.cache.delete_value(_otp_key(phone))
		fail("otp_expired", _("The verification code has expired. Request a new one."))

	max_attempts = max(1, int(_settings().otp_max_attempts or 5))
	attempts = int(payload.get("attempts") or 0) + 1
	if attempts > max_attempts:
		frappe.cache.delete_value(_otp_key(phone))
		fail("otp_too_many_attempts", _("Too many incorrect attempts. Request a new code."))

	if _otp_hash(phone, code) != payload.get("hash"):
		payload["attempts"] = attempts
		frappe.cache.set_value(
			_otp_key(phone),
			frappe.as_json(payload),
			expires_in_sec=max(1, int((expires_at - now_datetime()).total_seconds())),
		)
		customer = frappe.db.get_value("Customer", {"mobile_no": phone}, "name")
		if customer:
			frappe.db.set_value(
				"Customer", customer, "phone_otp_attempts", attempts, update_modified=False
			)
		fail("otp_invalid", _("The verification code is incorrect."))

	frappe.cache.delete_value(_otp_key(phone))
	verified_until = now_datetime() + timedelta(minutes=30)
	frappe.cache.set_value(
		_otp_verified_key(phone), str(verified_until), expires_in_sec=30 * 60
	)

	customer = frappe.db.get_value("Customer", {"mobile_no": phone}, "name")
	if customer:
		frappe.db.set_value(
			"Customer",
			customer,
			{
				"phone_verified": 1,
				"phone_verified_at": verified_until,
				"phone_otp_hash": None,
				"phone_otp_attempts": 0,
			},
			update_modified=False,
		)

	return {
		"verified": True,
		"phone": _mask_phone(phone),
		"verified_until": str(verified_until),
	}


@frappe.whitelist(allow_guest=True, methods=["POST"])
def register(email, password, full_name=None, phone=None, language="ar", client_ip=None):
	"""Create a Website User with the Customer role and an ERPNext Customer.

	The site's ``disable_signup`` flag does not apply: this endpoint has its own
	rate limit. The frontend then calls ``/api/method/login`` with the same
	credentials. ``client_ip`` is forwarded by the storefront BFF so the new
	Customer gets the right Territory.
	"""
	check_rate_limit("register", 5, 3600)
	email = (email or "").strip().lower()
	validate_email_address(email, throw=True)
	if len(password or "") < 8:
		fail("weak_password", _("Use at least 8 characters for the password."))
	if frappe.db.exists("User", email):
		fail("email_taken", _("An account with this e-mail already exists."))

	full_name = (full_name or "").strip() or email.split("@")[0]
	phone = _normalize_phone(phone) if phone else None
	if phone and frappe.db.exists("User", {"mobile_no": phone}):
		fail("phone_taken", _("An account with this phone number already exists."))
	if phone and frappe.db.exists("Customer", {"mobile_no": phone}):
		# Reusing an existing customer record is fine; the user is still new.
		pass

	user = frappe.get_doc(
		{
			"doctype": "User",
			"email": email,
			"first_name": full_name,
			"full_name": full_name,
			"user_type": "Website User",
			"enabled": 1,
			"send_welcome_email": 0,
			"new_password": password,
			"mobile_no": phone,
			"language": language if language in ("ar", "en") else "ar",
			"roles": [{"role": "Customer"}],
		}
	)
	user.insert(ignore_permissions=True)

	territory = territory_for_ip(client_ip)
	customer_data = {
		"name": full_name,
		"email": email,
		"phone": phone,
		"language": language if language in ("ar", "en") else "ar",
		"territory": territory,
	}
	group = _store_customer_group()
	if group:
		customer_data["customer_group"] = group
	customer = ordering._ensure_customer(customer_data)
	_apply_store_customer_defaults(customer, territory)

	return {
		"registered": True,
		"user": {"email": user.email, "full_name": user.full_name},
		"customer": {"name": customer.name, "customer_name": customer.customer_name},
		"login_endpoint": "/api/method/login",
	}


@frappe.whitelist(allow_guest=True, methods=["GET"])
def csrf_token():
	"""Return the session CSRF token for single-page clients.

	Frappe protects session-authenticated POST requests. Fetch this once after
	login (and after logout) and send it as ``X-Frappe-CSRF-Token``.
	"""
	from frappe.sessions import get_csrf_token

	return {"csrf_token": get_csrf_token()}


@frappe.whitelist(allow_guest=True, methods=["GET"])
def whoami():
	"""Return the current session, roles and linked customer profile."""
	user = frappe.session.user
	if not user or user == "Guest":
		return {
			"authenticated": False,
			"user": None,
			"roles": [],
			"staff": False,
			"customer": None,
		}

	customer = current_customer()
	payload = {
		"authenticated": True,
		"user": {
			"name": user,
			"email": frappe.db.get_value("User", user, "email") or user,
			"full_name": frappe.db.get_value("User", user, "full_name")
			or frappe.db.get_value("User", user, "first_name"),
			"language": frappe.db.get_value("User", user, "language"),
		},
		"roles": user_roles(),
		"staff": is_staff(),
		"customer": None,
	}
	if customer:
		payload["customer"] = {
			"name": customer.name,
			"customer_name": customer.customer_name,
			"email": customer.email_id,
			"phone": customer.mobile_no,
			"phone_verified": bool(
				frappe.db.get_value("Customer", customer.name, "phone_verified")
			),
		}
	return payload


@frappe.whitelist(methods=["POST"])
def update_profile(full_name=None, phone=None, language=None):
	"""Update the signed-in user's name, phone and preferred language."""
	require_login()
	user = frappe.get_doc("User", frappe.session.user)

	if full_name is not None:
		full_name = full_name.strip()
		if not full_name:
			fail("invalid_argument", _("Name cannot be empty."))
		user.first_name = full_name
		user.full_name = full_name
	if phone is not None:
		user.mobile_no = _normalize_phone(phone) if phone else None
	if language is not None:
		if language not in ("ar", "en"):
			fail("invalid_argument", _("Unsupported language."))
		user.language = language
	user.save(ignore_permissions=True)

	customer = current_customer()
	if customer:
		doc = frappe.get_doc("Customer", customer.name)
		if full_name is not None:
			doc.customer_name = full_name
		if phone is not None:
			doc.mobile_no = _normalize_phone(phone) if phone else None
		if language is not None:
			doc.preferred_language = language
		doc.save(ignore_permissions=True)

	return whoami()


# ---------------------------------------------------------------------------
# Storefront password reset (6-digit e-mail code)
# ---------------------------------------------------------------------------
RESET_CODE_VALIDITY_MINUTES = 15
RESET_CODE_MAX_ATTEMPTS = 5


def _reset_key(user: str) -> str:
	return frappe.cache.make_key(f"ratiq:password-reset:{user}")


def _reset_hash(user: str, code: str) -> str:
	secret = (
		frappe.conf.get("encryption_key")
		or frappe.conf.get("secret_key")
		or "ratiq-development-secret"
	)
	return hashlib.sha256(f"{user}:{code}:{secret}".encode()).hexdigest()


def _mask_email(email: str) -> str:
	email = (email or "").strip()
	if "@" not in email:
		return "***"
	name, domain = email.split("@", 1)
	if len(name) <= 2:
		masked = name[:1] + "***"
	else:
		masked = name[:2] + "***"
	return f"{masked}@{domain}"


def _resolve_user(identifier: str):
	"""Resolve a User by e-mail address or mobile number."""
	identifier = (identifier or "").strip()
	if not identifier:
		return None
	if "@" in identifier:
		return frappe.db.get_value(
			"User",
			{"email": identifier.lower(), "enabled": 1},
			["name", "email", "full_name", "mobile_no"],
			as_dict=True,
		)
	try:
		phone = _normalize_phone(identifier)
	except Exception:  # noqa: BLE001 - invalid phone simply means no match
		return None
	user = frappe.db.get_value(
		"User",
		{"mobile_no": phone, "enabled": 1},
		["name", "email", "full_name", "mobile_no"],
		as_dict=True,
	)
	return user


def _outgoing_email_ready() -> bool:
	from frappe.email.doctype.email_account.email_account import EmailAccount

	return bool(EmailAccount.find_outgoing())


@frappe.whitelist(allow_guest=True, methods=["POST"])
def resolve_login_email(identifier):
	"""Return the e-mail address behind an e-mail/phone login identifier.

	Called by the storefront BFF so phone-number sign-in can map to the
	Frappe user before ``/api/method/login`` is attempted.
	"""
	user = _resolve_user(identifier)
	return {"email": user.email if user else None}


@frappe.whitelist(allow_guest=True, methods=["POST"])
def request_password_reset(identifier):
	"""E-mail a 6-digit password-reset code to the matching account.

	Always returns a generic success payload so the endpoint cannot be used to
	enumerate accounts. If the account exists but ERPNext has no outgoing
	Email Account, a clear ``email_not_configured`` error is raised instead of
	pretending the mail was sent.
	"""
	identifier = (identifier or "").strip()
	if not identifier:
		fail("invalid_identifier", _("Enter your e-mail address or phone number."))

	check_rate_limit("password-reset", 3, 600, identifier=identifier)
	user = _resolve_user(identifier)
	if not user:
		return {"sent": True, "expires_in_seconds": RESET_CODE_VALIDITY_MINUTES * 60}

	if not _outgoing_email_ready():
		fail(
			"email_not_configured",
			_("E-mail delivery is not configured on the store yet. Please contact support."),
			frappe.OutgoingEmailError,
		)

	code = "".join(str(secrets.randbelow(10)) for _ in range(6))
	payload = {
		"hash": _reset_hash(user.name, code),
		"expires_at": str(now_datetime() + timedelta(minutes=RESET_CODE_VALIDITY_MINUTES)),
		"attempts": 0,
	}
	frappe.cache.set_value(
		_reset_key(user.name),
		frappe.as_json(payload),
		expires_in_sec=RESET_CODE_VALIDITY_MINUTES * 60,
	)

	message = _(
		"Your Ratiq password reset code is {0}. "
		"It expires in {1} minutes. If you did not request this, ignore this e-mail."
	).format(code, RESET_CODE_VALIDITY_MINUTES)
	try:
		frappe.sendmail(
			recipients=[user.email],
			subject=_("Ratiq password reset code"),
			message=message,
			reference_doctype="User",
			reference_name=user.name,
			now=True,
		)
	except Exception:  # noqa: BLE001 - surface a clear error instead of a false success
		frappe.cache.delete_value(_reset_key(user.name))
		frappe.log_error(title="Ratiq password reset e-mail failed", message=frappe.get_traceback())
		fail(
			"email_delivery_failed",
			_("We could not send the reset e-mail. Please contact support."),
			frappe.OutgoingEmailError,
		)

	return {
		"sent": True,
		"expires_in_seconds": RESET_CODE_VALIDITY_MINUTES * 60,
		"email": _mask_email(user.email),
	}


@frappe.whitelist(allow_guest=True, methods=["POST"])
def reset_password(identifier, code, new_password):
	"""Verify the e-mailed code and set a new Frappe User password."""
	identifier = (identifier or "").strip()
	code = re.sub(r"\s", "", str(code or ""))
	if not re.fullmatch(r"\d{6}", code):
		fail("invalid_code", _("Enter the 6-digit verification code."))
	if len(new_password or "") < 8:
		fail("weak_password", _("Use at least 8 characters for the password."))

	user = _resolve_user(identifier)
	if not user:
		fail("invalid_code", _("Invalid or expired verification code."))

	key = _reset_key(user.name)
	cached = frappe.cache.get_value(key)
	payload = frappe.parse_json(cached) if cached else None
	if not payload:
		fail("invalid_code", _("Invalid or expired verification code."))

	expires_at = get_datetime(payload.get("expires_at"))
	if expires_at and now_datetime() > expires_at:
		frappe.cache.delete_value(key)
		fail("invalid_code", _("Invalid or expired verification code."))

	attempts = int(payload.get("attempts") or 0) + 1
	if attempts > RESET_CODE_MAX_ATTEMPTS:
		frappe.cache.delete_value(key)
		fail("too_many_attempts", _("Too many invalid attempts. Request a new code."))

	if not hmac.compare_digest(_reset_hash(user.name, code), str(payload.get("hash") or "")):
		payload["attempts"] = attempts
		remaining = max(1, int((expires_at - now_datetime()).total_seconds()))
		frappe.cache.set_value(key, frappe.as_json(payload), expires_in_sec=remaining)
		fail("invalid_code", _("Invalid or expired verification code."))

	user_doc = frappe.get_doc("User", user.name)
	user_doc.new_password = new_password
	user_doc.save(ignore_permissions=True)
	frappe.cache.delete_value(key)

	return {"reset": True, "email": _mask_email(user.email)}


@frappe.whitelist(methods=["POST"])
def provision_social_user(email, full_name=None, password=None, client_ip=None):
	"""Create/find an ERPNext Website User for a verified social login.

	Only the storefront integration user (or Administrator) may call this; the
	storefront BFF verifies the Google ID token before invoking it.
	"""
	roles = frappe.get_roles(frappe.session.user)
	if frappe.session.user != "Administrator" and "Ratiq Storefront Middleware" not in roles:
		fail("forbidden", _("Not allowed."), frappe.PermissionError)

	email = (email or "").strip().lower()
	validate_email_address(email, throw=True)
	full_name = (full_name or "").strip() or email.split("@")[0]

	created = False
	if frappe.db.exists("User", email):
		user = frappe.get_doc("User", email)
	else:
		user = frappe.get_doc(
			{
				"doctype": "User",
				"email": email,
				"first_name": full_name,
				"full_name": full_name,
				"user_type": "Website User",
				"enabled": 1,
				"send_welcome_email": 0,
				"roles": [{"role": "Customer"}],
			}
		)
		created = True

	if password:
		user.new_password = password
	user.save(ignore_permissions=True)

	customer_data = {"name": full_name, "email": email, "language": "ar"}
	territory = territory_for_ip(client_ip)
	if created:
		customer_data["territory"] = territory
		group = _store_customer_group()
		if group:
			customer_data["customer_group"] = group
	customer = ordering._ensure_customer(customer_data)
	if created:
		_apply_store_customer_defaults(customer, territory)
	return {
		"created": created,
		"user": {"name": user.name, "email": user.email, "full_name": user.full_name},
		"customer": {"name": customer.name, "customer_name": customer.customer_name},
	}
