"""Catalogue reads shared by the storefront and admin APIs.

Only published selling prices are exposed. Cost, markup, FX and snapshot
internals never leave the server for storefront callers.
"""

from __future__ import annotations

import re

import frappe
from frappe import _
from frappe.utils import add_days, cint, flt, nowdate, strip_html

from ratiq.api.common import fail, money, not_found, paginate, page_meta

NEW_PRODUCT_DAYS = 30


def _commerce():
	return frappe.get_cached_doc("Ratiq Settings")


def _pricing():
	return frappe.get_cached_doc("Pricing Settings")


def _price_list() -> str:
	return _pricing().price_list or "Standard Selling"


def _main_warehouse() -> str | None:
	return _commerce().main_warehouse or None


def _price_expr(alias: str = "i", aggregate: str = "min") -> str:
	own = f"""
		(select ip.price_list_rate
		   from `tabItem Price` ip
		  where ip.item_code = {alias}.name
		    and ip.price_list = %(price_list)s
		    and ip.selling = 1
		    and (ip.customer is null or ip.customer = '')
		  order by ip.modified desc
		  limit 1)
	"""
	variant = f"""
		(select {aggregate}(vip.price_list_rate)
		   from `tabItem` vi
		   join `tabItem Price` vip on vip.item_code = vi.name
		  where vi.variant_of = {alias}.name
		    and vi.disabled = 0
		    and vi.is_sales_item = 1
		    and vip.price_list = %(price_list)s
		    and vip.selling = 1
		    and (vip.customer is null or vip.customer = ''))
	"""
	if aggregate == "max":
		return f"coalesce({own}, {variant}, (select max(vip2.price_list_rate) from `tabItem` vi2 join `tabItem Price` vip2 on vip2.item_code = vi2.name where vi2.variant_of = {alias}.name and vip2.price_list = %(price_list)s and vip2.selling = 1 and (vip2.customer is null or vip2.customer = '')))"
	return f"coalesce({own}, {variant})"


def _stock_expr(alias: str = "i") -> str:
	warehouse = _main_warehouse()
	wh = " and b.warehouse = %(warehouse)s" if warehouse else ""
	wh2 = " and b2.warehouse = %(warehouse)s" if warehouse else ""
	return f"""
		coalesce((select sum(b.actual_qty - b.reserved_qty)
		            from tabBin b
		           where b.item_code = {alias}.name{wh}), 0)
		+
		coalesce((select sum(b2.actual_qty - b2.reserved_qty)
		            from `tabItem` vi3
		            join tabBin b2 on b2.item_code = vi3.name
		           where vi3.variant_of = {alias}.name and vi3.disabled = 0{wh2}), 0)
	"""


def _base_values() -> dict:
	values = {"price_list": _price_list()}
	warehouse = _main_warehouse()
	if warehouse:
		values["warehouse"] = warehouse
	return values


def _row_select(where: str, values: dict, order_by: str = "i.creation desc", limit: int | None = None, offset: int | None = None) -> list:
	sql = f"""
		select i.name as item_code,
		       i.item_name,
		       i.item_group,
		       i.brand,
		       i.image,
		       i.description,
		       i.stock_uom,
		       i.is_stock_item,
		       i.has_variants,
		       i.variant_of,
		       i.warranty_period,
		       i.creation,
		       i.modified,
		       {_price_expr("i", "min")} as price,
		       {_price_expr("i", "max")} as price_max,
		       {_stock_expr("i")} as available_qty
		  from `tabItem` i
		 where {where}
		 order by {order_by}
	"""
	if limit is not None:
		sql += " limit %(limit)s offset %(offset)s"
		values = {**values, "limit": int(limit), "offset": int(offset or 0)}
	return frappe.db.sql(sql, values, as_dict=True)


def _affected_rows(where: str, values: dict) -> int:
	sql = f"""
		select count(*) as total
		  from `tabItem` i
		 where {where}
	"""
	rows = frappe.db.sql(sql, values, as_dict=True)
	return cint(rows[0].total) if rows else 0


