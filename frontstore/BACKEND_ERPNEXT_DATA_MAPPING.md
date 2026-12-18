# Ratiq (رتق) — Backend Developer ERPNext v15 Data Mapping & Fetch Specification

> **Superseded in part (2026-12):** Specs are now flat `custom_*` Item fields (`item_catalog.py`), not the `Ratiq Item Technical Spec` child table, and the taxonomy is generated from `catalogue_taxonomy.json` (11 departments / 41 subcategories). See `MIDDLEWARE_FRONTSTORE_UPDATE.md` for the current mapping.

This guide is the **single source of truth** for the backend developer wiring the Ratiq storefront to **ERPNext v15**. It maps **every fetchable field, interactive button, status/category tag, and localized label displayed on the website**—products, SKUs, bilingual names, brands, categories/subcategories, `Website Slideshow` news/ads/sales announcements, dual LYD/USD pricing, `Pricing Rule` offers, CPU/RAM/storage/display/printer specs, proxied images, variants, live Tripoli stock, scoped hardware/consumable compatibility, orders, authentication, and customer records—to the exact ERPNext v15 DocTypes, fields, REST queries, and middleware JSON DTOs expected by the frontend.

> **Security & Architecture Rule (Zero-Trust BFF Middleware)**  
> The React frontend **never** calls ERPNext directly and never receives ERPNext URLs or API tokens. All browser traffic hits the Express BFF middleware at `/api/store/*` (`middleware/src/server.ts`), which authenticates to ERPNext server-side using `Authorization: token <ERPNEXT_API_KEY>:<ERPNEXT_API_SECRET>`, enforces strict DTO whitelisting, streams `/files/*` images through an allowlisted proxy, rate limits requests (`120/min` global, `25/15m` auth), and caches catalog & slideshow reads for 60 seconds.

---

## 1. Environment Variables & Active Storefront Rules

Defined in `.env.example` (strictly server-side—never prefix private secrets with `VITE_`):

| Env Variable | Example / Default | Purpose |
| :--- | :--- | :--- |
| `ERPNEXT_URL` | `https://erp.ratiq.ly` | Private ERPNext v15 base URL (no trailing slash) |
| `ERPNEXT_API_KEY` | `<key>` | Least-privilege API User key (`Ratiq Storefront Middleware` role) |
| `ERPNEXT_API_SECRET` | `<secret>` | Least-privilege API User secret |
| `ERPNEXT_PRICE_LIST_USD` | `Standard Selling USD` | ERPNext selling Price List for USD |
| `ERPNEXT_PRICE_LIST_LYD` | `Standard Selling LYD` | ERPNext selling Price List for LYD |
| `ERPNEXT_DEFAULT_WAREHOUSE` | `Main Warehouse - RTQ` | **Tripoli Main Warehouse only** (Benghazi hub has been removed) |
| `ERPNEXT_FALLBACK_LYD_RATE` | `4.85` | Fallback USD → LYD rate if an item has no explicit LYD `Item Price` row |
| `ERPNEXT_WEBSITE_SLIDESHOW` | `Storefront Slideshow` | Optional exact ERPNext `Website Slideshow` record name for the `21:9` homepage banner (defaults to first `Website Slideshow` record if blank) |
| `GOOGLE_CLIENT_ID` | `<oauth-web-client-id>` | Server-side Google OAuth 2.0 Web Client ID for `/api/store/auth/google` |
| `VITE_GOOGLE_CLIENT_ID` | `<oauth-web-client-id>` | Optional public client hint (frontend also reads `clientId` dynamically from `GET /api/store/auth/google-config`) |

### Active Storefront Business & UI Rules
1. **Zero-Trust Middleware Boundary:** Storefront (`React`) communicates exclusively with `/api/store/*` in `middleware/src/server.ts`. ERPNext v15 sits behind a private network/VPN and is never directly reachable from customer browsers.
2. **Single Warehouse:** Inventory is fulfilled exclusively from **Tripoli** (`Main Warehouse - RTQ`). `middleware/src/server.ts` filters `Bin` queries to `warehouse = ERPNEXT_DEFAULT_WAREHOUSE` and computes `Math.max(0, actual_qty - reserved_qty)`.
3. **No Delivery / Shipping Fees:** Delivery price tables and checkout shipping fees are disabled on checkout. Always return `shippingUsd: 0`, `shippingLyd: 0`, `totalUsd: subtotalUsd`, and `totalLyd: subtotalLyd` on orders.
4. **No Dispatch Hub or Warranty UI:** Dispatch Hub cards, Warranty cards, and the Warranty & Delivery tab are removed from the Product Detail Page (`warehouseLabelEn/Ar` and `warrantyEn/Ar` remain empty strings in `CatalogItem` for TypeScript compatibility).
5. **Guest-First Auth Flow:** Visitors browse as guests by default; Sign In / Sign Up (`/api/store/auth/*`) opens on demand or right before Checkout, the Account button remains hidden until signed in, and clicking the Ratiq logo on `AuthPage` returns to `home`.
6. **Live Offers (`عروض` / `Offers`) Tab:** `GET /api/store/offers` (and `GET /api/store/catalog?discounted=true`) fetches every active discounted item from ERPNext by evaluating active `Pricing Rule` records (`Discount Percentage`, `Discount Amount`, `Rate`) across `Pricing Rule Item Code`, `Pricing Rule Item Group`, and `Pricing Rule Brand`, plus direct markdowns where selling `Item Price < Item.standard_rate` and optional `Item.custom_on_sale`.
7. **Live `21:9` Website Slideshow Banner:** `GET /api/store/slideshow` fetches news, ads, and sales announcements from ERPNext `Website Slideshow` + `Website Slideshow Item`, infers `tag` (`news` | `ad` | `sale`), proxies `/files/*` images via `GET /api/store/media?path=...`, and handles smart click navigation (`url`).
8. **Navigation, Scoped Compatibility & Brand Filters:**
   - Header Search Item Group dropdown lists `All Item Groups` + 9 main parent groups with small arrows revealing leaf subcategories on mouse hover (`md+`) or tap (touch screens).
   - Quick Item Groups tablist displays exact order: `All Products` → `Laptops` → `Desktops` → `All-in-One` → `Monitors` → `Printers` → `Scanners` → `Inks & Cartridges` → `Peripherals` → `Build a PC`.
   - `Compatibility Filter > Compatible with component` is visible **only** in `Build a PC` and `Inks & Cartridges`, with selectable candidates strictly scoped to `selectedItemGroup`. Hardware facets (`Socket`, `RAM`, `Form Factor`, `Min PSU`) appear only in `Build a PC`.
   - Brand filters across the catalog sidebar, `Categorize by Brand` strip, `AllCategoriesDrawer`, and `SearchOverlay` merge live `catalog` brands with `GET /api/store/brands` (`ERPNEXT_BRANDS`) so brand lists are always populated even before items sync.
