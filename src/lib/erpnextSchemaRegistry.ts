/**
 * Ratiq (رتق) — ERPNext v15 API Holder & Master Schema Registry
 * ---------------------------------------------------------------------------
 * Central typed registry of:
 *   1. All ERPNext standard & custom DocTypes (highlighting manual setup items)
 *   2. All Custom Fields required on Item, Item Group, Brand, and Sales Order
 *   3. Complete Item Groups hierarchy (Laptops, AIO, Desktops, Monitors,
 *      Printers, Scanners, Shredders, Inks/Cartridges, UPS, Mics, Keyboards,
 *      and Office Devices)
 *   4. Complete Brand / Company Names registry (HP, Dell, Lenovo, Canon,
 *      Epson, Konica Minolta, Brother, APC, Logitech, etc.)
 *   5. Middleware /api/store/* route holders
 */

export interface ErpDocTypeHolder {
  docType: string;
  endpoint: string;
  kind: 'standard' | 'custom_new' | 'custom_child_table';
  requiresManualCreationInErpNext: boolean;
  requiresCustomFields: boolean;
  status: 'active' | 'planned' | 'deferred_phase_2';
  purpose: string;
  fieldsToCreate?: Array<{
    fieldname: string;
    label: string;
    fieldtype: string;
    options?: string;
    required?: boolean;
  }>;
}

export interface ErpItemGroupHolder {
  erpGroupName: string;
  parentGroup: string;
  slug: string;
  nameEn: string;
  nameAr: string;
  isGroup: boolean;
  tierSupport?: Array<'home' | 'office' | 'enterprise'>;
}

export interface ErpBrandHolder {
  erpBrandName: string;
  nameAr: string;
  tier: 'oem' | 'peripheral';
  priority: number;
  segments: Array<
    | 'computing'
    | 'monitors'
    | 'printers_copiers'
    | 'scanners'
    | 'shredders'
    | 'consumables'
    | 'ups_power'
    | 'peripherals_audio'
    | 'storage_media'
    | 'components'
  >;
}

export interface MiddlewareEndpointHolder {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  path: string;
  status: 'active' | 'holder' | 'deferred_phase_2';
  upstreamDocTypes: string[];
  description: string;
}

