// Move the built-in tag editor out of the form sidebar (which is hidden on
// small screens) and into the main layout, so merchandisers can edit
// specification tags such as AM5, ATX, 850W, UHD or 15.6 Inch while filling
// the item. Tags stay in the standard `_user_tags` field, so they are also
// available through the REST API and the storefront compatibility filter.

const RATIQ_SUGGESTED_SPEC_TAGS = [
	// CPU / motherboard / memory
	"AM5",
	"AM4",
	"LGA1700",
	"LGA1200",
	"DDR5",
	"DDR4",
	// Form factor
	"ATX",
	"mATX",
	"ITX",
	"E-ATX",
	// Power
	"650W",
	"750W",
	"850W",
	"1000W",
	// Interface / storage
	"PCIe 4.0",
	"PCIe 5.0",
	"M.2 NVMe",
	// Display
	"Touch screen",
	"FHD",
	"UHD",
	"2K",
	"4K",
	"144Hz",
	"14 Inch",
	"15.6 Inch",
	"24 Inch",
	"27 Inch",
	// Printing / consumables
	"Cartridge",
	"Toner",
	"Ink Bottle",
	"Laser",
	"Inkjet",
	"Wi-Fi",
	// Use case
	"Gaming",
	"Office",
	"Workstation",
];

function ratiqTagsHost(frm) {
	// `.layout-main-section` belongs to the page, not to `frm.layout.wrapper`
	// (that one is `.form-layout`).
	const $main =
		(frm.page && frm.page.body && frm.page.body.length && frm.page.body) ||
		(frm.page &&
			frm.page.wrapper &&
			frm.page.wrapper.find(".layout-main-section")) ||
		null;
	if (!$main || !$main.length) return null;

	let $host = $main.find(".ratiq-spec-tags").first();
	if ($host.length) return $host;

	$host = $(`
		<div class="ratiq-spec-tags">
			<div class="ratiq-spec-tags-head">
				<div>
					<h6 class="ratiq-spec-tags-title">${__("Specification Tags")}</h6>
					<p class="ratiq-spec-tags-hint text-muted small"></p>
				</div>
			</div>
			<div class="ratiq-spec-tags-editor"></div>
			<div class="ratiq-spec-tags-suggestions"></div>
		</div>
	`);

	const $anchor = $main.find('[data-fieldname="description"]');
	if ($anchor.length) {
		$anchor.after($host);
	} else {
		$main.prepend($host);
	}
	return $host;
}

function ratiqHideSidebarTagsLabel($tags) {
	// Keep the add button (it opens the tag input) and hide only the
	// duplicated "Tags" label and icon.
	$tags.find("> li .tags-label, > li .form-sidebar-items > span > svg").hide();
}

function ratiqEnsureTagEditor(frm, $slot) {
	if (frm.tags) return frm.tags;

	const $list = $(`
		<ul class="list-unstyled sidebar-menu form-tags">
			<li>
				<span class="form-sidebar-items">
					<span>
						<svg class="es-icon ml-0 icon-sm"><use href="#es-line-tag"></use></svg>
						<span class="tags-label ellipsis">${__("Tags")}</span>
					</span>
				</span>
			</li>
		</ul>
	`).appendTo($slot);
	ratiqHideSidebarTagsLabel($list);

	frm.tags = new frappe.ui.TagEditor({
		parent: $list,
		frm: frm,
		user_tags:
			(frm.get_docinfo && frm.get_docinfo().tags) ||
			frm.doc._user_tags ||
			"",
		on_change: function (user_tags) {
			this.frm.tags && this.frm.tags.refresh(user_tags);
		},
	});
	return frm.tags;
}

function ratiqRenderSuggestions(frm, $host) {
	const $box = $host.find(".ratiq-spec-tags-suggestions").empty();
	if (frm.doc.__islocal) return;

	const active = new Set(
		((frm.tags && frm.tags.tags && frm.tags.tags.tagsList) || []).map((tag) =>
			String(tag).toLowerCase()
		)
	);

	RATIQ_SUGGESTED_SPEC_TAGS.forEach((tag) => {
		const $chip = $('<button type="button" class="ratiq-spec-tag-chip"></button>')
			.text(tag)
			.toggleClass("is-active", active.has(tag.toLowerCase()))
			.on("click", () => {
				if (!frm.tags || !frm.tags.tags) return;
				if (frm.tags.tags.tagsList.includes(tag)) return;
				frm.tags.tags.addTag(tag);
			});
		$box.append($chip);
	});
}