9. **Theme & Label Parity:** In light mode, the top currency notice strip and Header Cart button use dark-strip parity (`#181224`); Footer renders horizontal `BrandMark`; Account saved-address label reads `اسم العنوان` (`Address Label`).

---

## 2. Product (`CatalogItem`) & `Website Slideshow` Field-by-Field Mapping

### A. Product Catalog (`GET /api/store/catalog`, `/api/store/offers`, `/api/store/catalog/:sku`)
**Frontend Type:** `CatalogItem` in `/src/types/store.ts`

| Frontend JSON Field | Type | Req? | ERPNext DocType & Field | Transformation / Fallback Rule | Example Value |
| :--- | :--- | :---: | :--- | :--- | :--- |
| `itemCode` | `string` | **Yes** | `Item.item_code` | Primary SKU identifier (`^[A-Za-z0-9_-]{2,40}$`). Used in URLs, cart, orders, wishlist. | `"RTQ-LPT-HP-PB450"` |
| `nameEn` | `string` | **Yes** | `Item.item_name` | Full English product title (max 140 chars). | `"HP ProBook 450 G10 15.6\" Intel Core i7-1355U Business Laptop"` |
| `nameAr` | `string` | **Yes** | `Item.custom_name_ar` *(Custom)* | Full Arabic product title for RTL UI & Arabic search. Fallback to `item_name`. | `"لابتوب الأعمال HP ProBook 450 G10 مقاس 15.6 بوصة معالج Core i7"` |
| `brand` | `string` | **Yes** | `Item.brand` (Link → `Brand`) | Official manufacturer name (must match `Brand.name` for OEM priority sorting). Fallback `"Ratiq"`. | `"HP"` |
| `itemGroup` | `string` | No | `Item.item_group` (Link → `Item Group`) | Exact leaf subcategory name from Section 6 (e.g., `"Office Laptops"`, `"Enterprise Printers"`). | `"Office Laptops"` |
| `category` | `CategoryId` | **Yes** | Derived from `Item.item_group` | Mapped to 16 storefront slugs: `laptop`, `desktop`, `aio`, `monitor`, `printer`, `scanner`, `consumable`, `peripheral`, `cpu`, `gpu`, `motherboard`, `ram`, `storage`, `psu`, `case`, `cooling`. | `"laptop"` |
| `shortDescEn` | `string` | **Yes** | `Item.description` (sanitized) | Plain-text English summary (max 260 chars) rendered on Product Detail Page. | `"Anodized aluminum enterprise chassis with 16GB DDR4, 512GB NVMe SSD..."` |
| `shortDescAr` | `string` | **Yes** | `Item.custom_short_desc_ar` *(Custom)* | Plain-text Arabic summary rendered on PDP in AR mode. Fallback to `description`. | `"هيكل ألمنيوم احترافي للأعمال بذاكرة 16 جيجابايت وقرص 512 جيجابايت NVMe..."` |
| `priceUsd` | `number` | **Yes** | `Item Price.price_list_rate` | Where `price_list = "Standard Selling USD"` (or `currency = "USD"` and `selling = 1`), minus active `Pricing Rule` discount. Fallback: `round(priceLyd / lydRate, 2)` or `Item.standard_rate`. | `865` |
| `priceLyd` | `number` | **Yes** | `Item Price.price_list_rate` | Where `price_list = "Standard Selling LYD"` (or `currency = "LYD"` and `selling = 1`), minus active `Pricing Rule` discount. Fallback: `round(priceUsd * lydRate)`. | `4195` |
| `onSale` | `boolean` | No | Active `Pricing Rule` (`Discount Percentage` / `Discount Amount` / `Rate`), `Item Price < standard_rate`, or optional `Item.custom_on_sale` | Set `true` to include item in `GET /api/store/offers` (**عروض / Offers** tab) and render `· Sale / · عرض` tag + strikethrough price. | `true` |
| `originalPriceUsd` | `number` | No | Base USD `Item Price` (or `Item.standard_rate`) before discount | Pre-discount USD price (sent when `onSale: true` and `> priceUsd`). | `940` |
| `originalPriceLyd` | `number` | No | Base LYD `Item Price` (or converted `standard_rate`) before discount | Pre-discount LYD price (sent when `onSale: true` and `> priceLyd`). | `4560` |
| `stockQty` | `number` | **Yes** | `Bin.actual_qty - Bin.reserved_qty` | Available stock in `Main Warehouse - RTQ` (clamped to `>= 0`). Drives `In Stock` / `Low Stock (qty)` (`<= 6`) / `Out of Stock` (`<= 0`). | `14` |
| `image` | `string` | **Yes** | `Item.image` | `middleware/src/server.ts` automatically rewrites `/files/...` paths to `/api/store/media?path=/files/...` so ERPNext's private domain never leaks to the browser. Fallback: placeholder graphic. | `"/api/store/media?path=%2Ffiles%2Fhp-pb450.webp"` |
| `featured` | `boolean` | **Yes** | `Item.custom_featured` *(Custom Check)* | Controls products featured in the Home Page Featured grid (max 6). | `true` |
| `releaseYear` | `number` | **Yes** | `Item.custom_release_year` *(Custom Int)* | Used for **"Newest Release"** catalog sorting. Fallback: current year. | `2025` |
| `specs` | `ItemSpec[]` | **Yes** | `Item.custom_technical_specs` *(Child Table)* | Structured bilingual technical specs (CPU, RAM, Storage, GPU, Display, Print Speed, etc.). See **Section 3**. | `[ { labelEn: "Processor", ... } ]` |
| `compatibility` | `CompatibilityProfile` | **Yes** | `Item.custom_compat_profile_json` *(Custom Code/JSON)* | Structured hardware compatibility attributes (`socket`, `ramType`, `formFactor`, `psuWatts`, etc.). See **Section 5**. | `{ socket: "AM5", ramType: "DDR5" }` |
| `variants` | `ItemVariant[]` | No | Child `Item` rows where `variant_of = template.item_code` | Selectable RAM/Storage/Edition configurations on Product Detail Page. See **Section 4**. | `[ { id: "32gb", ... } ]` |
| `warehouseLabelEn/Ar` | `string` | Legacy | Not required (UI removed) | Keep `""` in DTO for TypeScript compatibility. Not rendered. | `""` |
| `warrantyEn/Ar` | `string` | Legacy | Not required (UI removed) | Keep `""` in DTO for TypeScript compatibility. Not rendered. | `""` |

