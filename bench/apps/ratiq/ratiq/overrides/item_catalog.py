"""Catalog validation rules from ``ERPNEXT_ITEM_CATALOG.md`` §7 and
``ITEM_GROUP_SETTINGS.md``.

Runs from the existing Item ``validate`` hook in :mod:`ratiq.overrides.item`.
Classification uses the standard Item Group picker: an Item points at one leaf
group.  Facet rules only apply to the tracked families (Laptops, Desktops,
All-in-One, Printers, Scanners, Mouse, Keyboard and consumables); items in
unrelated groups are untouched.
"""

from __future__ import annotations

import frappe
from frappe import _
from frappe.utils import cint, flt

from ratiq.setup.item_catalog import (
	COMPUTER_FAMILIES,
	resolve_family,
)

USE_FLAGS = (
	"custom_use_gaming",
	"custom_use_home",
	"custom_use_office",
	"custom_use_business",
	"custom_use_convertible",
	"custom_use_workstation",
)

COMMON_REQUIRED = ("brand", "custom_model", "custom_condition")

COMPUTER_REQUIRED = (
	"custom_cpu_brand",
	"custom_cpu_family",
	"custom_cpu_model",
	"custom_gpu_integrated_brand",
	"custom_ram_gb",
	"custom_ram_type",
	"custom_storage_gb",
	"custom_storage_type",
	"custom_os",
)

DISPLAY_REQUIRED = (
	"custom_screen_size_in",
	"custom_resolution",
	"custom_panel_type",
	"custom_refresh_rate_hz",
)
DESKTOP_REQUIRED = ("custom_pc_form_factor",)
MONITOR_REQUIRED = DISPLAY_REQUIRED
PRINTER_REQUIRED = (
	"custom_printer_technology",
	"custom_print_color",
	"custom_printer_function",
	"custom_max_paper_size",
)
SCANNER_REQUIRED = (
	"custom_scanner_duplex",
	"custom_scanner_feeder",
	"custom_scanner_paper_side",
)
MOUSE_REQUIRED = ("custom_mouse_shape",)
GAMING_MOUSE_REQUIRED = (
	"custom_mouse_weight_g",
	"custom_mouse_dpi",
	"custom_mouse_polling_rate_hz",
	"custom_mouse_switch_type",
	"custom_mouse_connectivity",
	"custom_mouse_latency_ms",
	"custom_mouse_grip_style",
)
GAMING_KEYBOARD_REQUIRED = (
	"custom_keyboard_switch_type",
	"custom_keyboard_polling_rate_hz",
	"custom_keyboard_nkro",
	"custom_keyboard_form_factor",
	"custom_keyboard_connectivity",
	"custom_keyboard_keycaps",
)
CONSUMABLE_REQUIRED = ("custom_consumable_type", "custom_ink_color", "custom_oem_type")

STORAGE_REQUIRED = (
	"custom_storage_capacity",
	"custom_storage_form_factor",
	"custom_storage_interface",
)
NETWORK_REQUIRED = ("custom_network_device_type",)
CABLE_REQUIRED = (
	"custom_cable_type",
	"custom_cable_connector_a",
	"custom_cable_connector_b",
)
SOFTWARE_REQUIRED = ("custom_software_type",)
AUDIO_REQUIRED = ("custom_audio_device_type",)
WEBCAM_REQUIRED = ("custom_webcam_resolution",)
UPS_REQUIRED = ("custom_ups_capacity_va", "custom_ups_capacity_w")
SHREDDER_REQUIRED = ("custom_shredder_cut_type", "custom_shredder_sheet_capacity")
CPU_REQUIRED = (
	"custom_component_cpu_socket",
	"custom_component_cpu_cores",
	"custom_component_cpu_threads",
	"custom_component_cpu_tdp_w",
)
MOTHERBOARD_REQUIRED = (
	"custom_component_mb_socket",
	"custom_component_mb_chipset",
	"custom_component_mb_form_factor",
	"custom_component_mb_ram_type",
)
GPU_REQUIRED = (
	"custom_component_gpu_brand",
	"custom_component_gpu_model",
	"custom_component_gpu_vram_gb",
	"custom_component_gpu_tdp_w",
)
RAM_REQUIRED = (
	"custom_component_ram_capacity",
	"custom_component_ram_type",
	"custom_component_ram_speed_mhz",
	"custom_component_ram_form_factor",
)
PSU_REQUIRED = (
	"custom_component_psu_wattage",
	"custom_component_psu_efficiency",
	"custom_component_psu_modularity",
)
CASE_REQUIRED = (
	"custom_component_case_form_factor",
	"custom_component_case_mb_support",
)
COOLING_REQUIRED = (
	"custom_component_cooler_type",
	"custom_component_cooler_sockets",
	"custom_component_cooler_tdp_rating_w",
)
FAN_REQUIRED = ("custom_component_fan_size_mm",)

