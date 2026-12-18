"""Item catalog facets and validation for Ratiq.

This module implements the design in ``ERPNEXT_ITEM_CATALOG.md`` and the
merchandising rules in ``ITEM_GROUP_SETTINGS.md``: an Item uses a leaf Item
Group directly, which is ERPNext's default behaviour.  The legacy Sub Item
Group table is retained for existing rows but hidden from the form.

The live catalogue uses the storefront taxonomy (departments with marketing
subcategories as leaves).  The product *family* is resolved from the Item Group
(or any selected Sub Item Group row): anything in ``Laptops`` is the Laptop
family, anything in ``Scanners`` is the Scanner family, and so on.  Names are
read from ``catalogue_taxonomy.json`` so the ``depends_on`` expressions stay in
sync with :mod:`ratiq.setup.catalogue`.

The fields are created from code (``after_install`` / ``after_migrate``), which
is this app's fixture-equivalent: versioned, repeatable and safe to re-run.
"""

from __future__ import annotations

import json
from pathlib import Path

import frappe
from frappe.custom.doctype.custom_field.custom_field import create_custom_fields
from frappe.custom.doctype.property_setter.property_setter import make_property_setter

TAXONOMY_PATH = Path(__file__).with_name("catalogue_taxonomy.json")

# family -> the Item Group names that identify it (departments).
FAMILY_DEPARTMENTS: dict[str, tuple[str, ...]] = {
	"Laptop": ("Laptops",),
	"Desktop": ("Desktops", "Desktop PCs"),
	"All-in-One": ("All-in-One", "All-in-One PCs"),
	"Monitor": ("Monitors",),
	"Printer": ("Printers",),
	"Scanner": ("Scanners",),
	"Mouse": ("Mouse",),
	"Keyboard": ("Keyboard",),
	"Consumable": ("Inks & Cartridges", "Ink and Toner"),
	"Storage": ("Storage Devices", "Storage Device"),
	"Networking": ("Networking",),
	"Cables": ("Cables & Accessories",),
	"Software": ("Software & Services",),
	"Peripheral": ("Peripherals",),
	"Component": ("Build a PC",),
}

# Leaf groups that map to a product family.  Item Group normally holds the
# leaf directly; legacy rows may still carry leaves in
# ``custom_sub_item_groups``, so family resolution accepts both.
LEAF_FAMILIES: dict[str, str] = {
	"Laptops": "Laptop",
	"Desktops": "Desktop",
	"All-in-One": "All-in-One",
	"Monitors": "Monitor",
	"Home/Office Monitor": "Monitor",
	"Gaming Monitor": "Monitor",
	"Professional Monitor": "Monitor",
	"Portable Monitor": "Monitor",
	"Laser Printers": "Printer",
	"Inkjet Printers": "Printer",
	"All-in-One Printers": "Printer",
	"Thermal Printers": "Printer",
	"Scanners": "Scanner",
	"Ink Cartridges": "Consumable",
	"Toner Cartridges": "Consumable",
	"Ink Refill Kits": "Consumable",
	"Mouse": "Mouse",
	"Keyboard": "Keyboard",
	"Microphones": "Audio",
	"Headphones": "Audio",
	"Webcams": "Webcam",
	"UPS Systems": "UPS",
	"Paper Shredders": "Shredder",
	"HDDs": "Storage",
	"SSDs": "Storage",
	"USB Flash Drives & Memory Cards": "Storage",
	"Storage Devices": "Storage",
	"Storage Device": "Storage",
	"Routers": "Networking",
	"Switches": "Networking",
	"Modems": "Networking",
	"Network Adapters": "Networking",
	"Network Accessory": "Networking",
	"Media Cables": "Cables",
	"USB Cables": "Cables",
	"Power Adapters": "Cables",
	"Cables & Accessories": "Cables",
	"Operating Systems": "Software",
	"Productivity Software": "Software",
	"Antivirus Software": "Software",
	"Processors": "CPU",
	"CPU/Processors": "CPU",
	"Graphics Cards": "GPU",
	"GPU/Graphics Cards": "GPU",
	"Motherboards": "Motherboard",
	"Memory (RAM)": "RAM",
	"NVMe & SSD Storage": "PCStorage",
	"Hard Drives (HDD)": "PCStorage",
	"Power Supplies": "PSU",
	"PC Cases": "Case",
	"Cooling": "Cooling",
	"Fans": "Fan",
}

DEPARTMENT_FAMILIES = {
	department: family
	for family, departments in FAMILY_DEPARTMENTS.items()
	for department in departments
}

COMPUTER_FAMILIES = frozenset({"Laptop", "Desktop", "All-in-One"})


def load_taxonomy() -> dict:
	with TAXONOMY_PATH.open(encoding="utf-8") as handle:
		return json.load(handle)


def _taxonomy_groups() -> list[dict]:
	return load_taxonomy().get("itemGroups", [])


def _descendant_groups(*departments: str) -> set[str]:
	"""Return the given groups plus every descendant group in the taxonomy."""
	names = set(departments)
	groups = _taxonomy_groups()
	changed = True
	while changed:
		changed = False
		for group in groups:
			name = group["erpGroupName"]
			if group.get("parentGroup") in names and name not in names:
				names.add(name)
				changed = True
	return names


def _in_groups(names: set[str] | list[str]) -> str:
	"""Build the client-side ``eval:`` expression used by depends_on."""
	return "eval:" + json.dumps(sorted(names)) + ".includes(doc.item_group)"


def _in_any_groups(names: set[str] | list[str]) -> str:
	"""Match the parent Item Group or any selected Sub Item Group row."""
	payload = json.dumps(sorted(names))
	return (
		"eval:"
		+ payload
		+ ".includes(doc.item_group) || (doc.custom_sub_item_groups || []).some(row => "
		+ payload
		+ ".includes(row.item_group))"
	)


TAXONOMY_GROUPS = {group["erpGroupName"] for group in _taxonomy_groups()}

LAPTOP_GROUPS = {"Laptops"}
DESKTOP_GROUPS = {"Desktops"}
AIO_GROUPS = {"All-in-One"}
COMPUTER_GROUPS = _descendant_groups("Computers")
MONITOR_GROUPS = _descendant_groups("Monitors")
DISPLAY_GROUPS = LAPTOP_GROUPS | AIO_GROUPS | MONITOR_GROUPS
PRINTER_GROUPS = _descendant_groups("Printers")
SCANNER_GROUPS = _descendant_groups("Scanners")
MOUSE_GROUPS = {"Mouse"}
KEYBOARD_GROUPS = {"Keyboard"}
CONSUMABLE_GROUPS = _descendant_groups("Inks & Cartridges")
CONNECTIVITY_GROUPS = PRINTER_GROUPS | SCANNER_GROUPS

STORAGE_GROUPS = {"Storage Devices", "Storage Device"}
NETWORK_GROUPS = _descendant_groups("Networking")
CABLE_GROUPS = _descendant_groups("Cables & Accessories")
SOFTWARE_GROUPS = _descendant_groups("Software & Services")
AUDIO_GROUPS = {"Microphones", "Headphones"}
WEBCAM_GROUPS = {"Webcams"}
UPS_GROUPS = {"UPS Systems"}
SHREDDER_GROUPS = {"Paper Shredders"}

COMPONENT_GROUPS = _descendant_groups("Build a PC")
CPU_GROUPS = {"CPU/Processors"}
MOTHERBOARD_GROUPS = {"Motherboards"}
GPU_GROUPS = {"GPU/Graphics Cards"}
RAM_GROUPS = {"Memory (RAM)"}
PSU_GROUPS = {"Power Supplies"}
CASE_GROUPS = {"PC Cases"}
COOLING_GROUPS = {"Cooling"}
FAN_GROUPS = {"Fans"}

COMPUTER_DEPENDS = _in_any_groups(COMPUTER_GROUPS)
DISPLAY_DEPENDS = _in_any_groups(DISPLAY_GROUPS)
LAPTOP_DEPENDS = _in_any_groups(LAPTOP_GROUPS)
DESKTOP_DEPENDS = _in_any_groups(DESKTOP_GROUPS)
MONITOR_DEPENDS = _in_any_groups(MONITOR_GROUPS)
PRINTER_DEPENDS = _in_any_groups(PRINTER_GROUPS)
SCANNER_DEPENDS = _in_any_groups(SCANNER_GROUPS)
MOUSE_DEPENDS = _in_any_groups(MOUSE_GROUPS)
KEYBOARD_DEPENDS = _in_any_groups(KEYBOARD_GROUPS)
CONSUMABLE_DEPENDS = _in_any_groups(CONSUMABLE_GROUPS)
CONNECTIVITY_DEPENDS = _in_any_groups(CONNECTIVITY_GROUPS)
CATALOG_DEPENDS = _in_groups(TAXONOMY_GROUPS)

STORAGE_DEPENDS = _in_any_groups(STORAGE_GROUPS)
NETWORK_DEPENDS = _in_any_groups(NETWORK_GROUPS)
CABLE_DEPENDS = _in_any_groups(CABLE_GROUPS)
SOFTWARE_DEPENDS = _in_any_groups(SOFTWARE_GROUPS)
AUDIO_DEPENDS = _in_any_groups(AUDIO_GROUPS)
WEBCAM_DEPENDS = _in_any_groups(WEBCAM_GROUPS)
UPS_DEPENDS = _in_any_groups(UPS_GROUPS)
SHREDDER_DEPENDS = _in_any_groups(SHREDDER_GROUPS)
CPU_DEPENDS = _in_any_groups(CPU_GROUPS)
MOTHERBOARD_DEPENDS = _in_any_groups(MOTHERBOARD_GROUPS)
GPU_DEPENDS = _in_any_groups(GPU_GROUPS)
RAM_DEPENDS = _in_any_groups(RAM_GROUPS)
PSU_DEPENDS = _in_any_groups(PSU_GROUPS)
CASE_DEPENDS = _in_any_groups(CASE_GROUPS)
COOLING_DEPENDS = _in_any_groups(COOLING_GROUPS)
FAN_DEPENDS = _in_any_groups(FAN_GROUPS)

