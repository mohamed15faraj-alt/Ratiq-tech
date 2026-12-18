"""Idempotent demo catalogue for frontend development.

Run::

    bench --site shop.localhost execute ratiq.tests.demo_data.seed

It creates generic (not real-brand) products, categories, stock, delivery
zones, supporting settings and local SVG placeholders so every storefront page
has content. Safe to run repeatedly.
"""

from __future__ import annotations

import html
import os

import frappe
from frappe.utils import nowdate

from ratiq.fx import service as fx_service
from ratiq.pricing import service as pricing_service

BRAND = "Demo Brand"
BRANDS = ("NovaTech", "CoreLine", "PulseWave", "Vertex", "AeroByte")

PRODUCTS = (
	{
		"code": "DEMO-LAPTOP-AIR-14",
		"name": "NovaBook Air 14",
		"group": "Laptops",
		"brand": "NovaTech",
		"usd": 520,
		"local": 80,
		"opex": 15,
		"stock": 12,
		"description": "14-inch ultrabook, 16 GB RAM, 512 GB SSD, 1.3 kg.",
		"specs": {
			"custom_cpu_brand": "Intel",
			"custom_cpu_family": "Intel Core i5",
			"custom_cpu_model": "Core i5-1335U",
			"custom_gpu_integrated_brand": "Intel",
			"custom_ram_gb": "16 GB",
			"custom_ram_type": "DDR5",
			"custom_storage_gb": "512 GB",
			"custom_storage_type": "SSD NVMe",
			"custom_os": "Windows 11",
			"custom_use_home": 1,
			"custom_use_office": 1,
			"custom_screen_size_in": '14"',
			"custom_resolution": "FHD 1920x1080",
			"custom_panel_type": "IPS",
			"custom_refresh_rate_hz": "60 Hz",
		},
	},
	{
		"code": "DEMO-LAPTOP-PRO-16",
		"name": "NovaBook Pro 16",
		"group": "Laptops",
		"brand": "NovaTech",
		"usd": 890,
		"local": 120,
		"opex": 20,
		"stock": 6,
		"description": "16-inch creator laptop, 32 GB RAM, 1 TB SSD, RTX graphics.",
		"specs": {
			"custom_cpu_brand": "Intel",
			"custom_cpu_family": "Intel Core i7",
			"custom_cpu_model": "Core i7-13620H",
			"custom_gpu_integrated_brand": "Intel",
			"custom_gpu_dedicated_brand": "NVIDIA",
			"custom_gpu_dedicated_model": "GeForce RTX 4060",
			"custom_gpu_vram_gb": 8,
			"custom_ram_gb": "32 GB",
			"custom_ram_type": "DDR5",
			"custom_storage_gb": "1 TB",
			"custom_storage_type": "SSD NVMe",
			"custom_os": "Windows 11",
			"custom_use_gaming": 1,
			"custom_use_workstation": 1,
			"custom_screen_size_in": '16"',
			"custom_resolution": "QHD 2560x1600",
			"custom_panel_type": "IPS",
			"custom_refresh_rate_hz": "165 Hz",
		},
	},
	{
		"code": "DEMO-GAMING-TOWER-X5",
		"name": "Vertex Gaming Tower X5",
		"group": "Desktops",
		"brand": "Vertex",
		"usd": 760,
		"local": 100,
		"opex": 20,
		"stock": 4,
		"description": "Mid-range gaming desktop, 8-core CPU, 16 GB RAM, 1 TB NVMe.",
		"specs": {
			"custom_cpu_brand": "AMD",
			"custom_cpu_family": "AMD Ryzen 7",
			"custom_cpu_model": "Ryzen 7 5700X",
			"custom_gpu_integrated_brand": "None",
			"custom_gpu_dedicated_brand": "NVIDIA",
			"custom_gpu_dedicated_model": "GeForce RTX 4060",
			"custom_gpu_vram_gb": 8,
			"custom_ram_gb": "16 GB",
			"custom_ram_type": "DDR4",
			"custom_storage_gb": "1 TB",
			"custom_storage_type": "SSD NVMe",
			"custom_os": "Windows 11",
			"custom_pc_form_factor": "Mid Tower",
			"custom_use_gaming": 1,
		},
	},
	{
		"code": "DEMO-MONITOR-QHD-27",
		"name": 'CoreLine 27" QHD Monitor',
		"group": "Home/Office Monitor",
		"brand": "CoreLine",
		"usd": 155,
		"local": 35,
		"opex": 8,
		"stock": 18,
		"description": "27-inch 1440p IPS monitor, 100 Hz, USB-C, height-adjustable stand.",
		"specs": {
			"custom_screen_size_in": '27"',
			"custom_resolution": "QHD 2560x1440",
			"custom_panel_type": "IPS",
			"custom_refresh_rate_hz": "100 Hz",
			"custom_aspect_ratio": "16:9",
			"custom_response_time_ms": 5,
			"custom_brightness_nits": 300,
			"custom_monitor_ports": "HDMI",
			"custom_vesa_mount": 1,
			"custom_height_adjustable": 1,
		},
	},
	{
		"code": "DEMO-MONITOR-FHD-24",
		"name": 'PulseWave 24" 165Hz Monitor',
		"group": "Gaming Monitor",
		"brand": "PulseWave",
		"usd": 108,
		"local": 25,
		"opex": 6,
		"stock": 22,
		"description": "24-inch 1080p gaming monitor, 165 Hz, 1 ms, FreeSync.",
		"specs": {
			"custom_screen_size_in": '24"',
			"custom_resolution": "FHD 1920x1080",
			"custom_panel_type": "IPS",
			"custom_refresh_rate_hz": "165 Hz",
			"custom_aspect_ratio": "16:9",
			"custom_response_time_ms": 1,
			"custom_brightness_nits": 250,
			"custom_monitor_ports": "HDMI",
		},
	},
	{
		"code": "DEMO-KEYBOARD-K87",
		"name": "AeroByte Mechanical Keyboard K87",
		"group": "Keyboard",
		"brand": "AeroByte",
		"usd": 38,
		"local": 10,
		"opex": 3,
		"stock": 40,
		"description": "87-key hot-swappable mechanical keyboard, RGB, USB-C.",
		"specs": {
			"custom_keyboard_connectivity": "Wired",
			"custom_keyboard_office": 1,
		},
	},
	{
		"code": "DEMO-MOUSE-M2",
		"name": "AeroByte Wireless Mouse M2",
		"group": "Mouse",
		"brand": "AeroByte",
		"usd": 16,
		"local": 5,
		"opex": 2,
		"stock": 55,
		"description": "Lightweight 2.4 GHz wireless mouse, 12-month battery.",
		"specs": {
			"custom_mouse_shape": "Symmetrical / Ambidextrous",
			"custom_mouse_wireless": 1,
			"custom_mouse_office": 1,
		},
	},
	{
		"code": "DEMO-HEADSET-STUDIO",
		"name": "PulseWave Studio Headphones",
		"group": "Headphones",
		"brand": "PulseWave",
		"usd": 72,
		"local": 15,
		"opex": 4,
		"stock": 20,
		"description": "Closed-back over-ear headphones with detachable cable.",
		"specs": {
			"custom_audio_device_type": "Headphones",
			"custom_audio_connectivity": "Wired 3.5mm",
			"custom_audio_microphone": 1,
		},
	},
	{
		"code": "DEMO-SSD-1TB",
		"name": "CoreLine 1TB NVMe SSD",
		"group": "Storage Device",
		"brand": "CoreLine",
		"usd": 52,
		"local": 10,
		"opex": 3,
		"stock": 60,
		"description": "PCIe 4.0 NVMe SSD, 1 TB, up to 5000 MB/s.",
		"specs": {
			"custom_storage_capacity": "1 TB",
			"custom_storage_form_factor": "M.2 2280",
			"custom_storage_interface": "PCIe 4.0 x4",
			"custom_storage_read_speed_mb_s": 5000,
		},
	},
	{
		"code": "DEMO-PSU-650W",
		"name": "CoreLine 650W Gold PSU",
		"group": "Power Supplies",
		"brand": "CoreLine",
		"usd": 48,
		"local": 12,
		"opex": 3,
		"stock": 30,
		"description": "650 W 80+ Gold fully modular power supply.",
		"specs": {
			"custom_component_psu_wattage": 650,
			"custom_component_psu_efficiency": "80+ Gold",
			"custom_component_psu_modularity": "Fully Modular",
		},
	},
	{
		"code": "DEMO-ROUTER-WIFI6",
		"name": "AeroByte WiFi 6 Router",
		"group": "Routers",
		"brand": "AeroByte",
		"usd": 58,
		"local": 14,
		"opex": 4,
		"stock": 26,
		"description": "Dual-band WiFi 6 router, 4 Gigabit LAN ports.",
		"specs": {
			"custom_network_device_type": "Router",
			"custom_network_wifi_standard": "Wi-Fi 6 (802.11ax)",
			"custom_network_bands": "Dual-band",
			"custom_network_lan_ports": 4,
		},
	},
	{
		"code": "DEMO-HUB-USB-C",
		"name": "Vertex USB-C Hub 8-in-1",
		"group": "Cables & Accessories",
		"brand": "Vertex",
		"usd": 24,
		"local": 6,
		"opex": 2,
		"stock": 50,
		"description": "8-in-1 USB-C hub: HDMI 4K, SD, USB 3.0 and PD 100 W.",
		"specs": {
			"custom_cable_type": "Adapter",
			"custom_cable_connector_a": "USB-C",
			"custom_cable_connector_b": "HDMI",
			"custom_cable_data_rate": "USB 3.2",
		},
	},
	{
		"code": "DEMO-WEBCAM-1080P",
		"name": "AeroByte 1080p Webcam",
		"group": "Webcams",
		"brand": "AeroByte",
		"usd": 28,
		"local": 8,
		"opex": 2,
		"stock": 34,
		"description": "Full HD webcam with dual microphones and privacy shutter.",
		"specs": {
			"custom_audio_device_type": "Webcam",
			"custom_webcam_resolution": "1080p",
			"custom_webcam_fps": 30,
			"custom_webcam_privacy_shutter": 1,
		},
	},
	{
		"code": "DEMO-PRINTER-G3430",
		"name": "Canon PIXMA G3430 Ink Tank Printer",
		"group": "Inkjet Printers",
		"brand": "Canon",
		"usd": 135,
		"local": 30,
		"opex": 8,
		"stock": 10,
		"description": "A4 ink tank printer with print, scan and copy.",
		"specs": {
			"custom_printer_technology": "Ink Tank",
			"custom_print_color": "Color",
			"custom_printer_function": "Print / Scan / Copy",
			"custom_max_paper_size": "A4",
			"custom_has_wifi": 1,
		},
	},
	{
		"code": "DEMO-INK-003-CYAN",
		"name": "Canon GI-33 Cyan Ink Bottle 70ml",
		"group": "Ink Cartridges",
		"brand": "Canon",
		"usd": 9,
		"local": 3,
		"opex": 1,
		"stock": 80,
		"description": "Genuine Canon cyan ink bottle for PIXMA G series.",
		"specs": {
			"custom_consumable_type": "Ink Bottle",
			"custom_ink_color": "Cyan",
			"custom_oem_type": "Original (OEM)",
			"custom_volume_ml": 70,
		},
	},
	{
		"code": "DEMO-SCANNER-DRC230",
		"name": "Canon DR-C230 Document Scanner",
		"group": "Scanners",
		"brand": "Canon",
		"usd": 280,
		"local": 60,
		"opex": 10,
		"stock": 8,
		"description": "A4 duplex document scanner with automatic feeder.",
		"specs": {
			"custom_scanner_duplex": "Duplex",
			"custom_scanner_feeder": "Yes",
			"custom_scanner_paper_side": "Double-sided",
		},
	},
)

