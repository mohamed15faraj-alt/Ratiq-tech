"""Smoke checks for the item catalog facets (ERPNEXT_ITEM_CATALOG.md §7 and
ITEM_GROUP_SETTINGS.md).

These build unsaved Item documents and call the validation hook directly, so
they never write stock, prices or ledger rows.

Run with::

    bench --site shop.localhost execute ratiq.tests.item_catalog_smoke.run
"""

from __future__ import annotations

import copy

import frappe

from ratiq.overrides.item_catalog import validate_catalog_item
from ratiq.setup.item_catalog import resolve_family


BASE_LAPTOP = {
	"doctype": "Item",
	"name": "LAP-SMOKE-1",
	"item_code": "LAP-SMOKE-1",
	"item_name": "Lenovo LOQ 15IAX9 - Core i5-12450HX / 16GB / 512GB SSD / RTX 4050 / 15.6in FHD 144Hz",
	"item_group": "Laptops",
	"brand": "Lenovo",
	"stock_uom": "Unit",
	"is_stock_item": 1,
	"custom_model": "LOQ 15IAX9",
	"custom_part_number": "SMOKE-MPN-1",
	"custom_condition": "New",
	"custom_cpu_brand": "Intel",
	"custom_cpu_family": "Intel Core i5",
	"custom_cpu_model": "Core i5-12450HX",
	"custom_cpu_generation": "12th Gen",
	"custom_gpu_integrated_brand": "Intel",
	"custom_gpu_dedicated_brand": "NVIDIA",
	"custom_gpu_dedicated_model": "GeForce RTX 4050",
	"custom_gpu_vram_gb": 6,
	"custom_ram_gb": "16 GB",
	"custom_ram_type": "DDR5",
	"custom_storage_gb": "512 GB",
	"custom_storage_type": "SSD NVMe",
	"custom_os": "FreeDOS",
	"custom_use_gaming": 1,
	"custom_screen_size_in": '15.6"',
	"custom_resolution": "FHD 1920x1080",
	"custom_panel_type": "IPS",
	"custom_refresh_rate_hz": "144 Hz",
}

BASE_PRINTER = {
	"doctype": "Item",
	"name": "PRN-SMOKE-1",
	"item_code": "PRN-SMOKE-1",
	"item_name": "Canon PIXMA G3430 - Ink Tank Color Print / Scan / Copy A4 WiFi",
	"item_group": "Inkjet Printers",
	"brand": "Canon",
	"stock_uom": "Unit",
	"is_stock_item": 1,
	"custom_model": "PIXMA G3430",
	"custom_part_number": "SMOKE-PRN-1",
	"custom_condition": "New",
	"custom_printer_technology": "Ink Tank",
	"custom_print_color": "Color",
	"custom_printer_function": "Print / Scan / Copy",
	"custom_max_paper_size": "A4",
	"custom_has_wifi": 1,
}

BASE_INK = {
	"doctype": "Item",
	"name": "INK-SMOKE-1",
	"item_code": "INK-SMOKE-1",
	"item_name": "Epson 003 Cyan Ink Bottle 65ml (OEM)",
	"item_group": "Ink Cartridges",
	"brand": "Epson",
	"stock_uom": "Unit",
	"is_stock_item": 1,
	"custom_model": "003",
	"custom_part_number": "SMOKE-INK-1",
	"custom_condition": "New",
	"custom_consumable_type": "Ink Bottle",
	"custom_ink_color": "Cyan",
	"custom_oem_type": "Original (OEM)",
	"custom_volume_ml": 65,
}

BASE_SCANNER = {
	"doctype": "Item",
	"name": "SCN-SMOKE-1",
	"item_code": "SCN-SMOKE-1",
	"item_name": "Canon DR-C230 Office Document Scanner",
	"item_group": "Scanners",
	"brand": "Canon",
	"stock_uom": "Unit",
	"is_stock_item": 1,
	"custom_model": "DR-C230",
	"custom_condition": "New",
	"custom_scanner_duplex": "Duplex",
	"custom_scanner_feeder": "Yes",
	"custom_scanner_paper_side": "Double-sided",
	"custom_has_wifi": 0,
	"custom_has_ethernet": 0,
}

BASE_MOUSE = {
	"doctype": "Item",
	"name": "MSE-SMOKE-1",
	"item_code": "MSE-SMOKE-1",
	"item_name": "Logitech G Pro X Superlight 2",
	"item_group": "Mouse",
	"custom_mouse_gaming": 1,
	"brand": "Logitech",
	"stock_uom": "Unit",
	"is_stock_item": 1,
	"custom_model": "G Pro X Superlight 2",
	"custom_condition": "New",
	"custom_mouse_shape": "Symmetrical / Ambidextrous",
	"custom_mouse_weight_g": 60,
	"custom_mouse_dpi": 32000,
	"custom_mouse_polling_rate_hz": "1000 Hz",
	"custom_mouse_switch_type": "Optical",
	"custom_mouse_connectivity": "Wireless 2.4GHz",
	"custom_mouse_latency_ms": 1,
	"custom_mouse_grip_style": "Palm",
}