GAMING_MOUSE_DEPENDS = "eval:doc.custom_mouse_gaming"
GAMING_KEYBOARD_DEPENDS = "eval:doc.custom_keyboard_gaming"
LAPTOP_DISPLAY_DEPENDS = _in_any_groups(LAPTOP_GROUPS | AIO_GROUPS)


def resolve_family(
	item_group: str | None = None, sub_groups: list[str] | set[str] | None = None
) -> str | None:
	"""Return the product family from the Item Group or any Sub Item Group row."""
	candidates = [*(sub_groups or []), item_group]
	for candidate in candidates:
		if not candidate:
			continue
		if candidate in LEAF_FAMILIES:
			return LEAF_FAMILIES[candidate]
		if candidate in DEPARTMENT_FAMILIES:
			return DEPARTMENT_FAMILIES[candidate]

	# Fallback: walk the Item Group ancestors (keeps legacy leaves working).
	if not item_group:
		return None
	seen: set[str] = set()
	current = item_group
	while current and current not in seen:
		seen.add(current)
		if current in LEAF_FAMILIES:
			return LEAF_FAMILIES[current]
		if current in DEPARTMENT_FAMILIES:
			return DEPARTMENT_FAMILIES[current]
		current = frappe.db.get_value("Item Group", current, "parent_item_group")
	return None



def _select(options: list[str]) -> str:
	"""Newline-separated options consumed by the Autocomplete control."""
	return "\n".join(options)


def _apply_two_column_layout(fields: list[dict]) -> list[dict]:
	"""Lay every custom section out in two columns to shorten the form.

	Frappe renders fields vertically until it meets a Column Break.  One break
	in the middle of each section keeps related fields side by side without
	changing the field order or the native Item layout.
	"""
	laid_out: list[dict] = []
	index = 0
	while index < len(fields):
		field = fields[index]
		laid_out.append(field)
		if field.get("fieldtype") != "Section Break":
			index += 1
			continue

		end = index + 1
		while end < len(fields) and fields[end].get("fieldtype") != "Section Break":
			end += 1

		body = fields[index + 1 : end]
		if len(body) >= 3:
			middle = (len(body) + 1) // 2
			section_name = (
				field.get("fieldname", "custom_section")
				.removeprefix("custom_")
				.removesuffix("_section")
			)
			column = {
				"fieldname": f"custom_{section_name}_column",
				"fieldtype": "Column Break",
				"insert_after": body[middle - 1]["fieldname"],
			}
			# The first field of the right-hand column now follows the break.
			body[middle]["insert_after"] = column["fieldname"]
			laid_out.extend(body[:middle])
			laid_out.append(column)
			laid_out.extend(body[middle:])
		else:
			laid_out.extend(body)

		index = end

	return laid_out