function ratiqMoveTagsToMain(frm) {
	const $host = ratiqTagsHost(frm);
	if (!$host) return;

	const $slot = $host.find(".ratiq-spec-tags-editor");
	const editorWrapper = frm.tags && frm.tags.wrapper;
	const editorInSlot = !!(
		editorWrapper &&
		editorWrapper[0] &&
		$slot[0] &&
		$slot[0].contains(editorWrapper[0])
	);

	// The form was re-rendered (new doc, doc switch): replace the stale editor
	// with the one created for the current document.
	if (!editorInSlot) {
		$slot.empty();

		const $sidebarTags =
			frm.sidebar && frm.sidebar.sidebar
				? frm.sidebar.sidebar.find(".form-tags")
				: null;

		if ($sidebarTags && $sidebarTags.length && frm.tags) {
			ratiqHideSidebarTagsLabel($sidebarTags);
			$slot.append($sidebarTags);
		} else if (editorWrapper && editorWrapper.length) {
			$slot.append(editorWrapper);
		} else {
			ratiqEnsureTagEditor(frm, $slot);
		}
	}

	// Re-render the suggestion chips whenever a tag is added/removed.
	if (frm.tags && !frm.tags.__ratiqSpecHooked) {
		const original = frm.tags.on_change;
		frm.tags.on_change = function (user_tags) {
			original && original.call(this, user_tags);
			ratiqRenderSuggestions(frm, $host);
		};
		frm.tags.__ratiqSpecHooked = true;
	}

	const isNew = !!frm.doc.__islocal;
	$host.toggleClass("is-disabled", isNew);
	$host
		.find(".ratiq-spec-tags-hint")
		.text(
			isNew
				? __("Save the item first, then add specification tags.")
				: __(
						"Add short, reusable tags such as AM5, ATX, 850W, UHD, Touch screen or 15.6 Inch. They power the storefront compatibility filter."
				  )
		);

	ratiqRenderSuggestions(frm, $host);
}

function ratiqExpandAllSections(frm) {
	if (!frm.layout || !frm.layout.sections) return;
	frm.layout.sections.forEach((section) => {
		if (section.is_collapsed && section.is_collapsed()) {
			section.collapse(false);
		}
		// The property setters already make sections non-collapsible; this is a
		// fallback for sections rendered from a stale cache.
		if (section.head) {
			section.head.removeClass("collapsible").off("click");
			section.indicator && section.indicator.hide();
		}
	});
}

function ratiqEnableSearchableSelects(frm) {
	Object.values(frm.fields_dict || {}).forEach((field) => {
		const df = field && field.df;
		if (!df || !df.fieldname || !df.fieldname.startsWith("custom_")) return;
		if (df.fieldtype !== "Autocomplete") return;
		// Autocomplete searches while typing; accept a value that is not in the
		// list yet so the "Create a new option" entry can persist it as a
		// reusable option.
		df.ignore_validation = 1;
	});
}

const RATIQ_ADD_OPTION_VALUE = "__ratiq_add_option__";

function ratiqAddOptionItem() {
	return {
		label: `+ ${__("Create a new option")}`,
		value: RATIQ_ADD_OPTION_VALUE,
	};
}

/**
 * Adds the `+ Create a new option` entry to the selection list of every
 * custom Autocomplete field, mirroring ERPNext's "Create a new ..." link
 * option.  Selecting it opens the same dialog the old label button used.
 */
function ratiqSetupAddOptionItems(frm) {
	Object.values(frm.fields_dict || {}).forEach((field) => {
		const df = field && field.df;
		if (!df || !df.fieldname || !df.fieldname.startsWith("custom_")) return;
		if (df.fieldtype !== "Autocomplete") return;
		if (field.__ratiqAddOptionHooked) return;
		field.__ratiqAddOptionHooked = true;

		const addItem = ratiqAddOptionItem();
		const withAddItem = (data) => {
			const list = (data || []).filter(
				(entry) => entry && entry.value !== RATIQ_ADD_OPTION_VALUE
			);
			return list.concat(addItem);
		};

		const originalGetData = field.get_data ? field.get_data.bind(field) : () => [];
		field.get_data = () => withAddItem(originalGetData());
		field._data = withAddItem(field._data);

		const originalSetData = field.set_data ? field.set_data.bind(field) : null;
		field.set_data = (data) => {
			originalSetData && originalSetData(data);
			field._data = withAddItem(field._data);
			field.awesomplete && (field.awesomplete.list = field._data);
		};

		if (field.awesomplete) {
			field.awesomplete.list = field._data;
			const originalFilter = field.awesomplete.filter;
			field.awesomplete.filter = function (item, input) {
				// Keep the create entry visible even when the typed text does
				// not match any existing option.
				if (item && item.value === RATIQ_ADD_OPTION_VALUE) return true;
				return originalFilter ? originalFilter.call(this, item, input) : true;
			};
		}

		field.$input.on("awesomplete-select", (event) => {
			const original = event.originalEvent || event;
			const selected = original.text || {};
			if (selected.value !== RATIQ_ADD_OPTION_VALUE) return;

			// Stop Awesomplete from replacing the input with the sentinel.
			original.preventDefault && original.preventDefault();
			event.preventDefault();
			field.awesomplete && field.awesomplete.close();
			ratiqOpenAddOption(frm, field);
		});
	});
}