// ---------------------------------------------------------------------------
// 1. ERPNext Standard + Custom DocType Holders
// ---------------------------------------------------------------------------
export const ERPNEXT_DOCTYPES: Record<string, ErpDocTypeHolder> = {
  Item: {
    docType: 'Item',
    endpoint: '/api/resource/Item',
    kind: 'standard',
    requiresManualCreationInErpNext: false,
    requiresCustomFields: true,
    status: 'active',
    purpose: 'Master hardware, printer, consumable, UPS, and office device catalog.',
    fieldsToCreate: [
      { fieldname: 'custom_name_ar', label: 'Arabic Item Name', fieldtype: 'Data', required: true },
      { fieldname: 'custom_short_desc_ar', label: 'Arabic Short Description', fieldtype: 'Small Text' },
      { fieldname: 'custom_featured', label: 'Featured on Storefront', fieldtype: 'Check' },
      { fieldname: 'custom_release_year', label: 'Model Release Year', fieldtype: 'Int' },
      { fieldname: 'custom_warranty_months', label: 'Warranty Months', fieldtype: 'Int' },
      { fieldname: 'custom_warranty_label_en', label: 'Warranty Label (EN)', fieldtype: 'Data' },
      { fieldname: 'custom_warranty_label_ar', label: 'Warranty Label (AR)', fieldtype: 'Data' },
      { fieldname: 'custom_device_tier', label: 'Device Tier', fieldtype: 'Select', options: 'Home\nOffice / SMB\nEnterprise\nWorkstation / Pro' },
      { fieldname: 'custom_consumable_code', label: 'Consumable / Cartridge Code', fieldtype: 'Data' },
      { fieldname: 'custom_technical_specs', label: 'Technical Specifications', fieldtype: 'Table', options: 'Ratiq Item Technical Spec' },
      { fieldname: 'custom_compat_profile_json', label: 'Compatibility Profile (JSON)', fieldtype: 'Code' },
    ],
  },
  ItemGroup: {
    docType: 'Item Group',
    endpoint: '/api/resource/Item%20Group',
    kind: 'standard',
    requiresManualCreationInErpNext: false,
    requiresCustomFields: true,
    status: 'active',
    purpose: 'Hierarchical categories for laptops, desktops, printers, scanners, shredders, inks, UPS, and peripherals.',
    fieldsToCreate: [
      { fieldname: 'custom_name_ar', label: 'Arabic Group Name', fieldtype: 'Data', required: true },
      { fieldname: 'custom_slug', label: 'Storefront Slug', fieldtype: 'Data', required: true },
      { fieldname: 'custom_show_in_store', label: 'Show in Storefront', fieldtype: 'Check' },
    ],
  },
  Brand: {
    docType: 'Brand',
    endpoint: '/api/resource/Brand',
    kind: 'standard',
    requiresManualCreationInErpNext: false,
    requiresCustomFields: true,
    status: 'active',
    purpose: 'Official OEM brands (HP, Dell, Lenovo, Canon, Epson, Konica Minolta, Brother, APC, Logitech, etc.).',
    fieldsToCreate: [
      { fieldname: 'custom_name_ar', label: 'Arabic Brand Name', fieldtype: 'Data' },
      { fieldname: 'custom_brand_segment', label: 'Primary Segment', fieldtype: 'Select', options: 'Computing\nPrinting & Imaging\nConsumables\nPower & UPS\nPeripherals & Office' },
      { fieldname: 'custom_show_in_store', label: 'Show in Storefront', fieldtype: 'Check' },
    ],
  },
  ItemPrice: {
    docType: 'Item Price',
    endpoint: '/api/resource/Item%20Price',
    kind: 'standard',
    requiresManualCreationInErpNext: false,
    requiresCustomFields: false,
    status: 'active',
    purpose: 'Dual currency selling price lists (Standard Selling LYD and Standard Selling USD).',
  },
  PricingRule: {
    docType: 'Pricing Rule',
    endpoint: '/api/resource/Pricing%20Rule',
    kind: 'standard',
    requiresManualCreationInErpNext: false,
    requiresCustomFields: false,
    status: 'active',
    purpose: 'Active selling discounts (percentage, fixed amount, or promotional rate) across Item Code, Item Group, and Brand child tables powering the Offers (عروض) tab.',
  },
  Bin: {
    docType: 'Bin',
    endpoint: '/api/resource/Bin',
    kind: 'standard',
    requiresManualCreationInErpNext: false,
    requiresCustomFields: false,
    status: 'active',
    purpose: 'Live warehouse stock availability at Ratiq Tripoli Main Warehouse.',
  },
  WebsiteSlideshow: {
    docType: 'Website Slideshow',
    endpoint: '/api/resource/Website%20Slideshow',
    kind: 'standard',
    requiresManualCreationInErpNext: false,
    requiresCustomFields: false,
    status: 'active',
    purpose: 'Feeds news, ads, and sales announcements into the Landing Page 21:9 promotion banner via Website Slideshow Item.',
  },
  Customer: {
    docType: 'Customer',
    endpoint: '/api/resource/Customer',
    kind: 'standard',
    requiresManualCreationInErpNext: false,
    requiresCustomFields: false,
    status: 'planned',
    purpose: 'B2C and B2B office procurement accounts.',
  },
  Contact: {
    docType: 'Contact',
    endpoint: '/api/resource/Contact',
    kind: 'standard',
    requiresManualCreationInErpNext: false,
    requiresCustomFields: false,
    status: 'planned',
    purpose: 'Customer email and Libyan phone records.',
  },
  Address: {
    docType: 'Address',
    endpoint: '/api/resource/Address',
    kind: 'standard',
    requiresManualCreationInErpNext: false,
    requiresCustomFields: false,
    status: 'planned',
    purpose: 'Saved Libyan delivery addresses.',
  },
  SalesOrder: {
    docType: 'Sales Order',
    endpoint: '/api/resource/Sales%20Order',
    kind: 'standard',
    requiresManualCreationInErpNext: false,
    requiresCustomFields: true,
    status: 'active',
    purpose: 'Checkout order submission and fulfillment lifecycle tracking.',
    fieldsToCreate: [
      { fieldname: 'custom_store_payment_method', label: 'Store Payment Method', fieldtype: 'Select', options: 'COD\nBank Transfer\nSadad\nTadawul\nMobiCash' },
      { fieldname: 'custom_payment_status', label: 'Store Payment Status', fieldtype: 'Select', options: 'Pending\nAuthorized\nPaid\nFailed\nRefunded' },
      { fieldname: 'custom_payment_gateway_ref', label: 'Payment Gateway Ref', fieldtype: 'Data' },
      { fieldname: 'custom_delivery_city', label: 'Libyan Delivery City', fieldtype: 'Link', options: 'Ratiq Libya Shipping Zone' },
      { fieldname: 'custom_delivery_district', label: 'Delivery District', fieldtype: 'Data' },
      { fieldname: 'custom_delivery_notes', label: 'Customer Delivery Notes', fieldtype: 'Small Text' },
    ],
  },
  DeliveryNote: {
    docType: 'Delivery Note',
    endpoint: '/api/resource/Delivery%20Note',
    kind: 'standard',
    requiresManualCreationInErpNext: false,
    requiresCustomFields: false,
    status: 'planned',
    purpose: 'Tracks courier dispatch and delivered timestamps for Order History.',
  },
  SalesInvoice: {
    docType: 'Sales Invoice',
    endpoint: '/api/resource/Sales%20Invoice',
    kind: 'standard',
    requiresManualCreationInErpNext: false,
    requiresCustomFields: false,
    status: 'planned',
    purpose: 'Finalized tax/commercial invoice records.',
  },
  PaymentEntry: {
    docType: 'Payment Entry',
    endpoint: '/api/resource/Payment%20Entry',
    kind: 'standard',
    requiresManualCreationInErpNext: false,
    requiresCustomFields: false,
    status: 'deferred_phase_2',
    purpose: 'Automated accounting settlement once Sadad/Tadawul/MobiCash contracts finalize.',
  },

  // --- NEW CUSTOM DOCTYPES TO ADD MANUALLY IN ERPNEXT ---
  RatiqItemTechnicalSpec: {
    docType: 'Ratiq Item Technical Spec',
    endpoint: '/api/resource/Ratiq%20Item%20Technical%20Spec',
    kind: 'custom_child_table',
    requiresManualCreationInErpNext: true,
    requiresCustomFields: false,
    status: 'planned',
    purpose: 'Child table on Item holding structured bilingual technical specifications.',
    fieldsToCreate: [
      { fieldname: 'spec_label_en', label: 'Spec Label (EN)', fieldtype: 'Data', required: true },
      { fieldname: 'spec_label_ar', label: 'Spec Label (AR)', fieldtype: 'Data', required: true },
      { fieldname: 'spec_value_en', label: 'Spec Value (EN)', fieldtype: 'Data', required: true },
      { fieldname: 'spec_value_ar', label: 'Spec Value (AR)', fieldtype: 'Data', required: true },
      { fieldname: 'is_key_spec', label: 'Show on Catalog Card', fieldtype: 'Check' },
    ],
  },
  RatiqCompatibilityRule: {
    docType: 'Ratiq Compatibility Rule',
    endpoint: '/api/resource/Ratiq%20Compatibility%20Rule',
    kind: 'custom_new',
    requiresManualCreationInErpNext: true,
    requiresCustomFields: false,
    status: 'planned',
    purpose: 'Maps Printer <-> Ink/Toner/Drum, Laptop <-> Dock/RAM, and Device <-> UPS compatibility.',
    fieldsToCreate: [
      { fieldname: 'rule_type', label: 'Rule Type', fieldtype: 'Select', options: 'Printer-Consumable\nDevice-Accessory\nHardware-Component\nPower-UPS', required: true },
      { fieldname: 'primary_item', label: 'Primary Item', fieldtype: 'Link', options: 'Item', required: true },
      { fieldname: 'compatible_item', label: 'Compatible Item', fieldtype: 'Link', options: 'Item', required: true },
      { fieldname: 'reason_en', label: 'Match Reason (EN)', fieldtype: 'Data' },
      { fieldname: 'reason_ar', label: 'Match Reason (AR)', fieldtype: 'Data' },
      { fieldname: 'verified', label: 'Verified', fieldtype: 'Check' },
    ],
  },
  RatiqLibyaShippingZone: {
    docType: 'Ratiq Libya Shipping Zone',
    endpoint: '/api/resource/Ratiq%20Libya%20Shipping%20Zone',
    kind: 'custom_new',
    requiresManualCreationInErpNext: true,
    requiresCustomFields: false,
    status: 'planned',
    purpose: 'Manages Libyan city shipping rates (LYD/USD), free-shipping thresholds, and courier ETAs.',
    fieldsToCreate: [
      { fieldname: 'city_code', label: 'City Code', fieldtype: 'Data', required: true },
      { fieldname: 'city_name_en', label: 'City Name (EN)', fieldtype: 'Data', required: true },
      { fieldname: 'city_name_ar', label: 'City Name (AR)', fieldtype: 'Data', required: true },
      { fieldname: 'shipping_fee_lyd', label: 'Shipping Fee (LYD)', fieldtype: 'Currency', required: true },
      { fieldname: 'shipping_fee_usd', label: 'Shipping Fee (USD)', fieldtype: 'Currency', required: true },
      { fieldname: 'free_threshold_lyd', label: 'Free Shipping Threshold (LYD)', fieldtype: 'Currency' },
      { fieldname: 'free_threshold_usd', label: 'Free Shipping Threshold (USD)', fieldtype: 'Currency' },
      { fieldname: 'eta_en', label: 'Delivery ETA (EN)', fieldtype: 'Data' },
      { fieldname: 'eta_ar', label: 'Delivery ETA (AR)', fieldtype: 'Data' },
      { fieldname: 'enabled', label: 'Enabled', fieldtype: 'Check' },
    ],
  },
  RatiqPaymentGatewayLog: {
    docType: 'Ratiq Payment Gateway Log',
    endpoint: '/api/resource/Ratiq%20Payment%20Gateway%20Log',
    kind: 'custom_new',
    requiresManualCreationInErpNext: true,
    requiresCustomFields: false,
    status: 'deferred_phase_2',
    purpose: 'Security audit trail for future Sadad, Tadawul, and MobiCash electronic transactions.',
    fieldsToCreate: [
      { fieldname: 'gateway', label: 'Gateway', fieldtype: 'Select', options: 'Sadad\nTadawul\nMobiCash', required: true },
      { fieldname: 'sales_order', label: 'Sales Order', fieldtype: 'Link', options: 'Sales Order' },
      { fieldname: 'amount', label: 'Amount', fieldtype: 'Currency', required: true },
      { fieldname: 'currency', label: 'Currency', fieldtype: 'Link', options: 'Currency', required: true },
      { fieldname: 'external_transaction_id', label: 'External Transaction ID', fieldtype: 'Data' },
      { fieldname: 'payer_identifier_masked', label: 'Masked Payer ID', fieldtype: 'Data' },
      { fieldname: 'status', label: 'Status', fieldtype: 'Select', options: 'Initiated\nOTP_Sent\nVerified\nFailed\nReversed' },
      { fieldname: 'verified_at', label: 'Verified At', fieldtype: 'Datetime' },
      { fieldname: 'webhook_signature_valid', label: 'Webhook Signature Valid', fieldtype: 'Check' },
    ],
  },
  RatiqSavedWishlist: {
    docType: 'Ratiq Saved Wishlist',
    endpoint: '/api/resource/Ratiq%20Saved%20Wishlist',
    kind: 'custom_new',
    requiresManualCreationInErpNext: true,
    requiresCustomFields: false,
    status: 'planned',
    purpose: 'Persists bookmarked hardware and office devices per Customer.',
    fieldsToCreate: [
      { fieldname: 'customer', label: 'Customer', fieldtype: 'Link', options: 'Customer', required: true },
      { fieldname: 'item_code', label: 'Item', fieldtype: 'Link', options: 'Item', required: true },
      { fieldname: 'saved_at', label: 'Saved At', fieldtype: 'Datetime' },
    ],
  },
};