def _catalogue_extra_sections(previous: str) -> list[dict]:
	"""Fields for the departments added by ``ITEM_GROUP_SETTINGS 2.0``.

	Each section is appended after the previous one so the form keeps a stable
	order.  Fields inside a section are laid out in two columns later by
	:func:`_apply_two_column_layout`.
	"""
	out: list[dict] = []

	def field(name: str, fieldtype: str, label: str, **kwargs) -> dict:
		data = {"fieldname": name, "fieldtype": fieldtype, "label": label}
		data.update(kwargs)
		return data

	def section(name: str, label: str, depends: str, body: list[dict]) -> None:
		nonlocal previous
		out.append(
			{
				"fieldname": name,
				"fieldtype": "Section Break",
				"label": label,
				"insert_after": previous,
				"collapsible": 0,
				"depends_on": depends,
			}
		)
		previous = name
		for item in body:
			item = dict(item)
			item["insert_after"] = previous
			out.append(item)
			previous = item["fieldname"]

	# ------------------------------------------------------------------ monitors
	section(
		"custom_monitor_section",
		"Monitor",
		MONITOR_DEPENDS,
		[
			field(
				"custom_aspect_ratio",
				"Autocomplete",
				"Aspect Ratio",
				options=_select(["16:9", "16:10", "21:9", "32:9", "4:3", "Other"]),
				search_index=1,
			),
			field("custom_response_time_ms", "Float", "Response Time (ms)"),
			field("custom_brightness_nits", "Int", "Brightness (nits)"),
			field("custom_contrast_ratio", "Data", "Contrast Ratio"),
			field(
				"custom_curvature",
				"Autocomplete",
				"Curvature",
				options=_select(["Flat", "1000R", "1500R", "1800R", "3000R", "Other"]),
			),
			field(
				"custom_hdr",
				"Autocomplete",
				"HDR",
				options=_select(
					["None", "HDR10", "HDR400", "HDR600", "HDR1000", "Dolby Vision", "Other"]
				),
			),
			field(
				"custom_monitor_ports",
				"Autocomplete",
				"Ports",
				options=_select(
					["HDMI", "DisplayPort", "USB-C", "VGA", "DVI", "Mixed", "Other"]
				),
			),
			field("custom_vesa_mount", "Check", "VESA Mount"),
			field("custom_height_adjustable", "Check", "Height Adjustable"),
			field("custom_built_in_speakers", "Check", "Built-in Speakers"),
		],
	)

	# ------------------------------------------------------------------- storage
	section(
		"custom_storage_section",
		"Storage Device",
		STORAGE_DEPENDS,
		[
			field("custom_storage_sata_ssd", "Check", "SATA SSD", in_standard_filter=1),
			field("custom_storage_nvme_ssd", "Check", "NVMe SSD", in_standard_filter=1),
			field("custom_storage_m2_ssd", "Check", "M.2 SSD", in_standard_filter=1),
			field("custom_storage_hdd", "Check", "HDD", in_standard_filter=1),
			field(
				"custom_storage_capacity",
				"Autocomplete",
				"Capacity",
				options=_select(
					[
						"32 GB",
						"64 GB",
						"128 GB",
						"256 GB",
						"512 GB",
						"1 TB",
						"2 TB",
						"4 TB",
						"8 TB",
						"16 TB",
						"Other",
					]
				),
				mandatory_depends_on=STORAGE_DEPENDS,
				search_index=1,
			),
			field(
				"custom_storage_form_factor",
				"Autocomplete",
				"Form Factor",
				options=_select(
					['2.5"', '3.5"', "M.2 2280", "M.2 2242", "mSATA", "USB", "SD", "microSD", "Other"]
				),
				mandatory_depends_on=STORAGE_DEPENDS,
			),
			field(
				"custom_storage_interface",
				"Autocomplete",
				"Interface",
				options=_select(
					[
						"SATA III",
						"PCIe 3.0 x4",
						"PCIe 4.0 x4",
						"PCIe 5.0 x4",
						"USB 3.2",
						"USB-C",
						"UHS-I",
						"UHS-II",
						"Other",
					]
				),
				mandatory_depends_on=STORAGE_DEPENDS,
			),
			field("custom_storage_read_speed_mb_s", "Int", "Read Speed (MB/s)"),
			field("custom_storage_write_speed_mb_s", "Int", "Write Speed (MB/s)"),
			field("custom_storage_rpm", "Int", "Spindle Speed (RPM)"),
			field("custom_storage_cache_mb", "Int", "Cache (MB)"),
			field("custom_storage_endurance_tbw", "Float", "Endurance (TBW)"),
			field(
				"custom_storage_speed_class",
				"Autocomplete",
				"Speed Class",
				options=_select(
					["Class 10", "U1", "U3", "V30", "V60", "V90", "A1", "A2", "Other"]
				),
			),
			field(
				"custom_storage_connector",
				"Autocomplete",
				"Connector",
				options=_select(["SATA", "M.2", "USB-A", "USB-C", "SD", "microSD", "Other"]),
			),
		],
	)

	# ----------------------------------------------------------------- networking
	section(
		"custom_network_section",
		"Networking",
		NETWORK_DEPENDS,
		[
			field(
				"custom_network_device_type",
				"Autocomplete",
				"Device Type",
				options=_select(
					[
						"Router",
						"Switch",
						"Modem",
						"Network Adapter",
						"Access Point",
						"Range Extender",
						"Accessory",
						"Other",
					]
				),
				mandatory_depends_on=NETWORK_DEPENDS,
				in_standard_filter=1,
			),
			field("custom_network_ports", "Int", "Ethernet Ports"),
			field(
				"custom_network_port_speed",
				"Autocomplete",
				"Port Speed",
				options=_select(
					["100 Mbps", "1 Gbps", "2.5 Gbps", "5 Gbps", "10 Gbps", "25 Gbps", "Other"]
				),
			),
			field(
				"custom_network_wifi_standard",
				"Autocomplete",
				"Wi-Fi Standard",
				options=_select(
					[
						"Wi-Fi 4 (802.11n)",
						"Wi-Fi 5 (802.11ac)",
						"Wi-Fi 6 (802.11ax)",
						"Wi-Fi 6E",
						"Wi-Fi 7 (802.11be)",
						"None",
						"Other",
					]
				),
			),
			field(
				"custom_network_bands",
				"Autocomplete",
				"Bands",
				options=_select(
					["Single-band", "Dual-band", "Tri-band", "Quad-band", "Not Applicable"]
				),
			),
			field("custom_network_poe", "Check", "PoE Support"),
			field("custom_network_managed", "Check", "Managed"),
			field("custom_network_rack_mount", "Check", "Rack Mountable"),
			field("custom_network_wan_ports", "Int", "WAN Ports"),
			field("custom_network_lan_ports", "Int", "LAN Ports"),
			field("custom_network_max_speed_mbps", "Int", "Max Speed (Mbps)"),
			field(
				"custom_network_interface",
				"Autocomplete",
				"Interface",
				options=_select(["RJ45", "USB-A", "USB-C", "PCIe", "SFP", "SFP+", "Other"]),
			),
			field(
				"custom_network_antenna",
				"Autocomplete",
				"Antenna",
				options=_select(["Internal", "External", "Detachable", "None"]),
			),
		],
	)

	# -------------------------------------------------------------------- cables
	section(
		"custom_cable_section",
		"Cable / Adapter",
		CABLE_DEPENDS,
		[
			field(
				"custom_cable_type",
				"Autocomplete",
				"Cable / Adapter Type",
				options=_select(
					[
						"HDMI",
						"DisplayPort",
						"USB-C",
						"USB-A",
						"VGA",
						"DVI",
						"Ethernet",
						"Power",
						"Audio",
						"Adapter",
						"Other",
					]
				),
				mandatory_depends_on=CABLE_DEPENDS,
				in_standard_filter=1,
			),
			field("custom_cable_length_m", "Float", "Length (m)"),
			field(
				"custom_cable_connector_a",
				"Autocomplete",
				"Connector A",
				options=_select(
					["HDMI", "DisplayPort", "USB-C", "USB-A", "RJ45", "3.5mm", "Power", "Other"]
				),
				mandatory_depends_on=CABLE_DEPENDS,
			),
			field(
				"custom_cable_connector_b",
				"Autocomplete",
				"Connector B",
				options=_select(
					["HDMI", "DisplayPort", "USB-C", "USB-A", "RJ45", "3.5mm", "Power", "Other"]
				),
				mandatory_depends_on=CABLE_DEPENDS,
			),
			field(
				"custom_cable_data_rate",
				"Autocomplete",
				"Data Rate / Standard",
				options=_select(
					[
						"USB 2.0",
						"USB 3.0",
						"USB 3.1",
						"USB 3.2",
						"HDMI 1.4",
						"HDMI 2.0",
						"HDMI 2.1",
						"DisplayPort 1.2",
						"DisplayPort 1.4",
						"Cat5e",
						"Cat6",
						"Cat6a",
						"Other",
					]
				),
			),
			field("custom_cable_power_w", "Int", "Power Output (W)"),
			field("custom_cable_shielded", "Check", "Shielded"),
			field("custom_cable_color", "Data", "Colour"),
		],
	)

	# ------------------------------------------------------------------ software
	section(
		"custom_software_section",
		"Software / Service",
		SOFTWARE_DEPENDS,
		[
			field(
				"custom_software_type",
				"Autocomplete",
				"Software Type",
				options=_select(
					[
						"Operating System",
						"Productivity",
						"Antivirus",
						"Security",
						"Utility",
						"Service",
						"Other",
					]
				),
				mandatory_depends_on=SOFTWARE_DEPENDS,
				in_standard_filter=1,
			),
			field(
				"custom_license_type",
				"Autocomplete",
				"License Type",
				options=_select(
					["Perpetual", "Subscription", "OEM", "Volume", "Free", "Open Source", "Other"]
				),
			),
			field("custom_license_duration_months", "Int", "License Duration (months)"),
			field("custom_license_seats", "Int", "Licensed Seats"),
			field(
				"custom_software_platform",
				"Autocomplete",
				"Platform",
				options=_select(
					["Windows", "macOS", "Linux", "Android", "iOS", "Cross-platform", "Other"]
				),
			),
			field(
				"custom_delivery_method",
				"Autocomplete",
				"Delivery Method",
				options=_select(
					[
						"Digital Key",
						"Download Link",
						"Physical Media",
						"On-site Service",
						"Remote Service",
						"Other",
					]
				),
			),
			field("custom_support_included", "Check", "Support Included"),
			field("custom_software_version", "Data", "Version"),
		],
	)

	# -------------------------------------------------------------- audio / webcam
	section(
		"custom_audio_section",
		"Audio / Webcam",
		_in_any_groups(AUDIO_GROUPS | WEBCAM_GROUPS),
		[
			field(
				"custom_audio_device_type",
				"Autocomplete",
				"Device Type",
				options=_select(
					["Headphones", "Headset", "Microphone", "Webcam", "Speaker", "Other"]
				),
				mandatory_depends_on=_in_any_groups(AUDIO_GROUPS | WEBCAM_GROUPS),
				in_standard_filter=1,
			),
			field(
				"custom_audio_connectivity",
				"Autocomplete",
				"Connectivity",
				options=_select(
					["Wired 3.5mm", "USB-A", "USB-C", "Bluetooth", "Wireless 2.4GHz", "Other"]
				),
			),
			field("custom_audio_driver_size_mm", "Int", "Driver Size (mm)"),
			field("custom_audio_frequency_response", "Data", "Frequency Response"),
			field("custom_audio_impedance_ohm", "Int", "Impedance (ohm)"),
			field("custom_audio_microphone", "Check", "Built-in Microphone"),
			field("custom_audio_noise_cancelling", "Check", "Noise Cancelling"),
			field("custom_audio_battery_life_h", "Int", "Battery Life (hours)"),
			field(
				"custom_webcam_resolution",
				"Autocomplete",
				"Webcam Resolution",
				options=_select(["720p", "1080p", "2K", "4K", "Other"]),
				depends_on=WEBCAM_DEPENDS,
			),
			field("custom_webcam_fps", "Int", "Webcam FPS", depends_on=WEBCAM_DEPENDS),
			field(
				"custom_webcam_field_of_view_deg",
				"Int",
				"Field of View (deg)",
				depends_on=WEBCAM_DEPENDS,
			),
			field(
				"custom_webcam_privacy_shutter",
				"Check",
				"Privacy Shutter",
				depends_on=WEBCAM_DEPENDS,
			),
		],
	)

	# ----------------------------------------------------------------------- UPS
	section(
		"custom_ups_section",
		"UPS",
		UPS_DEPENDS,
		[
			field(
				"custom_ups_capacity_va",
				"Int",
				"Capacity (VA)",
				mandatory_depends_on=UPS_DEPENDS,
			),
			field(
				"custom_ups_capacity_w",
				"Int",
				"Capacity (W)",
				mandatory_depends_on=UPS_DEPENDS,
			),
			field(
				"custom_ups_battery_type",
				"Autocomplete",
				"Battery Type",
				options=_select(["Lead Acid", "Li-ion", "Other"]),
			),
			field("custom_ups_runtime_min", "Int", "Runtime (minutes)"),
			field("custom_ups_outlets", "Int", "Outlets"),
			field(
				"custom_ups_form_factor",
				"Autocomplete",
				"Form Factor",
				options=_select(["Tower", "Rack", "Desktop", "Other"]),
			),
			field("custom_ups_surge_protection", "Check", "Surge Protection"),
			field("custom_ups_rack_units", "Int", "Rack Units (U)"),
		],
	)

	# ------------------------------------------------------------------ shredders
	section(
		"custom_shredder_section",
		"Paper Shredder",
		SHREDDER_DEPENDS,
		[
			field(
				"custom_shredder_cut_type",
				"Autocomplete",
				"Cut Type",
				options=_select(
					["Strip Cut", "Cross Cut", "Micro Cut", "Particle Cut", "Other"]
				),
				mandatory_depends_on=SHREDDER_DEPENDS,
			),
			field(
				"custom_shredder_sheet_capacity",
				"Int",
				"Sheet Capacity",
				mandatory_depends_on=SHREDDER_DEPENDS,
			),
			field("custom_shredder_bin_volume_l", "Float", "Bin Volume (L)"),
			field("custom_shredder_duty_cycle_min", "Int", "Duty Cycle (minutes)"),
			field(
				"custom_shredder_security_level",
				"Autocomplete",
				"Security Level",
				options=_select(["P-1", "P-2", "P-3", "P-4", "P-5", "P-6", "P-7", "Other"]),
			),
			field(
				"custom_shredder_accepts",
				"Autocomplete",
				"Accepts",
				options=_select(
					["Paper", "CDs/DVDs", "Cards", "Staples", "Paper Clips", "Mixed", "Other"]
				),
			),
		],
	)

	# ------------------------------------------------------------------ CPU
	section(
		"custom_component_cpu_section",
		"CPU",
		CPU_DEPENDS,
		[
			field(
				"custom_component_cpu_socket",
				"Autocomplete",
				"Socket",
				options=_select(
					["AM4", "AM5", "LGA1700", "LGA1851", "LGA1200", "LGA1151", "Other"]
				),
				mandatory_depends_on=CPU_DEPENDS,
				in_standard_filter=1,
			),
			field(
				"custom_component_cpu_cores",
				"Int",
				"Cores",
				mandatory_depends_on=CPU_DEPENDS,
			),
			field(
				"custom_component_cpu_threads",
				"Int",
				"Threads",
				mandatory_depends_on=CPU_DEPENDS,
			),
			field("custom_component_cpu_base_clock_ghz", "Float", "Base Clock (GHz)"),
			field("custom_component_cpu_boost_clock_ghz", "Float", "Boost Clock (GHz)"),
			field(
				"custom_component_cpu_tdp_w",
				"Int",
				"TDP (W)",
				mandatory_depends_on=CPU_DEPENDS,
			),
			field("custom_component_cpu_integrated_graphics", "Data", "Integrated Graphics"),
			field("custom_component_cpu_unlocked", "Check", "Unlocked"),
		],
	)

	# ------------------------------------------------------------- motherboard
	section(
		"custom_component_mb_section",
		"Motherboard",
		MOTHERBOARD_DEPENDS,
		[
			field(
				"custom_component_mb_socket",
				"Autocomplete",
				"Socket",
				options=_select(
					["AM4", "AM5", "LGA1700", "LGA1851", "LGA1200", "LGA1151", "Other"]
				),
				mandatory_depends_on=MOTHERBOARD_DEPENDS,
				in_standard_filter=1,
			),
			field(
				"custom_component_mb_chipset",
				"Data",
				"Chipset",
				mandatory_depends_on=MOTHERBOARD_DEPENDS,
			),
			field(
				"custom_component_mb_form_factor",
				"Autocomplete",
				"Form Factor",
				options=_select(["ATX", "Micro-ATX", "Mini-ITX", "E-ATX", "Other"]),
				mandatory_depends_on=MOTHERBOARD_DEPENDS,
			),
			field(
				"custom_component_mb_ram_type",
				"Autocomplete",
				"RAM Type",
				options=_select(["DDR4", "DDR5", "Other"]),
				mandatory_depends_on=MOTHERBOARD_DEPENDS,
			),
			field("custom_component_mb_ram_slots", "Int", "RAM Slots"),
			field("custom_component_mb_max_ram_gb", "Int", "Max RAM (GB)"),
			field("custom_component_mb_m2_slots", "Int", "M.2 Slots"),
			field("custom_component_mb_sata_ports", "Int", "SATA Ports"),
			field(
				"custom_component_mb_pcie_version",
				"Autocomplete",
				"PCIe Version",
				options=_select(["PCIe 3.0", "PCIe 4.0", "PCIe 5.0", "Other"]),
			),
			field("custom_component_mb_wifi", "Check", "Wi-Fi"),
			field(
				"custom_component_mb_ethernet",
				"Autocomplete",
				"Ethernet",
				options=_select(["1 Gbps", "2.5 Gbps", "5 Gbps", "10 Gbps", "None", "Other"]),
			),
		],
	)

	# ------------------------------------------------------------------ GPU
	section(
		"custom_component_gpu_section",
		"Graphics Card",
		GPU_DEPENDS,
		[
			field(
				"custom_component_gpu_brand",
				"Autocomplete",
				"GPU Brand",
				options=_select(["NVIDIA", "AMD", "Intel", "Other"]),
				mandatory_depends_on=GPU_DEPENDS,
				in_standard_filter=1,
			),
			field(
				"custom_component_gpu_model",
				"Data",
				"GPU Model",
				mandatory_depends_on=GPU_DEPENDS,
			),
			field(
				"custom_component_gpu_vram_gb",
				"Int",
				"VRAM (GB)",
				mandatory_depends_on=GPU_DEPENDS,
			),
			field(
				"custom_component_gpu_vram_type",
				"Autocomplete",
				"VRAM Type",
				options=_select(["GDDR6", "GDDR6X", "GDDR7", "HBM", "Other"]),
			),
			field(
				"custom_component_gpu_tdp_w",
				"Int",
				"TDP (W)",
				mandatory_depends_on=GPU_DEPENDS,
			),
			field("custom_component_gpu_length_mm", "Int", "Card Length (mm)"),
			field(
				"custom_component_gpu_power_connectors",
				"Autocomplete",
				"Power Connectors",
				options=_select(
					["None", "1x 8-pin", "2x 8-pin", "3x 8-pin", "1x 12VHPWR", "Other"]
				),
			),
			field(
				"custom_component_gpu_pcie_version",
				"Autocomplete",
				"PCIe Version",
				options=_select(["PCIe 4.0 x16", "PCIe 5.0 x16", "Other"]),
			),
			field("custom_component_gpu_outputs", "Data", "Outputs"),
		],
	)

	# ------------------------------------------------------------------ RAM
	section(
		"custom_component_ram_section",
		"Memory (RAM)",
		RAM_DEPENDS,
		[
			field(
				"custom_component_ram_capacity",
				"Autocomplete",
				"Capacity",
				options=_select(
					["8 GB", "16 GB", "24 GB", "32 GB", "48 GB", "64 GB", "96 GB", "128 GB", "Other"]
				),
				mandatory_depends_on=RAM_DEPENDS,
			),
			field(
				"custom_component_ram_type",
				"Autocomplete",
				"Type",
				options=_select(["DDR4", "DDR5", "Other"]),
				mandatory_depends_on=RAM_DEPENDS,
				in_standard_filter=1,
			),
			field(
				"custom_component_ram_speed_mhz",
				"Int",
				"Speed (MHz)",
				mandatory_depends_on=RAM_DEPENDS,
			),
			field(
				"custom_component_ram_form_factor",
				"Autocomplete",
				"Form Factor",
				options=_select(["DIMM", "SO-DIMM", "Other"]),
				mandatory_depends_on=RAM_DEPENDS,
			),
			field("custom_component_ram_cas_latency", "Int", "CAS Latency"),
			field("custom_component_ram_voltage", "Float", "Voltage (V)"),
			field("custom_component_ram_rgb", "Check", "RGB"),
			field(
				"custom_component_ram_kit",
				"Autocomplete",
				"Kit",
				options=_select(["Single Stick", "2x Kit", "4x Kit", "Other"]),
			),
		],
	)

	# ------------------------------------------------------------------ PSU
	section(
		"custom_component_psu_section",
		"Power Supply",
		PSU_DEPENDS,
		[
			field(
				"custom_component_psu_wattage",
				"Int",
				"Wattage (W)",
				mandatory_depends_on=PSU_DEPENDS,
			),
			field(
				"custom_component_psu_efficiency",
				"Autocomplete",
				"Efficiency",
				options=_select(
					[
						"80+ White",
						"80+ Bronze",
						"80+ Silver",
						"80+ Gold",
						"80+ Platinum",
						"80+ Titanium",
						"Other",
					]
				),
				mandatory_depends_on=PSU_DEPENDS,
			),
			field(
				"custom_component_psu_modularity",
				"Autocomplete",
				"Modularity",
				options=_select(["Non-Modular", "Semi-Modular", "Fully Modular", "Other"]),
				mandatory_depends_on=PSU_DEPENDS,
			),
			field(
				"custom_component_psu_form_factor",
				"Autocomplete",
				"Form Factor",
				options=_select(["ATX", "SFX", "SFX-L", "Other"]),
			),
			field("custom_component_psu_pcie_connectors", "Int", "PCIe Connectors"),
			field("custom_component_psu_sata_connectors", "Int", "SATA Connectors"),
			field("custom_component_psu_fan_size_mm", "Int", "Fan Size (mm)"),
		],
	)

	# ------------------------------------------------------------------ case
	section(
		"custom_component_case_section",
		"PC Case",
		CASE_DEPENDS,
		[
			field(
				"custom_component_case_form_factor",
				"Autocomplete",
				"Case Form Factor",
				options=_select(
					["ATX Mid Tower", "ATX Full Tower", "Micro-ATX", "Mini-ITX", "Other"]
				),
				mandatory_depends_on=CASE_DEPENDS,
			),
			field(
				"custom_component_case_mb_support",
				"Autocomplete",
				"Motherboard Support",
				options=_select(["ATX", "Micro-ATX", "Mini-ITX", "E-ATX", "Other"]),
				mandatory_depends_on=CASE_DEPENDS,
			),
			field("custom_component_case_gpu_clearance_mm", "Int", "GPU Clearance (mm)"),
			field("custom_component_case_cooler_clearance_mm", "Int", "Cooler Clearance (mm)"),
			field("custom_component_case_drive_bays", "Int", "Drive Bays"),
			field("custom_component_case_front_io", "Data", "Front I/O"),
			field(
				"custom_component_case_side_panel",
				"Autocomplete",
				"Side Panel",
				options=_select(["Tempered Glass", "Acrylic", "Solid", "Mesh", "Other"]),
			),
		],
	)

	# ------------------------------------------------------------------ cooling
	section(
		"custom_component_cooling_section",
		"Cooling",
		COOLING_DEPENDS,
		[
			field(
				"custom_component_cooler_type",
				"Autocomplete",
				"Cooler Type",
				options=_select(
					["Air Cooler", "AIO Liquid Cooler", "Custom Loop", "Passive", "Other"]
				),
				mandatory_depends_on=COOLING_DEPENDS,
			),
			field(
				"custom_component_cooler_sockets",
				"Data",
				"Supported Sockets",
				mandatory_depends_on=COOLING_DEPENDS,
				description="Example: AM4 / AM5 / LGA1700.",
			),
			field(
				"custom_component_cooler_tdp_rating_w",
				"Int",
				"TDP Rating (W)",
				mandatory_depends_on=COOLING_DEPENDS,
			),
			field("custom_component_cooler_fan_size_mm", "Int", "Fan Size (mm)"),
			field("custom_component_cooler_radiator_size_mm", "Int", "Radiator Size (mm)"),
			field("custom_component_cooler_rgb", "Check", "RGB"),
			field("custom_component_cooler_height_mm", "Int", "Height (mm)"),
		],
	)

	# ------------------------------------------------------------------ fans
	section(
		"custom_component_fan_section",
		"Fan",
		FAN_DEPENDS,
		[
			field(
				"custom_component_fan_size_mm",
				"Int",
				"Fan Size (mm)",
				mandatory_depends_on=FAN_DEPENDS,
			),
			field("custom_component_fan_airflow_cfm", "Float", "Airflow (CFM)"),
			field("custom_component_fan_static_pressure_mmh2o", "Float", "Static Pressure (mmH2O)"),
			field("custom_component_fan_noise_db", "Float", "Noise (dB)"),
			field(
				"custom_component_fan_connector",
				"Autocomplete",
				"Connector",
				options=_select(["3-pin", "4-pin PWM", "Molex", "Other"]),
			),
			field("custom_component_fan_rgb", "Check", "RGB"),
		],
	)

	return out


