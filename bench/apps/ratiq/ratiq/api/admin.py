"""Role-gated admin API for the operations dashboard.

All endpoints in this module call :func:`require_staff` first. Money exposed
here includes costs and margins, which is why it is never importable from the
storefront modules.
"""

from __future__ import annotations

import frappe
from frappe import _
from frappe.utils import add_days, cint, flt, get_first_day, getdate, nowdate

from ratiq.api.common import (
	ORDER_STAGES,
	as_bool,
	fail,
	money,
	not_found,
	page_meta,
	paginate,
	require_staff,
)
from ratiq.fx import service as fx_service
from ratiq.pricing import service as pricing
from ratiq.pricing.engine import PricingError
from ratiq.services import catalog
from ratiq.services import ordering

CATALOGUE_ROLES = ("Product Manager", "System Manager", "Management")
PRICING_ROLES = (
	"Pricing Manager",
	"Pricing Approver",
	"Finance Manager",
	"System Manager",
	"Management",
)
DELIVERY_ROLES = ("Delivery Officer", "Warehouse Manager", "System Manager", "Management")
SETTINGS_ROLES = ("System Manager", "Management", "Finance Manager")


# ---------------------------------------------------------------------------
# Dashboard
# ---------------------------------------------------------------------------
def _low_stock(threshold: int, limit: int = 10):
	settings = frappe.get_cached_doc("Ratiq Settings")
	warehouse = settings.main_warehouse
	wh = " and b.warehouse = %(warehouse)s" if warehouse else ""
	rows = frappe.db.sql(
		f"""
		select i.name as item_code,
		       i.item_name,
		       i.item_group,
		       coalesce(sum(b.actual_qty - b.reserved_qty), 0) as available_qty,
		       i.safety_stock
		  from `tabItem` i
		  left join tabBin b on b.item_code = i.name{wh}
		 where i.disabled = 0
		   and i.is_sales_item = 1
		   and i.is_stock_item = 1
		 group by i.name
		having available_qty <= %(threshold)s
		 order by available_qty asc, i.item_name asc
		 limit %(limit)s
		""",
		{"threshold": threshold, "limit": limit, "warehouse": warehouse} if warehouse else {"threshold": threshold, "limit": limit},
		as_dict=True,
	)
	for row in rows:
		row["available_qty"] = flt(row["available_qty"])
	return rows