// ---------------------------------------------------------------------------
// 2. ERPNext Item Groups Hierarchy Holder (Every Parent Category + Subcategories)
// ---------------------------------------------------------------------------
export const ERPNEXT_ITEM_GROUPS: ErpItemGroupHolder[] = [
  // 1. Laptops (Gaming, Office, Home, Tablet, 360, Touch)
  { erpGroupName: 'Laptops', parentGroup: 'All Item Groups', slug: 'laptops', nameEn: 'Laptops', nameAr: 'أجهزة لابتوب', isGroup: true },
  { erpGroupName: 'Gaming Laptops', parentGroup: 'Laptops', slug: 'gaming-laptops', nameEn: 'Gaming', nameAr: 'لابتوب الألعاب', isGroup: false, tierSupport: ['home'] },
  { erpGroupName: 'Office Laptops', parentGroup: 'Laptops', slug: 'office-laptops', nameEn: 'Office', nameAr: 'لابتوب المكاتب والأعمال', isGroup: false, tierSupport: ['office', 'enterprise'] },
  { erpGroupName: 'Home Laptops', parentGroup: 'Laptops', slug: 'home-laptops', nameEn: 'Home', nameAr: 'لابتوب منزلي', isGroup: false, tierSupport: ['home'] },
  { erpGroupName: 'Tablet PCs', parentGroup: 'Laptops', slug: 'tablet-laptops', nameEn: 'Tablet', nameAr: 'أجهزة لوحية (Tablet)', isGroup: false, tierSupport: ['home', 'office'] },
  { erpGroupName: '360 Convertible Laptops', parentGroup: 'Laptops', slug: '360-laptops', nameEn: '360°', nameAr: 'لابتوب 360° قابل للطي', isGroup: false, tierSupport: ['home', 'office'] },
  { erpGroupName: 'Touchscreen Laptops', parentGroup: 'Laptops', slug: 'touch-laptops', nameEn: 'Touch', nameAr: 'لابتوب شاشة لمس', isGroup: false, tierSupport: ['home', 'office'] },

  // 2. Desktops
  { erpGroupName: 'Desktops', parentGroup: 'All Item Groups', slug: 'desktops', nameEn: 'Desktops', nameAr: 'أجهزة مكتبية', isGroup: true },
  { erpGroupName: 'Office Desktops', parentGroup: 'Desktops', slug: 'office-desktops', nameEn: 'Office', nameAr: 'مكتبي للمكاتب والأعمال', isGroup: false, tierSupport: ['office', 'enterprise'] },
  { erpGroupName: 'Home Desktops', parentGroup: 'Desktops', slug: 'home-desktops', nameEn: 'Home', nameAr: 'مكتبي منزلي', isGroup: false, tierSupport: ['home'] },
  { erpGroupName: 'Gaming Desktops', parentGroup: 'Desktops', slug: 'gaming-desktops', nameEn: 'Gaming', nameAr: 'مكتبي للألعاب', isGroup: false, tierSupport: ['home'] },
  { erpGroupName: 'Workstations', parentGroup: 'Desktops', slug: 'workstation-desktops', nameEn: 'Workstations', nameAr: 'محطات عمل', isGroup: false, tierSupport: ['enterprise'] },
  { erpGroupName: 'Mini PCs', parentGroup: 'Desktops', slug: 'mini-pcs', nameEn: 'Mini PCs', nameAr: 'حواسيب مدمجة Mini PC', isGroup: false, tierSupport: ['home', 'office'] },

  // 3. All-in-One (Office, Home, Touch, Enterprise)
  { erpGroupName: 'All-in-One', parentGroup: 'All Item Groups', slug: 'all-in-one', nameEn: 'All-in-One', nameAr: 'الكل في واحد', isGroup: true },
  { erpGroupName: 'Office All-in-One', parentGroup: 'All-in-One', slug: 'office-aio', nameEn: 'Office', nameAr: 'الكل في واحد للمكاتب', isGroup: false, tierSupport: ['office'] },
  { erpGroupName: 'Home All-in-One', parentGroup: 'All-in-One', slug: 'home-aio', nameEn: 'Home', nameAr: 'الكل في واحد منزلي', isGroup: false, tierSupport: ['home'] },
  { erpGroupName: 'Touch All-in-One', parentGroup: 'All-in-One', slug: 'touch-aio', nameEn: 'Touch', nameAr: 'الكل في واحد شاشة لمس', isGroup: false, tierSupport: ['home', 'office'] },
  { erpGroupName: 'Enterprise All-in-One', parentGroup: 'All-in-One', slug: 'enterprise-aio', nameEn: 'Enterprise', nameAr: 'الكل في واحد للمؤسسات', isGroup: false, tierSupport: ['enterprise'] },

  // 4. Monitors
  { erpGroupName: 'Monitors', parentGroup: 'All Item Groups', slug: 'monitors', nameEn: 'Monitors', nameAr: 'الشاشات', isGroup: true },
  { erpGroupName: 'Office Monitors', parentGroup: 'Monitors', slug: 'office-monitors', nameEn: 'Office & Home', nameAr: 'شاشات مكتبية ومنزلية', isGroup: false, tierSupport: ['home', 'office'] },
  { erpGroupName: 'Gaming Monitors', parentGroup: 'Monitors', slug: 'gaming-monitors', nameEn: 'Gaming', nameAr: 'شاشات الألعاب', isGroup: false, tierSupport: ['home'] },
  { erpGroupName: 'Professional 4K Monitors', parentGroup: 'Monitors', slug: 'pro-4k-monitors', nameEn: 'Professional & 4K', nameAr: 'شاشات احترافية و4K', isGroup: false, tierSupport: ['office', 'enterprise'] },
  { erpGroupName: 'Ultrawide & Curved Monitors', parentGroup: 'Monitors', slug: 'ultrawide-monitors', nameEn: 'Ultrawide & Curved', nameAr: 'شاشات عريضة ومنحنية', isGroup: false, tierSupport: ['home', 'office'] },
  { erpGroupName: 'Touchscreen Monitors', parentGroup: 'Monitors', slug: 'touch-monitors', nameEn: 'Touch', nameAr: 'شاشات لمس', isGroup: false, tierSupport: ['office', 'enterprise'] },

  // 5. Printers (Photocopy Machines, Desk/Home Printers, Office Printers, Enterprise Printers, Eco Printers)
  { erpGroupName: 'Printers', parentGroup: 'All Item Groups', slug: 'printers', nameEn: 'Printers', nameAr: 'الطابعات', isGroup: true },
  { erpGroupName: 'Photocopy Machines', parentGroup: 'Printers', slug: 'photocopy-machines', nameEn: 'Photocopy Machines', nameAr: 'آلات تصوير المستندات', isGroup: false, tierSupport: ['office', 'enterprise'] },
  { erpGroupName: 'Desk / Home Printers', parentGroup: 'Printers', slug: 'home-printers', nameEn: 'Desk / Home Printers', nameAr: 'طابعات مكتبية ومنزلية', isGroup: false, tierSupport: ['home'] },
  { erpGroupName: 'Office Printers', parentGroup: 'Printers', slug: 'office-printers', nameEn: 'Office Printers', nameAr: 'طابعات المكاتب', isGroup: false, tierSupport: ['office'] },
  { erpGroupName: 'Enterprise Printers', parentGroup: 'Printers', slug: 'enterprise-printers', nameEn: 'Enterprise Printers', nameAr: 'طابعات المؤسسات', isGroup: false, tierSupport: ['enterprise'] },
  { erpGroupName: 'Eco Printers', parentGroup: 'Printers', slug: 'eco-printers', nameEn: 'Eco Printers', nameAr: 'طابعات اقتصادية (Eco)', isGroup: false, tierSupport: ['home', 'office'] },
  { erpGroupName: 'Label & Receipt Printers', parentGroup: 'Printers', slug: 'label-receipt-printers', nameEn: 'Label & Receipt', nameAr: 'طابعات الملصقات والإيصالات', isGroup: false, tierSupport: ['office', 'enterprise'] },

  // 6. Scanners
  { erpGroupName: 'Scanners', parentGroup: 'All Item Groups', slug: 'scanners', nameEn: 'Scanners', nameAr: 'الماسحات الضوئية', isGroup: true },
  { erpGroupName: 'Home & Flatbed Scanners', parentGroup: 'Scanners', slug: 'home-scanners', nameEn: 'Home & Flatbed', nameAr: 'ماسحات منزلية ومسطحة', isGroup: false, tierSupport: ['home', 'office'] },
  { erpGroupName: 'Office Document Scanners', parentGroup: 'Scanners', slug: 'office-scanners', nameEn: 'Office Document', nameAr: 'ماسحات مستندات مكتبية', isGroup: false, tierSupport: ['office'] },
  { erpGroupName: 'Enterprise High-Speed Scanners', parentGroup: 'Scanners', slug: 'enterprise-scanners', nameEn: 'Enterprise High-Speed', nameAr: 'ماسحات سريعة للمؤسسات', isGroup: false, tierSupport: ['enterprise'] },
  { erpGroupName: 'Portable Scanners', parentGroup: 'Scanners', slug: 'portable-scanners', nameEn: 'Portable', nameAr: 'ماسحات محمولة', isGroup: false, tierSupport: ['home', 'office'] },

  // 7. Inks & Cartridges
  { erpGroupName: 'Inks & Cartridges', parentGroup: 'All Item Groups', slug: 'inks-cartridges', nameEn: 'Inks & Cartridges', nameAr: 'الأحبار والخراطيش', isGroup: true },
  { erpGroupName: 'Ink Cartridges & Bottles', parentGroup: 'Inks & Cartridges', slug: 'ink-bottles-cartridges', nameEn: 'Ink Cartridges & Bottles', nameAr: 'أحبار وعبوات حبر', isGroup: false, tierSupport: ['home', 'office'] },
  { erpGroupName: 'Laser Toner Cartridges', parentGroup: 'Inks & Cartridges', slug: 'toner-cartridges', nameEn: 'Laser Toner Cartridges', nameAr: 'خراطيش حبر ليزر (تونر)', isGroup: false, tierSupport: ['home', 'office', 'enterprise'] },
  { erpGroupName: 'Copier Toners', parentGroup: 'Inks & Cartridges', slug: 'copier-toners', nameEn: 'Copier Toners', nameAr: 'أحبار آلات التصوير', isGroup: false, tierSupport: ['office', 'enterprise'] },
  { erpGroupName: 'Drum Units & Maintenance Kits', parentGroup: 'Inks & Cartridges', slug: 'drum-maintenance-kits', nameEn: 'Drum Units & Kits', nameAr: 'وحدات الدرام وأطقم الصيانة', isGroup: false, tierSupport: ['office', 'enterprise'] },

  // 8. Peripherals
  { erpGroupName: 'Peripherals', parentGroup: 'All Item Groups', slug: 'peripherals', nameEn: 'Peripherals', nameAr: 'الملحقات', isGroup: true },
  { erpGroupName: 'UPS Systems', parentGroup: 'Peripherals', slug: 'ups', nameEn: 'UPS Systems', nameAr: 'أجهزة UPS لحماية الكهرباء', isGroup: false, tierSupport: ['home', 'office', 'enterprise'] },
  { erpGroupName: 'Paper Shredders', parentGroup: 'Peripherals', slug: 'paper-shredders', nameEn: 'Paper Shredders', nameAr: 'آلات إتلاف الورق', isGroup: false, tierSupport: ['home', 'office', 'enterprise'] },
  { erpGroupName: 'Flash & Portable Storage', parentGroup: 'Peripherals', slug: 'portable-storage', nameEn: 'Flash & Portable Storage', nameAr: 'ذاكرات فلاش وأقراص محمولة', isGroup: false, tierSupport: ['home', 'office', 'enterprise'] },
  { erpGroupName: 'Keyboards & Mice', parentGroup: 'Peripherals', slug: 'keyboards-mice', nameEn: 'Keyboards & Mice', nameAr: 'لوحات المفاتيح والفأرات', isGroup: false, tierSupport: ['home', 'office'] },
  { erpGroupName: 'Microphones & Audio', parentGroup: 'Peripherals', slug: 'microphones-audio', nameEn: 'Microphones & Audio', nameAr: 'الميكروفونات والصوتيات', isGroup: false, tierSupport: ['home', 'office', 'enterprise'] },
  { erpGroupName: 'Networking & Docks', parentGroup: 'Peripherals', slug: 'networking-docks', nameEn: 'Networking & Docks', nameAr: 'الشبكات وقواعد التوصيل', isGroup: false, tierSupport: ['home', 'office', 'enterprise'] },

  // 9. Build a PC (Top-level Quick Item Groups tab placed after Peripherals)
  { erpGroupName: 'Build a PC', parentGroup: 'All Item Groups', slug: 'build-a-pc', nameEn: 'Build a PC', nameAr: 'تجميع حاسوب', isGroup: true },
  { erpGroupName: 'Processors', parentGroup: 'Build a PC', slug: 'cpu', nameEn: 'CPU', nameAr: 'المعالجات', isGroup: false },
  { erpGroupName: 'Graphics Cards', parentGroup: 'Build a PC', slug: 'gpu', nameEn: 'GPU', nameAr: 'بطاقات الرسوميات', isGroup: false },
  { erpGroupName: 'Motherboards', parentGroup: 'Build a PC', slug: 'motherboard', nameEn: 'Motherboard', nameAr: 'اللوحات الأم', isGroup: false },
  { erpGroupName: 'Memory (RAM)', parentGroup: 'Build a PC', slug: 'ram', nameEn: 'RAM', nameAr: 'الذاكرة العشوائية', isGroup: false },
  { erpGroupName: 'NVMe & SSD Storage', parentGroup: 'Build a PC', slug: 'storage', nameEn: 'Storage', nameAr: 'وحدات التخزين', isGroup: false },
  { erpGroupName: 'Power Supplies', parentGroup: 'Build a PC', slug: 'psu', nameEn: 'PSU', nameAr: 'مزودات الطاقة', isGroup: false },
  { erpGroupName: 'PC Cases', parentGroup: 'Build a PC', slug: 'case', nameEn: 'Case', nameAr: 'صناديق الحاسوب', isGroup: false },
  { erpGroupName: 'Cooling', parentGroup: 'Build a PC', slug: 'cooling', nameEn: 'Cooling', nameAr: 'التبريد', isGroup: false },
];