def _item_fields() -> list[dict]:
	fields: list[dict] = [
		{
			"fieldname": "custom_catalog_section",
			"fieldtype": "Section Break",
			"label": "Catalog",
			"insert_after": "brand",
			"collapsible": 0,
			"depends_on": CATALOG_DEPENDS,
		},
		{
			"fieldname": "custom_model",
			"fieldtype": "Data",
			"label": "Model",
			"insert_after": "custom_catalog_section",
			"search_index": 1,
			"description": "Model name as printed by the manufacturer.",
		},
		{
			"fieldname": "custom_part_number",
			"fieldtype": "Data",
			"label": "Part Number (MPN)",
			"insert_after": "custom_model",
			"search_index": 1,
			"description": "Optional manufacturer part number. Unique per brand when filled.",
		},
		{
			"fieldname": "custom_condition",
			"fieldtype": "Autocomplete",
			"label": "Condition",
			"options": _select(["New", "Open Box", "Refurbished", "Used"]),
			"default": "New",
			"insert_after": "custom_part_number",
			"search_index": 1,
		},
		{
			"fieldname": "custom_featured",
			"fieldtype": "Check",
			"label": "Featured on Storefront",
			"default": "0",
			"insert_after": "custom_condition",
			"description": "Show this item in the storefront's Featured Systems & Hardware section.",
		},
		# ---------------------------------------------------------------- computers
		{
			"fieldname": "custom_computer_section",
			"fieldtype": "Section Break",
			"label": "Computer",
			"insert_after": "custom_featured",
			"collapsible": 0,
			"depends_on": COMPUTER_DEPENDS,
		},
		{
			"fieldname": "custom_cpu_brand",
			"fieldtype": "Autocomplete",
			"label": "CPU Brand",
			"options": _select(["Intel", "AMD", "Apple", "Qualcomm", "Other"]),
			"insert_after": "custom_computer_section",
			"in_standard_filter": 1,
			"search_index": 1,
			"mandatory_depends_on": COMPUTER_DEPENDS,
		},
		{
			"fieldname": "custom_cpu_family",
			"fieldtype": "Autocomplete",
			"label": "CPU Family",
			"options": _select(
				[
					"Intel Core i3",
					"Intel Core i5",
					"Intel Core i7",
					"Intel Core i9",
					"Intel Core Ultra 5",
					"Intel Core Ultra 7",
					"Intel Core Ultra 9",
					"Intel Core 5",
					"Intel Core 7",
					"Intel Celeron",
					"Intel Pentium",
					"Intel N-Series",
					"AMD Ryzen 3",
					"AMD Ryzen 5",
					"AMD Ryzen 7",
					"AMD Ryzen 9",
					"AMD Ryzen AI 5",
					"AMD Ryzen AI 7",
					"AMD Ryzen AI 9",
					"AMD Athlon",
					"Apple M-Series",
					"Qualcomm Snapdragon X",
					"Other",
				]
			),
			"insert_after": "custom_cpu_brand",
			"search_index": 1,
			"mandatory_depends_on": COMPUTER_DEPENDS,
		},
		{
			"fieldname": "custom_cpu_model",
			"fieldtype": "Data",
			"label": "CPU Model",
			"insert_after": "custom_cpu_family",
			"search_index": 1,
			"description": "e.g. Core i5-12450HX, Ryzen 7 7840HS.",
			"mandatory_depends_on": COMPUTER_DEPENDS,
		},
		{
			"fieldname": "custom_cpu_generation",
			"fieldtype": "Data",
			"label": "CPU Generation",
			"insert_after": "custom_cpu_model",
			"search_index": 1,
			"description": "e.g. 12th Gen, Ryzen 7000, Core Ultra Series 2.",
		},
		{
			"fieldname": "custom_gpu_integrated_brand",
			"fieldtype": "Autocomplete",
			"label": "Integrated GPU Brand",
			"options": _select(["Intel", "AMD", "Apple", "Qualcomm", "None"]),
			"insert_after": "custom_cpu_generation",
			"search_index": 1,
			"mandatory_depends_on": COMPUTER_DEPENDS,
		},
		{
			"fieldname": "custom_gpu_dedicated_brand",
			"fieldtype": "Autocomplete",
			"label": "Dedicated GPU Brand",
			"options": _select(["None", "NVIDIA", "AMD", "Intel"]),
			"insert_after": "custom_gpu_integrated_brand",
			"in_standard_filter": 1,
			"search_index": 1,
			"mandatory_depends_on": None,
		},
		{
			"fieldname": "custom_gpu_dedicated_model",
			"fieldtype": "Data",
			"label": "Dedicated GPU Model",
			"insert_after": "custom_gpu_dedicated_brand",
			"search_index": 1,
			"mandatory_depends_on": 'eval:doc.custom_gpu_dedicated_brand && doc.custom_gpu_dedicated_brand != "None"',
		},
		{
			"fieldname": "custom_gpu_vram_gb",
			"fieldtype": "Int",
			"label": "Dedicated GPU VRAM (GB)",
			"insert_after": "custom_gpu_dedicated_model",
		},
		{
			"fieldname": "custom_ram_gb",
			"fieldtype": "Autocomplete",
			"label": "RAM (GB)",
			"options": _select(
				[
					"2 GB",
					"4 GB",
					"8 GB",
					"12 GB",
					"16 GB",
					"24 GB",
					"32 GB",
					"48 GB",
					"64 GB",
					"96 GB",
					"128 GB",
					"Other",
				]
			),
			"insert_after": "custom_gpu_vram_gb",
			"search_index": 1,
			"mandatory_depends_on": COMPUTER_DEPENDS,
		},
		{
			"fieldname": "custom_ram_type",
			"fieldtype": "Autocomplete",
			"label": "RAM Type",
			"options": _select(
				["DDR3", "DDR4", "DDR5", "LPDDR4X", "LPDDR5", "LPDDR5X", "Unified Memory", "Other"]
			),
			"insert_after": "custom_ram_gb",
			"mandatory_depends_on": COMPUTER_DEPENDS,
		},
		{
			"fieldname": "custom_storage_gb",
			"fieldtype": "Autocomplete",
			"label": "Storage (GB)",
			"options": _select(
				[
					"64 GB",
					"128 GB",
					"256 GB",
					"512 GB",
					"1 TB",
					"2 TB",
					"4 TB",
					"8 TB",
					"Other",
				]
			),
			"insert_after": "custom_ram_type",
			"search_index": 1,
			"description": "Total marketed capacity. Sum of several drives.",
			"mandatory_depends_on": COMPUTER_DEPENDS,
		},
		{
			"fieldname": "custom_storage_type",
			"fieldtype": "Autocomplete",
			"label": "Storage Type",
			"options": _select(["SSD NVMe", "SSD SATA", "HDD", "SSD + HDD", "eMMC", "Other"]),
			"insert_after": "custom_storage_gb",
			"mandatory_depends_on": COMPUTER_DEPENDS,
		},
		{
			"fieldname": "custom_os",
			"fieldtype": "Autocomplete",
			"label": "Operating System",
			"options": _select(
				[
					"Windows 11 Home",
					"Windows 11 Pro",
					"FreeDOS",
					"Linux",
					"macOS",
					"ChromeOS",
					"Other",
				]
			),
			"insert_after": "custom_storage_type",
			"search_index": 1,
			"mandatory_depends_on": COMPUTER_DEPENDS,
		},
		{
			"fieldname": "custom_use_gaming",
			"fieldtype": "Check",
			"label": "Gaming",
			"insert_after": "custom_os",
			"in_standard_filter": 1,
			"depends_on": COMPUTER_DEPENDS,
		},
		{
			"fieldname": "custom_use_home",
			"fieldtype": "Check",
			"label": "Home",
			"insert_after": "custom_use_gaming",
			"search_index": 1,
			"depends_on": COMPUTER_DEPENDS,
		},
		{
			"fieldname": "custom_use_office",
			"fieldtype": "Check",
			"label": "Office",
			"insert_after": "custom_use_home",
			"search_index": 1,
			"depends_on": COMPUTER_DEPENDS,
		},
		{
			"fieldname": "custom_use_workstation",
			"fieldtype": "Check",
			"label": "Workstation",
			"insert_after": "custom_use_office",
			"search_index": 1,
			"depends_on": COMPUTER_DEPENDS,
		},
		{
			"fieldname": "custom_use_business",
			"fieldtype": "Check",
			"label": "Business Use",
			"insert_after": "custom_use_workstation",
			"search_index": 1,
			"depends_on": COMPUTER_DEPENDS,
		},
		{
			"fieldname": "custom_use_convertible",
			"fieldtype": "Check",
			"label": "Convertible",
			"insert_after": "custom_use_business",
			"search_index": 1,
			"depends_on": COMPUTER_DEPENDS,
		},
		{
			"fieldname": "custom_keyboard_layout",
			"fieldtype": "Autocomplete",
			"label": "Keyboard Layout",
			"options": _select(["English", "Arabic / English", "Other"]),
			"insert_after": "custom_use_convertible",
			"search_index": 1,
			"depends_on": LAPTOP_DEPENDS,
		},
		{
			"fieldname": "custom_pc_form_factor",
			"fieldtype": "Autocomplete",
			"label": "Form Factor",
			"options": _select(["Tower", "Small Form Factor", "Mini PC", "Workstation", "Other"]),
			"insert_after": "custom_keyboard_layout",
			"search_index": 1,
			"depends_on": DESKTOP_DEPENDS,
			"mandatory_depends_on": DESKTOP_DEPENDS,
		},
		# ------------------------------------------------------------------ display
		{
			"fieldname": "custom_display_section",
			"fieldtype": "Section Break",
			"label": "Display",
			"insert_after": "custom_pc_form_factor",
			"collapsible": 0,
			"depends_on": DISPLAY_DEPENDS,
		},
		{
			"fieldname": "custom_screen_size_in",
			"fieldtype": "Autocomplete",
			"label": "Screen Size (in)",
			"options": _select(
				[
					'11.6"',
					'12.5"',
					'13"',
					'13.3"',
					'13.4"',
					'14"',
					'14.2"',
					'15"',
					'15.6"',
					'16"',
					'16.1"',
					'17"',
					'17.3"',
					'17.4"',
					'18"',
					'19"',
					'21.5"',
					'23.8"',
					'24"',
					'27"',
					'31.5"',
					'32"',
					'34"',
					"Other",
				]
			),
			"insert_after": "custom_display_section",
			"in_standard_filter": 1,
			"mandatory_depends_on": DISPLAY_DEPENDS,
		},
		{
			"fieldname": "custom_resolution",
			"fieldtype": "Autocomplete",
			"label": "Resolution",
			"options": _select(
				[
					"HD 1366x768",
					"HD+ 1600x900",
					"FHD 1920x1080",
					"WUXGA 1920x1200",
					"QHD 2560x1440",
					"WQXGA 2560x1600",
					"2.8K 2880x1800",
					"4K 3840x2160",
					"Other",
				]
			),
			"insert_after": "custom_screen_size_in",
			"search_index": 1,
			"mandatory_depends_on": DISPLAY_DEPENDS,
		},
		{
			"fieldname": "custom_panel_type",
			"fieldtype": "Autocomplete",
			"label": "Panel Type",
			"options": _select(["IPS", "TN", "VA", "OLED", "Mini-LED", "Other"]),
			"insert_after": "custom_resolution",
			"in_standard_filter": 1,
			"mandatory_depends_on": DISPLAY_DEPENDS,
		},
		{
			"fieldname": "custom_refresh_rate_hz",
			"fieldtype": "Autocomplete",
			"label": "Refresh Rate (Hz)",
			"options": _select(
				[
					"30 Hz",
					"60 Hz",
					"90 Hz",
					"100 Hz",
					"120 Hz",
					"144 Hz",
					"165 Hz",
					"180 Hz",
					"240 Hz",
					"360 Hz",
					"Unknown",
				]
			),
			"insert_after": "custom_panel_type",
			"search_index": 1,
			"mandatory_depends_on": DISPLAY_DEPENDS,
		},
		{
			"fieldname": "custom_touchscreen",
			"fieldtype": "Check",
			"label": "Touchscreen",
			"insert_after": "custom_refresh_rate_hz",
			"search_index": 1,
		},
		{
			"fieldname": "custom_detached",
			"fieldtype": "Check",
			"label": "Detached",
			"insert_after": "custom_touchscreen",
			"depends_on": LAPTOP_DISPLAY_DEPENDS,
			"description": "The screen can be detached from the keyboard or base.",
		},
		# ------------------------------------------------------------------ printers
		{
			"fieldname": "custom_printer_section",
			"fieldtype": "Section Break",
			"label": "Printer",
			"insert_after": "custom_detached",
			"collapsible": 0,
			"depends_on": PRINTER_DEPENDS,
		},
		{
			"fieldname": "custom_printer_technology",
			"fieldtype": "Autocomplete",
			"label": "Technology",
			"options": _select(
				["Inkjet", "Ink Tank", "Laser", "LED", "Thermal", "Dot Matrix", "Large Format", "Other"]
			),
			"insert_after": "custom_printer_section",
			"in_standard_filter": 1,
			"mandatory_depends_on": PRINTER_DEPENDS,
		},
		{
			"fieldname": "custom_print_color",
			"fieldtype": "Autocomplete",
			"label": "Print Colour",
			"options": _select(["Mono", "Color"]),
			"insert_after": "custom_printer_technology",
			"search_index": 1,
			"mandatory_depends_on": PRINTER_DEPENDS,
		},
		{
			"fieldname": "custom_printer_function",
			"fieldtype": "Autocomplete",
			"label": "Function",
			"options": _select(
				["Print Only", "Print / Scan / Copy", "Print / Scan / Copy / Fax"]
			),
			"insert_after": "custom_print_color",
			"search_index": 1,
			"mandatory_depends_on": PRINTER_DEPENDS,
		},
		{
			"fieldname": "custom_max_paper_size",
			"fieldtype": "Autocomplete",
			"label": "Max Paper Size",
			"options": _select(["A4", "A3", "Large Format", "Roll / Label", "Other"]),
			"insert_after": "custom_printer_function",
			"search_index": 1,
			"mandatory_depends_on": PRINTER_DEPENDS,
		},
		{
			"fieldname": "custom_duplex_auto",
			"fieldtype": "Check",
			"label": "Auto Duplex",
			"insert_after": "custom_max_paper_size",
			"search_index": 1,
		},
		{
			"fieldname": "custom_adf",
			"fieldtype": "Check",
			"label": "Document Feeder (ADF)",
			"insert_after": "custom_duplex_auto",
			"search_index": 1,
		},
		{
			"fieldname": "custom_print_speed_ppm",
			"fieldtype": "Int",
			"label": "Print Speed (ppm)",
			"insert_after": "custom_adf",
		},
		# -------------------------------------------------------------- connectivity
		{
			"fieldname": "custom_connectivity_section",
			"fieldtype": "Section Break",
			"label": "Connectivity",
			"insert_after": "custom_print_speed_ppm",
			"collapsible": 0,
			"depends_on": CONNECTIVITY_DEPENDS,
		},
		{
			"fieldname": "custom_has_wifi",
			"fieldtype": "Check",
			"label": "Wi-Fi",
			"insert_after": "custom_connectivity_section",
			"search_index": 1,
		},
		{
			"fieldname": "custom_has_ethernet",
			"fieldtype": "Check",
			"label": "Ethernet",
			"insert_after": "custom_has_wifi",
			"search_index": 1,
		},
		{
			"fieldname": "custom_has_bluetooth",
			"fieldtype": "Check",
			"label": "Bluetooth",
			"insert_after": "custom_has_ethernet",
			"search_index": 1,
		},
		# ------------------------------------------------------------------ scanners
		{
			"fieldname": "custom_scanner_section",
			"fieldtype": "Section Break",
			"label": "Scanner",
			"insert_after": "custom_has_bluetooth",
			"collapsible": 0,
			"depends_on": SCANNER_DEPENDS,
		},
		{
			"fieldname": "custom_scanner_duplex",
			"fieldtype": "Autocomplete",
			"label": "Scan Mode",
			"options": _select(["Duplex", "Single-sided / Scan-on-face"]),
			"insert_after": "custom_scanner_section",
			"in_standard_filter": 1,
			"mandatory_depends_on": SCANNER_DEPENDS,
		},
		{
			"fieldname": "custom_scanner_feeder",
			"fieldtype": "Autocomplete",
			"label": "Document Feeder (ADF)",
			"options": _select(["Yes", "No"]),
			"insert_after": "custom_scanner_duplex",
			"search_index": 1,
			"mandatory_depends_on": SCANNER_DEPENDS,
		},
		{
			"fieldname": "custom_scanner_paper_side",
			"fieldtype": "Autocomplete",
			"label": "Paper Side",
			"options": _select(["Single-sided", "Double-sided", "Both"]),
			"insert_after": "custom_scanner_feeder",
			"search_index": 1,
			"mandatory_depends_on": SCANNER_DEPENDS,
		},
		{
			"fieldname": "custom_scanner_speed_ppm",
			"fieldtype": "Int",
			"label": "Scan Speed (ppm)",
			"insert_after": "custom_scanner_paper_side",
			"description": "Optional. Pages per minute at the scanner's rated speed.",
		},
		# --------------------------------------------------------------------- mouse
		{
			"fieldname": "custom_mouse_section",
			"fieldtype": "Section Break",
			"label": "Mouse",
			"insert_after": "custom_scanner_speed_ppm",
			"collapsible": 0,
			"depends_on": MOUSE_DEPENDS,
		},
		{
			"fieldname": "custom_mouse_gaming",
			"fieldtype": "Check",
			"label": "Gaming",
			"insert_after": "custom_mouse_section",
			"in_standard_filter": 1,
			"depends_on": MOUSE_DEPENDS,
		},
		{
			"fieldname": "custom_mouse_wireless",
			"fieldtype": "Check",
			"label": "Wireless",
			"insert_after": "custom_mouse_gaming",
			"search_index": 1,
			"depends_on": MOUSE_DEPENDS,
		},
		{
			"fieldname": "custom_mouse_bluetooth",
			"fieldtype": "Check",
			"label": "Bluetooth",
			"insert_after": "custom_mouse_wireless",
			"search_index": 1,
			"depends_on": MOUSE_DEPENDS,
		},
		{
			"fieldname": "custom_mouse_office",
			"fieldtype": "Check",
			"label": "Office",
			"insert_after": "custom_mouse_bluetooth",
			"search_index": 1,
			"depends_on": MOUSE_DEPENDS,
		},
		{
			"fieldname": "custom_mouse_shape",
			"fieldtype": "Autocomplete",
			"label": "Mouse Shape",
			"options": _select(
				["Symmetrical / Ambidextrous", "Right-hand Ergonomic", "Left-hand Ergonomic"]
			),
			"insert_after": "custom_mouse_office",
			"in_standard_filter": 1,
			"mandatory_depends_on": MOUSE_DEPENDS,
		},
		{
			"fieldname": "custom_mouse_weight_g",
			"fieldtype": "Float",
			"label": "Mouse Weight (g)",
			"insert_after": "custom_mouse_shape",
			"depends_on": GAMING_MOUSE_DEPENDS,
			"mandatory_depends_on": GAMING_MOUSE_DEPENDS,
		},
		{
			"fieldname": "custom_mouse_dpi",
			"fieldtype": "Int",
			"label": "Max DPI",
			"insert_after": "custom_mouse_weight_g",
			"depends_on": GAMING_MOUSE_DEPENDS,
			"mandatory_depends_on": GAMING_MOUSE_DEPENDS,
		},
		{
			"fieldname": "custom_mouse_polling_rate_hz",
			"fieldtype": "Autocomplete",
			"label": "Polling Rate (Hz)",
			"options": _select(
				["125 Hz", "250 Hz", "500 Hz", "1000 Hz", "2000 Hz", "4000 Hz", "8000 Hz", "Other"]
			),
			"insert_after": "custom_mouse_dpi",
			"depends_on": GAMING_MOUSE_DEPENDS,
			"mandatory_depends_on": GAMING_MOUSE_DEPENDS,
		},
		{
			"fieldname": "custom_mouse_switch_type",
			"fieldtype": "Autocomplete",
			"label": "Switch Type",
			"options": _select(
				["Optical", "Mechanical", "Hall Effect (Magnetic)", "Optical-Mechanical", "Other"]
			),
			"insert_after": "custom_mouse_polling_rate_hz",
			"depends_on": GAMING_MOUSE_DEPENDS,
			"mandatory_depends_on": GAMING_MOUSE_DEPENDS,
		},
		{
			"fieldname": "custom_mouse_connectivity",
			"fieldtype": "Autocomplete",
			"label": "Connectivity",
			"options": _select(
				[
					"Wired",
					"Wireless 2.4GHz",
					"Bluetooth",
					"Tri-Mode (Wired + 2.4GHz + Bluetooth)",
					"Other",
				]
			),
			"insert_after": "custom_mouse_switch_type",
			"depends_on": GAMING_MOUSE_DEPENDS,
			"mandatory_depends_on": GAMING_MOUSE_DEPENDS,
		},
		{
			"fieldname": "custom_mouse_latency_ms",
			"fieldtype": "Float",
			"label": "Connectivity Latency (ms)",
			"insert_after": "custom_mouse_connectivity",
			"depends_on": GAMING_MOUSE_DEPENDS,
			"mandatory_depends_on": GAMING_MOUSE_DEPENDS,
		},
		{
			"fieldname": "custom_mouse_grip_style",
			"fieldtype": "Autocomplete",
			"label": "Grip Style",
			"options": _select(["Palm", "Claw", "Fingertip"]),
			"insert_after": "custom_mouse_latency_ms",
			"depends_on": GAMING_MOUSE_DEPENDS,
			"mandatory_depends_on": GAMING_MOUSE_DEPENDS,
		},
		# ------------------------------------------------------------------ keyboard
		{
			"fieldname": "custom_keyboard_section",
			"fieldtype": "Section Break",
			"label": "Keyboard",
			"insert_after": "custom_mouse_grip_style",
			"collapsible": 0,
			"depends_on": KEYBOARD_DEPENDS,
		},
		{
			"fieldname": "custom_keyboard_gaming",
			"fieldtype": "Check",
			"label": "Gaming",
			"insert_after": "custom_keyboard_section",
			"in_standard_filter": 1,
			"depends_on": KEYBOARD_DEPENDS,
		},
		{
			"fieldname": "custom_keyboard_wireless",
			"fieldtype": "Check",
			"label": "Wireless",
			"insert_after": "custom_keyboard_gaming",
			"search_index": 1,
			"depends_on": KEYBOARD_DEPENDS,
		},
		{
			"fieldname": "custom_keyboard_bluetooth",
			"fieldtype": "Check",
			"label": "Bluetooth",
			"insert_after": "custom_keyboard_wireless",
			"search_index": 1,
			"depends_on": KEYBOARD_DEPENDS,
		},
		{
			"fieldname": "custom_keyboard_office",
			"fieldtype": "Check",
			"label": "Office",
			"insert_after": "custom_keyboard_bluetooth",
			"search_index": 1,
			"depends_on": KEYBOARD_DEPENDS,
		},
		{
			"fieldname": "custom_keyboard_connectivity",
			"fieldtype": "Autocomplete",
			"label": "Connectivity",
			"options": _select(
				[
					"Wired",
					"Wireless 2.4GHz",
					"Bluetooth",
					"Tri-Mode (Wired + 2.4GHz + Bluetooth)",
					"Other",
				]
			),
			"insert_after": "custom_keyboard_office",
			"search_index": 1,
			"mandatory_depends_on": KEYBOARD_DEPENDS,
		},
		{
			"fieldname": "custom_keyboard_switch_type",
			"fieldtype": "Autocomplete",
			"label": "Switches & Actuation",
			"options": _select(
				[
					"Mechanical",
					"Optical",
					"Hall Effect (Magnetic)",
					"Membrane",
					"Scissor",
					"Other",
				]
			),
			"insert_after": "custom_keyboard_connectivity",
			"depends_on": GAMING_KEYBOARD_DEPENDS,
			"mandatory_depends_on": GAMING_KEYBOARD_DEPENDS,
		},
		{
			"fieldname": "custom_keyboard_polling_rate_hz",
			"fieldtype": "Autocomplete",
			"label": "Polling Rate (Hz)",
			"options": _select(
				["125 Hz", "250 Hz", "500 Hz", "1000 Hz", "2000 Hz", "4000 Hz", "8000 Hz", "Other"]
			),
			"insert_after": "custom_keyboard_switch_type",
			"depends_on": GAMING_KEYBOARD_DEPENDS,
			"mandatory_depends_on": GAMING_KEYBOARD_DEPENDS,
		},
		{
			"fieldname": "custom_keyboard_nkro",
			"fieldtype": "Autocomplete",
			"label": "N-Key Rollover (NKRO) & Anti-Ghosting",
			"options": _select(["NKRO", "Anti-Ghosting", "NKRO + Anti-Ghosting", "None"]),
			"insert_after": "custom_keyboard_polling_rate_hz",
			"depends_on": GAMING_KEYBOARD_DEPENDS,
			"mandatory_depends_on": GAMING_KEYBOARD_DEPENDS,
		},
		{
			"fieldname": "custom_keyboard_form_factor",
			"fieldtype": "Autocomplete",
			"label": "Form Factor (Size)",
			"options": _select(
				[
					"Full Size",
					"TKL",
					"60%",
					"65%",
					"68%",
					"71%",
					"75%",
					"80%",
					"81%",
					"96%",
					"Other",
				]
			),
			"insert_after": "custom_keyboard_nkro",
			"depends_on": GAMING_KEYBOARD_DEPENDS,
			"mandatory_depends_on": GAMING_KEYBOARD_DEPENDS,
		},
		{
			"fieldname": "custom_keyboard_keycaps",
			"fieldtype": "Autocomplete",
			"label": "Keycaps",
			"options": _select(["ABS", "PBT", "PBT Double-shot", "Aluminum", "Other"]),
			"insert_after": "custom_keyboard_form_factor",
			"depends_on": GAMING_KEYBOARD_DEPENDS,
			"mandatory_depends_on": GAMING_KEYBOARD_DEPENDS,
		},
		# --------------------------------------------------------------- consumables
		{
			"fieldname": "custom_consumable_section",
			"fieldtype": "Section Break",
			"label": "Ink / Toner",
			"insert_after": "custom_keyboard_keycaps",
			"collapsible": 0,
			"depends_on": CONSUMABLE_DEPENDS,
		},
		{
			"fieldname": "custom_consumable_type",
			"fieldtype": "Autocomplete",
			"label": "Consumable Type",
			"options": _select(
				[
					"Ink Cartridge",
					"Ink Bottle",
					"Toner Cartridge",
					"Drum Unit",
					"Maintenance Kit",
					"Ribbon",
					"Printhead",
					"Other",
				]
			),
			"insert_after": "custom_consumable_section",
			"in_standard_filter": 1,
			"mandatory_depends_on": CONSUMABLE_DEPENDS,
		},
		{
			"fieldname": "custom_ink_color",
			"fieldtype": "Autocomplete",
			"label": "Colour",
			"options": _select(
				[
					"Black",
					"Cyan",
					"Magenta",
					"Yellow",
					"Tri-Color",
					"CMYK Set",
					"Photo Black",
					"Not Applicable",
					"Other",
				]
			),
			"insert_after": "custom_consumable_type",
			"search_index": 1,
			"mandatory_depends_on": CONSUMABLE_DEPENDS,
		},
		{
			"fieldname": "custom_oem_type",
			"fieldtype": "Autocomplete",
			"label": "Original / Compatible",
			"options": _select(["Original (OEM)", "Compatible", "Refill / Remanufactured"]),
			"insert_after": "custom_ink_color",
			"search_index": 1,
			"mandatory_depends_on": CONSUMABLE_DEPENDS,
		},
		{
			"fieldname": "custom_compatible_brand",
			"fieldtype": "Link",
			"label": "Compatible Printer Brand",
			"options": "Brand",
			"insert_after": "custom_oem_type",
			"search_index": 1,
		},
		{
			"fieldname": "custom_volume_ml",
			"fieldtype": "Int",
			"label": "Volume (ml)",
			"insert_after": "custom_compatible_brand",
			"mandatory_depends_on": 'eval:doc.custom_consumable_type == "Ink Bottle"',
		},
		{
			"fieldname": "custom_page_yield",
			"fieldtype": "Int",
			"label": "Page Yield",
			"insert_after": "custom_volume_ml",
		},
		{
			"fieldname": "custom_compatible_printers",
			"fieldtype": "Table",
			"label": "Compatible Printers",
			"options": "Item Compatible Printer",
			"insert_after": "custom_page_yield",
		},
		# Every item must say which leaf category it belongs to.  The table is
		# needed for the parent groups that have children in the taxonomy.
	]

	# Department-specific spec sections (Storage, Networking, Cables,
	# Software, Peripherals, Monitors and Build a PC components).
	fields.extend(_catalogue_extra_sections(fields[-1]["fieldname"]))
	# Closing break so the catalogue sections can never hide Ratiq Pricing.
	fields.append(
		{
			"fieldname": "custom_sec_catalogue_end",
			"fieldtype": "Section Break",
			"label": "",
			"insert_after": fields[-1]["fieldname"],
			"collapsible": 0,
		}
	)
	fields.append(
		{
			"fieldname": "custom_sub_item_groups",
			"fieldtype": "Table MultiSelect",
			"label": "Sub Item Group",
			"options": "Item Sub Group",
			"insert_after": "stock_uom",
			# Default ERPNext behaviour: a leaf Item Group is chosen directly,
			# so the separate sub-group table is hidden and optional.
			"hidden": 1,
		}
	)

	# The Item table has a hard 65,535-byte row limit.  The catalogue defines
	# well over a hundred short text facets, so keep their columns at the
	# smallest supported varchar length (64) instead of Frappe's default 140.
	# Long free-text facets opt out by declaring an explicit ``length``.
	for field in fields:
		if field.get("fieldtype") in ("Data", "Autocomplete") and not field.get("length"):
			field["length"] = 64

	return _apply_two_column_layout(fields)