function ratiqOpenAddOption(frm, field) {
	const df = field.df;
	const current =
		(field.get_input_value && field.get_input_value()) ||
		(field.get_value && field.get_value()) ||
		"";
	const options = (df.options || "")
		.split("\n")
		.map((option) => option.trim())
		.filter(Boolean);
	let added = false;

	const dialog = new frappe.ui.Dialog({
		title: __("Add option to {0}", [__(df.label || df.fieldname)]),
		fields: [
			{
				fieldname: "option",
				fieldtype: "Data",
				label: __("New Option"),
				reqd: 1,
				default: current && !options.includes(current) ? current : "",
			},
		],
		primary_action_label: __("Add Option"),
		primary_action(values) {
			frappe
				.call({
					method: "ratiq.api.item_options.add_item_field_option",
					args: { fieldname: df.fieldname, option: values.option },
					freeze: true,
				})
				.then((response) => {
					if (!response.message) return;
					added = true;
					const updated = response.message.options || [];
					frm.set_df_property(df.fieldname, "options", updated.join("\n"));
					frm.set_df_property(df.fieldname, "ignore_validation", 1);
					frm.refresh_field(df.fieldname);
					// The Autocomplete control builds its suggestion list from
					// `df.options`; rebuild it so the new value is searchable
					// without reloading the form.
					field.set_options && field.set_options();
					frm.set_value(df.fieldname, values.option);
					dialog.hide();
					frappe.show_alert({
						message: __("Option added: {0}", [values.option]),
						indicator: "green",
					});
				});
		},
	});

	// Restore the document value when the user closes the dialog without
	// adding anything, so a half-typed value is not silently committed.
	dialog.onhide = () => {
		if (added) return;
		field.$input && field.$input.val(field.get_value() || "");
		field.awesomplete && field.awesomplete.close();
	};

	dialog.show();
}

// ---------------------------------------------------------------------------
// Product image gallery
//
// ERPNext's Item form has a single `image` field.  Storefronts need several
// photos per product, so this panel lets merchandisers upload any number of
// pictures as normal File attachments on the Item.  The same attachments are
// exposed by `ratiq.services.catalog` / the storefront API, and whichever one
// is marked "Main" is written to `image` (the field used by product cards).
// ---------------------------------------------------------------------------
function ratiqGalleryImages(frm) {
	const attachments =
		(frm.attachments && frm.attachments.get_attachments()) ||
		(frm.get_docinfo && frm.get_docinfo().attachments) ||
		[];
	return attachments.filter(
		(attachment) =>
			attachment &&
			attachment.file_url &&
			frappe.utils.is_image_file(attachment.file_url)
	);
}

function ratiqGalleryHost(frm) {
	const $main =
		(frm.page && frm.page.body && frm.page.body.length && frm.page.body) ||
		(frm.page &&
			frm.page.wrapper &&
			frm.page.wrapper.find(".layout-main-section")) ||
		null;
	if (!$main || !$main.length) return null;

	let $host = $main.find(".ratiq-product-gallery").first();
	if ($host.length) return $host;

	$host = $(`
		<div class="ratiq-product-gallery">
			<div class="ratiq-product-gallery-head">
				<div>
					<h6 class="ratiq-product-gallery-title">${__("Product Gallery")}</h6>
					<p class="ratiq-product-gallery-hint text-muted small"></p>
				</div>
				<button type="button" class="btn btn-xs btn-default ratiq-gallery-upload">
					${__("Upload Pictures")}
				</button>
			</div>
			<div class="ratiq-product-gallery-grid"></div>
		</div>
	`);

	const $anchor = $main.find('[data-fieldname="image"]');
	if ($anchor.length) {
		$anchor.after($host);
	} else {
		$main.prepend($host);
	}

	$host.find(".ratiq-gallery-upload").on("click", () => ratiqGalleryUpload(frm));
	return $host;
}

