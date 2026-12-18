"""Courier settlement import and accounting.

Providers may not expose a COD statement. The fallback is a CSV with columns::

    tracking_no, cod_due, cod_collected, courier_fee, remitted

Rows are matched to Delivery Notes by tracking number (or explicit
``delivery_note`` column). Any difference stays open and is flagged.
"""

from __future__ import annotations

import csv
import io

import frappe
from frappe import _
from frappe.utils import flt, nowdate

EXPECTED_COLUMNS = {"tracking_no", "cod_due", "cod_collected", "courier_fee", "remitted"}


def import_settlement_csv(
	content: str | bytes,
	*,
	provider: str,
	statement_no: str,
	period_from=None,
	period_to=None,
):
	if isinstance(content, bytes):
		content = content.decode("utf-8-sig")

	reader = csv.DictReader(io.StringIO(content))
	if not reader.fieldnames:
		frappe.throw(_("The settlement CSV is empty"))

	normalised = {name.strip().lower(): name for name in reader.fieldnames if name}
	if not {"tracking_no", "remitted"}.issubset(normalised):
		frappe.throw(
			_("CSV must contain at least tracking_no and remitted columns. Found: {0}").format(
				", ".join(normalised)
			)
		)

	doc = frappe.get_doc(
		{
			"doctype": "Courier Settlement",
			"courier_provider": provider,
			"statement_no": statement_no,
			"period_from": period_from,
			"period_to": period_to,
			"approval_status": "Pending",
			"items": [],
		}
	)

	unmatched = []
	for row in reader:
		def get(key, default=0):
			actual = normalised.get(key)
			return row.get(actual) if actual else default

		tracking_no = (get("tracking_no", "") or "").strip()
		delivery_note = (get("delivery_note", "") or "").strip() or None
		if not delivery_note and tracking_no:
			delivery_note = frappe.db.get_value(
				"Delivery Note", {"courier_tracking_no": tracking_no}, "name"
			)

		if not delivery_note:
			unmatched.append(tracking_no or "?")
			continue

		doc.append(
			"items",
			{
				"delivery_note": delivery_note,
				"tracking_no": tracking_no,
				"cod_due": flt(get("cod_due", 0)),
				"cod_collected": flt(get("cod_collected", 0)),
				"courier_fee": flt(get("courier_fee", 0)),
				"remitted": flt(get("remitted", 0)),
			},
		)

	if not doc.items:
		frappe.throw(_("No settlement rows matched a Delivery Note"))

	doc.insert(ignore_permissions=True)
	return {
		"settlement": doc.name,
		"rows": len(doc.items),
		"unmatched": unmatched,
		"variance": doc.variance,
	}


def post_settlement_payment(settlement):
	"""Post Dr Bank/Dr Fees/Dr Variance, Cr Courier Receivable for a settlement."""
	if settlement.get("journal_entry"):
		return settlement.journal_entry

	settings = frappe.get_cached_doc("Ratiq Settings")
	bank_account = settings.cod_settlement_bank_account
	receivable = settings.courier_receivable_account
	fees_account = settings.courier_fees_account
	variance_account = settings.fx_variance_account

	missing = [
		label
		for label, value in (
			("COD Settlement Bank Account", bank_account),
			("Courier Receivable - COD", receivable),
			("Courier Fees Expense", fees_account),
			("FX / Price Variance", variance_account),
		)
		if not value
	]
	if missing:
		frappe.log_error(
			f"Courier settlement {settlement.name} not posted; missing accounts: {', '.join(missing)}",
			"ratiq.courier.settlement",
		)
		return None

	company = frappe.db.get_value("Account", receivable, "company")
	if not company:
		return None

	amount_remitted = flt(settlement.amount_remitted)
	fees = flt(settlement.delivery_fees)
	other_deductions = flt(settlement.other_deductions)
	variance = flt(settlement.variance)

	if amount_remitted <= 0 and fees <= 0 and variance <= 0:
		return None

	je = frappe.get_doc(
		{
			"doctype": "Journal Entry",
			"voucher_type": "Journal Entry",
			"company": company,
			"posting_date": nowdate(),
			"cheque_no": settlement.statement_no,
			"cheque_date": nowdate(),
			"user_remark": f"Courier settlement {settlement.name} ({settlement.courier_provider})",
			"accounts": [],
		}
	)

	if amount_remitted:
		je.append(
			"accounts",
			{
				"account": bank_account,
				"debit_in_account_currency": amount_remitted,
			},
		)
	if fees:
		je.append(
			"accounts",
			{
				"account": fees_account,
				"debit_in_account_currency": fees,
			},
		)

	# Positive variance = shortfall (debit expense); negative = overpayment (credit).
	total_variance_debit = variance + other_deductions
	if total_variance_debit > 0:
		je.append(
			"accounts",
			{
				"account": variance_account,
				"debit_in_account_currency": total_variance_debit,
			},
		)
	elif total_variance_debit < 0:
		je.append(
			"accounts",
			{
				"account": variance_account,
				"credit_in_account_currency": abs(total_variance_debit),
			},
		)

	je.append(
		"accounts",
		{
			"account": receivable,
			"credit_in_account_currency": flt(settlement.cod_collected),
		},
	)

	je.insert(ignore_permissions=True)
	je.submit()
	settlement.db_set("journal_entry", je.name, update_modified=False)
	return je.name


def cod_receivable_balance(company: str | None = None):
	settings = frappe.get_cached_doc("Ratiq Settings")
	account = settings.courier_receivable_account
	if not account:
		return 0
	from erpnext.accounts.utils import get_balance_on

	return get_balance_on(account=account, company=company)