def _where_clause(
	*,
	category: str | None = None,
	brand: str | None = None,
	q: str | None = None,
	in_stock: bool = False,
	min_price=None,
	max_price=None,
	only_new: bool = False,
	include_variants: bool = False,
) -> tuple[str, dict]:
	values = _base_values()
	conditions = ["i.disabled = 0", "i.is_sales_item = 1"]

	if not include_variants:
		# Variable products are shown as one card; their variants are returned
		# by get_product(). Child variants are still reachable by direct link.
		conditions.append("(i.variant_of is null or i.variant_of = '')")

	if category:
		groups = descendant_groups(category)
		if not groups:
			not_found("category_not_found", _("Category not found."))
		escaped = ", ".join(frappe.db.escape(group) for group in groups)
		conditions.append(f"i.item_group in ({escaped})")

	if brand:
		conditions.append("i.brand = %(brand)s")
		values["brand"] = brand

	if q:
		conditions.append(
			"(i.item_name like %(q)s or i.item_code like %(q)s or i.brand like %(q)s "
			"or i.description like %(q)s)"
		)
		values["q"] = f"%{q.strip()}%"

	if only_new:
		conditions.append("i.creation >= %(new_cutoff)s")
		values["new_cutoff"] = add_days(nowdate(), -NEW_PRODUCT_DAYS)

	if min_price not in (None, ""):
		conditions.append(f"({_price_expr('i')}) >= %(min_price)s")
		values["min_price"] = flt(min_price)

	if max_price not in (None, ""):
		conditions.append(f"({_price_expr('i')}) <= %(max_price)s")
		values["max_price"] = flt(max_price)

	# Only published products are visible on the storefront.
	conditions.append(f"({_price_expr('i')}) is not null")

	if in_stock:
		conditions.append(f"({_stock_expr('i')}) > 0")

	return " and ".join(conditions), values


def descendant_groups(item_group: str) -> list[str]:
	group = frappe.db.get_value("Item Group", item_group, ["lft", "rgt"], as_dict=True)
	if not group:
		return []
	return frappe.get_all(
		"Item Group",
		filters={"lft": (">=", group.lft), "rgt": ("<=", group.rgt)},
		pluck="name",
		ignore_permissions=True,
	)


# ---------------------------------------------------------------------------
# Serialisation
# ---------------------------------------------------------------------------
def _image_list(row) -> list[str]:
	images = []
	if row.get("image"):
		images.append(row.image)
	if hasattr(frappe.local, "site") and frappe.local.site:
		import os

		for file in frappe.get_all(
			"File",
			filters={
				"attached_to_doctype": "Item",
				"attached_to_name": row.item_code,
				"is_private": 0,
			},
			fields=["file_url"],
			order_by="creation asc",
			ignore_permissions=True,
		):
			url = file.file_url
			if not url or url in images:
				continue
			if url.startswith("/files/"):
				path = frappe.get_site_path("public", "files", url[len("/files/") :])
				if not os.path.exists(path):
					continue
			images.append(url)
	return images


def get_product_images(item_codes=None) -> dict[str, list[str]]:
	"""Return public gallery image URLs for a batch of Item codes.

	Item images live as public ``File`` attachments, but the storefront's BFF
	cannot read the ``File`` doctype directly (permission rules apply per user).
	This batch helper keeps the middleware to a single request while still
	using ``ignore_permissions`` on the trusted ERPNext side.
	"""
	if isinstance(item_codes, str):
		import json

		try:
			item_codes = json.loads(item_codes)
		except Exception:  # noqa: BLE001
			item_codes = [part.strip() for part in item_codes.split(",")]
	if not isinstance(item_codes, (list, tuple, set)):
		item_codes = [item_codes] if item_codes else []

	codes = [str(code) for code in item_codes if code]
	result: dict[str, list[str]] = {code: [] for code in codes}
	if not codes or not (hasattr(frappe.local, "site") and frappe.local.site):
		return result

	files = frappe.get_all(
		"File",
		filters={
			"attached_to_doctype": "Item",
			"attached_to_name": ("in", codes),
			"is_private": 0,
		},
		fields=["attached_to_name", "file_url"],
		order_by="creation asc",
		ignore_permissions=True,
	)
	for file in files:
		url = file.file_url
		if not url or not re.search(r"\.(png|jpe?g|gif|webp|avif|bmp|svg)(\?|$)", url, re.I):
			continue
		images = result.setdefault(file.attached_to_name, [])
		if url not in images:
			images.append(url)
	return result


def _category_path(item_group: str) -> list[dict]:
	path = []
	current = item_group
	seen = set()
	while current and current not in seen:
		seen.add(current)
		if current == "All Item Groups":
			break
		row = frappe.db.get_value(
			"Item Group", current, ["item_group_name", "parent_item_group"], as_dict=True
		)
		if not row:
			break
		path.append({"name": current, "label": row.item_group_name})
		current = row.parent_item_group
	return list(reversed(path))