function ratiqGalleryUpload(frm) {
	if (frm.doc.__islocal) {
		frappe.msgprint(__("Save the item first, then add its gallery pictures."));
		return;
	}
	if (!frm.has_perm("write")) return;

	new frappe.ui.FileUploader({
		doctype: frm.doctype,
		docname: frm.doc.name,
		frm: frm,
		folder: "Home/Attachments",
		allow_multiple: true,
		make_attachments_public: 1,
		restrictions: {
			allowed_file_types: [
				"image/png",
				"image/jpeg",
				"image/webp",
				"image/gif",
				"image/avif",
				"image/svg+xml",
				"image/bmp",
			],
		},
		on_success(file_doc) {
			if (frm.attachments && file_doc && file_doc.name) {
				frm.attachments.attachment_uploaded(file_doc);
			}
			if (!frm.doc.image && file_doc && file_doc.file_url) {
				frm.set_value("image", file_doc.file_url);
				frm.dirty();
			}
			ratiqRenderGallery(frm);
		},
	});
}

function ratiqRenderGallery(frm) {
	const $host = ratiqGalleryHost(frm);
	if (!$host) return;

	const isNew = !!frm.doc.__islocal;
	const canWrite = frm.has_perm("write");
	const images = ratiqGalleryImages(frm);
	const mainImage = frm.doc.image || "";

	$host.toggleClass("is-disabled", isNew);
	$host
		.find(".ratiq-gallery-upload")
		.prop("disabled", isNew || !canWrite)
		.toggleClass("hidden", !canWrite);
	$host
		.find(".ratiq-product-gallery-hint")
		.text(
			isNew
				? __("Save the item first, then upload multiple product pictures.")
				: __(
						"Upload as many images as you need. Click a picture to make it the main image shown on product cards, then save the item."
				  )
		);

	const $grid = $host.find(".ratiq-product-gallery-grid").empty();
	if (images.length === 0) {
		$grid.append(
			$(
				`<div class="ratiq-product-gallery-empty text-muted small">${__(
					"No gallery pictures yet."
				)}</div>`
			)
		);
		return;
	}

	images.forEach((image) => {
		const isMain = image.file_url === mainImage;
		const $card = $(`
			<div class="ratiq-product-gallery-card${isMain ? " is-main" : ""}">
				<img src="${frappe.utils.escape_html(image.file_url)}" alt="" loading="lazy">
				<div class="ratiq-product-gallery-actions">
					<button type="button" class="btn btn-xs btn-default ratiq-gallery-main">
						${isMain ? __("Main image") : __("Set as main")}
					</button>
					<button type="button" class="btn btn-xs btn-danger ratiq-gallery-remove"
						title="${__("Remove picture")}">&times;</button>
				</div>
			</div>
		`);

		$card.find(".ratiq-gallery-main").on("click", () => {
			if (isMain || !canWrite) return;
			frm.set_value("image", image.file_url);
			frm.dirty();
			ratiqRenderGallery(frm);
		});

		$card.find(".ratiq-gallery-remove").on("click", () => {
			if (!canWrite) return;
			const remove = () => {
				const remaining = ratiqGalleryImages(frm).filter(
					(entry) => entry.name !== image.name
				);
				if (frm.doc.image === image.file_url) {
					frm.set_value("image", remaining[0] ? remaining[0].file_url : "");
				}
				ratiqRenderGallery(frm);
			};
			if (frm.attachments && image.name) {
				frm.attachments.remove_attachment(image.name, remove);
			} else {
				remove();
			}
		});

		$grid.append($card);
	});
}

frappe.ui.form.on("Item Sub Group", {
	item_group(frm) {
		frm.layout && frm.layout.refresh_dependency();
	},
});

frappe.ui.form.on("Item", {
	refresh(frm) {
		// Default ERPNext Item Group behaviour: the picker offers leaf groups
		// only, and a leaf is stored directly in Item Group.  The separate Sub
		// Item Groups table is no longer shown or required.
		frm.set_df_property("custom_sub_item_groups", "hidden", 1);
		ratiqEnableSearchableSelects(frm);
		ratiqSetupAddOptionItems(frm);
		ratiqExpandAllSections(frm);
		ratiqMoveTagsToMain(frm);
		if (!frm.__ratiqGalleryHooked) {
			$(frm.wrapper).on("attachments_change", () => ratiqRenderGallery(frm));
			frm.__ratiqGalleryHooked = true;
		}
		ratiqRenderGallery(frm);
	},

	item_group(frm) {
		frm.layout && frm.layout.refresh_dependency();
	},
});