@frappe.whitelist(methods=["GET"])
def dashboard(days=30):
	"""KPI snapshot for the admin landing page."""
	require_staff()
	company = ordering._company()
	today = nowdate()
	month_start = get_first_day(today)
	settings = frappe.get_cached_doc("Ratiq Settings")
	price_list = pricing.get_settings().price_list

	stats = frappe.db.sql(
		"""
		select
			count(*) as orders_total,
			coalesce(sum(grand_total), 0) as revenue_total,
			coalesce(sum(case when transaction_date = %(today)s then grand_total else 0 end), 0) as revenue_today,
			count(case when transaction_date = %(today)s then 1 end) as orders_today,
			coalesce(sum(case when transaction_date >= %(month_start)s then grand_total else 0 end), 0) as revenue_month,
			count(case when transaction_date >= %(month_start)s then 1 end) as orders_month,
			coalesce(avg(case when transaction_date >= %(month_start)s then grand_total end), 0) as aov_month
		  from `tabSales Order`
		 where docstatus = 1
		""",
		{"today": today, "month_start": month_start},
		as_dict=True,
	)[0]
	for key in ("revenue_total", "revenue_today", "revenue_month", "aov_month"):
		stats[key] = money(stats[key])

	by_stage = frappe.db.sql(
		"""
		select order_stage as stage, count(*) as orders, coalesce(sum(grand_total), 0) as amount
		  from `tabSales Order`
		 where docstatus = 1
		 group by order_stage
		 order by orders desc
		""",
		as_dict=True,
	)
	for row in by_stage:
		row["amount"] = money(row["amount"])

	by_payment = frappe.db.sql(
		"""
		select payment_method as method, count(*) as orders, coalesce(sum(grand_total), 0) as amount
		  from `tabSales Order`
		 where docstatus = 1 and transaction_date >= %(month_start)s
		 group by payment_method
		""",
		{"month_start": month_start},
		as_dict=True,
	)
	for row in by_payment:
		row["amount"] = money(row["amount"])

	pending = frappe.db.sql(
		"""
		select count(*) as orders, coalesce(sum(grand_total), 0) as amount
		  from `tabSales Order`
		 where docstatus = 1 and order_stage = 'Pending Payment'
		""",
		as_dict=True,
	)[0]
	pending["amount"] = money(pending["amount"])

	recent = frappe.get_all(
		"Sales Order",
		filters={"docstatus": ("<", 2)},
		fields=[
			"name",
			"customer_name",
			"order_stage",
			"payment_method",
			"grand_total",
			"currency",
			"transaction_date",
			"creation",
		],
		order_by="creation desc",
		limit=8,
		ignore_permissions=True,
	)
	for row in recent:
		row["grand_total"] = money(row["grand_total"])

	pending_transfers = frappe.get_all(
		"Sales Order",
		filters={"docstatus": 1, "order_stage": "Pending Payment"},
		fields=["name", "customer_name", "grand_total", "payment_reference", "payment_deadline"],
		order_by="payment_deadline asc",
		limit=6,
		ignore_permissions=True,
	)
	for row in pending_transfers:
		row["grand_total"] = money(row["grand_total"])

	total_items = frappe.db.count("Item", {"disabled": 0, "is_sales_item": 1})
	priced_items = frappe.db.sql(
		"select count(distinct item_code) as total from `tabItem Price` "
		"where selling = 1 and price_list = %s",
		(price_list,),
		as_dict=True,
	)[0].total
	missing_image = frappe.db.count(
		"Item",
		{"disabled": 0, "is_sales_item": 1, "image": ("in", ("", None))},
	)
	out_of_stock = frappe.db.sql(
		"""
		select count(*) as total from (
			select i.name
			  from `tabItem` i
			  left join tabBin b on b.item_code = i.name and b.warehouse = %(warehouse)s
			 where i.disabled = 0 and i.is_sales_item = 1 and i.is_stock_item = 1
			 group by i.name
			having coalesce(sum(b.actual_qty - b.reserved_qty), 0) <= 0
		) t
		""",
		{"warehouse": settings.main_warehouse},
		as_dict=True,
	)[0].total

	outbox = {
		row.status: row.total
		for row in frappe.db.sql(
			"select status, count(*) as total from `tabIntegration Outbox` group by status",
			as_dict=True,
		)
	}
	failed_outbox = outbox.get("Failed", 0) + outbox.get("Dead Letter", 0)

	try:
		pricing_data = pricing.get_pricing_dashboard()
	except Exception as exc:  # noqa: BLE001 - dashboard must not fail
		pricing_data = {"error": str(exc)}

	return {
		"as_of": str(nowdate()),
		"company": company,
		"sales": stats,
		"orders_by_stage": by_stage,
		"orders_by_payment": by_payment,
		"pending_transfers": {"orders": pending.orders, "amount": pending.amount, "items": pending_transfers},
		"cod_outstanding": money(_cod_balance(company)),
		"recent_orders": recent,
		"catalogue": {
			"items": total_items,
			"priced_items": cint(priced_items),
			"missing_price": max(0, cint(total_items) - cint(priced_items)),
			"missing_image": cint(missing_image),
			"out_of_stock": cint(out_of_stock),
		},
		"low_stock": _low_stock(5),
		"pricing": pricing_data,
		"integrations": {"outbox": outbox, "failed": failed_outbox},
		"subscribers": frappe.db.count("Newsletter Subscriber", {"status": "Subscribed"}),
	}


def _cod_balance(company: str):
	from ratiq.courier.settlement import cod_receivable_balance

	try:
		return cod_receivable_balance(company)
	except Exception:  # noqa: BLE001
		return 0