def serialize_card(row, *, detail: bool = False) -> dict:
	price = money(row.get("price")) if row.get("price") is not None else None
	price_max = money(row.get("price_max")) if row.get("price_max") is not None else price
	available = flt(row.get("available_qty") or 0)
	is_stock_item = bool(row.get("is_stock_item"))
	variable = bool(row.get("has_variants"))
	in_stock = available > 0 if is_stock_item else True

	created = row.get("creation")
	is_new = bool(created and str(created)[:10] >= str(add_days(nowdate(), -NEW_PRODUCT_DAYS)))

	if variable:
		action = "select_options"
	elif not in_stock:
		action = "out_of_stock"
	else:
		action = "add_to_cart"

	card = {
		"item_code": row.item_code,
		"item_name": row.item_name,
		"slug": row.item_code,
		"category": row.item_group,
		"brand": row.get("brand") or None,
		"image": row.get("image") or None,
		"price": price,
		"old_price": None,
		"discount_pct": 0,
		"currency": "LYD",
		"product_type": "variable" if variable else "simple",
		"has_variants": variable,
		"variants_count": 0,
		"price_min": price,
		"price_max": price_max,
		"in_stock": in_stock,
		"available_qty": int(available) if is_stock_item else None,
		"is_new": is_new,
		"on_sale": False,
		"rating": None,
		"reviews_count": 0,
		"badges": [badge for badge, active in (("new", is_new), ("out_of_stock", not in_stock)) if active],
		"action": action,
		"detail_url": f"/product/{row.item_code}",
	}

	if detail:
		images = _image_list(row)
		description = row.get("description") or ""
		card.update(
			{
				"description": description,
				"description_text": re.sub(r"\s+", " ", strip_html(description)).strip(),
				"images": images or ([row.get("image")] if row.get("image") else []),
				"stock_uom": row.get("stock_uom"),
				"warranty_period": row.get("warranty_period") or None,
				"variant_of": row.get("variant_of") or None,
				"category_path": _category_path(row.item_group),
				"created_at": str(created) if created else None,
				"updated_at": str(row.get("modified")) if row.get("modified") else None,
			}
		)
	return card


def _variant_cards(item_code: str) -> list[dict]:
	variants = frappe.get_all(
		"Item",
		filters={"variant_of": item_code, "disabled": 0},
		fields=["name"],
		order_by="item_name asc",
		ignore_permissions=True,
	)
	if not variants:
		return []
	names = [variant.name for variant in variants]
	escaped = ", ".join(frappe.db.escape(name) for name in names)
	values = _base_values()
	rows = _row_select(f"i.name in ({escaped})", values)
	order = {name: index for index, name in enumerate(names)}
	rows.sort(key=lambda row: order.get(row.item_code, 999))
	return [serialize_card(row) for row in rows]


# ---------------------------------------------------------------------------
# Public reads
# ---------------------------------------------------------------------------
def list_products(
	*,
	category=None,
	brand=None,
	q=None,
	page=1,
	page_size=20,
	sort="newest",
	in_stock=False,
	min_price=None,
	max_price=None,
	only_new=False,
) -> dict:
	page, page_size, offset = paginate(page, page_size)
	where, values = _where_clause(
		category=category,
		brand=brand,
		q=q,
		in_stock=in_stock,
		min_price=min_price,
		max_price=max_price,
		only_new=only_new,
	)

	order_by = {
		"newest": "i.creation desc, i.name asc",
		"oldest": "i.creation asc, i.name asc",
		"name_asc": "i.item_name asc",
		"name_desc": "i.item_name desc",
		"price_asc": "price asc, i.item_name asc",
		"price_desc": "price desc, i.item_name asc",
	}.get(sort or "newest", "i.creation desc, i.name asc")

	rows = _row_select(where, values, order_by=order_by, limit=page_size, offset=offset)
	total = _affected_rows(where, values)
	items = [serialize_card(row) for row in rows]
	return {"items": items, "meta": page_meta(total, page, page_size), "filters": {
		"category": category,
		"brand": brand,
		"q": q,
		"sort": sort,
		"in_stock": bool(in_stock),
		"min_price": min_price,
		"max_price": max_price,
	}}


def get_product(item_code: str) -> dict:
	item_code = (item_code or "").strip()
	if not item_code:
		fail("invalid_argument", _("item_code is required."))

	values = _base_values()
	rows = _row_select("i.name = %(item_code)s and i.disabled = 0", {**values, "item_code": item_code})
	if not rows:
		not_found("product_not_found", _("Product not found."))

	row = rows[0]
	card = serialize_card(row, detail=True)

	if card["product_type"] == "variable":
		variants = _variant_cards(item_code)
		card["variants"] = variants
		card["variants_count"] = len(variants)
		if variants:
			prices = [variant["price"] for variant in variants if variant["price"] is not None]
			if prices:
				card["price_min"] = min(prices)
				card["price_max"] = max(prices)
				card["price"] = min(prices)
		card["in_stock"] = any(variant["in_stock"] for variant in variants) if variants else card["in_stock"]

	if card["variant_of"]:
		parent = frappe.db.get_value(
			"Item",
			card["variant_of"],
			["name", "item_name", "image"],
			as_dict=True,
		)
		if parent:
			card["parent"] = {"item_code": parent.name, "item_name": parent.item_name, "image": parent.image}

	# Related products from the same category (useful for quick view / PDP).
	related = _row_select(
		"i.item_group = %(group)s and i.name != %(item_code)s and i.disabled = 0 "
		"and i.is_sales_item = 1 and (i.variant_of is null or i.variant_of = '') "
		f"and ({_price_expr('i')}) is not null",
		{**values, "group": row.item_group, "item_code": item_code},
		order_by="i.creation desc",
		limit=4,
		offset=0,
	)
	card["related"] = [serialize_card(related_row) for related_row in related]
	return card