ZONES = (
	{"zone_name": "Tripoli - Center", "city": "Tripoli", "area": "Center", "fee": 10, "free_above": 500, "eta": 1},
	{"zone_name": "Tripoli - Hay Alandalus", "city": "Tripoli", "area": "Hay Alandalus", "fee": 15, "free_above": 700, "eta": 2},
	{"zone_name": "Benghazi - Center", "city": "Benghazi", "area": "Center", "fee": 25, "free_above": 1200, "eta": 3},
	{"zone_name": "Misrata - Center", "city": "Misrata", "area": "Center", "fee": 20, "free_above": 1000, "eta": 3},
)


def _slug(value: str) -> str:
	return "".join(ch if ch.isalnum() else "-" for ch in value.lower()).strip("-")


def _image_path(item: dict) -> str:
	directory = frappe.get_site_path("public", "files", "demo")
	os.makedirs(directory, exist_ok=True)
	filename = f"{_slug(item['name'])}.svg"
	path = os.path.join(directory, filename)
	title = html.escape(item["name"])
	category = html.escape(item.get("group", ""))
	hue_seed = sum(ord(ch) for ch in item["code"]) % 360
	svg = f"""<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="hsl({hue_seed}, 55%, 88%)"/>
      <stop offset="100%" stop-color="hsl({(hue_seed + 48) % 360}, 60%, 68%)"/>
    </linearGradient>
  </defs>
  <rect width="800" height="800" fill="url(#g)"/>
  <circle cx="650" cy="150" r="180" fill="rgba(255,255,255,0.35)"/>
  <circle cx="120" cy="690" r="220" fill="rgba(255,255,255,0.22)"/>
  <text x="60" y="380" font-family="Arial, sans-serif" font-size="30" fill="#1f2937" opacity="0.7">{category}</text>
  <text x="60" y="450" font-family="Arial, sans-serif" font-size="48" font-weight="700" fill="#111827">{title}</text>
  <text x="60" y="720" font-family="Arial, sans-serif" font-size="26" fill="#374151" opacity="0.7">Demo image · Ratiq</text>
</svg>
"""
	with open(path, "w", encoding="utf-8") as handle:
		handle.write(svg)
	return f"/files/demo/{filename}"