# ---------------------------------------------------------------------------
# Orders
# ---------------------------------------------------------------------------
@frappe.whitelist(methods=["GET"])
def list_orders(
	stage=None,
	payment_method=None,
	q=None,
	docstatus=1,
	from_date=None,
	to_date=None,
	page=1,
	page_size=20,
):
	"""Paginated order list for the operations table."""
	require_staff()
	page, page_size, offset = paginate(page, page_size)
	filters = {}
	if stage:
		filters["order_stage"] = stage
	if payment_method:
		filters["payment_method"] = payment_method
	if str(docstatus).lower() != "all":
		filters["docstatus"] = cint(docstatus)
	if from_date:
		filters["transaction_date"] = (">=", getdate(from_date))
	if to_date:
		filters["transaction_date"] = ("<=", getdate(to_date))
	or_filters = None
	if q:
		like = f"%{q.strip()}%"
		or_filters = {
			"name": ("like", like),
			"customer_name": ("like", like),
			"contact_phone": ("like", like),
			"contact_email": ("like", like),
		}

	names = frappe.get_all(
		"Sales Order",
		filters=filters,
		or_filters=or_filters,
		pluck="name",
		order_by="creation desc",
		limit_start=offset,
		limit_page_length=page_size,
		ignore_permissions=True,
	)
	if q:
		total = len(
			frappe.get_all(
				"Sales Order",
				filters=filters,
				or_filters=or_filters,
				pluck="name",
				ignore_permissions=True,
			)
		)
	else:
		total = frappe.db.count("Sales Order", filters)

	items = []
	for name in names:
		so = frappe.get_doc("Sales Order", name)
		payload = ordering.serialize_order(so)
		payload["customer_id"] = so.customer
		items.append(payload)
	return {"items": items, "meta": page_meta(total, page, page_size)}


@frappe.whitelist(methods=["GET"])
def get_order(name):
	"""Full internal order view, including FX snapshots and estimated margin."""
	require_staff()
	if not frappe.db.exists("Sales Order", name):
		not_found("order_not_found", _("Order not found."))
	so = frappe.get_doc("Sales Order", name)
	payload = ordering.serialize_order(so, include_internal=True)

	cash_rate = _cash_rate()
	total_cost = 0.0
	total_revenue = 0.0
	for row, item in zip(so.items, payload["items"]):
		cost_data = frappe.db.get_value(
			"Item",
			row.item_code,
			[
				"usd_unit_cost",
				"allocated_local_cost_lyd",
				"allocated_variable_opex_lyd",
			],
			as_dict=True,
		) or {}
		rate = flt(row.get("fx_cash_rate_used")) or cash_rate
		landed = (
			flt(cost_data.get("usd_unit_cost")) * flt(rate)
			+ flt(cost_data.get("allocated_local_cost_lyd"))
			+ flt(cost_data.get("allocated_variable_opex_lyd"))
		)
		line_cost = landed * flt(row.qty)
		total_cost += line_cost
		total_revenue += flt(row.amount)
		item["cost"] = {
			"usd_unit_cost": money(cost_data.get("usd_unit_cost")),
			"allocated_local_cost_lyd": money(cost_data.get("allocated_local_cost_lyd")),
			"allocated_variable_opex_lyd": money(cost_data.get("allocated_variable_opex_lyd")),
			"cash_rate_used": flt(rate) or None,
			"landed_cost_unit": money(landed),
			"line_cost": money(line_cost),
			"line_margin": money(flt(row.amount) - line_cost),
		}
	payload["profitability"] = {
		"revenue": money(total_revenue),
		"estimated_cost": money(total_cost),
		"estimated_margin": money(total_revenue - total_cost),
		"estimated_margin_pct": round((total_revenue - total_cost) / total_revenue * 100, 2)
		if total_revenue
		else 0,
	}
	return payload


@frappe.whitelist(methods=["POST"])
def set_order_stage(name, stage, note=None):
	"""Move an order to an operational stage.

	``Cancelled`` uses ERPNext's cancel flow (releasing stock reservations);
	other stages only update ``order_stage`` and leave accounting untouched.
	"""
	require_staff()
	stage = (stage or "").strip()
	if stage not in ORDER_STAGES:
		fail("invalid_stage", _("Unknown order stage."))
	if not frappe.db.exists("Sales Order", name):
		not_found("order_not_found", _("Order not found."))

	so = frappe.get_doc("Sales Order", name)
	if stage == "Cancelled":
		if so.docstatus == 2:
			return ordering.serialize_order(so, include_internal=True)
		if so.docstatus != 1:
			fail("invalid_stage", _("A draft order must be submitted before it can be cancelled."))
		so.flags.ignore_permissions = True
		so.cancel()
		so.reload()
	else:
		if so.docstatus != 1:
			fail("invalid_stage", _("Only submitted orders can change stage."))
		so.db_set("order_stage", stage)
		if note:
			so.add_comment("Comment", note)
		so.reload()
	return ordering.serialize_order(so, include_internal=True)