// ---------------------------------------------------------------------------
// 3. ERPNext Brands / Company Names Registry Holder (OEM Priority First)
// ---------------------------------------------------------------------------
export const ERPNEXT_BRANDS: ErpBrandHolder[] = [
  // Tier 1: Primary OEM Brands (Systems, Printers, Imaging, Storage)
  { erpBrandName: 'HP', nameAr: 'إتش بي (HP)', tier: 'oem', priority: 1, segments: ['computing', 'monitors', 'printers_copiers', 'scanners', 'consumables', 'peripherals_audio'] },
  { erpBrandName: 'Dell', nameAr: 'ديل (Dell)', tier: 'oem', priority: 2, segments: ['computing', 'monitors', 'peripherals_audio'] },
  { erpBrandName: 'Lenovo', nameAr: 'لينوفو (Lenovo)', tier: 'oem', priority: 3, segments: ['computing', 'monitors', 'peripherals_audio'] },
  { erpBrandName: 'MSI', nameAr: 'إم إس آي (MSI)', tier: 'oem', priority: 4, segments: ['computing', 'monitors', 'components'] },
  { erpBrandName: 'Brother', nameAr: 'براذر (Brother)', tier: 'oem', priority: 5, segments: ['printers_copiers', 'scanners', 'consumables'] },
  { erpBrandName: 'Konica Minolta', nameAr: 'كونيكا مينولتا (Konica Minolta)', tier: 'oem', priority: 6, segments: ['printers_copiers', 'consumables'] },
  { erpBrandName: 'ADATA', nameAr: 'أداتا (ADATA)', tier: 'oem', priority: 7, segments: ['storage_media', 'components'] },
  { erpBrandName: 'SanDisk', nameAr: 'سانديسك (SanDisk)', tier: 'oem', priority: 8, segments: ['storage_media', 'components'] },
  { erpBrandName: 'Canon', nameAr: 'كانون (Canon)', tier: 'oem', priority: 9, segments: ['printers_copiers', 'scanners', 'consumables'] },
  { erpBrandName: 'Epson', nameAr: 'إبسون (Epson)', tier: 'oem', priority: 10, segments: ['printers_copiers', 'scanners', 'consumables'] },
  { erpBrandName: 'Samsung', nameAr: 'سامسونج (Samsung)', tier: 'oem', priority: 11, segments: ['monitors', 'storage_media', 'components'] },
  { erpBrandName: 'LG', nameAr: 'إل جي (LG)', tier: 'oem', priority: 12, segments: ['monitors'] },
  { erpBrandName: 'Acer', nameAr: 'أيسر (Acer)', tier: 'oem', priority: 13, segments: ['computing', 'monitors'] },
  { erpBrandName: 'Apple', nameAr: 'أبل (Apple)', tier: 'oem', priority: 14, segments: ['computing', 'monitors', 'peripherals_audio'] },
  { erpBrandName: 'APC', nameAr: 'APC (شنايدر إلكتريك)', tier: 'oem', priority: 15, segments: ['ups_power'] },

  // Tier 2: Enterprise Imaging, Storage, Power & Office OEMs
  { erpBrandName: 'Xerox', nameAr: 'زيروكس (Xerox)', tier: 'oem', priority: 16, segments: ['printers_copiers', 'scanners', 'consumables'] },
  { erpBrandName: 'Kyocera', nameAr: 'كيوسيرا (Kyocera)', tier: 'oem', priority: 17, segments: ['printers_copiers', 'consumables'] },
  { erpBrandName: 'Ricoh', nameAr: 'ريكو (Ricoh)', tier: 'oem', priority: 18, segments: ['printers_copiers', 'scanners', 'consumables'] },
  { erpBrandName: 'Lexmark', nameAr: 'لكسمارك (Lexmark)', tier: 'oem', priority: 19, segments: ['printers_copiers', 'consumables'] },
  { erpBrandName: 'Zebra', nameAr: 'زيبرا (Zebra)', tier: 'oem', priority: 20, segments: ['printers_copiers', 'consumables'] },
  { erpBrandName: 'Fujitsu', nameAr: 'فوجيتسو (Fujitsu)', tier: 'oem', priority: 21, segments: ['scanners'] },
  { erpBrandName: 'Intel', nameAr: 'إنتل (Intel)', tier: 'oem', priority: 22, segments: ['components'] },
  { erpBrandName: 'AMD', nameAr: 'AMD', tier: 'oem', priority: 23, segments: ['components'] },
  { erpBrandName: 'Kingston', nameAr: 'كينغستون (Kingston)', tier: 'oem', priority: 24, segments: ['storage_media', 'components'] },
  { erpBrandName: 'Western Digital', nameAr: 'ويسترن ديجيتال (WD)', tier: 'oem', priority: 25, segments: ['storage_media', 'components'] },
  { erpBrandName: 'Seagate', nameAr: 'سيجيت (Seagate)', tier: 'oem', priority: 26, segments: ['storage_media', 'components'] },
  { erpBrandName: 'BenQ', nameAr: 'بينكيو (BenQ)', tier: 'oem', priority: 27, segments: ['monitors'] },
  { erpBrandName: 'AOC', nameAr: 'AOC', tier: 'oem', priority: 28, segments: ['monitors'] },
  { erpBrandName: 'ViewSonic', nameAr: 'فيو سونيك (ViewSonic)', tier: 'oem', priority: 29, segments: ['monitors'] },
  { erpBrandName: 'Microsoft', nameAr: 'مايكروسوفت (Microsoft)', tier: 'oem', priority: 30, segments: ['computing', 'peripherals_audio'] },
  { erpBrandName: 'Fellowes', nameAr: 'فيلوز (Fellowes)', tier: 'oem', priority: 31, segments: ['shredders'] },
  { erpBrandName: 'Rexel', nameAr: 'ريكسل (Rexel)', tier: 'oem', priority: 32, segments: ['shredders'] },
  { erpBrandName: 'HSM', nameAr: 'HSM', tier: 'oem', priority: 33, segments: ['shredders'] },
  { erpBrandName: 'Dahle', nameAr: 'دال (Dahle)', tier: 'oem', priority: 34, segments: ['shredders'] },
  { erpBrandName: 'Aurora', nameAr: 'أورورا (Aurora)', tier: 'oem', priority: 35, segments: ['shredders'] },
  { erpBrandName: 'Eaton', nameAr: 'إيتون (Eaton)', tier: 'oem', priority: 36, segments: ['ups_power'] },
  { erpBrandName: 'CyberPower', nameAr: 'سايبر باور (CyberPower)', tier: 'oem', priority: 37, segments: ['ups_power'] },
  { erpBrandName: 'Vertiv', nameAr: 'فيرتيف (Vertiv)', tier: 'oem', priority: 38, segments: ['ups_power'] },
  { erpBrandName: 'Tripp Lite', nameAr: 'تريب لايت (Tripp Lite)', tier: 'oem', priority: 39, segments: ['ups_power'] },
  { erpBrandName: 'FSP', nameAr: 'FSP', tier: 'oem', priority: 40, segments: ['ups_power', 'components'] },
  { erpBrandName: 'Logitech', nameAr: 'لوجيتك (Logitech)', tier: 'oem', priority: 41, segments: ['peripherals_audio'] },
  { erpBrandName: 'TP-Link', nameAr: 'تي بي لينك (TP-Link)', tier: 'oem', priority: 42, segments: ['peripherals_audio'] },
  { erpBrandName: 'Ubiquiti', nameAr: 'يوبيكويتي (Ubiquiti)', tier: 'oem', priority: 43, segments: ['peripherals_audio'] },
  { erpBrandName: 'Cisco', nameAr: 'سيسكو (Cisco)', tier: 'oem', priority: 44, segments: ['peripherals_audio'] },
  { erpBrandName: 'Jabra', nameAr: 'جابرا (Jabra)', tier: 'oem', priority: 45, segments: ['peripherals_audio'] },
  { erpBrandName: 'Poly', nameAr: 'بولي (Poly)', tier: 'oem', priority: 46, segments: ['peripherals_audio'] },
  { erpBrandName: 'Anker', nameAr: 'أنكر (Anker)', tier: 'oem', priority: 47, segments: ['peripherals_audio'] },
  { erpBrandName: 'UGREEN', nameAr: 'يوجرين (UGREEN)', tier: 'oem', priority: 48, segments: ['peripherals_audio'] },

  // Tier 3: PC-DIY & Peripheral Specialty Brands (Ordered after OEM brands)
  { erpBrandName: 'ASUS', nameAr: 'أسوس (ASUS)', tier: 'peripheral', priority: 81, segments: ['components', 'computing', 'monitors'] },
  { erpBrandName: 'Corsair', nameAr: 'كورسير (Corsair)', tier: 'peripheral', priority: 82, segments: ['components', 'peripherals_audio'] },
  { erpBrandName: 'be quiet!', nameAr: 'be quiet!', tier: 'peripheral', priority: 83, segments: ['components'] },
  { erpBrandName: 'Fractal Design', nameAr: 'Fractal Design', tier: 'peripheral', priority: 84, segments: ['components'] },
  { erpBrandName: 'Noctua', nameAr: 'نوكتوا (Noctua)', tier: 'peripheral', priority: 85, segments: ['components'] },
  { erpBrandName: 'Razer', nameAr: 'ريزر (Razer)', tier: 'peripheral', priority: 86, segments: ['peripherals_audio'] },
  { erpBrandName: 'HyperX', nameAr: 'هايبر إكس (HyperX)', tier: 'peripheral', priority: 87, segments: ['peripherals_audio'] },
  { erpBrandName: 'Keychron', nameAr: 'كيكرون (Keychron)', tier: 'peripheral', priority: 88, segments: ['peripherals_audio'] },
  { erpBrandName: 'Shure', nameAr: 'شور (Shure)', tier: 'peripheral', priority: 89, segments: ['peripherals_audio'] },
  { erpBrandName: 'Rode', nameAr: 'رود (Rode)', tier: 'peripheral', priority: 90, segments: ['peripherals_audio'] },
  { erpBrandName: 'Audio-Technica', nameAr: 'أوديو تكنيكا', tier: 'peripheral', priority: 91, segments: ['peripherals_audio'] },
];