BASE_KEYBOARD = {
	"doctype": "Item",
	"name": "KBD-SMOKE-1",
	"item_code": "KBD-SMOKE-1",
	"item_name": "Keychron Q1 TKL Mechanical Keyboard",
	"item_group": "Keyboard",
	"custom_keyboard_gaming": 1,
	"brand": "Keychron",
	"stock_uom": "Unit",
	"is_stock_item": 1,
	"custom_model": "Q1",
	"custom_condition": "New",
	"custom_keyboard_connectivity": "Wired",
	"custom_keyboard_switch_type": "Mechanical",
	"custom_keyboard_polling_rate_hz": "1000 Hz",
	"custom_keyboard_nkro": "NKRO",
	"custom_keyboard_form_factor": "TKL",
	"custom_keyboard_keycaps": "PBT",
}


def _doc(base: dict, **overrides) -> frappe.model.document.Document:
	data = copy.deepcopy(base)
	data.update(overrides)
	return frappe.get_doc(data)


def _check(results: dict, label: str, doc, expect_error: bool) -> None:
	try:
		validate_catalog_item(doc)
	except Exception as exc:  # noqa: BLE001 - report the actual failure type
		if expect_error:
			results[label] = f"ok ({type(exc).__name__})"
		else:
			results[label] = f"FAIL: unexpected {type(exc).__name__}: {exc}"
	else:
		results[label] = "ok" if not expect_error else "FAIL: expected an error"


def _warnings(doc) -> list[str]:
	"""Run validation with msgprint captured; return the warning messages."""
	captured: list[str] = []
	original = frappe.msgprint

	def capture(message, *args, **kwargs):
		captured.append(str(message))

	frappe.msgprint = capture
	try:
		validate_catalog_item(doc)
	finally:
		frappe.msgprint = original
	return captured


def _duplicate_part_number_check(results: dict) -> None:
	existing = _doc(
		BASE_LAPTOP,
		name="LAP-SMOKE-DUP",
		item_code="LAP-SMOKE-DUP",
		item_name="Smoke duplicate holder",
		custom_part_number="SMOKE-DUP-MPN",
		is_stock_item=0,
	)
	try:
		existing.flags.ignore_ratiq_naming = True
		existing.insert(ignore_permissions=True)
		duplicate = _doc(
			BASE_LAPTOP,
			name="LAP-SMOKE-DUP-2",
			item_code="LAP-SMOKE-DUP-2",
			item_name="Smoke duplicate attempt",
			custom_part_number="SMOKE-DUP-MPN",
		)
		duplicate.flags.ignore_ratiq_naming = True
		_check(results, "duplicate part number", duplicate, expect_error=True)
	finally:
		for name in frappe.get_all(
			"Item",
			filters={"item_name": ("in", ["Smoke duplicate holder", "Smoke duplicate attempt"])},
			pluck="name",
			limit_page_length=0,
		):
			frappe.delete_doc("Item", name, force=1, ignore_permissions=True)
		frappe.db.commit()


def check_existing() -> dict:
	"""Validate items already in the site without saving them."""
	results: dict[str, str] = {}
	for name in ("MSI-27-hq", "SMOKE-TEST-ITEM"):
		if not frappe.db.exists("Item", name):
			continue
		doc = frappe.get_doc("Item", name)
		try:
			validate_catalog_item(doc)
		except Exception as exc:  # noqa: BLE001
			results[name] = f"FAIL: {type(exc).__name__}: {exc}"
		else:
			results[name] = "ok"
	return results


