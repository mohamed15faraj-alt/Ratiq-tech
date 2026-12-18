"""One-off, idempotent site bootstrap.

Run after the app is installed on a fresh site::

    bench --site shop.localhost execute ratiq.setup.site_setup.bootstrap

It creates the company (with ERPNext's standard fixture set), the Ratiq
warehouses and the dedicated accounts used by COD and bank-transfer flows.
"""

from __future__ import annotations

import frappe
from frappe import _
from frappe.utils import getdate, nowdate

DEFAULT_COMPANY = "Ratiq IT"
DEFAULT_ABBR = "RIT"

WAREHOUSES = (
	{"warehouse_name": "Main - Sellable"},
	{"warehouse_name": "Quarantine / Inspection"},
	{"warehouse_name": "Damaged / Write-off"},
	{"warehouse_name": "In Transit", "warehouse_type": "Transit"},
)

ACCOUNTS = (
	{
		"field": "courier_receivable_account",
		"account_name": "Courier Receivable - COD",
		"root_type": "Asset",
		"account_type": "Receivable",
		"parents": ("Current Assets", "Accounts Receivable"),
	},
	{
		"field": "bank_transfer_clearing_account",
		"account_name": "Bank Transfer Clearing",
		"root_type": "Asset",
		"account_type": "Bank",
		"parents": ("Current Assets", "Bank Accounts"),
	},
	{
		"field": "courier_fees_account",
		"account_name": "Courier Fees Expense",
		"root_type": "Expense",
		"account_type": "",
		"parents": ("Direct Expenses", "Expenses", "Indirect Expenses"),
	},
	{
		"field": "payment_fees_account",
		"account_name": "Payment / Bank Fees Expense",
		"root_type": "Expense",
		"account_type": "",
		"parents": ("Indirect Expenses", "Expenses", "Direct Expenses"),
	},
	{
		"field": "returns_account",
		"account_name": "Returns & Refunds",
		"root_type": "Expense",
		"account_type": "",
		"parents": ("Direct Expenses", "Expenses", "Indirect Expenses"),
	},
	{
		"field": "fx_variance_account",
		"account_name": "FX / Price Variance",
		"root_type": "Expense",
		"account_type": "",
		"parents": ("Indirect Expenses", "Expenses", "Direct Expenses"),
	},
)


def bootstrap(
	company_name: str = DEFAULT_COMPANY,
	company_abbr: str = DEFAULT_ABBR,
	country: str = "Libya",
	currency: str = "LYD",
	chart_of_accounts: str = "Standard",
):
	"""Create/refresh everything the backend needs on a site."""
	frappe.flags.in_bootstrap = True

	company = _ensure_company(
		company_name, company_abbr, country, currency, chart_of_accounts
	)
	_ensure_currency(currency)
	warehouses = _ensure_warehouses(company)
	accounts = _ensure_accounts(company, currency)
	_update_settings(company, warehouses, accounts)
	_configure_stock(warehouses["main"])
	_configure_selling()

	frappe.db.commit()
	frappe.clear_cache()
	frappe.flags.in_bootstrap = False
	print(f"ratiq bootstrap complete for {company} ({company_abbr})")
	return {"company": company, "warehouses": warehouses, "accounts": accounts}


def _ensure_company(company_name, company_abbr, country, currency, chart_of_accounts) -> str:
	existing = frappe.db.get_value("Company", {"company_name": company_name}, "name")
	if existing:
		return existing

	from erpnext.setup.setup_wizard.operations import install_fixtures

	# Reuse ERPNext's own fixture/company setup so masters (UOMs, item groups,
	# territories, address template) are complete and consistent.
	install_fixtures.install(country)

	year = getdate(nowdate()).year
	args = frappe._dict(
		{
			"company_name": company_name,
			"company_abbr": company_abbr,
			"country": country,
			"currency": currency,
			"chart_of_accounts": chart_of_accounts,
			"domain": "Distribution",
			"fy_start_date": f"{year}-01-01",
			"fy_end_date": f"{year}-12-31",
		}
	)
	install_fixtures.install_company(args)
	install_fixtures.install_defaults(args)
	return frappe.db.get_value("Company", {"company_name": company_name}, "name")