// ---------------------------------------------------------------------------
// 4. Hardened BFF Middleware API Route Holders (/api/store/*)
// ---------------------------------------------------------------------------
export const MIDDLEWARE_API_HOLDERS: MiddlewareEndpointHolder[] = [
  { method: 'GET', path: '/api/store/health', status: 'active', upstreamDocTypes: [], description: 'Middleware health, active mode, and catalog cache metrics.' },
  { method: 'GET', path: '/api/store/catalog', status: 'active', upstreamDocTypes: ['Item', 'Item Price', 'Pricing Rule', 'Pricing Rule Item Code', 'Pricing Rule Item Group', 'Pricing Rule Brand', 'Bin', 'Currency Exchange', 'Ratiq Item Technical Spec'], description: 'Sanitized, 60s TTL-cached hardware and office devices catalog (Tripoli Main Warehouse) with live ERPNext Pricing Rule discounts. Supports ?discounted=true.' },
  { method: 'GET', path: '/api/store/offers', status: 'active', upstreamDocTypes: ['Item', 'Item Price', 'Pricing Rule', 'Pricing Rule Item Code', 'Pricing Rule Item Group', 'Pricing Rule Brand', 'Bin'], description: 'Returns all active ERPNext discounted items (Pricing Rules and promotional price markdowns) for the Offers (عروض) tab.' },
  { method: 'GET', path: '/api/store/slideshow', status: 'active', upstreamDocTypes: ['Website Slideshow', 'Website Slideshow Item'], description: 'Fetches sanitized 21:9 hero news, ads, and sales announcements from ERPNext Website Slideshow.' },
  { method: 'GET', path: '/api/store/catalog/:sku', status: 'active', upstreamDocTypes: ['Item', 'Item Price', 'Pricing Rule', 'Bin'], description: 'Single product technical sheet and live Tripoli stock check.' },
  { method: 'GET', path: '/api/store/item-groups', status: 'active', upstreamDocTypes: ['Item Group'], description: 'Hierarchical 9-department / 46-subcategory ERPNext Item Groups (EN/AR).' },
  { method: 'GET', path: '/api/store/brands', status: 'active', upstreamDocTypes: ['Brand'], description: 'OEM-prioritized ERPNext Brand directory (HP, Dell, Lenovo, MSI, Brother, Konica Minolta, ADATA, SanDisk, etc.).' },
  { method: 'GET', path: '/api/store/compatibility/:sku', status: 'active', upstreamDocTypes: ['Item', 'Ratiq Compatibility Rule'], description: 'Resolves compatible consumables (inks/toners/drums), docks, UPS, and hardware components.' },
  { method: 'GET', path: '/api/store/shipping-zones', status: 'active', upstreamDocTypes: ['Ratiq Libya Shipping Zone'], description: 'Libyan delivery cities directory (delivery fees currently disabled on checkout).' },
  { method: 'GET', path: '/api/store/api-holders', status: 'active', upstreamDocTypes: [], description: 'Introspection endpoint returning registered middleware routes and ERPNext DocTypes.' },
  { method: 'GET', path: '/api/store/auth/google-config', status: 'active', upstreamDocTypes: [], description: 'Returns whether Google Sign-In is configured on the server and its public OAuth Web Client ID.' },
  { method: 'POST', path: '/api/store/auth/register', status: 'active', upstreamDocTypes: ['Customer'], description: 'Creates a new customer account (full name, email, phone, salted scrypt password) and optionally syncs ERPNext Customer.' },
  { method: 'POST', path: '/api/store/auth/login', status: 'active', upstreamDocTypes: [], description: 'Authenticates customer by email address or phone number + password and issues an in-memory Bearer token.' },
  { method: 'POST', path: '/api/store/auth/forgot-password', status: 'active', upstreamDocTypes: [], description: 'Generates a hashed 6-digit password reset verification code (15-min TTL).' },
  { method: 'POST', path: '/api/store/auth/reset-password', status: 'active', upstreamDocTypes: [], description: 'Verifies 6-digit reset code, updates password hash, and revokes existing sessions.' },
  { method: 'POST', path: '/api/store/auth/google', status: 'active', upstreamDocTypes: [], description: 'Verifies Google Identity Services ID token server-side and issues a storefront session.' },
  { method: 'GET', path: '/api/store/auth/me', status: 'active', upstreamDocTypes: [], description: 'Validates active Bearer session token and returns public user profile.' },
  { method: 'POST', path: '/api/store/auth/logout', status: 'active', upstreamDocTypes: [], description: 'Revokes the active Bearer session token on the server.' },
  { method: 'GET', path: '/api/store/orders', status: 'active', upstreamDocTypes: ['Sales Order', 'Delivery Note', 'Sales Invoice'], description: 'Customer order history and fulfillment status.' },
  { method: 'POST', path: '/api/store/orders', status: 'active', upstreamDocTypes: ['Sales Order', 'Customer', 'Address'], description: 'Server-validated checkout order creation into ERPNext Sales Order (shipping = 0).' },
  { method: 'GET', path: '/api/store/media', status: 'active', upstreamDocTypes: ['Item', 'Website Slideshow Item'], description: 'Allowlisted server-side image proxy (?path=/files/...) for ERPNext product photos and slideshow banners.' },
  { method: 'GET', path: '/api/store/customer', status: 'holder', upstreamDocTypes: ['Customer', 'Contact', 'Address'], description: 'Customer profile and saved Libyan addresses.' },
  { method: 'PUT', path: '/api/store/customer', status: 'holder', upstreamDocTypes: ['Customer', 'Contact'], description: 'Update customer contact details and default preferences.' },
  { method: 'GET', path: '/api/store/wishlist', status: 'holder', upstreamDocTypes: ['Ratiq Saved Wishlist'], description: 'Fetch customer saved products.' },
  { method: 'POST', path: '/api/store/cache/invalidate', status: 'holder', upstreamDocTypes: ['Item', 'Item Price', 'Bin'], description: 'HMAC-verified ERPNext webhook to purge middleware TTL cache immediately on stock/price updates.' },
  { method: 'POST', path: '/api/store/payments/initiate', status: 'deferred_phase_2', upstreamDocTypes: ['Ratiq Payment Gateway Log'], description: 'Deferred Sadad / Tadawul / MobiCash payment initiation.' },
  { method: 'POST', path: '/api/store/payments/verify', status: 'deferred_phase_2', upstreamDocTypes: ['Payment Entry', 'Ratiq Payment Gateway Log'], description: 'Deferred local gateway OTP/webhook verification and Payment Entry creation.' },
];