def _ensure_fx():
	try:
		fx_service.get_pricing_rates(pricing_service.get_settings(), allow_stale=False)
		return "fresh"
	except Exception:  # noqa: BLE001 - create demo rates below
		pass

	from ratiq.tests.smoke import (
		_ensure_approver,
		_ensure_bank,
		_ensure_fx_rates,
		_ensure_settings_bank,
	)

	approver = _ensure_approver()
	bank = _ensure_bank()
	_ensure_settings_bank(bank)
	_ensure_fx_rates(approver, bank)
	return "refreshed"


def _ensure_brands():
	for brand in BRANDS:
		if not frappe.db.exists("Brand", brand):
			frappe.get_doc({"doctype": "Brand", "brand": brand}).insert(
				ignore_permissions=True
			)


def _ensure_stock(item_code: str, qty: float):
	settings = frappe.get_cached_doc("Ratiq Settings")
	warehouse = settings.main_warehouse
	if not warehouse:
		frappe.throw("No main warehouse configured in Ratiq Settings")
	actual = (
		frappe.db.get_value(
			"Bin", {"item_code": item_code, "warehouse": warehouse}, "actual_qty"
		)
		or 0
	)
	if actual >= qty:
		return
	company = frappe.defaults.get_global_default("company") or frappe.get_all(
		"Company", pluck="name", limit=1
	)[0]
	entry = frappe.get_doc(
		{
			"doctype": "Stock Entry",
			"stock_entry_type": "Material Receipt",
			"company": company,
			"items": [
				{
					"item_code": item_code,
					"qty": qty - actual,
					"t_warehouse": warehouse,
					"basic_rate": 1,
				}
			],
		}
	)
	entry.insert(ignore_permissions=True)
	entry.submit()