def _ensure_currency(currency: str):
	if not frappe.db.exists("Currency", currency):
		frappe.throw(_("Currency {0} does not exist in ERPNext").format(currency))
	frappe.db.set_value("Currency", currency, "enabled", 1)
	frappe.db.set_value("Currency", "USD", "enabled", 1)


def _ensure_warehouses(company: str) -> dict[str, str]:
	result = {}
	parent = frappe.db.get_value(
		"Warehouse",
		{"company": company, "is_group": 1, "warehouse_name": "All Warehouses"},
		"name",
	)
	for spec in WAREHOUSES:
		name = frappe.db.get_value(
			"Warehouse",
			{"company": company, "warehouse_name": spec["warehouse_name"]},
			"name",
		)
		if not name:
			doc = frappe.get_doc(
				{
					"doctype": "Warehouse",
					"warehouse_name": spec["warehouse_name"],
					"company": company,
					"is_group": 0,
					"parent_warehouse": parent,
					"warehouse_type": spec.get("warehouse_type"),
				}
			)
			doc.insert(ignore_permissions=True)
			name = doc.name
		result[_warehouse_key(spec["warehouse_name"])] = name

	# Legacy/default warehouses created by ERPNext are kept but not used.
	result.setdefault("main", result.get("main_sellable"))
	return result


def _warehouse_key(warehouse_name: str) -> str:
	return (
		warehouse_name.lower()
		.replace(" - ", "_")
		.replace(" / ", "_")
		.replace(" ", "_")
		.replace("/", "_")
		.replace("-", "_")
	)


def _ensure_accounts(company: str, currency: str) -> dict[str, str | None]:
	result = {}
	for spec in ACCOUNTS:
		account = frappe.db.get_value(
			"Account",
			{"company": company, "account_name": spec["account_name"]},
			"name",
		)
		if not account:
			parent = _find_parent_account(company, spec["root_type"], spec["parents"])
			if not parent:
				frappe.log_error(
					f"No parent account found for {spec['account_name']}",
					"ratiq.setup",
				)
				result[spec["field"]] = None
				continue
			doc = frappe.get_doc(
				{
					"doctype": "Account",
					"account_name": spec["account_name"],
					"parent_account": parent,
					"company": company,
					"is_group": 0,
					"account_type": spec["account_type"] or None,
					"account_currency": currency,
				}
			)
			doc.insert(ignore_permissions=True)
			account = doc.name
		result[spec["field"]] = account
	return result


def _find_parent_account(company: str, root_type: str, preferred_names) -> str | None:
	for name in preferred_names:
		parent = frappe.db.get_value(
			"Account",
			{"company": company, "is_group": 1, "account_name": name},
			"name",
		)
		if parent:
			return parent
	return frappe.db.get_value(
		"Account",
		{"company": company, "is_group": 1, "root_type": root_type},
		"name",
		order_by="lft",
	)


def _update_settings(company: str, warehouses: dict, accounts: dict):
	settings = frappe.get_single("Ratiq Settings")
	settings.flags.ignore_permissions = True
	settings.main_warehouse = warehouses.get("main_sellable")
	settings.quarantine_warehouse = warehouses.get("quarantine_inspection")
	settings.damaged_warehouse = warehouses.get("damaged_write_off")
	settings.in_transit_warehouse = warehouses.get("in_transit")
	for field, value in accounts.items():
		if value:
			settings.set(field, value)
	settings.enable_cod = 1
	settings.enable_bank_transfer = 1
	settings.save(ignore_permissions=True)


def _configure_stock(main_warehouse: str | None):
	stock = frappe.get_single("Stock Settings")
	stock.flags.ignore_permissions = True
	stock.enable_stock_reservation = 1
	stock.auto_reserve_stock_for_sales_order_on_purchase = 0
	if main_warehouse:
		stock.default_warehouse = main_warehouse
	stock.save(ignore_permissions=True)


def _configure_selling():
	from ratiq.setup.install import ensure_price_list

	ensure_price_list()