SANITY_RANGES = {
	"custom_mouse_weight_g": (1, 2000, "Mouse weight", "Mouse"),
	"custom_mouse_dpi": (100, 100000, "Mouse DPI", "Mouse"),
	"custom_scanner_speed_ppm": (1, 10000, "Scan speed", "Scanner"),
}


def _missing(doc, fieldnames: tuple[str, ...] | list[str]) -> list[str]:
	missing: list[str] = []
	for fieldname in fieldnames:
		value = doc.get(fieldname)
		if isinstance(value, str):
			if not value.strip():
				missing.append(fieldname)
		elif value in (None, 0):
			missing.append(fieldname)
	return missing


def _sub_groups(doc) -> set[str]:
	return {
		row.get("item_group")
		for row in (doc.get("custom_sub_item_groups") or [])
		if row.get("item_group")
	}


def _required_for(family: str, doc) -> list[str]:
	required = list(COMMON_REQUIRED)

	if family in COMPUTER_FAMILIES:
		required.extend(COMPUTER_REQUIRED)
		if family in ("Laptop", "All-in-One"):
			required.extend(DISPLAY_REQUIRED)
		if family == "Desktop":
			required.extend(DESKTOP_REQUIRED)
	elif family == "Monitor":
		required.extend(MONITOR_REQUIRED)
	elif family == "Printer":
		required.extend(PRINTER_REQUIRED)
	elif family == "Scanner":
		required.extend(SCANNER_REQUIRED)
	elif family == "Mouse":
		required.extend(MOUSE_REQUIRED)
		if doc.get("custom_mouse_gaming"):
			required.extend(GAMING_MOUSE_REQUIRED)
	elif family == "Keyboard":
		if doc.get("custom_keyboard_gaming"):
			required.extend(GAMING_KEYBOARD_REQUIRED)
	elif family == "Consumable":
		required.extend(CONSUMABLE_REQUIRED)
		if doc.get("custom_consumable_type") == "Ink Bottle":
			required.append("custom_volume_ml")
	elif family in ("Storage", "PCStorage"):
		required.extend(STORAGE_REQUIRED)
	elif family == "Networking":
		required.extend(NETWORK_REQUIRED)
	elif family == "Cables":
		required.extend(CABLE_REQUIRED)
	elif family == "Software":
		required.extend(SOFTWARE_REQUIRED)
	elif family == "Audio":
		required.extend(AUDIO_REQUIRED)
	elif family == "Webcam":
		required.extend(WEBCAM_REQUIRED)
	elif family == "UPS":
		required.extend(UPS_REQUIRED)
	elif family == "Shredder":
		required.extend(SHREDDER_REQUIRED)
	elif family == "CPU":
		required.extend(CPU_REQUIRED)
	elif family == "Motherboard":
		required.extend(MOTHERBOARD_REQUIRED)
	elif family == "GPU":
		required.extend(GPU_REQUIRED)
	elif family == "RAM":
		required.extend(RAM_REQUIRED)
	elif family == "PSU":
		required.extend(PSU_REQUIRED)
	elif family == "Case":
		required.extend(CASE_REQUIRED)
	elif family == "Cooling":
		required.extend(COOLING_REQUIRED)
	elif family == "Fan":
		required.extend(FAN_REQUIRED)
	return required