def _ensure_products():
	_ensure_brands()
	created = []
	updated = []
	for product in PRODUCTS:
		image = _image_path(product)
		exists = frappe.db.exists("Item", product["code"])
		if exists:
			item = frappe.get_doc("Item", product["code"])
			updated.append(product["code"])
		else:
			item = frappe.new_doc("Item")
			item.item_code = product["code"]
			created.append(product["code"])

		item.item_name = product["name"]
		item.custom_model = product.get("model") or product["name"]
		item.custom_condition = product.get("condition") or "New"
		item.item_group = product["group"]
		for fieldname, value in (product.get("specs") or {}).items():
			item.set(fieldname, value)
		item.brand = product["brand"]
		item.stock_uom = "Unit"
		item.is_sales_item = 1
		item.is_stock_item = 1
		item.disabled = 0
		item.image = image
		item.description = (
			f"<p>{html.escape(product['description'])}</p>"
			"<p>ضمان 12 شهرًا · توصيل داخل ليبيا · الدفع عند الاستلام أو تحويل بنكي.</p>"
		)
		item.usd_unit_cost = product["usd"]
		item.allocated_local_cost_lyd = product["local"]
		item.allocated_variable_opex_lyd = product["opex"]
		item.save(ignore_permissions=True)
		_ensure_stock(item.name, product["stock"])
		pricing_service.recalculate_item_price(item.name, allow_stale=True)
	return {"created": created, "updated": updated}


def _ensure_zones():
	names = []
	for zone in ZONES:
		name = frappe.db.get_value("Delivery Zone", {"zone_name": zone["zone_name"]}, "name")
		if name:
			doc = frappe.get_doc("Delivery Zone", name)
		else:
			doc = frappe.new_doc("Delivery Zone")
			doc.zone_name = zone["zone_name"]
		doc.city = zone["city"]
		doc.area = zone["area"]
		doc.serviceable = 1
		doc.cod_available = 1
		doc.delivery_fee = zone["fee"]
		doc.free_delivery_threshold = zone["free_above"]
		doc.eta_days = zone["eta"]
		doc.save(ignore_permissions=True)
		names.append(doc.name)
	return names