ITEM_CATALOG_CUSTOM_FIELDS = {"Item": _item_fields()}

# Standard-field adjustments requested by the document (§3.2) and the settings
# file (mandatory name, default unit, non-collapsible sections).
BRAND_MANDATORY_DEPENDS = CATALOG_DEPENDS

LEGACY_SELECT_VALUES = {
	"custom_ram_gb": lambda value: _with_unit(value, "GB", {1024: "1 TB", 2048: "2 TB"}),
	"custom_storage_gb": lambda value: _with_unit(
		value, "GB", {1024: "1 TB", 2048: "2 TB", 4096: "4 TB", 8192: "8 TB"}
	),
	"custom_screen_size_in": lambda value: _with_suffix(value, '"'),
	"custom_refresh_rate_hz": lambda value: _with_suffix(value, " Hz"),
	"custom_os": lambda value: "FreeDOS" if value == "FreeDOS / No OS" else value,
}


def _numeric_text(value) -> str:
	try:
		number = float(value)
	except (TypeError, ValueError):
		return ""
	if number.is_integer():
		return str(int(number))
	return str(number)


def _with_unit(value, unit: str, overrides: dict[int, str] | None = None) -> str:
	text = _numeric_text(value)
	if not text:
		return value
	number = int(float(text))
	if overrides and number in overrides:
		return overrides[number]
	return f"{text} {unit}"