def validate_catalog_item(doc, method=None):
	"""Validate facets for tracked families."""
	family = resolve_family(doc.get("item_group"), _sub_groups(doc))
	if not family:
		return

	# Required facets per family (server-side authority).
	missing = _missing(doc, _required_for(family, doc))
	if missing:
		labels = ", ".join(_(doc.meta.get_label(field)) for field in missing)
		frappe.throw(_("Missing required catalog fields: {0}").format(labels))

	if family in COMPUTER_FAMILIES:
		# At least one use case.
		if not any(cint(doc.get(field)) for field in USE_FLAGS):
			frappe.throw(
				_(
					"Tick at least one use case: Gaming, Home, Office, "
					"Business, Convertible or Workstation."
				)
			)

		# CPU family must start with the CPU brand.
		cpu_brand = doc.get("custom_cpu_brand")
		cpu_family = doc.get("custom_cpu_family")
		if (
			cpu_brand
			and cpu_family
			and "Other" not in (cpu_brand, cpu_family)
			and not cpu_family.startswith(cpu_brand)
		):
			frappe.throw(
				_("CPU family {0} does not match CPU brand {1}.").format(
					cpu_family, cpu_brand
				)
			)

		# Dedicated GPU is optional, but a model is required once a brand is set.
		dedicated = doc.get("custom_gpu_dedicated_brand")
		if dedicated and dedicated != "None" and not (
			doc.get("custom_gpu_dedicated_model") or ""
		).strip():
			frappe.throw(_("Fill the dedicated GPU model or set the brand to None."))

		# Warning only.
		if cint(doc.get("custom_use_gaming")) and dedicated == "None":
			frappe.msgprint(
				_("Marked Gaming but has no dedicated GPU."),
				indicator="orange",
				alert=True,
			)

	# Sanity ranges for the remaining numeric facets.  The range only applies
	# to its own family: newly added numeric columns read back as 0 on existing
	# items of other families, and 0 is treated as "not set" (required numeric
	# facets are already rejected by ``_missing`` above).
	for fieldname, (low, high, label, scope) in SANITY_RANGES.items():
		if family != scope:
			continue
		value = doc.get(fieldname)
		if value in (None, ""):
			continue
		value = flt(value)
		if value == 0:
			continue
		if not low <= value <= high:
			frappe.throw(_("{0} must be between {1} and {2}.").format(label, low, high))

	# Brand + part number unique when a part number is supplied.
	part_number = (doc.get("custom_part_number") or "").strip()
	brand = doc.get("brand")
	if part_number and brand:
		filters = {"brand": brand, "custom_part_number": part_number}
		if doc.name:
			filters["name"] = ("!=", doc.name)
		duplicate = frappe.db.exists("Item", filters)
		if duplicate:
			frappe.throw(
				_("Part number {0} already exists on item {1}.").format(
					part_number, duplicate
				)
			)

	# Item name length and ASCII (warnings).
	item_name = doc.get("item_name") or ""
	if len(item_name) > 140:
		frappe.msgprint(
			_("Item name is longer than 140 characters."), indicator="orange", alert=True
		)
	if item_name and not item_name.isascii():
		frappe.msgprint(
			_("Item name contains non-ASCII characters."), indicator="orange", alert=True
		)

	# ADF on a print-only device (warning).
	if doc.get("custom_adf") and doc.get("custom_printer_function") == "Print Only":
		frappe.msgprint(
			_("Document feeder ticked on a Print Only device."),
			indicator="orange",
			alert=True,
		)

	# Ink bottle needs a volume.
	if (
		doc.get("custom_consumable_type") == "Ink Bottle"
		and not doc.get("custom_volume_ml")
	):
		frappe.throw(_("An ink bottle needs a volume in ml."))

	# Compatible printers must be printer items.
	for row in doc.get("custom_compatible_printers") or []:
		printer = row.get("printer")
		if not printer:
			continue
		printer_group = frappe.db.get_value("Item", printer, "item_group")
		if resolve_family(printer_group) != "Printer":
			frappe.throw(
				_("Compatible printer {0} is not in the Printers group.").format(printer)
			)
