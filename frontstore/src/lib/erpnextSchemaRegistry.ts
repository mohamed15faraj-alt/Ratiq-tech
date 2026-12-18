/**
 * Ratiq (رتق) — ERPNext v15 API Holder & Master Schema Registry
 * ---------------------------------------------------------------------------
 * Central typed registry of:
 *   1. All ERPNext standard & custom DocTypes (highlighting manual setup items)
 *   2. All Custom Fields required on Item, Item Group, Brand, and Sales Order
 *   3. Complete Item Groups hierarchy (Computers → Laptops / Desktops /
 *      All-in-One, Storage, Networking, Monitors, Printers, Scanners,
 *      Inks & Cartridges, Peripherals, Cables & Accessories,
 *      Software & Services, and Build a PC)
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
    purpose: 'Master hardware, printer, consumable, network, cable, software, UPS, and office device catalog.',
    fieldsToCreate: [
      { fieldname: 'custom_model', label: 'Model', fieldtype: 'Data' },
      { fieldname: 'custom_part_number', label: 'Part Number (MPN)', fieldtype: 'Data' },
      { fieldname: 'custom_condition', label: 'Condition', fieldtype: 'Autocomplete' },
      { fieldname: 'custom_featured', label: 'Featured on Storefront', fieldtype: 'Check' },
      { fieldname: 'custom_cpu_brand', label: 'CPU Brand', fieldtype: 'Autocomplete' },
      { fieldname: 'custom_cpu_family', label: 'CPU Family', fieldtype: 'Autocomplete' },
      { fieldname: 'custom_cpu_model', label: 'CPU Model', fieldtype: 'Data' },
      { fieldname: 'custom_gpu_integrated_brand', label: 'Integrated GPU Brand', fieldtype: 'Autocomplete' },
      { fieldname: 'custom_gpu_dedicated_brand', label: 'Dedicated GPU Brand', fieldtype: 'Autocomplete' },
      { fieldname: 'custom_gpu_dedicated_model', label: 'Dedicated GPU Model', fieldtype: 'Data' },
      { fieldname: 'custom_ram_gb', label: 'RAM (GB)', fieldtype: 'Autocomplete' },
      { fieldname: 'custom_ram_type', label: 'RAM Type', fieldtype: 'Autocomplete' },
      { fieldname: 'custom_storage_gb', label: 'Storage (GB)', fieldtype: 'Autocomplete' },
      { fieldname: 'custom_storage_type', label: 'Storage Type', fieldtype: 'Autocomplete' },
      { fieldname: 'custom_os', label: 'Operating System', fieldtype: 'Autocomplete' },
      { fieldname: 'custom_use_gaming', label: 'Gaming', fieldtype: 'Check' },
      { fieldname: 'custom_use_home', label: 'Home', fieldtype: 'Check' },
      { fieldname: 'custom_use_office', label: 'Office', fieldtype: 'Check' },
      { fieldname: 'custom_use_business', label: 'Business Use', fieldtype: 'Check' },
      { fieldname: 'custom_use_convertible', label: 'Convertible', fieldtype: 'Check' },
      { fieldname: 'custom_use_workstation', label: 'Workstation', fieldtype: 'Check' },
      { fieldname: 'custom_screen_size_in', label: 'Screen Size (in)', fieldtype: 'Autocomplete' },
      { fieldname: 'custom_resolution', label: 'Resolution', fieldtype: 'Autocomplete' },
      { fieldname: 'custom_refresh_rate_hz', label: 'Refresh Rate (Hz)', fieldtype: 'Autocomplete' },
      { fieldname: 'custom_touchscreen', label: 'Touchscreen', fieldtype: 'Check' },
      { fieldname: 'custom_detached', label: 'Detached', fieldtype: 'Check' },
      { fieldname: 'custom_storage_sata_ssd', label: 'SATA SSD', fieldtype: 'Check' },
      { fieldname: 'custom_storage_nvme_ssd', label: 'NVMe SSD', fieldtype: 'Check' },
      { fieldname: 'custom_storage_m2_ssd', label: 'M.2 SSD', fieldtype: 'Check' },
      { fieldname: 'custom_storage_hdd', label: 'HDD', fieldtype: 'Check' },
      { fieldname: 'custom_network_device_type', label: 'Device Type', fieldtype: 'Autocomplete' },
      { fieldname: 'custom_cable_type', label: 'Cable / Adapter Type', fieldtype: 'Autocomplete' },
      { fieldname: 'custom_software_type', label: 'Software Type', fieldtype: 'Autocomplete' },
    ],
  },
  ItemGroup: {
    docType: 'Item Group',
    endpoint: '/api/resource/Item%20Group',
    kind: 'standard',
    requiresManualCreationInErpNext: false,
    requiresCustomFields: true,
    status: 'active',
    purpose: 'Hierarchical categories for the 11 top-level storefront groups (Computers, Storage Devices, Networking, Monitors, Printers, Scanners, Inks & Cartridges, Peripherals, Cables & Accessories, Software & Services, Build a PC).',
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

  // --- CUSTOM DOCTYPES SHIPPED WITH THE RATIQ APP ---
  ItemSubGroup: {
    docType: 'Item Sub Group',
    endpoint: '/api/resource/Item%20Sub%20Group',
    kind: 'custom_child_table',
    requiresManualCreationInErpNext: false,
    requiresCustomFields: false,
    status: 'planned',
    purpose: 'Legacy child table behind hidden Item.custom_sub_item_groups; new items store leaf Item Groups directly on Item.item_group.',
    fieldsToCreate: [
      { fieldname: 'item_group', label: 'Item Group', fieldtype: 'Link', options: 'Item Group', required: true },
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
  { erpGroupName: 'Build a PC', parentGroup: 'All Item Groups', slug: 'build-a-pc', nameEn: 'Build a PC', nameAr: 'تجميع حاسوب', isGroup: true },
  { erpGroupName: 'Cables & Accessories', parentGroup: 'All Item Groups', slug: 'cables-accessories', nameEn: 'Cables & Accessories', nameAr: 'الكابلات والملحقات', isGroup: false },
  { erpGroupName: 'Computers', parentGroup: 'All Item Groups', slug: 'computers', nameEn: 'Computers', nameAr: 'الحواسيب', isGroup: true },
  { erpGroupName: 'Inks & Cartridges', parentGroup: 'All Item Groups', slug: 'inks-cartridges', nameEn: 'Inks & Cartridges', nameAr: 'الأحبار والخراطيش', isGroup: true },
  { erpGroupName: 'Monitors', parentGroup: 'All Item Groups', slug: 'monitors', nameEn: 'Monitors', nameAr: 'الشاشات', isGroup: true },
  { erpGroupName: 'Networking', parentGroup: 'All Item Groups', slug: 'networking', nameEn: 'Networking', nameAr: 'الشبكات', isGroup: true },
  { erpGroupName: 'Peripherals', parentGroup: 'All Item Groups', slug: 'peripherals', nameEn: 'Peripherals', nameAr: 'الملحقات', isGroup: true },
  { erpGroupName: 'Printers', parentGroup: 'All Item Groups', slug: 'printers', nameEn: 'Printers', nameAr: 'الطابعات', isGroup: true },
  { erpGroupName: 'Scanners', parentGroup: 'All Item Groups', slug: 'scanners', nameEn: 'Scanners', nameAr: 'الماسحات الضوئية', isGroup: false },
  { erpGroupName: 'Software & Services', parentGroup: 'All Item Groups', slug: 'software-services', nameEn: 'Software & Services', nameAr: 'البرمجيات والخدمات', isGroup: true },
  { erpGroupName: 'Storage Devices', parentGroup: 'All Item Groups', slug: 'storage-devices', nameEn: 'Storage Devices', nameAr: 'Storage Devices', isGroup: false },
  { erpGroupName: 'Cooling', parentGroup: 'Build a PC', slug: 'cooling', nameEn: 'Cooling', nameAr: 'التبريد', isGroup: false },
  { erpGroupName: 'Fans', parentGroup: 'Build a PC', slug: 'fans', nameEn: 'Fans', nameAr: 'المراوح', isGroup: false },
  { erpGroupName: 'GPU/Graphics Cards', parentGroup: 'Build a PC', slug: 'gpu-graphics-cards', nameEn: 'GPU/Graphics Cards', nameAr: 'GPU/Graphics Cards', isGroup: false },
  { erpGroupName: 'Storage Device', parentGroup: 'Build a PC', slug: 'storage-device', nameEn: 'Storage Device', nameAr: 'Storage Device', isGroup: false },
  { erpGroupName: 'Memory (RAM)', parentGroup: 'Build a PC', slug: 'ram', nameEn: 'Memory (RAM)', nameAr: 'الذاكرة العشوائية', isGroup: false },
  { erpGroupName: 'Motherboards', parentGroup: 'Build a PC', slug: 'motherboard', nameEn: 'Motherboards', nameAr: 'اللوحات الأم', isGroup: false },
  { erpGroupName: 'PC Cases', parentGroup: 'Build a PC', slug: 'case', nameEn: 'PC Cases', nameAr: 'صناديق الحاسوب', isGroup: false },
  { erpGroupName: 'Power Supplies', parentGroup: 'Build a PC', slug: 'psu', nameEn: 'Power Supplies', nameAr: 'مزودات الطاقة', isGroup: false },
  { erpGroupName: 'CPU/Processors', parentGroup: 'Build a PC', slug: 'cpu-processors', nameEn: 'CPU/Processors', nameAr: 'CPU/Processors', isGroup: false },
  { erpGroupName: 'All-in-One', parentGroup: 'Computers', slug: 'all-in-one', nameEn: 'All-in-One', nameAr: 'الكل في واحد', isGroup: false },
  { erpGroupName: 'Desktops', parentGroup: 'Computers', slug: 'desktops', nameEn: 'Desktops', nameAr: 'أجهزة مكتبية', isGroup: false },
  { erpGroupName: 'Laptops', parentGroup: 'Computers', slug: 'laptops', nameEn: 'Laptops', nameAr: 'أجهزة لابتوب', isGroup: false },
  { erpGroupName: 'Ink Cartridges', parentGroup: 'Inks & Cartridges', slug: 'ink-cartridges', nameEn: 'Ink Cartridges', nameAr: 'خراطيش الحبر', isGroup: false },
  { erpGroupName: 'Ink Refill Kits', parentGroup: 'Inks & Cartridges', slug: 'ink-refill-kits', nameEn: 'Ink Refill Kits', nameAr: 'أطقم إعادة تعبئة الحبر', isGroup: false },
  { erpGroupName: 'Toner Cartridges', parentGroup: 'Inks & Cartridges', slug: 'toner-cartridges', nameEn: 'Toner Cartridges', nameAr: 'خراطيش التونر', isGroup: false },
  { erpGroupName: 'Home/Office Monitor', parentGroup: 'Monitors', slug: 'home-office-monitor', nameEn: 'Home/Office Monitor', nameAr: 'Home/Office Monitor', isGroup: false },
  { erpGroupName: 'Gaming Monitor', parentGroup: 'Monitors', slug: 'gaming-monitor', nameEn: 'Gaming Monitor', nameAr: 'Gaming Monitor', isGroup: false },
  { erpGroupName: 'Professional Monitor', parentGroup: 'Monitors', slug: 'professional-monitor', nameEn: 'Professional Monitor', nameAr: 'Professional Monitor', isGroup: false },
  { erpGroupName: 'Portable Monitor', parentGroup: 'Monitors', slug: 'portable-monitor', nameEn: 'Portable Monitor', nameAr: 'Portable Monitor', isGroup: false },
  { erpGroupName: 'Modems', parentGroup: 'Networking', slug: 'modems', nameEn: 'Modems', nameAr: 'المودمات', isGroup: false },
  { erpGroupName: 'Network Adapters', parentGroup: 'Networking', slug: 'network-adapters', nameEn: 'Network Adapters', nameAr: 'محولات الشبكة', isGroup: false },
  { erpGroupName: 'Routers', parentGroup: 'Networking', slug: 'routers', nameEn: 'Routers', nameAr: 'الراوترات', isGroup: false },
  { erpGroupName: 'Switches', parentGroup: 'Networking', slug: 'switches', nameEn: 'Switches', nameAr: 'مبدلات الشبكة (Switches)', isGroup: false },
  { erpGroupName: 'Network Accessory', parentGroup: 'Networking', slug: 'network-accessory', nameEn: 'Network Accessory', nameAr: 'ملحقات الشبكة', isGroup: false },
  { erpGroupName: 'Headphones', parentGroup: 'Peripherals', slug: 'headphones', nameEn: 'Headphones', nameAr: 'سماعات الرأس', isGroup: false },
  { erpGroupName: 'Keyboard', parentGroup: 'Peripherals', slug: 'keyboards', nameEn: 'Keyboard', nameAr: 'لوحات المفاتيح', isGroup: false },
  { erpGroupName: 'Microphones', parentGroup: 'Peripherals', slug: 'microphones', nameEn: 'Microphones', nameAr: 'الميكروفونات', isGroup: false },
  { erpGroupName: 'Mouse', parentGroup: 'Peripherals', slug: 'mice', nameEn: 'Mouse', nameAr: 'الفأرات', isGroup: false },
  { erpGroupName: 'Paper Shredders', parentGroup: 'Peripherals', slug: 'paper-shredders', nameEn: 'Paper Shredders', nameAr: 'آلات إتلاف الورق', isGroup: false },
  { erpGroupName: 'UPS Systems', parentGroup: 'Peripherals', slug: 'ups', nameEn: 'UPS Systems', nameAr: 'أجهزة UPS لحماية الكهرباء', isGroup: false },
  { erpGroupName: 'Webcams', parentGroup: 'Peripherals', slug: 'webcams', nameEn: 'Webcams', nameAr: 'كاميرات الويب', isGroup: false },
  { erpGroupName: 'All-in-One Printers', parentGroup: 'Printers', slug: 'all-in-one-printers', nameEn: 'All-in-One Printers', nameAr: 'طابعات متعددة الوظائف', isGroup: false },
  { erpGroupName: 'Inkjet Printers', parentGroup: 'Printers', slug: 'inkjet-printers', nameEn: 'Inkjet Printers', nameAr: 'طابعات حبر', isGroup: false },
  { erpGroupName: 'Laser Printers', parentGroup: 'Printers', slug: 'laser-printers', nameEn: 'Laser Printers', nameAr: 'طابعات ليزر', isGroup: false },
  { erpGroupName: 'Thermal Printers', parentGroup: 'Printers', slug: 'thermal-printers', nameEn: 'Thermal Printers', nameAr: 'طابعات حرارية', isGroup: false },
  { erpGroupName: 'Antivirus Software', parentGroup: 'Software & Services', slug: 'antivirus-software', nameEn: 'Antivirus Software', nameAr: 'برامج مكافحة الفيروسات', isGroup: false },
  { erpGroupName: 'Operating Systems', parentGroup: 'Software & Services', slug: 'operating-systems', nameEn: 'Operating Systems', nameAr: 'أنظمة التشغيل', isGroup: false },
  { erpGroupName: 'Productivity Software', parentGroup: 'Software & Services', slug: 'productivity-software', nameEn: 'Productivity Software', nameAr: 'برامج الإنتاجية', isGroup: false },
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
  { method: 'GET', path: '/api/store/catalog', status: 'active', upstreamDocTypes: ['Item', 'Item Price', 'Pricing Rule', 'Pricing Rule Item Code', 'Pricing Rule Item Group', 'Pricing Rule Brand', 'Bin', 'Currency Exchange'], description: 'Sanitized, 60s TTL-cached hardware and office devices catalog (Tripoli Main Warehouse) with live ERPNext Pricing Rule discounts. Supports ?discounted=true.' },
  { method: 'GET', path: '/api/store/offers', status: 'active', upstreamDocTypes: ['Item', 'Item Price', 'Pricing Rule', 'Pricing Rule Item Code', 'Pricing Rule Item Group', 'Pricing Rule Brand', 'Bin'], description: 'Returns all active ERPNext discounted items (Pricing Rules and promotional price markdowns) for the Offers (عروض) tab.' },
  { method: 'GET', path: '/api/store/slideshow', status: 'active', upstreamDocTypes: ['Website Slideshow', 'Website Slideshow Item'], description: 'Fetches sanitized 21:9 hero news, ads, and sales announcements from ERPNext Website Slideshow.' },
  { method: 'GET', path: '/api/store/catalog/:sku', status: 'active', upstreamDocTypes: ['Item', 'Item Price', 'Pricing Rule', 'Bin'], description: 'Single product technical sheet and live Tripoli stock check.' },
  { method: 'GET', path: '/api/store/item-groups', status: 'active', upstreamDocTypes: ['Item Group'], description: 'Hierarchical 49-group (11 top-level / 38-leaf) ERPNext Item Groups (EN/AR).' },
  { method: 'GET', path: '/api/store/brands', status: 'active', upstreamDocTypes: ['Brand'], description: 'OEM-prioritized ERPNext Brand directory (HP, Dell, Lenovo, MSI, Brother, Konica Minolta, ADATA, SanDisk, etc.).' },
  { method: 'GET', path: '/api/store/compatibility/:sku', status: 'active', upstreamDocTypes: ['Item', 'Ratiq Compatibility Rule'], description: 'Resolves compatible consumables (inks/toners/drums), docks, UPS, and hardware components.' },
  { method: 'GET', path: '/api/store/shipping-zones', status: 'active', upstreamDocTypes: ['Ratiq Libya Shipping Zone'], description: 'Libyan delivery cities directory (delivery fees currently disabled on checkout).' },
  { method: 'GET', path: '/api/store/api-holders', status: 'active', upstreamDocTypes: [], description: 'Introspection endpoint returning registered middleware routes and ERPNext DocTypes.' },
  { method: 'GET', path: '/api/store/auth/google-config', status: 'active', upstreamDocTypes: [], description: 'Returns whether Google Sign-In is configured on the server and its public OAuth Web Client ID.' },
  { method: 'POST', path: '/api/store/auth/register', status: 'active', upstreamDocTypes: ['Customer'], description: 'Creates a new customer account (full name, email, phone, salted scrypt password) and optionally syncs ERPNext Customer.' },
  { method: 'POST', path: '/api/store/auth/login', status: 'active', upstreamDocTypes: [], description: 'Authenticates customer by email address or phone number + password and sets an HttpOnly ratiq_session cookie.' },
  { method: 'POST', path: '/api/store/auth/forgot-password', status: 'active', upstreamDocTypes: [], description: 'Generates a hashed 6-digit password reset verification code (15-min TTL).' },
  { method: 'POST', path: '/api/store/auth/reset-password', status: 'active', upstreamDocTypes: [], description: 'Verifies 6-digit reset code, updates password hash, and revokes existing sessions.' },
  { method: 'POST', path: '/api/store/auth/google', status: 'active', upstreamDocTypes: [], description: 'Verifies Google Identity Services ID token server-side and issues a storefront session.' },
  { method: 'GET', path: '/api/store/auth/me', status: 'active', upstreamDocTypes: [], description: 'Validates the HttpOnly ratiq_session cookie and returns the public user profile.' },
  { method: 'POST', path: '/api/store/auth/logout', status: 'active', upstreamDocTypes: [], description: 'Revokes the server-side session and clears the HttpOnly ratiq_session cookie.' },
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