def _with_suffix(value, suffix: str) -> str:
	text = _numeric_text(value)
	if not text:
		return value
	return f"{text}{suffix}"


def _normalize_legacy_select_values() -> None:
	"""Convert old Int/Float facets to the matching Select option strings."""
	empty_values = {"0", "0.0", "0 GB", '0"', "0 Hz"}
	for fieldname, normalize in LEGACY_SELECT_VALUES.items():
		if not frappe.db.has_column("Item", fieldname):
			continue
		rows = frappe.get_all(
			"Item",
			filters={fieldname: ("is", "set")},
			fields=["name", fieldname],
			limit_page_length=0,
		)
		for row in rows:
			old = row.get(fieldname)
			if old in (None, ""):
				continue
			if str(old).strip() in empty_values:
				frappe.db.set_value(
					"Item", row["name"], fieldname, None, update_modified=False
				)
				continue
			new = normalize(old)
			if new != old:
				frappe.db.set_value("Item", row["name"], fieldname, new, update_modified=False)


def _ensure_property_setter(
	doctype: str,
	fieldname: str,
	property_name: str,
	value: str,
	property_type: str = "Data",
) -> None:
	existing = frappe.db.get_value(
		"Property Setter",
		{"doc_type": doctype, "field_name": fieldname, "property": property_name},
		"name",
	)
	if existing:
		if frappe.db.get_value("Property Setter", existing, "value") != value:
			frappe.db.set_value("Property Setter", existing, "value", value)
			frappe.clear_cache(doctype=doctype)
		return
	make_property_setter(doctype, fieldname, property_name, value, property_type)