### Exchange Rate (`lydRate`) & Offers Response
- `GET /api/store/catalog` returns `{ mode: 'erpnext' | 'fallback', lydRate: number, items: CatalogItem[] }`.
- `GET /api/store/offers` returns `{ mode: 'erpnext' | 'fallback', lydRate: number, count: number, items: CatalogItem[] }` (filtered by `isDiscountedItem()`). Supports `?refresh=1`.
- **Recommended ERPNext rate query:** `GET /api/resource/Currency%20Exchange?filters=[["from_currency","=","USD"],["to_currency","=","LYD"],["for_selling","=",1]]&order_by=date desc&limit_page_length=1` → `exchange_rate` (Fallback: `ERPNEXT_FALLBACK_LYD_RATE = 4.85`).

### Product & Slideshow Media Proxy (`GET /api/store/media?path=/files/...`)
ERPNext returns relative paths like `/files/filename.jpg` on `Item.image` and `Website Slideshow Item.image`.
- `middleware/src/server.ts` validates that `path` starts strictly with `/files/`, ends with `.jpg|.jpeg|.png|.webp|.avif|.gif`, contains no `..`, `\\`, `?`, or `#` (max 260 chars), verifies upstream `Content-Type: image/*` (max 8 MB, 5s timeout), and streams bytes with `Cache-Control: public, max-age=3600` without ever exposing `ERPNEXT_URL`.

---

### B. Website Slideshow (`GET /api/store/slideshow`) — `21:9` Homepage News, Ads & Sales Banner
**Frontend Type:** `SlideshowSlide` & `SlideshowResponse` in `/src/types/store.ts` & `/src/lib/erpAdapter.ts`  
**UI Container:** `<ProductImage aspectClass="aspect-[21/9]" className="group-hover:scale-[1.01] transition-transform duration-200" />` in `src/pages/LandingPage.tsx`.

| Frontend JSON Field | Type | Req? | ERPNext DocType & Field | Transformation / UI Behavior |
| :--- | :--- | :---: | :--- | :--- |
| `mode` | `'erpnext' \| 'fallback'` | **Yes** | Derived by `middleware/src/server.ts` | Indicates live ERPNext connection vs fallback (`slides: []`). |
| `header` | `string` | No | `Website Slideshow.header` | HTML tags stripped (`max 240` chars); fallback headline if a slide omits `heading`. |
| `slides[].id` | `string` | **Yes** | `Website Slideshow Item.name` | Sanitized row ID (fallback `slide_<idx>`). |
| `slides[].heading` | `string` | **Yes** | `Website Slideshow Item.heading` | HTML tags stripped (`max 140` chars). Rendered as overlay `<h2>` on the `21:9` banner. |
| `slides[].description` | `string` | **Yes** | `Website Slideshow Item.description` | HTML tags stripped (`max 280` chars). Rendered below headline (2-line clamp). |
| `slides[].image` | `string` | **Yes** | `Website Slideshow Item.image` | Rewritten via `sanitizeErpMediaUrl()` to `/api/store/media?path=/files/...` (placeholder graphic when no ERP image is set). |
| `slides[].url` | `string` | No | `Website Slideshow Item.url` | Relative routes (`/...`, `?...`, `#...`, max 240 chars; `javascript:/data:/vbscript:` blocked). Click handler routes: `/product/<SKU>` → Product Page; `?itemGroup=<slug>` or matching group slug → Catalog Group; contains `offers`/`sales`/`discount` → **عروض (Offers)**. |
| `slides[].tag` | `'news' \| 'ad' \| 'sale'` | No | Auto-inferred by `inferSlideTag()` | Keyword detection across `heading + description + url`: renders **Sales Announcement / عروض وتخفيضات** (`sale`), **News / أخبار رتق** (`news`), or **Promotion / إعلان** (`ad`). |

---

## 3. Technical Specifications (`specs[]`) — CPU, RAM, Storage, Display, Printers, etc.

The storefront displays the first 2 key specs on `ProductCard`, up to 3 inline specs in the Catalog `Spec Table` view, and the full specification table on `ProductDetailPage` (`Technical Specifications` tab). `searchIndex.ts` indexes every spec value (`Core i7`, `16GB`, `RTX 4070`, `TN-118`, `DDR5`).

### Target Frontend DTO Shape
```json
"specs": [
  {
    "labelEn": "Processor",
    "labelAr": "المعالج",
    "valueEn": "Intel Core i7-1355U (10C)",
    "valueAr": "Intel Core i7-1355U"
  },
  {
    "labelEn": "Memory (RAM)",
    "labelAr": "الذاكرة العشوائية",
    "valueEn": "16GB DDR4",
    "valueAr": "16 جيجابايت DDR4"
  }
]
```

### How to Store Specs in ERPNext (2 Supported Options)

#### Option A (Recommended — Flexible across all 9 departments): Child Table `Ratiq Item Technical Spec`
Create Child Table DocType **`Ratiq Item Technical Spec`** (`istable = 1`) attached via `Item.custom_technical_specs`:

| Child Fieldname | Type | Req? | Maps To |
| :--- | :--- | :---: | :--- |
| `spec_label_en` | `Data` | Yes | `specs[].labelEn` |
| `spec_label_ar` | `Data` | Yes | `specs[].labelAr` |
| `spec_value_en` | `Data` | Yes | `specs[].valueEn` |
| `spec_value_ar` | `Data` | Yes | `specs[].valueAr` |
| `is_key_spec` | `Check` | No | Sort `is_key_spec = 1` first so cards show top specs (CPU, RAM, Storage) |