# ---------------------------------------------------------------------------
# Customers
# ---------------------------------------------------------------------------
@frappe.whitelist(methods=["GET"])
def list_customers(q=None, page=1, page_size=20):
	"""Customer list with order count, lifetime spend and last order date."""
	require_staff()
	page, page_size, offset = paginate(page, page_size)
	where = "where 1=1"
	values = {"limit": page_size, "offset": offset}
	if q:
		where += (
			" and (c.name like %(q)s or c.customer_name like %(q)s "
			"or c.email_id like %(q)s or c.mobile_no like %(q)s)"
		)
		values["q"] = f"%{q.strip()}%"

	rows = frappe.db.sql(
		f"""
		select c.name, c.customer_name, c.email_id, c.mobile_no, c.creation,
		       count(so.name) as orders,
		       coalesce(sum(so.grand_total), 0) as lifetime_value,
		       max(so.transaction_date) as last_order
		  from tabCustomer c
		  left join `tabSales Order` so on so.customer = c.name and so.docstatus = 1
		 {where}
		 group by c.name
		 order by lifetime_value desc, c.creation desc
		 limit %(limit)s offset %(offset)s
		""",
		values,
		as_dict=True,
	)
	for row in rows:
		row["lifetime_value"] = money(row["lifetime_value"])

	count_rows = frappe.db.sql(
		f"select count(*) as total from tabCustomer c {where}", values, as_dict=True
	)
	return {"items": rows, "meta": page_meta(cint(count_rows[0].total), page, page_size)}


@frappe.whitelist(methods=["GET"])
def get_customer(name):
	require_staff()
	customer = frappe.get_doc("Customer", name)
	addresses = frappe.db.sql(
		"""
		select a.name, a.address_title, a.address_line1, a.address_line2, a.city,
		       a.phone, a.is_primary_address, a.is_shipping_address
		  from `tabAddress` a
		  join `tabDynamic Link` dl on dl.parent = a.name and dl.parenttype = 'Address'
		 where dl.link_doctype = 'Customer' and dl.link_name = %(customer)s
		 order by a.is_primary_address desc, a.modified desc
		""",
		{"customer": name},
		as_dict=True,
	)
	orders = frappe.get_all(
		"Sales Order",
		filters={"customer": name, "docstatus": ("<", 2)},
		fields=[
			"name",
			"order_stage",
			"payment_method",
			"grand_total",
			"transaction_date",
			"creation",
		],
		order_by="creation desc",
		limit=20,
		ignore_permissions=True,
	)
	for order in orders:
		order["grand_total"] = money(order["grand_total"])

	stats = frappe.db.sql(
		"""
		select count(*) as orders, coalesce(sum(grand_total), 0) as lifetime_value,
		       max(transaction_date) as last_order
		  from `tabSales Order`
		 where customer = %(customer)s and docstatus = 1
		""",
		{"customer": name},
		as_dict=True,
	)[0]
	stats["lifetime_value"] = money(stats["lifetime_value"])

	return {
		"name": customer.name,
		"customer_name": customer.customer_name,
		"customer_type": customer.customer_type,
		"customer_group": customer.customer_group,
		"territory": customer.territory,
		"email": customer.email_id,
		"phone": customer.mobile_no,
		"preferred_language": customer.preferred_language,
		"phone_verified": bool(customer.phone_verified),
		"created_at": str(customer.creation),
		"addresses": addresses,
		"orders": orders,
		"stats": stats,
	}


# ---------------------------------------------------------------------------
# Products & categories
# ---------------------------------------------------------------------------
def _cash_rate() -> float:
	try:
		rates = fx_service.get_pricing_rates(pricing.get_settings(), allow_stale=True)
		return flt(rates.cash.rate_value)
	except Exception:  # noqa: BLE001
		return 0.0