def _ensure_doctype_property_setter(
	doctype: str,
	property_name: str,
	value: str,
	property_type: str = "Check",
) -> None:
	existing = frappe.db.get_value(
		"Property Setter",
		{
			"doc_type": doctype,
			"doctype_or_field": "DocType",
			"property": property_name,
		},
		"name",
	)
	if existing:
		if frappe.db.get_value("Property Setter", existing, "value") != value:
			frappe.db.set_value("Property Setter", existing, "value", value)
			frappe.clear_cache(doctype=doctype)
		return
	make_property_setter(doctype, None, property_name, value, property_type, for_doctype=True)


def _make_sections_non_collapsible() -> None:
	for df in frappe.get_meta("Item").fields:
		if df.fieldtype == "Section Break" and df.collapsible:
			_ensure_property_setter("Item", df.fieldname, "collapsible", "0", "Check")


def _hide_legacy_sub_group_field() -> None:
	"""Keep the legacy Sub Item Group table out of the Item form.

	Items now use ERPNext's standard behaviour: one leaf Item Group is chosen
	directly.  The old Table MultiSelect is retained only so existing rows are
	not destroyed, but it must never be required or visible.
	"""
	name = frappe.db.get_value(
		"Custom Field",
		{"dt": "Item", "fieldname": "custom_sub_item_groups"},
		"name",
	)
	if not name:
		return
	current = frappe.db.get_value(
		"Custom Field",
		name,
		["hidden", "depends_on", "mandatory_depends_on"],
		as_dict=True,
	)
	if current.hidden and not current.depends_on and not current.mandatory_depends_on:
		return
	frappe.db.set_value(
		"Custom Field",
		name,
		{"hidden": 1, "depends_on": "", "mandatory_depends_on": ""},
		update_modified=False,
	)
	frappe.clear_cache(doctype="Item")