def run() -> dict:
	results: dict[str, str] = {}

	# Family resolution from the leaf Item Group (default ERPNext behaviour).
	families = {
		"Computers": None,
		"Laptops": "Laptop",
		"Desktops": "Desktop",
		"All-in-One": "All-in-One",
		"Monitors": "Monitor",
		"Home/Office Monitor": "Monitor",
		"Gaming Monitor": "Monitor",
		"Inkjet Printers": "Printer",
		"Scanners": "Scanner",
		"Mouse": "Mouse",
		"Keyboard": "Keyboard",
		"Inks & Cartridges": "Consumable",
		"Ink Cartridges": "Consumable",
		"Storage Devices": "Storage",
		"Storage Device": "Storage",
		"Networking": "Networking",
		"Routers": "Networking",
		"Cables & Accessories": "Cables",
		"Software & Services": "Software",
		"Operating Systems": "Software",
		"Peripherals": "Peripheral",
		"Microphones": "Audio",
		"Headphones": "Audio",
		"Webcams": "Webcam",
		"UPS Systems": "UPS",
		"Paper Shredders": "Shredder",
		"Build a PC": "Component",
		"CPU/Processors": "CPU",
		"GPU/Graphics Cards": "GPU",
		"Motherboards": "Motherboard",
		"Memory (RAM)": "RAM",
		"Power Supplies": "PSU",
		"PC Cases": "Case",
		"Cooling": "Cooling",
		"Fans": "Fan",
		"Services": None,
	}
	for group, expected in families.items():
		actual = resolve_family(group)
		results[f"family:{group}"] = (
			"ok" if actual == expected else f"FAIL: {actual!r} != {expected!r}"
		)

	# Happy paths.
	for label, base in (
		("valid laptop", BASE_LAPTOP),
		("valid printer", BASE_PRINTER),
		("valid ink bottle", BASE_INK),
		("valid scanner", BASE_SCANNER),
		("valid mouse", BASE_MOUSE),
		("valid keyboard", BASE_KEYBOARD),
	):
		_check(results, label, _doc(base), expect_error=False)

	# A leaf Item Group is the default and needs no separate sub group.
	_check(
		results,
		"leaf item group direct",
		_doc(BASE_LAPTOP, item_group="Laptops"),
		expect_error=False,
	)

	# Missing required facet.
	_check(
		results,
		"missing OS",
		_doc(BASE_LAPTOP, custom_os=None),
		expect_error=True,
	)

	# No use case ticked.
	_check(
		results,
		"no use case",
		_doc(
			BASE_LAPTOP,
			custom_use_gaming=0,
			custom_use_home=0,
			custom_use_office=0,
			custom_use_workstation=0,
		),
		expect_error=True,
	)

	# CPU family/brand mismatch.
	_check(
		results,
		"cpu mismatch",
		_doc(BASE_LAPTOP, custom_cpu_family="AMD Ryzen 5"),
		expect_error=True,
	)

	# Dedicated GPU without a model.
	_check(
		results,
		"gpu model missing",
		_doc(BASE_LAPTOP, custom_gpu_dedicated_model=None),
		expect_error=True,
	)

	# Dedicated GPU is optional.
	_check(
		results,
		"dedicated GPU optional",
		_doc(BASE_LAPTOP, custom_gpu_dedicated_brand=None, custom_gpu_dedicated_model=None),
		expect_error=False,
	)

	# Gaming mouse/keyboard detailed specs.
	_check(
		results,
		"gaming mouse dpi required",
		_doc(BASE_MOUSE, custom_mouse_dpi=None),
		expect_error=True,
	)
	_check(
		results,
		"gaming keyboard form factor required",
		_doc(BASE_KEYBOARD, custom_keyboard_form_factor=None),
		expect_error=True,
	)

	# Numeric sanity range.
	_check(
		results,
		"mouse weight range",
		_doc(BASE_MOUSE, custom_mouse_weight_g=0),
		expect_error=True,
	)

	# Ink bottle without volume.
	_check(
		results,
		"ink volume",
		_doc(BASE_INK, custom_volume_ml=None),
		expect_error=True,
	)

	# Compatible printer must be a printer item.
	_check(
		results,
		"compatible printer",
		_doc(
			BASE_INK,
			custom_compatible_printers=[
				{"doctype": "Item Compatible Printer", "printer": "MSI-27-hq"}
			],
		),
		expect_error=True,
	)

	# Items outside the tracked families are left alone.
	_check(
		results,
		"non-taxonomy group untouched",
		_doc(
			BASE_LAPTOP,
			item_group="Services",
			custom_os=None,
			brand=None,
		),
		expect_error=False,
	)

	# Duplicate brand + part number (uses a temporary row).
	_duplicate_part_number_check(results)

	# Warning-only rules.
	warnings = _warnings(
		_doc(BASE_LAPTOP, item_name="X" * 141, custom_gpu_dedicated_brand="None")
	)
	results["long name warning"] = (
		"ok" if any("140" in message for message in warnings) else "FAIL: no warning"
	)
	results["gaming without dGPU"] = (
		"ok" if any("Gaming" in message for message in warnings) else "FAIL: no warning"
	)

	printer_warnings = _warnings(
		_doc(BASE_PRINTER, custom_adf=1, custom_printer_function="Print Only")
	)
	results["adf on print-only"] = (
		"ok"
		if any("Document feeder" in message for message in printer_warnings)
		else "FAIL: no warning"
	)

	return results