def _admin_product(item, cash_rate: float | None = None) -> dict:
	cash_rate = cash_rate if cash_rate is not None else _cash_rate()
	price = catalog.get_price(item.name)
	stock = catalog.get_stock(item.name)
	snapshot = pricing.get_current_snapshot(item.name)
	usd = flt(item.usd_unit_cost)
	local = flt(item.allocated_local_cost_lyd)
	opex = flt(item.allocated_variable_opex_lyd)
	landed = (usd * cash_rate) + local + opex if cash_rate else None
	margin_pct = round((price - landed) / price * 100, 2) if price and landed is not None else None
	return {
		"item_code": item.name,
		"item_name": item.item_name,
		"item_group": item.item_group,
		"brand": item.brand or None,
		"image": item.image or None,
		"stock_uom": item.stock_uom,
		"is_stock_item": bool(item.is_stock_item),
		"is_sales_item": bool(item.is_sales_item),
		"disabled": bool(item.disabled),
		"has_variants": bool(item.has_variants),
		"variant_of": item.variant_of or None,
		"price": price,
		"published": price is not None,
		"available_qty": flt(stock),
		"usd_unit_cost": money(usd),
		"allocated_local_cost_lyd": money(local),
		"allocated_variable_opex_lyd": money(opex),
		"estimated_landed_cost": money(landed) if landed is not None else None,
		"estimated_margin_pct": margin_pct,
		"snapshot": {
			"name": snapshot.name,
			"final_price": money(snapshot.final_price_displayed),
			"calculated_at": str(snapshot.calculated_at),
			"is_stale": bool(snapshot.is_stale),
		}
		if snapshot
		else None,
		"created_at": str(item.creation),
		"updated_at": str(item.modified),
	}


@frappe.whitelist(methods=["GET"])
def list_products(q=None, category=None, page=1, page_size=20, include_disabled=0):
	"""Catalogue list with cost, margin, stock and snapshot status."""
	require_staff()
	page, page_size, offset = paginate(page, page_size)
	filters = {} if as_bool(include_disabled) else {"disabled": 0}
	if category:
		filters["item_group"] = ("in", catalog.descendant_groups(category))
	or_filters = None
	if q:
		like = f"%{q.strip()}%"
		or_filters = {
			"name": ("like", like),
			"item_name": ("like", like),
			"brand": ("like", like),
		}

	names = frappe.get_all(
		"Item",
		filters=filters,
		or_filters=or_filters,
		pluck="name",
		order_by="modified desc",
		limit_start=offset,
		limit_page_length=page_size,
		ignore_permissions=True,
	)
	total = (
		len(
			frappe.get_all(
				"Item",
				filters=filters,
				or_filters=or_filters,
				pluck="name",
				ignore_permissions=True,
			)
		)
		if q
		else frappe.db.count("Item", filters)
	)
	cash_rate = _cash_rate()
	items = []
	for name in names:
		items.append(_admin_product(frappe.get_doc("Item", name), cash_rate))
	return {"items": items, "meta": page_meta(total, page, page_size)}


@frappe.whitelist(methods=["GET"])
def get_product(item_code):
	require_staff()
	if not frappe.db.exists("Item", item_code):
		not_found("product_not_found", _("Product not found."))
	item = frappe.get_doc("Item", item_code)
	payload = _admin_product(item)
	payload["description"] = item.description
	payload["warranty_period"] = item.warranty_period
	payload["weight_per_unit"] = item.weight_per_unit
	payload["variants"] = [
		{"item_code": row.name, "item_name": row.item_name, "disabled": bool(row.disabled)}
		for row in frappe.get_all(
			"Item",
			filters={"variant_of": item_code},
			fields=["name", "item_name", "disabled"],
			ignore_permissions=True,
		)
	]
	return payload