#### Option B (Optional — Flat Custom Fields on `Item` for Computing Items)
`custom_spec_cpu`, `custom_spec_ram`, `custom_spec_storage`, `custom_spec_gpu`, `custom_spec_display`, `custom_spec_connectivity`, `custom_spec_os`, `custom_consumable_code` (assembled into `specs[]` by `middleware/src/server.ts` if populated).

---

## 4. Product Variants (`variants[]`) Mapping

Used on `ProductDetailPage` for selectable configurations (`1 TB` vs `2 TB`, `32GB` vs `64GB` RAM, etc.).

### Frontend DTO (`ItemVariant`)
```json
"variants": [
  {
    "id": "32gb",
    "skuSuffix": "32G",
    "labelEn": "32GB (2x16GB) · 6000 CL30",
    "labelAr": "32 جيجابايت (2×16) · 6000 CL30",
    "priceDeltaUsd": 0,
    "priceDeltaLyd": 0,
    "stockQty": 31
  }
]
```

### ERPNext Mapping (Standard Item Templates & Variants)
1. Template `Item`: `has_variants = 1`; child SKUs: `variant_of = <template.item_code>`.
2. `priceDeltaUsd` = `variantPriceUsd - basePriceUsd`; `priceDeltaLyd` = `variantPriceLyd - basePriceLyd`.
3. `stockQty` = child item's `Bin` available qty in `Main Warehouse - RTQ`.
4. Checkout resolves the exact variant SKU in `POST /api/store/orders` (`variant?.id`) before submitting `Sales Order`.

---

## 5. Hardware & Consumable Compatibility (`compatibility` & `Ratiq Compatibility Rule`)

Powers:
1. **Catalog Sidebar Compatibility Filter:** `Compatible with component` dropdown is visible **only** in **Build a PC** and **Inks & Cartridges**, scoped strictly to `selectedItemGroup` (`referenceCandidates`). PC hardware facets (`CPU Socket`, `Memory Standard`, `Form Factor`, `Min PSU Output`) show only inside **Build a PC**.
2. **`ProductDetailPage` → `Compatible Hardware` tab** (`GET /api/store/compatibility/:sku`).
3. **Printer ↔ Consumable Code Matching:** `compatibilityEngine.ts` extracts alphanumeric model/cartridge tokens (e.g., `HP 59A`, `CF259A`, `TN-118`, `M404DN`, `003`, `L3250`) across `nameEn`, `shortDescEn`, and `specs[]` when both items share the same `brand`.

### A. Component Compatibility JSON (`Item.custom_compat_profile_json`)
| JSON Key | Type | Applies To | Example Values |
| :--- | :--- | :--- | :--- |
| `socket` | `'AM5' \| 'LGA1700'` | CPU, Motherboard | `"AM5"`, `"LGA1700"` |
| `supportedSockets` | `Array<'AM5' \| 'LGA1700'>` | Cooling | `["AM5", "LGA1700"]` |
| `chipset` | `string` | Motherboard | `"X670E"`, `"Z790"` |
| `ramType` | `'DDR5' \| 'DDR4'` | CPU, Motherboard, RAM | `"DDR5"`, `"DDR4"` |
| `formFactor` | `'ATX' \| 'mATX' \| 'ITX'` | Motherboard | `"ATX"`, `"mATX"` |
| `supportedFormFactors` | `Array<'ATX' \| 'mATX' \| 'ITX'>` | Case | `["ATX", "mATX", "ITX"]` |
| `tdpWatts` / `recommendedPsuWatts` / `psuWatts` | `number` | CPU, GPU, PSU | `120` / `850` / `1000` |
| `gpuLengthMm` / `maxGpuLengthMm` | `number` | GPU, Case | `322` / `360` |
| `interface` | `'PCIe 5.0' \| 'PCIe 4.0' \| 'M.2 NVMe Gen4' \| 'M.2 NVMe Gen5'` | GPU, Storage, Motherboard | `"M.2 NVMe Gen4"` |

### B. `Ratiq Compatibility Rule` (Standalone Custom DocType)
Fields: `rule_type` (`Printer-Consumable` | `Device-Accessory` | `Hardware-Component` | `Power-UPS`), `primary_item` (`Link → Item`), `compatible_item` (`Link → Item`), `reason_en`, `reason_ar`, `verified` (`Check`).

---

## 6. Item Groups & Subcategories (`GET /api/store/item-groups`)

**Response Shape:** `{ mode: 'erpnext' | 'fallback', itemGroups: ErpItemGroupHolder[] }`  
**Each item:** `{ erpGroupName, parentGroup, slug, nameEn, nameAr, isGroup }`  
**Quick Item Groups Top-Level Order:** `All Products` → `Laptops` → `Desktops` → `All-in-One` → `Monitors` → `Printers` → `Scanners` → `Inks & Cartridges` → `Peripherals` → `Build a PC`.