def install_item_catalog() -> None:
	"""Create the catalog fields and refresh the property setters. Idempotent.

	``update=False`` is deliberate: the live Item form follows
	``ITEM_GROUP_SETUP_INSTRUCTIONS_1.md`` (section order, exact group scopes
	and per-field visibility), which is not byte-for-byte identical to the
	older definitions in this module.  Existing fields are therefore left
	untouched so a migrate cannot reorder or re-scope them; only genuinely
	missing fields are backfilled.
	"""
	create_custom_fields(ITEM_CATALOG_CUSTOM_FIELDS, ignore_validate=True, update=False)
	_hide_legacy_sub_group_field()
	frappe.clear_cache(doctype="Item")

	# Requirement 1: new items always open the full form.
	_ensure_doctype_property_setter("Item", "quick_entry", "0", "Check")
	# Requirement 4: item name is mandatory.
	_ensure_property_setter("Item", "item_name", "reqd", "1", "Check")
	# Requirement 6: Unit is the default Unit of Measure.
	_ensure_property_setter("Item", "stock_uom", "default", "Unit")
	# Brand remains mandatory for taxonomised products.
	_ensure_property_setter("Item", "brand", "mandatory_depends_on", BRAND_MANDATORY_DEPENDS)
	_ensure_property_setter("Item", "brand", "in_standard_filter", "1", "Check")

	_normalize_legacy_select_values()

	# Requirement 2: no section may collapse by default.
	frappe.clear_cache(doctype="Item")
	_make_sections_non_collapsible()
	frappe.clear_cache(doctype="Item")