@frappe.whitelist(methods=["POST"])
def save_product(
	item_code,
	item_name=None,
	item_group=None,
	brand=None,
	description=None,
	image=None,
	stock_uom=None,
	is_sales_item=None,
	is_stock_item=None,
	disabled=None,
	usd_unit_cost=None,
	allocated_local_cost_lyd=None,
	allocated_variable_opex_lyd=None,
	warranty_period=None,
	weight_per_unit=None,
	create_brand=0,
	recalculate=1,
):
	"""Create or update an item. Cost changes can trigger a price recalculation."""
	require_staff(*CATALOGUE_ROLES)
	item_code = (item_code or "").strip()
	if not item_code:
		fail("invalid_argument", _("item_code is required."))
	exists = frappe.db.exists("Item", item_code)
	doc = frappe.get_doc("Item", item_code) if exists else frappe.new_doc("Item")

	if item_group and not frappe.db.exists("Item Group", item_group):
		fail("category_not_found", _("Category not found."))
	if brand and not frappe.db.exists("Brand", brand):
		if as_bool(create_brand):
			frappe.get_doc({"doctype": "Brand", "brand": brand}).insert(ignore_permissions=True)
		else:
			fail("brand_not_found", _("Brand not found."))

	if not exists:
		doc.item_code = item_code
		doc.item_name = (item_name or item_code).strip()
		doc.item_group = item_group or "All Item Groups"
		doc.stock_uom = stock_uom or "Nos"
		doc.is_sales_item = 1 if is_sales_item is None else 1 if as_bool(is_sales_item) else 0
		doc.is_stock_item = 1 if is_stock_item is None else 1 if as_bool(is_stock_item) else 0
	else:
		if item_name is not None:
			doc.item_name = item_name.strip()
		if item_group is not None:
			doc.item_group = item_group
		if stock_uom is not None:
			doc.stock_uom = stock_uom

	if brand is not None:
		doc.brand = brand or None
	if description is not None:
		doc.description = description
	if image is not None:
		doc.image = image or None
	if is_sales_item is not None:
		doc.is_sales_item = 1 if as_bool(is_sales_item) else 0
	if is_stock_item is not None:
		doc.is_stock_item = 1 if as_bool(is_stock_item) else 0
	if disabled is not None:
		doc.disabled = 1 if as_bool(disabled) else 0
	if usd_unit_cost is not None:
		doc.usd_unit_cost = flt(usd_unit_cost)
	if allocated_local_cost_lyd is not None:
		doc.allocated_local_cost_lyd = flt(allocated_local_cost_lyd)
	if allocated_variable_opex_lyd is not None:
		doc.allocated_variable_opex_lyd = flt(allocated_variable_opex_lyd)
	if warranty_period is not None:
		doc.warranty_period = warranty_period or None
	if weight_per_unit is not None:
		doc.weight_per_unit = flt(weight_per_unit)

	doc.save(ignore_permissions=True)
	recalc_result = None
	recalc_error = None
	if as_bool(recalculate, True) and doc.is_sales_item and not doc.disabled and not doc.has_variants:
		try:
			recalc_result = pricing.recalculate_item_price(doc.name, allow_stale=True)
		except PricingError as exc:
			recalc_error = str(exc)
		except Exception as exc:  # noqa: BLE001
			recalc_error = str(exc)

	payload = get_product(doc.name)
	payload["recalculate"] = recalc_result
	payload["recalculate_error"] = recalc_error
	return payload


@frappe.whitelist(methods=["POST"])
def save_brand(brand):
	"""Create a Brand if it does not exist (idempotent)."""
	require_staff(*CATALOGUE_ROLES)
	brand = (brand or "").strip()
	if not brand:
		fail("invalid_argument", _("brand is required."))
	created = not bool(frappe.db.exists("Brand", brand))
	if created:
		frappe.get_doc({"doctype": "Brand", "brand": brand}).insert(ignore_permissions=True)
	return {"brand": brand, "created": created}


@frappe.whitelist(methods=["POST"])
def save_category(item_group_name, parent=None, is_group=0, image=None, name=None):
	"""Create or update an Item Group used in storefront navigation."""
	require_staff(*CATALOGUE_ROLES)
	item_group_name = (item_group_name or "").strip()
	if not item_group_name:
		fail("invalid_argument", _("item_group_name is required."))
	if name:
		if not frappe.db.exists("Item Group", name):
			not_found("category_not_found", _("Category not found."))
		doc = frappe.get_doc("Item Group", name)
	else:
		doc = frappe.new_doc("Item Group")
		doc.item_group_name = item_group_name
	doc.item_group_name = item_group_name
	if parent is not None:
		if parent and not frappe.db.exists("Item Group", parent):
			fail("category_not_found", _("Parent category not found."))
		doc.parent_item_group = parent or "All Item Groups"
	if is_group:
		doc.is_group = 1 if as_bool(is_group) else 0
	if image is not None:
		doc.image = image or None
	doc.save(ignore_permissions=True)
	return catalog.get_category(doc.name)