| Parent `Item Group` (`is_group=1`) | Slug | `category` | Leaf Subcategories (`is_group=0`) & Arabic `custom_name_ar` |
| :--- | :--- | :--- | :--- |
| **Laptops** (`أجهزة لابتوب`) | `laptops` | `laptop` | `Gaming Laptops` (لابتوب الألعاب) · `Office Laptops` (لابتوب المكاتب والأعمال) · `Home Laptops` (لابتوب منزلي) · `Tablet PCs` (أجهزة لوحية) · `360 Convertible Laptops` (لابتوب 360° قابل للطي) · `Touchscreen Laptops` (لابتوب شاشة لمس) |
| **Desktops** (`أجهزة مكتبية`) | `desktops` | `desktop` | `Office Desktops` (مكتبي للمكاتب والأعمال) · `Home Desktops` (مكتبي منزلي) · `Gaming Desktops` (مكتبي للألعاب) · `Workstations` (محطات عمل) · `Mini PCs` (حواسيب مدمجة Mini PC) |
| **All-in-One** (`الكل في واحد`) | `all-in-one` | `aio` | `Office All-in-One` (الكل في واحد للمكاتب) · `Home All-in-One` (الكل في واحد منزلي) · `Touch All-in-One` (الكل في واحد شاشة لمس) · `Enterprise All-in-One` (الكل في واحد للمؤسسات) |
| **Monitors** (`الشاشات`) | `monitors` | `monitor` | `Office Monitors` (شاشات مكتبية ومنزلية) · `Gaming Monitors` (شاشات الألعاب) · `Professional 4K Monitors` (شاشات احترافية و4K) · `Ultrawide & Curved Monitors` (شاشات عريضة ومنحنية) · `Touchscreen Monitors` (شاشات لمس) |
| **Printers** (`الطابعات`) | `printers` | `printer` | `Photocopy Machines` (آلات تصوير المستندات) · `Desk / Home Printers` (طابعات مكتبية ومنزلية) · `Office Printers` (طابعات المكاتب) · `Enterprise Printers` (طابعات المؤسسات) · `Eco Printers` (طابعات اقتصادية Eco) · `Label & Receipt Printers` (طابعات الملصقات والإيصالات) |
| **Scanners** (`الماسحات الضوئية`) | `scanners` | `scanner` | `Home & Flatbed Scanners` (ماسحات منزلية ومسطحة) · `Office Document Scanners` (ماسحات مستندات مكتبية) · `Enterprise High-Speed Scanners` (ماسحات سريعة للمؤسسات) · `Portable Scanners` (ماسحات محمولة) |
| **Inks & Cartridges** (`الأحبار والخراطيش`) | `inks-cartridges` | `consumable` | `Ink Cartridges & Bottles` (أحبار وعبوات حبر) · `Laser Toner Cartridges` (خراطيش حبر ليزر) · `Copier Toners` (أحبار آلات التصوير) · `Drum Units & Maintenance Kits` (وحدات الدرام وأطقم الصيانة) |
| **Peripherals** (`الملحقات`) | `peripherals` | `peripheral` | `UPS Systems` (أجهزة UPS لحماية الكهرباء) · `Paper Shredders` (آلات إتلاف الورق) · `Flash & Portable Storage` (ذاكرات فلاش وأقراص محمولة) · `Keyboard` (لوحات المفاتيح) مع `Gaming Keyboard` · `Office Keyboard` · `Bluetooth Keyboard` · `Wireless Keyboard` · `Mouse` (الفأرات) مع `Gaming Mouse` · `Wireless Mouse` · `Bluetooth Mouse` · `Office Mouse` · `Microphones & Audio` (الميكروفونات والصوتيات) · `Networking & Docks` (الشبكات وقواعد التوصيل) |
| **Build a PC** (`تجميع حاسوب`) | `build-a-pc` | `cpu..cooling` | `Processors` (المعالجات) · `Graphics Cards` (بطاقات الرسوميات) · `Motherboards` (اللوحات الأم) · `Memory (RAM)` (الذاكرة العشوائية) · `NVMe & SSD Storage` (وحدات التخزين) · `Power Supplies` (مزودات الطاقة) · `PC Cases` (صناديق الحاسوب) · `Cooling` (التبريد) |

---

## 7. Brands Directory & OEM Priority (`GET /api/store/brands`)

**Response Shape:** `{ mode: 'erpnext' | 'fallback', brands: ErpBrandHolder[] }`  
**Each item:** `{ erpBrandName, nameAr, tier: 'oem' | 'peripheral', priority: number, segments: string[] }`  
**Priority Ordering Rule:** Tier 1 OEM (`1–15`: HP, Dell, Lenovo, MSI, Brother, Konica Minolta, ADATA, SanDisk, Canon, Epson, Samsung, LG, Acer, Apple, APC) → Tier 2 Enterprise/Office OEM (`16–48`: Xerox, Kyocera, Ricoh, Lexmark, Zebra, Fujitsu, Intel, AMD, Kingston, Western Digital, Seagate, BenQ, AOC, ViewSonic, Microsoft, Fellowes, Rexel, HSM, Dahle, Aurora, Eaton, CyberPower, Vertiv, Tripp Lite, FSP, Logitech, TP-Link, Ubiquiti, Cisco, Jabra, Poly, Anker, UGREEN) → Tier 3 PC-DIY & Peripheral (`81–91`: ASUS, Corsair, be quiet!, Fractal Design, Noctua, Razer, HyperX, Keychron, Shure, Rode, Audio-Technica).

---

## 8. Orders, Compatibility, Shipping Zones & Auth DTOs

### A. Order Submission (`POST /api/store/orders`) → ERPNext `Sales Order`
The client sends only `{ currency, paymentMethod, shippingAddress, items: [{ itemCode, variantId?, quantity }] }`. Server recomputes prices from ERPNext `Item Price` + `Pricing Rule` + variant deltas, sets `shippingUsd = 0`, `shippingLyd = 0`, forces `warehouse = Main Warehouse - RTQ`, and returns `{ mode, order }`.

| Storefront Field | ERPNext `Sales Order` Field | Notes |
| :--- | :--- | :--- |
| `orderId` | `Sales Order.name` | Returned by `POST /api/resource/Sales%20Order` |
| `createdAt` | `Sales Order.creation` | ISO-8601 timestamp |
| `currency` | `Sales Order.currency` | `"LYD"` or `"USD"` |
| `shippingAddress.fullName` | `Sales Order.customer` | Match/create `Customer` first before Sales Order |
| `paymentMethod` | `Sales Order.custom_store_payment_method` | `"cod"` → `"COD"`, `"bank_transfer"` → `"Bank Transfer"` |
| `shippingAddress.city` | `Sales Order.custom_delivery_city` | `Tripoli`, `Benghazi`, `Misrata`, `Zawiya`, `Zliten`, `Sabha`, `Al Bayda` |
| `shippingAddress.district` | `Sales Order.custom_delivery_district` | Neighborhood / district |
| `shippingAddress.street` | `Address.address_line1` | Street & building details |
| `shippingAddress.notes` | `Sales Order.custom_delivery_notes` | Courier instructions (also passed cleanly without exposing internal logs) |
| `items[].itemCode/qty/rate` | `Sales Order Item` child row | `warehouse = "Main Warehouse - RTQ"` |

### B. Order History (`GET /api/store/orders`)
Returns `{ mode, orders: OrderRecord[] }`. Maps ERPNext `Sales Order` + `Delivery Note` to `OrderStatus`: `confirmed`, `packing`, `dispatched`, `delivered`, `cancelled`.