def search_suggestions(q: str, limit=6) -> dict:
	q = (q or "").strip()
	if len(q) < 2:
		return {"items": [], "query": q}
	data = list_products(q=q, page=1, page_size=min(max(cint(limit) or 6, 1), 20))
	items = [
		{
			"item_code": product["item_code"],
			"item_name": product["item_name"],
			"price": product["price"],
			"image": product["image"],
			"category": product["category"],
			"in_stock": product["in_stock"],
			"action": product["action"],
		}
		for product in data["items"]
	]
	return {"items": items, "query": q}


def get_categories(include_empty: bool = False) -> dict:
	groups = frappe.get_all(
		"Item Group",
		fields=["name", "item_group_name", "parent_item_group", "is_group", "image", "lft", "rgt"],
		order_by="lft asc",
		ignore_permissions=True,
	)
	if not groups:
		return {"items": [], "tree": []}

	direct = {
		row.item_group: cint(row.total)
		for row in frappe.db.sql(
			"select item_group, count(*) as total from tabItem "
			"where disabled = 0 and is_sales_item = 1 group by item_group",
			as_dict=True,
		)
	}

	by_name = {group.name: group for group in groups}
	for group in groups:
		group["product_count"] = sum(
			count
			for other_name, count in direct.items()
			if (other := by_name.get(other_name)) and other.lft >= group.lft and other.rgt <= group.rgt
		)
		group["children"] = []

	for group in groups:
		parent = group.parent_item_group
		if parent and parent in by_name and parent != group.name:
			by_name[parent]["children"].append(group)

	def serialise(group):
		return {
			"name": group.name,
			"label": group.item_group_name,
			"parent": group.parent_item_group if group.parent_item_group != "All Item Groups" else None,
			"is_group": bool(group.is_group),
			"image": group.image or None,
			"product_count": group.product_count,
			"children": [serialise(child) for child in group.children],
		}

	roots = [
		serialise(group)
		for group in groups
		if group.name != "All Item Groups"
		and (
			group.parent_item_group in (None, "")
			or group.parent_item_group == "All Item Groups"
		)
	]
	flat = [
		{
			"name": group.name,
			"label": group.item_group_name,
			"parent": group.parent_item_group if group.parent_item_group != "All Item Groups" else None,
			"is_group": bool(group.is_group),
			"image": group.image or None,
			"product_count": group.product_count,
		}
		for group in groups
		if group.name != "All Item Groups"
	]

	if not include_empty:
		flat = [group for group in flat if group["product_count"] or group["is_group"]]
		roots = [root for root in roots if root["product_count"] or root["children"]]

	return {"items": flat, "tree": roots}


def get_category(name: str) -> dict:
	group = frappe.db.get_value(
		"Item Group",
		name,
		["name", "item_group_name", "parent_item_group", "is_group", "image"],
		as_dict=True,
	)
	if not group:
		not_found("category_not_found", _("Category not found."))
	count = frappe.db.count(
		"Item",
		{"item_group": ("in", descendant_groups(name)), "disabled": 0, "is_sales_item": 1},
	)
	return {
		"name": group.name,
		"label": group.item_group_name,
		"parent": group.parent_item_group if group.parent_item_group != "All Item Groups" else None,
		"is_group": bool(group.is_group),
		"image": group.image or None,
		"product_count": count,
		"path": _category_path(name),
	}


def get_price(item_code: str):
	from ratiq.pricing import service as pricing

	price = pricing.get_selling_price(item_code)
	return money(price) if price is not None else None


def get_stock(item_code: str) -> float:
	warehouse = _main_warehouse()
	filters = {"item_code": item_code}
	if warehouse:
		filters["warehouse"] = warehouse
	row = frappe.db.get_value(
		"Bin",
		filters,
		["actual_qty", "reserved_qty"],
		as_dict=True,
	) or {}
	return flt(row.get("actual_qty") or 0) - flt(row.get("reserved_qty") or 0)