# ---------------------------------------------------------------------------
# Delivery zones
# ---------------------------------------------------------------------------
@frappe.whitelist(methods=["GET"])
def list_zones():
	require_staff(*DELIVERY_ROLES)
	zones = frappe.get_all(
		"Delivery Zone",
		fields=[
			"name",
			"zone_name",
			"city",
			"area",
			"serviceable",
			"cod_available",
			"delivery_fee",
			"free_delivery_threshold",
			"eta_days",
			"notes",
			"modified",
		],
		order_by="city asc, area asc",
		ignore_permissions=True,
	)
	return {"items": zones}


@frappe.whitelist(methods=["POST"])
def save_zone(
	name=None,
	zone_name=None,
	city=None,
	area=None,
	serviceable=None,
	cod_available=None,
	delivery_fee=None,
	free_delivery_threshold=None,
	eta_days=None,
	notes=None,
):
	"""Create or update a delivery zone."""
	require_staff(*DELIVERY_ROLES)
	if name:
		if not frappe.db.exists("Delivery Zone", name):
			not_found("zone_not_found", _("Delivery zone not found."))
		doc = frappe.get_doc("Delivery Zone", name)
	else:
		doc = frappe.new_doc("Delivery Zone")
		doc.zone_name = (zone_name or "").strip()
		doc.serviceable = 1
		doc.cod_available = 1

	if zone_name is not None:
		doc.zone_name = zone_name.strip()
	if city is not None:
		doc.city = city.strip()
	if area is not None:
		doc.area = (area or "").strip() or None
	if serviceable is not None:
		doc.serviceable = 1 if as_bool(serviceable) else 0
	if cod_available is not None:
		doc.cod_available = 1 if as_bool(cod_available) else 0
	if delivery_fee is not None:
		doc.delivery_fee = flt(delivery_fee)
	if free_delivery_threshold is not None:
		doc.free_delivery_threshold = flt(free_delivery_threshold)
	if eta_days is not None:
		doc.eta_days = cint(eta_days)
	if notes is not None:
		doc.notes = notes
	doc.save(ignore_permissions=True)
	return doc.as_api_dict()


# ---------------------------------------------------------------------------
# Pricing, FX and integrations
# ---------------------------------------------------------------------------
@frappe.whitelist(methods=["GET"])
def pricing_status():
	require_staff(*PRICING_ROLES)
	return pricing.get_pricing_dashboard()


FRIENDLY_RATE_TYPES = {
	"cash": fx_service.CASH,
	"parallel_cash": fx_service.CASH,
	"cheque": fx_service.CHEQUE,
	"bank_cheque": fx_service.CHEQUE,
	fx_service.CASH: fx_service.CASH,
	fx_service.CHEQUE: fx_service.CHEQUE,
}


@frappe.whitelist(methods=["POST"])
def record_fx_rate(rate_type, rate_value, bank_code=None, market_city=None, reason=None, source_name=None):
	"""Record a manual FX rate (pending maker-checker approval)."""
	require_staff(*PRICING_ROLES)
	normalized = FRIENDLY_RATE_TYPES.get(str(rate_type or "").strip().lower()) or FRIENDLY_RATE_TYPES.get(
		str(rate_type or "").strip()
	)
	if not normalized:
		fail("invalid_rate_type", _("rate_type must be cash or cheque."))
	if flt(rate_value) <= 0:
		fail("invalid_rate", _("The rate must be greater than zero."))
	doc = fx_service.record_manual_rate(
		rate_value=flt(rate_value),
		rate_type=normalized,
		bank_code=bank_code,
		market_city=market_city,
		reason=reason,
		source_name=source_name or "Admin API",
	)
	return _rate_dict(doc)


def _rate_dict(doc) -> dict:
	return {
		"name": doc.name,
		"rate_type": doc.rate_type,
		"bank_code": doc.bank_code,
		"rate_value": flt(doc.rate_value),
		"approval_status": doc.approval_status,
		"source_name": doc.source_name,
		"source_timestamp": str(doc.source_timestamp) if doc.source_timestamp else None,
		"fetched_at": str(doc.fetched_at) if doc.fetched_at else None,
		"approved_by": doc.approved_by,
		"docstatus": doc.docstatus,
	}


@frappe.whitelist(methods=["POST"])
def approve_fx_rate(name, reason=None):
	"""Approve a pending FX rate. The approver must differ from the maker."""
	require_staff("Pricing Approver", "System Manager", "Management")
	doc = fx_service.approve_rate(name, reason=reason)
	return _rate_dict(doc)