### C. Additional Active Utility & Auth Endpoints
| Endpoint | Response DTO | Upstream ERPNext / Auth Source |
| :--- | :--- | :--- |
| `GET /api/store/health` | `{ ok, mode, cachedItemCount, cacheTtlSeconds }` | Middleware cache metrics |
| `GET /api/store/compatibility/:sku` | `{ mode, sku, compatibleItems: [{ itemCode, nameEn, nameAr, category, brand, priceUsd, priceLyd, reasonsEn, reasonsAr }] }` | `compatibilityEngine.ts` + planned `Ratiq Compatibility Rule` |
| `GET /api/store/shipping-zones` | `{ mode, zones: [{ id, nameEn, nameAr, shippingLyd, shippingUsd, etaEn, etaAr }] }` | `Ratiq Libya Shipping Zone` (fallback `LIBYAN_CITIES`) |
| `GET /api/store/api-holders` | `{ endpoints, docTypes, counts }` | `erpnextSchemaRegistry.ts` introspection |
| `GET /api/store/auth/google-config` | `{ configured: boolean, clientId: string \| null }` | `GOOGLE_CLIENT_ID` |
| `POST /api/store/auth/register` | `{ token, user: { id, fullName, email, phone, authProvider, createdAt } }` | Creates password (`scrypt`) session + syncs `Customer` to ERPNext |
| `POST /api/store/auth/login` | `{ token, user }` | Accepts email OR phone (`identifier`) + `password` |
| `POST /api/store/auth/forgot-password` & `/reset-password` | `{ ok: true, message: string }` | 6-digit hashed reset code (`15m` TTL, max `5` attempts) |
| `POST /api/store/auth/google` | `{ token, user }` | Verifies Google ID JWT via `oauth2.googleapis.com/tokeninfo` |
| `GET /api/store/auth/me` & `POST /api/store/auth/logout` | `{ user }` / `{ ok: true }` | Validates / revokes in-memory SHA-256 Bearer session |

### D. Planned Profile, Address & Wishlist Holders
| Planned Endpoint | Frontend Interface | Upstream ERPNext DocTypes & Fields |
| :--- | :--- | :--- |
| `GET / PUT /api/store/customer` | `CustomerProfile` (`fullName`, `email`, `phone`) | `Customer.customer_name`, `Contact.email_id`, `Contact.mobile_no` |
| `GET / POST / DELETE /api/store/addresses` | `SavedAddress` (`id`, `labelEn`, `labelAr`, `city`, `district`, `street`, `phone`, `isDefault`) | `Address` (`name`, `address_title`, `city`, `county`/`custom_district`, `address_line1`, `phone`, `is_shipping_address`) |
| `GET / POST / DELETE /api/store/wishlist` | `savedSkus: string[]` | `Ratiq Saved Wishlist` (`customer`, `item_code`, `saved_at`) |

---

## 9. Exact ERPNext v15 Upstream REST Queries (`middleware/src/server.ts`)

```http
# 1. Active Sales Items (Add custom_* fields + has_variants/variant_of once created in ERPNext)
GET /api/resource/Item?fields=["item_code","item_name","item_group","brand","description","standard_rate","image"]&filters=[["is_sales_item","=",1],["disabled","=",0]]&limit_page_length=200

# 2. Selling Prices (USD & LYD Price Lists)
GET /api/resource/Item%20Price?fields=["item_code","price_list","price_list_rate","currency"]&filters=[["selling","=",1]]&limit_page_length=500

# 3. Live Stock (Tripoli Main Warehouse Only)
GET /api/resource/Bin?fields=["item_code","actual_qty","reserved_qty"]&filters=[["warehouse","=","Main Warehouse - RTQ"]]&limit_page_length=500

# 4. Active Selling Pricing Rules + Target Child Tables (Powers GET /api/store/offers & عروض tab)
GET /api/resource/Pricing%20Rule?fields=["name","title","apply_on","price_or_product_discount","rate_or_discount","discount_percentage","discount_amount","rate","currency","for_price_list","priority","valid_from","valid_upto","selling","disable"]&filters=[["selling","=",1],["disable","=",0]]&limit_page_length=200
GET /api/resource/Pricing%20Rule%20Item%20Code?fields=["parent","item_code"]&limit_page_length=1000
GET /api/resource/Pricing%20Rule%20Item%20Group?fields=["parent","item_group"]&limit_page_length=500
GET /api/resource/Pricing%20Rule%20Brand?fields=["parent","brand"]&limit_page_length=500

# 5. Website Slideshow (21:9 News, Ads & Sales Banner -> GET /api/store/slideshow)
GET /api/resource/Website%20Slideshow/<ERPNEXT_WEBSITE_SLIDESHOW>
# Fallback list query if ERPNEXT_WEBSITE_SLIDESHOW is unset:
GET /api/resource/Website%20Slideshow?fields=["name","slideshow_name","header"]&limit_page_length=10
GET /api/resource/Website%20Slideshow%20Item?fields=["name","parent","heading","description","image","url","idx"]&filters=[["parent","=","<slideshow_name>"]]&order_by=idx asc&limit_page_length=25

# 6. Master Data & Technical Specs Child Table
GET /api/resource/Item%20Group?fields=["name","parent_item_group","is_group"]&limit_page_length=200
GET /api/resource/Brand?fields=["name"]&limit_page_length=200
GET /api/resource/Ratiq%20Item%20Technical%20Spec?fields=["parent","spec_label_en","spec_label_ar","spec_value_en","spec_value_ar","is_key_spec","idx"]&order_by=idx asc&limit_page_length=2500
```

---

## 10. Backend Dev Action Checklist (`middleware/src/server.ts` Go-Live Gaps)

`middleware/src/server.ts` already implements the zero-trust middleware shell, dual-tier rate limiting, security headers, 60s TTL cache, full `/api/store/auth/*` endpoints, Tripoli-filtered `Bin` stock, automatic ERPNext `Pricing Rule` discount resolution (`GET /api/store/offers`), live `Website Slideshow` (`GET /api/store/slideshow`), allowlisted `/files/*` media proxy (`GET /api/store/media`), and standard ERPNext fetches for `Item`, `Item Price`, `Bin`, `Pricing Rule`, `Item Group`, `Brand`, and `Sales Order`. To finish live production wiring:

1. **Create Least-Privilege Role & API User in ERPNext:** Role `Ratiq Storefront Middleware` (Section 8 of `ERPNEXT_API_SPEC.md`).
2. **Create Custom Fields in ERPNext** (*Customize Form*) on `Item`, `Item Group`, `Brand`, and `Sales Order`.
3. **Create Custom DocTypes in ERPNext** (`Ratiq Item Technical Spec`, `Ratiq Compatibility Rule`, `Ratiq Libya Shipping Zone`, `Ratiq Saved Wishlist`, and deferred `Ratiq Payment Gateway Log`).
4. **Create Operational ERPNext Reports** (`Ratiq Storefront Catalog Readiness`, `Ratiq Active Offers & Discounts`, `Ratiq Online Orders Fulfillment`, `Ratiq Tripoli Low Stock Alert`).
5. **Enable Custom Fields in `middleware/src/server.ts` (`getSanitizedCatalog()`, `/api/store/item-groups`, `/api/store/brands`):**
   - Append `custom_name_ar`, `custom_short_desc_ar`, `custom_featured`, `custom_release_year`, `custom_on_sale`, `custom_original_price_usd`, `custom_original_price_lyd`, `custom_compat_profile_json`, `has_variants`, `variant_of` to `itemFields` in `middleware/src/server.ts` (currently standard fields are queried so `middleware/src/server.ts` never errors before custom fields exist).
   - Map `Ratiq Item Technical Spec` rows into `specs[]`, group `variant_of` child SKUs into `variants[]`, pull live `USD → LYD` from `Currency Exchange`, and read `Item Group`/`Brand` `custom_*` fields directly.
6. **Customer Lookup & Order History Persistence (`POST/GET /api/store/orders` & `/api/store/customer`, `/api/store/addresses`):**
   - Upsert `Customer`, `Contact`, and `Address` in ERPNext before creating `Sales Order`, and query ERPNext `Sales Order` + `Delivery Note` for authenticated `GET /api/store/orders`.
7. **Instant Cache Invalidation Webhook (`POST /api/store/cache/invalidate`):**
   - Add an HMAC-SHA256 verified webhook endpoint in `middleware/src/server.ts` clearing `catalogCache` and `slideshowCache` when ERPNext fires `on_update` on `Item`, `Item Price`, `Pricing Rule`, `Website Slideshow`, or `Bin`.

---

## 11. Complete Frontend UI Matrix — Every Fetchable Field, Button, Tag & Label

Use this matrix to verify every single rendered data point and interaction across the React UI:

| Component / Page | UI Element | Type | Displayed Label / Tag | API Endpoint & JSON Key | ERPNext Source / Fallback |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Header** | Top notice strip | Label | Notice: Currency market fluctuations | — | Static notice (`#181224`) |
| **Header** | Ratiq Logo | Button | `RATIQ · رتق` | — | Navigates `home` |
| **Header** | Item Group dropdown & submenu arrows | Button + Menu | `All Item Groups` + 9 parent groups + child arrows (hover/tap) | `GET /api/store/item-groups` → `itemGroups[]` | `Item Group` + `ERPNEXT_ITEM_GROUPS` |
| **Header** | Search bar + instant dropdown | Input + List | `Matching Item Groups`, `Categorize by Brand`, item hits | `GET /api/store/catalog`, `/item-groups`, `/brands` | `Item`, `Item Group`, `Brand` |
| **Header** | Quick Search trigger | Button | `⌘K` | Opens `SearchOverlay` | Same as Header search |
| **Header** | Auth / Account trigger | Button | `Sign In` / `تسجيل الدخول` or user first name | `POST /api/store/auth/login` · `GET /api/store/auth/me` | `AuthUser.fullName` |
| **Header** | Wishlist trigger | Button + Count | `Wishlist (N)` / `المفضلة (N)` | `profile.savedSkus` *(planned `/api/store/wishlist`)* | `Ratiq Saved Wishlist` |
| **Header** | Cart trigger | Button + Count | `Cart (N)` / `السلة (N)` | `cartCount` | Local cart + `catalog` |
| **Header** | Sub-nav **All** burger | Button | `All` / `الكل` | Opens `AllCategoriesDrawer` | `itemGroups[]` + `brands[]` |
| **Header** | Sub-nav **Home / Offers (`عروض`) / Catalog** | Buttons | `Home`, `Offers` (`عروض`), `Catalog` | `Offers` triggers `GET /api/store/offers` | `Pricing Rule` + markdowns |
| **Header** | **LYD / USD**, **Language**, **Theme** | Toggles | `LYD`/`USD`, `العربية`/`English`, `Dark`/`Light` | `GET /api/store/catalog` (`priceLyd`, `priceUsd`) | `Item Price` (`Standard Selling LYD`/`USD`) |
| **LandingPage** | `21:9` Slideshow image & overlay | Banner + Button | Slide image, tag (`News`/`Promotion`/`Sales Announcement`), `heading`, `description`, click routing | `GET /api/store/slideshow` + `GET /api/store/media?path=...` | `Website Slideshow`, `Website Slideshow Item` |
| **LandingPage** | Slideshow arrows & tab indicators | Buttons | Prev/Next chevrons + bottom slide tabs | Local slide state over `slides[]` | Controlled rotation (`6s`) |
| **LandingPage** | Thin quick-groups stripe | Buttons | 9 departments + `Browse Catalog` | `HERO_QUICK_GROUPS` → `itemGroup` preset | `Item Group` slugs |
| **LandingPage** | Featured Systems & Hardware | Grid + Button | Up to 6 featured `ProductCard`s + `View Full Catalog` | `GET /api/store/catalog` (`featured === true`) | `Item.custom_featured` |
| **LandingPage** | Categorize by Brand directory | Cards/Buttons | Localized brand name, item count, top 2 Item Groups | `GET /api/store/brands` + `/api/store/catalog` | `Brand`, `Item.brand`, `Item.item_group` |
| **CatalogPage** | Page heading & subtitle | Labels | `Offers & Discounts` *(if `salesOnly`)* else `Hardware Catalog` | `GET /api/store/offers` or `/api/store/catalog` | Active view mode |
| **CatalogPage** | Search by Item Group combobox & inline search | Dropdown + Input | Group counts + text query filter | `GET /api/store/item-groups` + `/api/store/catalog` | `Item Group`, `Item` |
| **CatalogPage** | Quick Item Groups tablist & subcategory strip | Tabs + Tags | `All Products` → ... → `Peripherals` → `Build a PC` + leaf subcategories `(count)` | `GET /api/store/item-groups` | `ERPNEXT_ITEM_GROUPS` |
| **CatalogPage** | Brand strip & sidebar brand checklist | Tags + Checkboxes | `All Brands`, brand names (`count`), `Group by Brand`, `Filter brands...` | `GET /api/store/brands` + `/api/store/catalog` | `Brand` (`custom_priority`) |
| **CatalogPage** | Compatibility Filter sidebar | Conditional Selects | `Compatible with component` *(Build a PC & Inks/Cartridges, scoped to `selectedItemGroup`)*; `CPU Socket`, `Memory Standard`, `Form Factor`, `Min PSU` *(Build a PC only)* | `GET /api/store/catalog` + `compatibilityEngine.ts` | `Item.custom_compat_profile_json`, `Ratiq Compatibility Rule`, Printer/Ink codes |
| **CatalogPage** | Stock, Offers, Max Price, Sort & View toggles | Filters + Controls | `Maximum Price`, `In Stock Only`, `Offers Only` (`عروض فقط`), `Reset Filters`, Sort (`Featured`/`Price`/`Newest`), View (`Grid`/`By Brand`/`Spec Table`) | `GET /api/store/catalog` + `/api/store/offers` | `Item Price`, `Bin`, `custom_release_year` |
| **ProductCard** | Card metadata, tags & actions | Fields + Buttons + Tags | Proxied `image`, `Heart` save button, `brand · itemGroup`, `itemCode`, `nameEn/Ar`, top 2 `specs[]`, `Verified Match` tag, `In Stock` / `Low Stock (N)` / `Out of Stock` tag, `· Sale / · عرض` tag, price + strikethrough `originalPrice`, `Add to Cart` | `GET /api/store/catalog`, `/api/store/offers`, `/api/store/media` | `Item`, `Item Price`, `Pricing Rule`, `Bin`, `Ratiq Item Technical Spec` |
| **ProductDetailPage** | Purchase module & tabs | Fields + Buttons + Tabs | Back breadcrumb, `4:3` image, `brand`, `itemCode`, `shortDescEn/Ar`, `variants[]` buttons, `stockQty units left`, `Save Part`, `Add to Cart`, `Filter Catalog by Compatibility`, `Technical Specifications` table, `Compatible Hardware` tab + category filters | `GET /api/store/catalog/:sku`, `GET /api/store/compatibility/:sku` | `Item` variants, `Ratiq Item Technical Spec`, `Ratiq Compatibility Rule`, `Bin` |
| **AllCategoriesDrawer** | Slide-out category & brand menu | Search + Buttons | `Search Item Groups`, `Full Catalog`, `Browse by Brand`, 9 parents / 46 leaves with counts, top 20 `Brand` buttons | `GET /api/store/item-groups`, `/api/store/brands`, `/api/store/catalog` | `Item Group`, `Brand` |
| **SearchOverlay** | Global `⌘K` modal | Input + Select + Hits | Item Group scope select, Quick Item Groups grid, `Categorize by Brand` chips, `Matching Item Groups`, product hits (`image`, `itemCode`, `brand`, `price`, stock tag), `View all matches` | `GET /api/store/catalog`, `/item-groups`, `/brands` | `Item`, `Item Group`, `Brand` |
| **CartDrawer & WishlistDrawer** | Slide-over item managers | List + Controls | Item thumbnail, title, `itemCode`, `variantLabel`, qty `+`/`-`, `Remove`, `Add to Cart`, `Subtotal`, `Proceed to Checkout` | `GET /api/store/catalog` *(+ planned `/wishlist`)* | Local cart + catalog pricing |
| **CheckoutPage** | Shipping, Payment & Receipt | Form + Radios + Summary | `Fill from Saved Address`, `Full Name *`, `Phone *`, `Email`, `City *` (`LIBYAN_CITIES`), `District`, `Street *`, `Notes`, `COD` / `Bank Transfer`, deferred `Sadad`/`Tadawul`/`MobiCash` notice, `Submit Order`, Receipt (`orderId`, `createdAt`, `totalDue`, `View Order History`, `Print Receipt`) | `GET /api/store/shipping-zones`, `POST /api/store/orders` | `Ratiq Libya Shipping Zone`, `Sales Order` |
| **AuthPage** | Sign In / Sign Up / Forgot Password / Google | Tabs + Forms + Buttons | Logo home link, Lang/Theme toggles, `Log In`/`Sign Up` tabs, `identifier` (email/phone), `password` + strength meter, `Forgot password?` 6-digit reset flow, Google button, `Continue as guest` | `GET /api/store/auth/google-config`, `POST /api/store/auth/{register,login,forgot-password,reset-password,google}` | Syncs `Customer` on registration |
| **AccountPage** | Settings, Orders & Addresses | Tabs + Forms + Trackers | `Settings & Profile`, `Saved Addresses (N)`, `Sign Out`/`Sign In`, `Save Profile`, `Open Order History`, Order status tabs (`All`/`Active`/`Delivered`/`Cancelled`), `OrderStatus` tags (`Confirmed`/`Packing`/`Dispatched`/`Delivered`/`Cancelled`), 4-step progress tracker, `Reorder Items`, Add Address (`Address Label` / `اسم العنوان`, `City`, `District`, `Street *`, `Phone`), `Set Default`, `Delete` | `GET /api/store/orders`, `POST /api/store/auth/logout` *(+ planned `/customer`, `/addresses`)* | `Sales Order`, `Delivery Note`, `Customer`, `Contact`, `Address` |
| **Footer** | Brand, Links, Contact & Policies | Static + Modal Buttons | Horizontal `BrandMark`, Social buttons, Customer Service links, Call Us (`+218 91-084-8873`, `+218 91-586-0309`, `sales@ratiq.ly`, Hours), About Us, Policy modals (`Privacy`, `Return & Warranty`, `Terms`, `Currency Pricing Policy`), Copyright & Notice | — | Static storefront legal/contact info |
