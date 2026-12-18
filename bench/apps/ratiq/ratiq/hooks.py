app_name = "ratiq"
app_title = "Ratiq"
app_publisher = "Ratiq"
app_description = "Ratiq electronics e-commerce, blended pricing engine, OMS and courier integration"
app_email = "moha@example.com"
app_license = "gpl-3.0"

required_apps = ["frappe/erpnext"]

# ---------------------------------------------------------------------------
# Desk assets
# ---------------------------------------------------------------------------
app_include_css = "/assets/ratiq/css/ratiq.css"
doctype_js = {
	# Specification tags live in the main Item form section (see public/js/item.js).
	"Item": "public/js/item.js",
}

# ---------------------------------------------------------------------------
# Installation
# ---------------------------------------------------------------------------
after_install = "ratiq.setup.install.after_install"
after_migrate = ["ratiq.setup.install.after_migrate"]

# ---------------------------------------------------------------------------
# Document events
# ---------------------------------------------------------------------------
doc_events = {
	"*": {
		# Custom human-readable IDs (SIV-2612-0601, PIN-2612-0601,
		# COM-LAP-2612-0601 …).  See ratiq/naming/service.py.
		"autoname": "ratiq.naming.service.apply_custom_naming",
	},
	"Item": {
		"validate": "ratiq.overrides.item.validate_item",
	},
	"Item Group": {
		"validate": "ratiq.naming.service.set_item_group_code",
	},
	"Sales Order": {
		"validate": "ratiq.overrides.sales_order.validate_sales_order",
		"before_submit": "ratiq.overrides.sales_order.before_submit",
		"on_submit": "ratiq.overrides.sales_order.on_submit",
		"on_cancel": "ratiq.overrides.sales_order.on_cancel",
	},
	"Delivery Note": {
		"on_submit": "ratiq.overrides.delivery_note.on_submit",
	},
	"Payment Entry": {
		"on_submit": "ratiq.overrides.payment_entry.on_submit",
	},
	"Bank Transaction": {
		"on_update": "ratiq.overrides.bank_transaction.on_update",
	},
}

# ---------------------------------------------------------------------------
# Scheduled jobs
# ---------------------------------------------------------------------------
scheduler_events = {
	"cron": {
		# FX refresh cadence is configurable; the task itself exits early when
		# the FX API is disabled or the last successful fetch is recent enough.
		"*/15 * * * *": [
			"ratiq.tasks.refresh_fx_rates_scheduled",
		],
	},
	"hourly": [
		"ratiq.tasks.expire_unpaid_transfers",
		"ratiq.tasks.process_integration_outbox",
		"ratiq.tasks.expire_price_overrides",
		"ratiq.tasks.alert_stale_prices",
	],
	"daily": [
		"ratiq.tasks.reconcile_cod_receivables",
		"ratiq.tasks.daily_operations_digest",
	],
	"weekly": [
		"ratiq.tasks.recalculate_catalogue_prices_scheduled",
	],
}

# ---------------------------------------------------------------------------
# Fixtures (roles and workflow are created in setup/install.py so that custom
# fields can be created in the same transaction).
# ---------------------------------------------------------------------------
fixtures = []

# ---------------------------------------------------------------------------
# User data protection (GDPR / Law No. 6 of 2022 support)
# ---------------------------------------------------------------------------
user_data_fields = [
	{
		"doctype": "Customer",
		"filter_by": "name",
		"redact_fields": ["customer_name", "email_id", "mobile_no", "phone_verified"],
		"partial": 1,
	},
	{
		"doctype": "Address",
		"filter_by": "name",
		"redact_fields": ["address_line1", "address_line2", "phone", "email_id"],
		"partial": 1,
	},
]

# ---------------------------------------------------------------------------
# Jinja helpers for portal / email templates
# ---------------------------------------------------------------------------
jinja = {
	"methods": [
		"ratiq.utils.jinja.format_lyd",
	]
}