@frappe.whitelist(methods=["POST"])
def recalculate_prices(item_code=None):
	"""Recalculate one item or the whole published catalogue."""
	require_staff(*PRICING_ROLES)
	if item_code:
		try:
			result = pricing.recalculate_item_price(item_code, allow_stale=False)
			return {"status": "ok", "item": result}
		except (PricingError, fx_service.MissingRateError, fx_service.StaleRateError) as exc:
			return {"status": "blocked", "reason": str(exc)}
	return pricing.recalculate_catalogue_prices(allow_stale=False)


@frappe.whitelist(methods=["GET"])
def integration_health():
	"""Outbox, courier webhook and stale-price health for operations."""
	require_staff()
	outbox = frappe.db.sql(
		"select status, count(*) as count from `tabIntegration Outbox` group by status",
		as_dict=True,
	)
	failures = frappe.get_all(
		"Integration Outbox",
		filters={"status": ("in", ["Failed", "Dead Letter"])},
		fields=["name", "event_type", "reference_doctype", "reference_name", "retry_count", "last_error", "modified"],
		order_by="modified desc",
		limit=10,
		ignore_permissions=True,
	)
	return {
		"outbox": {row.status: row.count for row in outbox},
		"recent_failures": failures,
		"courier_webhook_events": frappe.db.count("Courier Webhook Event"),
		"courier_settlements": frappe.db.count("Courier Settlement"),
		"stale_prices": bool(pricing.get_settings().prices_stale),
		"last_successful_publish": str(pricing.get_settings().last_successful_publish or "") or None,
	}


# ---------------------------------------------------------------------------
# Store settings and newsletter
# ---------------------------------------------------------------------------
@frappe.whitelist(methods=["GET"])
def get_settings():
	require_staff()
	doc = frappe.get_cached_doc("Ratiq Settings")
	data = {field: doc.get(field) for field in SETTINGS_FIELDS}
	data["courier_api_key_configured"] = bool(
		doc.get_password("courier_api_key", raise_exception=False)
	)
	data["courier_webhook_secret_configured"] = bool(
		doc.get_password("courier_webhook_secret", raise_exception=False)
	)
	return data


SETTINGS_FIELDS = (
	"enable_cod",
	"enable_bank_transfer",
	"allow_guest_checkout",
	"enable_stock_reservation",
	"enable_order_expiry",
	"high_value_threshold_lyd",
	"bank_transfer_beneficiary_name",
	"bank_transfer_bank_name",
	"bank_transfer_account_number",
	"bank_transfer_iban",
	"bank_transfer_swift",
	"bank_transfer_deadline_hours",
	"require_otp_for_cod",
	"otp_length",
	"otp_validity_minutes",
	"otp_max_attempts",
	"main_warehouse",
	"return_window_days",
	"warranty_terms",
	"refused_delivery_policy",
	"delivery_damage_policy",
	"support_email",
	"support_phone",
	"delivery_charge_account",
	"courier_provider",
	"notes",
)


@frappe.whitelist(methods=["POST"])
def save_settings(**kwargs):
	"""Update a safe subset of Ratiq Settings."""
	require_staff(*SETTINGS_ROLES)
	doc = frappe.get_doc("Ratiq Settings")
	for field in SETTINGS_FIELDS:
		if field in kwargs and kwargs[field] is not None:
			doc.set(field, kwargs[field])
	doc.save(ignore_permissions=True)
	return get_settings()


@frappe.whitelist(methods=["GET"])
def list_subscribers(q=None, page=1, page_size=20):
	require_staff()
	page, page_size, offset = paginate(page, page_size)
	filters = {}
	or_filters = {"email": ("like", f"%{q.strip()}%")} if q else None
	rows = frappe.get_all(
		"Newsletter Subscriber",
		filters=filters,
		or_filters=or_filters,
		fields=["name", "email", "full_name", "language", "status", "source", "subscribed_at", "unsubscribed_at", "creation"],
		order_by="creation desc",
		limit_start=offset,
		limit_page_length=page_size,
		ignore_permissions=True,
	)
	total = (
		len(
			frappe.get_all(
				"Newsletter Subscriber",
				or_filters=or_filters,
				pluck="name",
				ignore_permissions=True,
			)
		)
		if q
		else frappe.db.count("Newsletter Subscriber")
	)
	return {"items": rows, "meta": page_meta(total, page, page_size)}
