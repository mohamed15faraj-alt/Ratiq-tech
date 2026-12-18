"""Public catalogue endpoints (guest access)."""

from __future__ import annotations

import frappe

from ratiq.api.common import as_bool, cint
from ratiq.services import catalog


@frappe.whitelist(allow_guest=True, methods=["GET"])
def list_categories(include_empty=0):
	"""Return the category tree and a flat list with product counts."""
	return catalog.get_categories(include_empty=as_bool(include_empty))


@frappe.whitelist(allow_guest=True, methods=["GET"])
def get_category(name):
	"""Return one category, its ancestors and its descendant product count."""
	return catalog.get_category(name)


@frappe.whitelist(allow_guest=True, methods=["GET"])
def list_products(
	category=None,
	brand=None,
	q=None,
	page=1,
	page_size=20,
	sort="newest",
	in_stock=0,
	min_price=None,
	max_price=None,
	only_new=0,
):
	"""Paginated, published products. Only items with an Item Price are returned."""
	return catalog.list_products(
		category=category,
		brand=brand,
		q=q,
		page=page,
		page_size=page_size,
		sort=sort,
		in_stock=as_bool(in_stock),
		min_price=min_price,
		max_price=max_price,
		only_new=as_bool(only_new),
	)


@frappe.whitelist(allow_guest=True, methods=["GET"])
def get_product(item_code):
	"""Full product payload for the product page and quick-view modal."""
	return catalog.get_product(item_code)


@frappe.whitelist(allow_guest=True, methods=["GET", "POST"])
def list_product_images(item_codes=None):
	"""Public gallery images for one or more products (batch helper for the BFF)."""
	return catalog.get_product_images(item_codes)


@frappe.whitelist(allow_guest=True, methods=["GET"])
def search_suggestions(q, limit=6):
	"""Debounced search suggestions for the header search box."""
	return catalog.search_suggestions(q, limit=cint(limit) or 6)