def _ensure_settings():
	settings = frappe.get_doc("Ratiq Settings")
	settings.support_email = settings.support_email or "support@ratiq.local"
	settings.support_phone = settings.support_phone or "+218 91 000 0000"
	settings.bank_transfer_beneficiary_name = (
		settings.bank_transfer_beneficiary_name or "Ratiq Demo"
	)
	settings.bank_transfer_bank_name = settings.bank_transfer_bank_name or "Demo Bank"
	settings.bank_transfer_account_number = (
		settings.bank_transfer_account_number or "0000-0000-0000"
	)
	settings.bank_transfer_iban = settings.bank_transfer_iban or "LY00 0000 0000 0000 0000 0000"
	settings.bank_transfer_deadline_hours = settings.bank_transfer_deadline_hours or 72
	if not settings.delivery_charge_account:
		company = frappe.defaults.get_global_default("company") or frappe.get_all(
			"Company", pluck="name", limit=1
		)[0]
		abbr = frappe.db.get_value("Company", company, "abbr")
		settings.delivery_charge_account = f"Sales - {abbr}"
	settings.enable_cod = 1
	settings.enable_bank_transfer = 1
	settings.allow_guest_checkout = 1
	settings.flags.ignore_permissions = True
	settings.save(ignore_permissions=True)


def seed():
	"""Create the demo catalogue, zones and settings; return a summary."""
	frappe.flags.ignore_permissions = True
	rates = _ensure_fx()
	_ensure_settings()
	zones = _ensure_zones()
	products = _ensure_products()
	frappe.db.commit()
	return {
		"rates": rates,
		"zones": zones,
		"products": products,
		"publish_date": nowdate(),
	}


def purge():
	"""Remove the demo catalogue and the fake demo brands.

	Deletes every ``DEMO-*`` item together with the test Sales Orders, Stock
	Entries, ledgers, prices and bins that reference it, then removes the fake
	brands and the demo-only Item Groups. Real items (for example
	``MSI-27-hq``) are kept.
	"""
	frappe.flags.ignore_permissions = True

	items = frappe.get_all("Item", filters={"name": ("like", "DEMO-%")}, pluck="name")

	sales_orders: set[str] = set()
	stock_entries: set[str] = set()
	if items:
		sales_orders = set(
			frappe.get_all(
				"Sales Order Item",
				filters={"item_code": ("in", items)},
				pluck="parent",
			)
		)
		stock_entries = set(
			frappe.get_all(
				"Stock Entry Detail",
				filters={"item_code": ("in", items)},
				pluck="parent",
			)
		)

	for name in sorted(sales_orders):
		doc = frappe.get_doc("Sales Order", name)
		if doc.docstatus == 1:
			doc.cancel()
		frappe.delete_doc(
			"Sales Order", name, force=1, ignore_permissions=True, delete_permanently=True
		)

	for name in sorted(stock_entries):
		doc = frappe.get_doc("Stock Entry", name)
		if doc.docstatus == 1:
			doc.cancel()
		frappe.delete_doc(
			"Stock Entry", name, force=1, ignore_permissions=True, delete_permanently=True
		)

	if items:
		frappe.db.delete("Stock Ledger Entry", {"item_code": ("in", items)})
		frappe.db.delete("Item Price", {"item_code": ("in", items)})
		frappe.db.delete("Bin", {"item_code": ("in", items)})
		frappe.db.delete("Pricing Rule Item Code", {"item_code": ("in", items)})
		if stock_entries:
			frappe.db.delete(
				"GL Entry",
				{
					"voucher_type": "Stock Entry",
					"voucher_no": ("in", sorted(stock_entries)),
				},
			)
		for name in items:
			frappe.delete_doc(
				"Item", name, force=1, ignore_permissions=True, delete_permanently=True
			)

	deleted_brands = []
	for brand in BRANDS:
		if frappe.db.exists("Brand", brand):
			frappe.delete_doc(
				"Brand", brand, force=1, ignore_permissions=True, delete_permanently=True
			)
			deleted_brands.append(brand)

	# The canonical Item Group tree is owned by ratiq.setup.catalogue; never
	# delete taxonomy groups here.
	deleted_groups: list[str] = []

	frappe.db.commit()
	frappe.clear_cache()
	return {
		"items": items,
		"sales_orders": sorted(sales_orders),
		"stock_entries": sorted(stock_entries),
		"brands": deleted_brands,
		"item_groups": deleted_groups,
	}
