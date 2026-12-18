# Ratiq (رتق) — ERPNext v15 API Specification & Custom DocType Blueprint

> **Superseded in part (2026-12):** The Item specification model is now **flat `custom_*` fields** on `Item` (see `bench/apps/ratiq/ratiq/setup/item_catalog.py`), not the `Ratiq Item Technical Spec` child table. The taxonomy is now **11 departments / 41 subcategories** generated from `bench/apps/ratiq/ratiq/setup/catalogue_taxonomy.json`. Treat `MIDDLEWARE_FRONTSTORE_UPDATE.md` and those two source files as authoritative where this document differs.

This document catalogs every **Middleware API endpoint (`/api/store/*`)**, every **Storefront Authentication endpoint (`/api/store/auth/*`)**, every upstream **ERPNext v15 REST/RPC endpoint**, all **Custom Fields and NEW Custom DocTypes** required inside ERPNext, the **Item Groups** (9 parent departments / 51 subcategories) and **OEM-Prioritized Brands** (59 brands), **Operational ERPNext Reports**, and a **complete element-by-element UI mapping** for every fetchable **field, button, tag, and label** on the Ratiq storefront.

> **Companion Field-by-Field Guide:** See [`BACKEND_ERPNEXT_DATA_MAPPING.md`](./BACKEND_ERPNEXT_DATA_MAPPING.md) for exact frontend JSON DTO field mappings, TypeScript contracts, `Website Slideshow` rules, compatibility JSON keys, and batch REST query examples.

> **Security Architecture Rule (Zero-Trust BFF Middleware)**  
> The React frontend **never** calls ERPNext directly and **never** receives ERPNext URLs or API credentials. All browser traffic flows through the hardened Express middleware (`middleware/src/server.ts`) at `/api/store/*`, which enforces route allowlisting, payload validation, dual-tier rate limiting (global `120 req / 1m`, auth `25 req / 15m`), response DTO whitelisting, allowlisted `/files/*` media proxying, and 60-second TTL caching before communicating with ERPNext over a private network/VPN.

---

## 1. Environment Configuration & Active Storefront Business Rules

Defined in `.env.example` (keep all private secrets server-side only; never prefix ERPNext secrets with `VITE_`):

| Environment Variable | Default / Example | Purpose |
| :--- | :--- | :--- |
| `ERPNEXT_URL` | `https://erp.ratiq.ly` | Private ERPNext v15 base URL (no trailing slash). Leave blank to run in empty fallback mode ready for live connection. |
| `ERPNEXT_API_KEY` | `<key>` | Least-privilege ERPNext API User key |
| `ERPNEXT_API_SECRET` | `<secret>` | Least-privilege ERPNext API User secret |
| `ERPNEXT_PRICE_LIST_USD` | `Standard Selling USD` | ERPNext selling Price List for USD |
| `ERPNEXT_PRICE_LIST_LYD` | `Standard Selling LYD` | ERPNext selling Price List for LYD |
| `ERPNEXT_DEFAULT_WAREHOUSE` | `Main Warehouse - RTQ` | **Tripoli Main Warehouse only** |
| `ERPNEXT_FALLBACK_LYD_RATE` | `4.85` | Fallback USD → LYD rate when no explicit LYD `Item Price` exists |
| `ERPNEXT_WEBSITE_SLIDESHOW` | `Storefront Slideshow` | Optional exact ERPNext `Website Slideshow` name for the `21:9` homepage banner (if blank, middleware loads the first `Website Slideshow` record) |
| `GOOGLE_CLIENT_ID` | `<oauth-web-client-id>` | Server-side Google OAuth 2.0 Web Client ID for verifying Google ID tokens on `/api/store/auth/google` |
| `VITE_GOOGLE_CLIENT_ID` | `<oauth-web-client-id>` | Optional public client hint (the frontend also discovers `clientId` dynamically from `GET /api/store/auth/google-config`) |

### Current Storefront Business & UI Rules (Synced with Live App)
1. **Zero-Trust Security Middleware Boundary:** Storefront (`React`) ↔ **Middleware (`middleware/src/server.ts` on `/api/store/*`)** ↔ **ERPNext v15 Core** (private network/VPN). The browser never receives `ERPNEXT_URL`, `ERPNEXT_API_KEY`, or `ERPNEXT_API_SECRET`.
2. **Tripoli-Only Warehouse:** All stock (`Bin`) and `Sales Order` allocations use **Tripoli Main Warehouse (`Main Warehouse - RTQ`) only**. Benghazi has been removed as a warehouse/dispatch location.
3. **No Delivery / Shipping Fees:** Shipping fees have been removed from Cart, Checkout, and Order totals (`shippingUsd: 0`, `shippingLyd: 0`, `total = subtotal`). Libyan cities are still used as delivery address destinations.
4. **No Dispatch Hub or Warranty UI:** Dispatch Hub cards, Warranty cards, and the Warranty & Delivery tab have been removed from the Product Detail Page.
5. **No Filler / Demo Data:** All mock catalog products, sample orders, and sample customer profiles are cleared so the storefront starts clean for live ERPNext synchronization.
6. **Guest Browsing by Default + Checkout / On-Demand Auth:** Visitors enter the main storefront as guests by default. The Sign In / Sign Up page opens only before Checkout or when a user clicks **Sign In / تسجيل الدخول**; the Account button stays hidden until signed in, and clicking the Ratiq logo on the login page returns directly to the Home page.
7. **Live Offers (`عروض` / `Offers`) Tab:** Clicking **عروض** in the navigation strip calls `GET /api/store/offers`, pulling every active discounted item from ERPNext (`Pricing Rule` percentage/amount/rate discounts across Item Code, Item Group, and Brand + direct `Item Price < standard_rate` markdowns + optional `custom_on_sale`).
8. **Live `21:9` Website Slideshow Banner:** The homepage `aspect-[21/9]` promotion banner fetches news, ads, and sales announcements from ERPNext `Website Slideshow` / `Website Slideshow Item` via `GET /api/store/slideshow`, streaming slide photos securely through `GET /api/store/media?path=/files/...`.
9. **Catalog Navigation, Scoped Compatibility & Populated Brands:**
   - **Header Search Item Group Dropdown:** Simplified top-level list (`All Item Groups` + 9 main parent departments) with chevron arrows opening child subcategories on hover (`md+`) or tap (touch screens).
   - **Quick Item Groups Tablist Order:** `All Products (جميع المنتجات)` → `Laptops` → `Desktops` → `All-in-One` → `Monitors` → `Printers` → `Scanners` → `Inks & Cartridges` → `Peripherals` → `Build a PC (تجميع حاسوب)`. Selecting a parent displays its leaf subcategories underneath.
   - **Compatibility Filter (`Compatible with component`):** Visible **only** inside **Build a PC** and **Inks & Cartridges**, with candidate items scoped strictly to the currently selected component/group (`selectedItemGroup`). Hardware facets (`CPU Socket`, `Memory Standard`, `Form Factor`, `Minimum PSU Output`) show only inside **Build a PC**.
   - **Brand Filter Population:** Sidebar **Brand** checklist, **Categorize by Brand** strip, Drawer, and Search Overlay merge live `catalog` brands with `GET /api/store/brands` (`ERPNEXT_BRANDS`) so brand filters are always populated immediately.
10. **Visual & Brand Details:** In light mode, the top currency notice bar and header **Cart** button share `#181224` dark-strip parity; the Footer displays the horizontal Ratiq logo (`variant="horizontal"`); the Account Address label in Arabic uses `اسم العنوان`. Active contact desk: Sales `+218 91-084-8873`, Corporate Desk `+218 91-586-0309`, `sales@ratiq.ly`, Hours `Sat – Thu · 09:00 AM – 09:00 PM`.

---

## 2. Middleware Storefront API Endpoints (`/api/store/*`)

### A. Catalog, Slideshow, Media Proxy, Master Data, Compatibility & Orders

| Status | Method & Route | Purpose | Upstream ERPNext DocTypes |
| :--- | :--- | :--- | :--- |
| **Active** | `GET /api/store/health` | Middleware liveness, active mode (`erpnext` / `fallback`), cached item count, cache TTL (`60s`) | None (internal cache state) |
| **Active** | `GET /api/store/catalog` | Fetch sanitized, 60s TTL-cached catalog (dual LYD/USD prices, live ERPNext discounts, Tripoli stock, specs, variants, compatibility). Supports `?discounted=true` / `?offers=true` | `Item`, `Item Price`, `Pricing Rule`, `Pricing Rule Item Code`, `Pricing Rule Item Group`, `Pricing Rule Brand`, `Bin`, *(+ optional `Currency Exchange`, `Ratiq Item Technical Spec`)* |
| **Active** | `GET /api/store/offers` | Fetch all active ERPNext discounted items (`Pricing Rule` percentage/amount/rate discounts & `Item Price < standard_rate` markdowns) powering the **عروض (Offers)** tab. Supports `?refresh=1` | `Item`, `Item Price`, `Pricing Rule`, `Pricing Rule Item Code`, `Pricing Rule Item Group`, `Pricing Rule Brand`, `Bin` |
| **Active** | `GET /api/store/slideshow` | Fetch sanitized `21:9` homepage news, ads, and sales announcements (`header`, `slides[]` with `heading`, `description`, `image`, `url`, auto-inferred `tag`: `news` \| `ad` \| `sale`). Supports `?refresh=1` | `Website Slideshow`, `Website Slideshow Item` |
| **Active** | `GET /api/store/media?path=/files/...` | Allowlisted, server-side image proxy (`max 8MB`, `5s` timeout, `Cache-Control: 3600s`) validating `/files/*` image extensions (`.jpg/.jpeg/.png/.webp/.avif/.gif`) and blocking path traversal | `Item`, `Website Slideshow Item` (ERPNext File storage) |
| **Active** | `GET /api/store/catalog/:sku` | Fetch single product detail & live Tripoli stock by validated SKU (`^[A-Za-z0-9_-]{2,40}$`) | `Item`, `Item Price`, `Pricing Rule`, `Bin` |
| **Active** | `GET /api/store/item-groups` | Fetch hierarchical 9-department / 51-subcategory catalog tree (EN/AR) enriched from schema registry fallback | `Item Group` |
| **Active** | `GET /api/store/brands` | Fetch OEM-prioritized brand directory (`oem` vs `peripheral`, priority rank, segments) enriched from schema registry fallback | `Brand` |
| **Active** | `GET /api/store/compatibility/:sku` | Return compatible components/consumables/accessories for a SKU using shared compatibility rules | `Item`, *(+ optional `Ratiq Compatibility Rule`)* |
| **Active** | `GET /api/store/shipping-zones` | Fetch supported Libyan delivery cities directory (fees zeroed on checkout) | `Ratiq Libya Shipping Zone` *(Custom)* |
| **Active** | `GET /api/store/api-holders` | Introspection endpoint returning registered middleware endpoints, DocTypes, and counts | None (schema registry) |
| **Active** | `GET /api/store/orders` | List orders with fulfillment status (`confirmed`, `packing`, `dispatched`, `delivered`, `cancelled`) | Middleware session store *(ready for `Sales Order`, `Delivery Note`, `Sales Invoice`)* |
| **Active** | `POST /api/store/orders` | Validate address & SKUs, recompute server-authoritative totals (`shipping = 0`), create ERPNext `Sales Order` | `Sales Order` *(+ ready for `Customer`, `Address` upsert)* |
| **Planned Holder** | `GET / PUT /api/store/customer` | Read/update authenticated customer profile (`fullName`, `email`, `phone`) in ERPNext | `Customer`, `Contact` |
| **Planned Holder** | `GET / POST / DELETE /api/store/addresses` | Manage customer's saved Libyan delivery addresses in ERPNext | `Address` |
| **Planned Holder** | `GET / POST / DELETE /api/store/wishlist` | Persist bookmarked SKUs per authenticated customer | `Ratiq Saved Wishlist` *(Custom)* |
| **Planned Holder** | `POST /api/store/cache/invalidate` | HMAC-SHA256 verified webhook called by ERPNext on Item/Price/Bin/Slideshow update to clear TTL cache immediately | Triggered by ERPNext Webhook |
| **Deferred (Phase 2)** | `POST /api/store/payments/initiate` | Start Sadad, Tadawul, or MobiCash transaction once merchant contracts finalize | `Ratiq Payment Gateway Log` *(Custom)* |
| **Deferred (Phase 2)** | `POST /api/store/payments/verify` | Verify OTP / gateway callback & create ERPNext `Payment Entry` | `Payment Entry`, `Ratiq Payment Gateway Log` *(Custom)* |

### B. Storefront Authentication Endpoints (`/api/store/auth/*`)

Protected by a dedicated auth rate limiter (`25 requests / 15 minutes` per IP; `/google-config` exempt). Passwords and 6-digit reset codes are hashed server-side using salted `crypto.scryptSync` and verified via `crypto.timingSafeEqual`. The opaque session token (24h TTL, SHA-256 hashed server-side) is delivered in the **`ratiq_session` HttpOnly cookie** (`SameSite=Lax`, `Secure` on HTTPS). Browser JavaScript never reads or stores the token; the storefront keeps only the resolved user in memory. Non-sensitive UI preferences (`ratiq_theme`, `ratiq_lang`, `ratiq_currency`) and the guest cart (`ratiq_cart`) are the only other browser cookies.

| Status | Method & Route | Request Body / Headers | Behavior & ERPNext Integration |
| :--- | :--- | :--- | :--- |
| **Active** | `GET /api/store/auth/google-config` | — | Returns `{ configured: boolean, clientId: string \| null }` from `GOOGLE_CLIENT_ID` |
| **Active** | `POST /api/store/auth/register` | `{ fullName, email, phone, password, confirmPassword }` | Validates unique normalized email & phone, hashes password (`scrypt`), sets the HttpOnly `ratiq_session` cookie, and syncs `Customer` (`POST /api/resource/Customer`) when live ERPNext is configured |
| **Active** | `POST /api/store/auth/login` | `{ identifier, password }` | Accepts **email address OR phone number**; constant-time verification with generic `401` to prevent account enumeration; sets the HttpOnly `ratiq_session` cookie and returns `{ user }` |
| **Active** | `POST /api/store/auth/forgot-password` | `{ identifier }` | Generates a hashed 6-digit verification code (15-min TTL, max 5 attempts) for matching email/phone; returns non-enumerating status message |
| **Active** | `POST /api/store/auth/reset-password` | `{ identifier, code, newPassword, confirmPassword }` | Verifies 6-digit code, updates salted password hash, and revokes all existing user sessions |
| **Active** | `POST /api/store/auth/google` | `{ credential }` (Google ID Token JWT) | Verifies JWT server-side via `https://oauth2.googleapis.com/tokeninfo` checking `aud === GOOGLE_CLIENT_ID`, `email_verified === "true"`, and expiry; upserts user & sets the HttpOnly `ratiq_session` cookie |
| **Active** | `GET /api/store/auth/me` | `ratiq_session` HttpOnly cookie | Validates the session cookie and returns `{ user }` (`id`, `fullName`, `email`, `phone`, `authProvider`, `createdAt`) |
| **Active** | `POST /api/store/auth/logout` | `ratiq_session` HttpOnly cookie | Revokes the server-side session and clears the cookie |

---

## 3. Standard ERPNext v15 Upstream Endpoints (Built-In)

All server-to-ERPNext calls use `Authorization: token <ERPNEXT_API_KEY>:<ERPNEXT_API_SECRET>` with a least-privilege API User role and a 5-second request timeout.

| Standard DocType | ERPNext v15 Endpoint | Operations Used | Notes |
| :--- | :--- | :--- | :--- |
| **Item** | `/api/resource/Item` | `GET` (List & Single) | Filter `[["is_sales_item","=",1],["disabled","=",0]]`. Supports `has_variants` / `variant_of` for selectable configurations. |
| **Item Group** | `/api/resource/Item%20Group` | `GET` (List) | Populates the 9 parent departments and 51 subcategories (EN/AR). |
| **Brand** | `/api/resource/Brand` | `GET` (List) | Populates OEM-prioritized brand filter & "Categorize by Brand" views. |
| **Item Price** | `/api/resource/Item%20Price` | `GET` (List) | Queries `Standard Selling LYD` and `Standard Selling USD` (`selling = 1`). Markdowns where `price_list_rate < Item.standard_rate` are automatically flagged as discounted. |
| **Pricing Rule** | `/api/resource/Pricing%20Rule` | `GET` (List) | Filter `[["selling","=",1],["disable","=",0]]` (`price_or_product_discount = "Price"`). Evaluates active date window (`valid_from` / `valid_upto`) for `Discount Percentage`, `Discount Amount`, and promotional `Rate` overrides. |
| **Pricing Rule Targets** | `/api/resource/Pricing%20Rule%20Item%20Code`<br>`/api/resource/Pricing%20Rule%20Item%20Group`<br>`/api/resource/Pricing%20Rule%20Brand` | `GET` (List) | Child tables mapping active `Pricing Rule` rows to specific SKUs, Item Groups, or Brands for `GET /api/store/offers`. |
| **Website Slideshow** | `/api/resource/Website%20Slideshow` | `GET` (Single & List) | Fetches `name`, `slideshow_name`, `header`, and child `slideshow_items` for the `21:9` homepage banner. |
| **Website Slideshow Item** | `/api/resource/Website%20Slideshow%20Item` | `GET` (List fallback) | Child table rows (`idx`, `heading`, `description`, `image`, `url`) for news, ads, and sales announcements. |
| **Currency Exchange** | `/api/resource/Currency%20Exchange` | `GET` (Latest `USD → LYD`) | Live selling exchange rate for `lydRate` fallback conversion. |
| **Bin** | `/api/resource/Bin` | `GET` (List) | Filter strictly to `warehouse = "Main Warehouse - RTQ"` (Tripoli). Compute `Math.max(0, actual_qty - reserved_qty)`. |
| **Stock Balance (RPC)** | `/api/method/erpnext.stock.utils.get_stock_balance` | `POST` | Optional real-time Tripoli stock check right before `Sales Order` submission. |
| **Customer** | `/api/resource/Customer` | `GET`, `POST`, `PUT` | Created/matched on registration (`POST /api/store/auth/register`) and checkout (`POST /api/store/orders`). |
| **Contact** | `/api/resource/Contact` | `GET`, `POST`, `PUT` | Stores customer email and Libyan mobile number (`09X`). |
| **Address** | `/api/resource/Address` | `GET`, `POST`, `PUT`, `DELETE` | Stores customer's Libyan shipping addresses linked to `Customer`. |
| **Sales Order** | `/api/resource/Sales%20Order` | `GET`, `POST` | Created from Checkout with server-authoritative rates and `warehouse = "Main Warehouse - RTQ"`. |
| **Delivery Note** | `/api/resource/Delivery%20Note` | `GET` | Advances Order History status to `dispatched` / `delivered`. |
| **Sales Invoice** | `/api/resource/Sales%20Invoice` | `GET` | Verifies paid status and invoice reference. |
| **Payment Entry** | `/api/resource/Payment%20Entry` | `POST` *(Deferred)* | Automated settlement once Sadad / Tadawul / MobiCash contracts finalize in Phase 2. |

---

## 4. MANUAL ERPNEXT SETUP REQUIRED — Custom Fields & NEW Custom DocTypes

> **[!IMPORTANT] Action Required Inside ERPNext**  
> Standard ERPNext does not ship with Arabic storefront fields, sale strike-through pricing overrides, structured bilingual tech specs, compatibility rules, or wishlist tables. Add these Custom Fields (*Setup → Customize Form*) and NEW DocTypes (*Build → DocType → New*) inside ERPNext.

### A. Custom Fields on `Item` (*Customize Form → Item*)

| Fieldname | Label | Field Type | Options / Purpose |
| :--- | :--- | :--- | :--- |
| `custom_name_ar` | Arabic Item Name | `Data` | Full Arabic product title for RTL UI & Arabic search (Required) |
| `custom_short_desc_ar` | Arabic Short Description | `Small Text` | Bilingual product summary on Product Detail Page |
| `custom_featured` | Featured on Storefront | `Check` | Controls products featured on the Landing Page |
| `custom_release_year` | Model Release Year | `Int` | Powers "Newest Release" catalog sorting |
| `custom_on_sale` | On Sale | `Check` | Optional manual override to include an item in the **عروض (Offers)** tab alongside automatic ERPNext `Pricing Rule` discounts |
| `custom_original_price_usd` | Original Price (USD) | `Currency` | Pre-discount USD price for strikethrough display (when `custom_on_sale = 1`) |
| `custom_original_price_lyd` | Original Price (LYD) | `Currency` | Pre-discount LYD price for strikethrough display (when `custom_on_sale = 1`) |
| `custom_device_tier` | Device Usage Tier | `Select` | `Home`, `Office / SMB`, `Enterprise`, `Workstation / Pro` |
| `custom_consumable_code` | Consumable / Cartridge Code | `Data` | OEM toner/ink code (e.g., `HP 59A`, `TN-118`, `Epson 003`) for search & compatibility |
| `custom_technical_specs` | Technical Specifications | `Table` | Link to **NEW Child DocType:** `Ratiq Item Technical Spec` |
| `custom_compat_profile_json` | Compatibility Profile (JSON) | `Code` (JSON) | Structured component attributes (`socket`, `supportedSockets`, `chipset`, `ramType`, `formFactor`, `supportedFormFactors`, `tdpWatts`, `recommendedPsuWatts`, `psuWatts`, `gpuLengthMm`, `maxGpuLengthMm`, `interface`) |

*(Note: Warranty custom fields `custom_warranty_months`, `custom_warranty_label_en`, `custom_warranty_label_ar` are listed in `erpnextSchemaRegistry.ts` for internal ERP records only; warranty blocks are no longer rendered on the storefront UI.)*

### B. Custom Fields on `Item Group` & `Brand` (*Customize Form*)

| Target DocType | Fieldname | Label | Field Type | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `Item Group` | `custom_name_ar` | Arabic Group Name | `Data` | Arabic category & subcategory label (Required) |
| `Item Group` | `custom_slug` | Storefront Slug | `Data` | Stable filter/URL slug matching Section 5 (Required) |
| `Item Group` | `custom_show_in_store` | Show in Storefront | `Check` | Hides internal ERP accounting/service groups from the public site |
| `Brand` | `custom_name_ar` | Arabic Brand Name | `Data` | Bilingual Arabic brand label |
| `Brand` | `custom_brand_tier` | Brand Tier | `Select` | `oem` (systems/printers/storage) or `peripheral` (PC-DIY/peripherals) |
| `Brand` | `custom_priority` | Display Priority | `Int` | Lower number ranks first (`1–15` Tier 1 OEM, `16–48` Tier 2 OEM, `81–91` Peripheral) |
| `Brand` | `custom_brand_segment` | Primary Segment | `Select` | `Computing`, `Printing & Imaging`, `Consumables`, `Power & UPS`, `Peripherals & Office` |
| `Brand` | `custom_show_in_store` | Show in Storefront | `Check` | Controls brand visibility in catalog filters |

### C. Custom Fields on `Sales Order` (*Customize Form → Sales Order*)

| Fieldname | Label | Field Type | Options / Purpose |
| :--- | :--- | :--- | :--- |
| `custom_store_payment_method` | Store Payment Method | `Select` | `COD`, `Bank Transfer`, `Sadad`, `Tadawul`, `MobiCash` |
| `custom_payment_status` | Store Payment Status | `Select` | `Pending`, `Authorized`, `Paid`, `Failed`, `Refunded` |
| `custom_payment_gateway_ref` | Payment Gateway Ref | `Data` | Gateway reference for deferred electronic payments |
| `custom_delivery_city` | Libyan Delivery City | `Data` or `Link` | Target Libyan city (`Tripoli`, `Benghazi`, `Misrata`, `Zawiya`, `Zliten`, `Sabha`, `Al Bayda`) |
| `custom_delivery_district` | Delivery District | `Data` | Neighborhood / district |
| `custom_delivery_notes` | Customer Delivery Notes | `Small Text` | Courier instructions |

### D. NEW Custom DocTypes to Create Manually in ERPNext (*Build → DocType → New*)

1. **`Ratiq Item Technical Spec`** *(Is Child Table = Checked)*  
   Attached via `Item.custom_technical_specs`:
   - `spec_label_en` (`Data`, Required), `spec_label_ar` (`Data`, Required)
   - `spec_value_en` (`Data`, Required), `spec_value_ar` (`Data`, Required)
   - `is_key_spec` (`Check`) — prioritizes top 2 specs (CPU, RAM, Storage, Print Speed, etc.) on catalog cards
2. **`Ratiq Compatibility Rule`** *(Standalone — `/api/resource/Ratiq%20Compatibility%20Rule`)*  
   Maps Printer ↔ Ink/Toner/Drum, Laptop ↔ Dock/RAM, and Device ↔ UPS:
   - `rule_type` (`Select`, Required): `Printer-Consumable`, `Device-Accessory`, `Hardware-Component`, `Power-UPS`
   - `primary_item` (`Link → Item`, Required), `compatible_item` (`Link → Item`, Required)
   - `reason_en` (`Data`), `reason_ar` (`Data`), `verified` (`Check`, Default `1`)
3. **`Ratiq Libya Shipping Zone`** *(Standalone — `/api/resource/Ratiq%20Libya%20Shipping%20Zone`)*  
   Maintains active Libyan delivery cities (`city_code`, `city_name_en`, `city_name_ar`, `shipping_fee_lyd`, `shipping_fee_usd`, `eta_en`, `eta_ar`, `enabled`). Delivery fees are currently disabled on checkout (`0 LYD` / `0 USD`).
4. **`Ratiq Saved Wishlist`** *(Standalone — `/api/resource/Ratiq%20Saved%20Wishlist`)*  
   Persists bookmarked items per Customer (`customer`, `item_code`, `saved_at`).
5. **`Ratiq Payment Gateway Log`** *(Standalone — Deferred Phase 2)*  
   Audit log for future Sadad / Tadawul / MobiCash transactions (`gateway`, `sales_order`, `amount`, `currency`, `external_transaction_id`, `payer_identifier_masked`, `status`, `verified_at`, `webhook_signature_valid`).

---

## 5. ERPNext Master Data — Exact Item Groups Hierarchy (9 Parents / 46 Subcategories)

Create under **Stock → Item Group** with `All Item Groups` as root (exact match to `/src/lib/erpnextSchemaRegistry.ts`).

**Storefront Quick Item Groups Top-Level Order:**  
`All Products` → `Laptops` → `Desktops` → `All-in-One` → `Monitors` → `Printers` → `Scanners` → `Inks & Cartridges` → `Peripherals` → `Build a PC`

| Parent `Item Group` (`is_group = 1`) | Parent Slug | Child Leaf `Item Group` (`is_group = 0`) | Child Slug | Arabic (`custom_name_ar`) |
| :--- | :--- | :--- | :--- | :--- |
| **Laptops** (`أجهزة لابتوب`) | `laptops` | `Gaming Laptops` | `gaming-laptops` | لابتوب الألعاب |
| | | `Office Laptops` | `office-laptops` | لابتوب المكاتب والأعمال |
| | | `Home Laptops` | `home-laptops` | لابتوب منزلي |
| | | `Tablet PCs` | `tablet-laptops` | أجهزة لوحية (Tablet) |
| | | `360 Convertible Laptops` | `360-laptops` | لابتوب 360° قابل للطي |
| | | `Touchscreen Laptops` | `touch-laptops` | لابتوب شاشة لمس |
| **Desktops** (`أجهزة مكتبية`) | `desktops` | `Office Desktops` | `office-desktops` | مكتبي للمكاتب والأعمال |
| | | `Home Desktops` | `home-desktops` | مكتبي منزلي |
| | | `Gaming Desktops` | `gaming-desktops` | مكتبي للألعاب |
| | | `Workstations` | `workstation-desktops` | محطات عمل |
| | | `Mini PCs` | `mini-pcs` | حواسيب مدمجة Mini PC |
| **All-in-One** (`الكل في واحد`) | `all-in-one` | `Office All-in-One` | `office-aio` | الكل في واحد للمكاتب |
| | | `Home All-in-One` | `home-aio` | الكل في واحد منزلي |
| | | `Touch All-in-One` | `touch-aio` | الكل في واحد شاشة لمس |
| | | `Enterprise All-in-One` | `enterprise-aio` | الكل في واحد للمؤسسات |
| **Monitors** (`الشاشات`) | `monitors` | `Office Monitors` | `office-monitors` | شاشات مكتبية ومنزلية |
| | | `Gaming Monitors` | `gaming-monitors` | شاشات الألعاب |
| | | `Professional 4K Monitors` | `pro-4k-monitors` | شاشات احترافية و4K |
| | | `Ultrawide & Curved Monitors` | `ultrawide-monitors` | شاشات عريضة ومنحنية |
| | | `Touchscreen Monitors` | `touch-monitors` | شاشات لمس |
| **Printers** (`الطابعات`) | `printers` | `Photocopy Machines` | `photocopy-machines` | آلات تصوير المستندات |
| | | `Desk / Home Printers` | `home-printers` | طابعات مكتبية ومنزلية |
| | | `Office Printers` | `office-printers` | طابعات المكاتب |
| | | `Enterprise Printers` | `enterprise-printers` | طابعات المؤسسات |
| | | `Eco Printers` | `eco-printers` | طابعات اقتصادية (Eco) |
| | | `Label & Receipt Printers` | `label-receipt-printers` | طابعات الملصقات والإيصالات |
| **Scanners** (`الماسحات الضوئية`) | `scanners` | `Home & Flatbed Scanners` | `home-scanners` | ماسحات منزلية ومسطحة |
| | | `Office Document Scanners` | `office-scanners` | ماسحات مستندات مكتبية |
| | | `Enterprise High-Speed Scanners` | `enterprise-scanners` | ماسحات سريعة للمؤسسات |
| | | `Portable Scanners` | `portable-scanners` | ماسحات محمولة |
| **Inks & Cartridges** (`الأحبار والخراطيش`) | `inks-cartridges` | `Ink Cartridges & Bottles` | `ink-bottles-cartridges` | أحبار وعبوات حبر |
| | | `Laser Toner Cartridges` | `toner-cartridges` | خراطيش حبر ليزر (تونر) |
| | | `Copier Toners` | `copier-toners` | أحبار آلات التصوير |
| | | `Drum Units & Maintenance Kits` | `drum-maintenance-kits` | وحدات الدرام وأطقم الصيانة |
| **Peripherals** (`الملحقات`) | `peripherals` | `UPS Systems` | `ups` | أجهزة UPS لحماية الكهرباء |
| | | `Paper Shredders` | `paper-shredders` | آلات إتلاف الورق |
| | | `Flash & Portable Storage` | `portable-storage` | ذاكرات فلاش وأقراص محمولة |
| | | `Keyboard` | `keyboards` | لوحات المفاتيح |
| | | `Gaming Keyboard` | `gaming-keyboards` | لوحات مفاتيح الألعاب |
| | | `Office Keyboard` | `office-keyboards` | لوحات مفاتيح المكتب |
| | | `Bluetooth Keyboard` | `bluetooth-keyboards` | لوحات مفاتيح بلوتوث |
| | | `Wireless Keyboard` | `wireless-keyboards` | لوحات مفاتيح لاسلكية |
| | | `Mouse` | `mice` | الفأرات |
| | | `Gaming Mouse` | `gaming-mice` | فأرات الألعاب |
| | | `Wireless Mouse` | `wireless-mice` | فأرات لاسلكية |
| | | `Bluetooth Mouse` | `bluetooth-mice` | فأرات بلوتوث |
| | | `Office Mouse` | `office-mice` | فأرات مكتبية |
| | | `Microphones & Audio` | `microphones-audio` | الميكروفونات والصوتيات |
| | | `Networking & Docks` | `networking-docks` | الشبكات وقواعد التوصيل |
| **Build a PC** (`تجميع حاسوب`) | `build-a-pc` | `Processors` | `cpu` | المعالجات |
| | *(Shown after Peripherals)* | `Graphics Cards` | `gpu` | بطاقات الرسوميات |
| | | `Motherboards` | `motherboard` | اللوحات الأم |
| | | `Memory (RAM)` | `ram` | الذاكرة العشوائية |
| | | `NVMe & SSD Storage` | `storage` | وحدات التخزين |
| | | `Power Supplies` | `psu` | مزودات الطاقة |
| | | `PC Cases` | `case` | صناديق الحاسوب |
| | | `Cooling` | `cooling` | التبريد |

---

## 6. ERPNext Master Data — OEM-Prioritized Brands Registry (59 Brands)

Create under **Stock → Brand** (exact match to `/src/lib/erpnextSchemaRegistry.ts`). Primary OEM system, printer, imaging, and storage brands **always rank ahead** of PC-DIY and peripheral brands across all dropdowns, filter sidebars, and brand directories:

| Tier | `custom_brand_tier` | `custom_priority` | Brand Names (`Brand.name`) |
| :--- | :---: | :---: | :--- |
| **Tier 1 — Primary OEM** | `oem` | `1 – 15` | `HP`, `Dell`, `Lenovo`, `MSI`, `Brother`, `Konica Minolta`, `ADATA`, `SanDisk`, `Canon`, `Epson`, `Samsung`, `LG`, `Acer`, `Apple`, `APC` |
| **Tier 2 — Enterprise / Office OEM** | `oem` | `16 – 48` | `Xerox`, `Kyocera`, `Ricoh`, `Lexmark`, `Zebra`, `Fujitsu`, `Intel`, `AMD`, `Kingston`, `Western Digital`, `Seagate`, `BenQ`, `AOC`, `ViewSonic`, `Microsoft`, `Fellowes`, `Rexel`, `HSM`, `Dahle`, `Aurora`, `Eaton`, `CyberPower`, `Vertiv`, `Tripp Lite`, `FSP`, `Logitech`, `TP-Link`, `Ubiquiti`, `Cisco`, `Jabra`, `Poly`, `Anker`, `UGREEN` |
| **Tier 3 — PC-DIY & Peripheral** | `peripheral` | `81 – 91` | `ASUS`, `Corsair`, `be quiet!`, `Fractal Design`, `Noctua`, `Razer`, `HyperX`, `Keychron`, `Shure`, `Rode`, `Audio-Technica` |

---

## 7. ERPNext Reports to Create & Configure (Routing & Operations)

> **Routing Note:** The security middleware (`middleware/src/server.ts`) fetches live storefront data via allowlisted `/api/resource/*` REST endpoints (never exposing ERPNext Desk or raw SQL reports to shoppers). You do **not** need custom ERPNext Reports just to start `/api/store/*` routing. However, creating the **operational ERPNext Reports** below gives your staff and middleware monitoring complete visibility over Tripoli stock, live discounts, and storefront Sales Orders.

### A. Built-In ERPNext Reports to Enable (No Code Required)
1. **Stock Balance** *(Stock → Stock Reports)* — Filter to `Warehouse = Main Warehouse - RTQ` to audit real-time sellable vs. reserved quantities matching `Bin`.
2. **Item Prices** *(Selling → Reports)* — Verify both `Standard Selling USD` and `Standard Selling LYD` selling price lists are populated for every active sales item.
3. **Sales Order Analysis** *(Selling → Reports)* — Track pending, packing, dispatched, and delivered storefront orders.
4. **Sales Analytics** *(Selling → Reports)* — Break down revenue by `Item Group` (the 9 departments) and `Brand`.

### B. Custom ERPNext Reports to Create (*Build → Report → New*)

| Report Name | Report Type | Ref DocType | Purpose | Key Columns / Filters |
| :--- | :--- | :--- | :--- | :--- |
| **`Ratiq Storefront Catalog Readiness`** | Query / Script Report | `Item` | Audits active sales items before they appear on the site (flags missing Arabic name, missing USD/LYD `Item Price`, missing image, or missing `Ratiq Item Technical Spec`) | `item_code`, `item_name`, `custom_name_ar`, `item_group`, `brand`, `usd_price`, `lyd_price`, `tripoli_available_qty`, `has_image`, `specs_count` |
| **`Ratiq Active Offers & Discounts`** | Query / Script Report | `Pricing Rule` | Lists every currently active discounted item appearing in the **عروض (Offers)** tab (`Pricing Rule` discounts + `Item Price < standard_rate` markdowns) | `item_code`, `item_name`, `pricing_rule`, `discount_type`, `base_price_usd`, `offer_price_usd`, `offer_price_lyd`, `valid_from`, `valid_upto`, `tripoli_qty` |
| **`Ratiq Online Orders Fulfillment`** | Query / Script Report | `Sales Order` | Tracks storefront orders by Libyan city, payment method (`COD` / `Bank Transfer`), and delivery stage | `sales_order`, `transaction_date`, `customer`, `custom_delivery_city`, `custom_delivery_district`, `custom_store_payment_method`, `custom_payment_status`, `currency`, `grand_total`, `per_delivered`, `status` |
| **`Ratiq Tripoli Low Stock Alert`** | Query Report | `Bin` | Alerts procurement when storefront items in `Main Warehouse - RTQ` drop below reorder threshold (`actual_qty - reserved_qty <= 3`) | `item_code`, `item_name`, `item_group`, `brand`, `actual_qty`, `reserved_qty`, `available_qty` |

*(Optional Middleware Integration: If you later build an internal admin dashboard behind the middleware, expose these reports strictly behind an admin-authenticated middleware route calling `POST /api/method/frappe.desk.query_report.run` with an allowlist of report names.)*

---

## 8. Least-Privilege ERPNext API Role (Middleware Security)

Create a dedicated ERPNext Role **`Ratiq Storefront Middleware`** and assign it to a single dedicated API User (never use `Administrator` keys in `.env`):

| DocType | Read | Create | Write | Submit | Cancel / Delete |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `Item`, `Item Group`, `Brand`, `Item Price`, `Bin`, `Currency Exchange` | **Yes** | No | No | No | No |
| `Website Slideshow`, `Website Slideshow Item` | **Yes** | No | No | No | No |
| `Pricing Rule`, `Pricing Rule Item Code`, `Pricing Rule Item Group`, `Pricing Rule Brand` | **Yes** | No | No | No | No |
| `Ratiq Item Technical Spec`, `Ratiq Compatibility Rule`, `Ratiq Libya Shipping Zone` | **Yes** | No | No | No | No |
| `Customer`, `Contact`, `Address`, `Ratiq Saved Wishlist` | **Yes** | **Yes** | **Yes** | No | No |
| `Sales Order` | **Yes** | **Yes** | **Yes** | Optional | No |
| `Delivery Note`, `Sales Invoice` | **Yes** | No | No | No | No |
| Accounting / HR / Buying / Payroll / System Settings | **No** | **No** | **No** | **No** | **No** |

---

## 9. Complete Frontend UI → Middleware API → ERPNext Reference (All Fetchable Fields, Buttons, Tags & Labels)

Every fetchable **field**, interactive **button**, status/category **tag**, and localized **label** across the Ratiq storefront maps exclusively to the middleware (`/api/store/*`) or bilingual UI state (`i18n.ts`):

### A. Global Header, Navigation Strip, Drawers & Search Overlay
| UI Element / Area | Kind | Label / Display Text (`EN / AR`) | Middleware API Endpoint | ERPNext Source / Client Behavior |
| :--- | :--- | :--- | :--- | :--- |
| Currency Market Disclaimer Strip | Label | *Notice: Prices are subject to adjustment...* / *تنويه: الأسعار قابلة للتحديث...* | — | Static notice bar (`#181224`) matching dark strip theme |
| Brand Logo Button | Button | `RATIQ · رتق` | — | Navigates to `home` |
| Search by Item Group Dropdown + Submenu Arrow | Button + Menu | `All Item Groups` / `كل مجموعات الأصناف` + 9 parent groups + child arrows | `GET /api/store/item-groups` | `Item Group` (`name`, `parent_item_group`, `is_group`, `custom_name_ar`, `custom_slug`). Hover (`md+`) or tap arrow (`< md`) opens child subcategories. |
| Header Search Bar & Live Dropdown | Field + Results | `Matching Item Groups`, `Categorize by Brand`, product hits (`itemCode`, `brand`, `price`) | `GET /api/store/catalog`, `GET /api/store/item-groups`, `GET /api/store/brands` | Client-side indexed search over sanitized catalog, Item Groups, and Brand registry |
| Quick Search Modal Trigger (`⌘K` / `/`) | Button | `⌘K` | `GET /api/store/catalog`, `GET /api/store/item-groups`, `GET /api/store/brands` | Opens `SearchOverlay` modal |
| Sign In / Account Button | Button | `Sign In / تسجيل الدخول` *(guest)* or user first name *(signed in)* | `GET /api/store/auth/me` *(session state)* | Opens `AuthPage` when guest; navigates to `AccountPage` when signed in |
| Wishlist Header Button & Drawer | Button + Tag | `Wishlist (N)` / `المفضلة (N)` + per-item `Add to Cart` / `Remove` buttons | `GET /api/store/catalog` *(+ planned `/api/store/wishlist`)* | Displays saved SKUs (`Ratiq Saved Wishlist` planned) |
| Cart Header Button & Drawer | Button + Controls | `Cart (N)` / `السلة (N)`, `+`/`-` qty, `Remove`, `Subtotal`, `Proceed to Checkout` | `GET /api/store/catalog` | Computes live totals from catalog prices + variant deltas (`#181224` in light mode) |
| **All** Burger Button & Drawer | Button + Drawer | `All` / `الكل` → `Item Groups & Brands`, `Search Item Groups`, `Full Catalog`, `Browse by Brand`, 9 parents/46 children, top 20 Brands | `GET /api/store/item-groups`, `GET /api/store/brands`, `GET /api/store/catalog` | Live item counts per group derived from `/api/store/catalog`; brands ordered by `custom_priority` |
| **Home** Tab | Button | `Home` / `الرئيسية` | — | Navigates to `LandingPage` |
| **Offers (`عروض`)** Tab | Button | `Offers` / `عروض` | `GET /api/store/offers` | Navigates to `CatalogPage` with `salesOnly = true` and fetches all discounted ERPNext items (`Pricing Rule` + markdowns) |
| **Catalog** Tab | Button | `Catalog` / `المتجر` | `GET /api/store/catalog` | Opens full catalog |
| **Currency** Toggle | Button Group | `LYD` \| `USD` | `GET /api/store/catalog` (`lydRate`, `priceUsd`, `priceLyd`) | Switches active currency from `Item Price` (`Standard Selling LYD` / `USD`) |
| **Language** & **Theme** Toggles | Buttons | `العربية` / `English` · `Light` / `Dark` | — | Toggles RTL/LTR (`dir="rtl"\|"ltr"`) and dark/light CSS variables |

### B. Homepage (`LandingPage.tsx`) — Slideshow, Featured & Brands
| UI Element / Area | Kind | Label / Tag / Fetchable Field | Middleware API Endpoint | ERPNext Source / Behavior |
| :--- | :--- | :--- | :--- | :--- |
| `21:9` Promotion Slideshow Image | Fetchable Media | Slide image (`aspect-[21/9]`), placeholder when absent | `GET /api/store/slideshow` → `GET /api/store/media?path=/files/...` | `Website Slideshow Item.image` streamed via server proxy |
| Slideshow Category Tag | Dynamic Tag | `News / أخبار رتق` · `Promotion / إعلان` · `Sales Announcement / عروض وتخفيضات` | `GET /api/store/slideshow` (`slides[].tag`) | Auto-inferred by `middleware/src/server.ts` from slide `heading`, `description`, and `url` |
| Slideshow Headline & Description | Fetchable Fields | `slides[].heading` (or `header`), `slides[].description` | `GET /api/store/slideshow` | `Website Slideshow Item.heading` / `.description` (fallback `Website Slideshow.header`) |
| Slideshow Banner Click + Arrows + Indicator Tabs | Interactive Buttons | Prev/Next chevrons, slide indicator tabs, banner click action | `GET /api/store/slideshow` (`slides[].url`) | Smart routes `/product/:sku` → Product page, `?itemGroup=` or group slug → Catalog group, `offers/sales/discount` or `tag === 'sale'` → **Offers (`عروض`)** |
| Thin Quick-Groups Stripe & CTA | Buttons | 9 main departments + `Browse Catalog` / `تصفح المتجر` | `GET /api/store/item-groups` | Filters `CatalogPage` by department `slug` |
| Featured Systems & Hardware Grid | Section + Cards | Up to 6 items where `featured === true` + `View Full Catalog` button | `GET /api/store/catalog` | `Item.custom_featured = 1` *(defaults `false` until custom field added)* |
| Categorize by Brand Directory | Section + Buttons | Manufacturer name (EN/AR), live item count, top 2 Item Groups covered | `GET /api/store/brands`, `GET /api/store/catalog` | `Brand.name`, `Brand.custom_name_ar`, `Item.brand`, `Item.item_group` |

### C. Catalog Page (`CatalogPage.tsx`), Product Cards & Product Detail Page (`ProductDetailPage.tsx`)
| UI Element / Area | Kind | Label / Tag / Fetchable Field | Middleware API Endpoint | ERPNext Source / Mapping |
| :--- | :--- | :--- | :--- | :--- |
| Page Title & Subtitle | Dynamic Heading | `Offers & Discounts` / `عروض وخصومات` *(when Offers active)* else `Hardware Catalog` | `GET /api/store/offers` or `/api/store/catalog` | Switches automatically on `salesOnly` |
| Quick Item Groups Tablist & Subcategory Strip | Tabs + Buttons | `All Products` → `Laptops` → ... → `Peripherals` → `Build a PC` + leaf subcategory chips (`All`, child name + `(count)`) | `GET /api/store/item-groups`, `GET /api/store/catalog` | `Item Group` tree matching `ERPNEXT_ITEM_GROUPS` |
| Categorize by Brand Strip & `Group by Brand` Button | Buttons + Toggle | `All Brands`, brand buttons (`(count)`), `Group by Brand` / `Grouped by Brand ✓` | `GET /api/store/brands`, `GET /api/store/catalog` | Uses OEM priority rank (`custom_priority`) and merges catalog + registry brands |
| Compatibility Filter Sidebar | Conditional Controls | `Compatible with component` dropdown *(Build a PC & Inks & Cartridges only, scoped to `selectedItemGroup`)* + `CPU Socket`, `Memory Standard`, `Form Factor`, `Minimum PSU Output` *(Build a PC only)* | `GET /api/store/catalog` + `GET /api/store/compatibility/:sku` | Uses `Item.custom_compat_profile_json`, Printer/Ink model code extraction (`Item.item_name`/`description`/`specs`), and `Ratiq Compatibility Rule` |
| Price Slider, Stock/Offers Checkboxes & Brand Checklist | Filter Fields | `Maximum Price`, `In Stock Only`, `Offers Only` (`عروض فقط`), `Filter brands...` + `Reset Filters` | `GET /api/store/catalog`, `GET /api/store/offers`, `GET /api/store/brands` | Filters by `priceUsd`/`priceLyd`, `stockQty > 0`, `onSale`, and `Brand` |
| Sort & Layout View Switcher | Select + Buttons | Sort: `Featured`, `Price: Low/High`, `Newest Release`; Views: `Grid`, `By Brand`, `Spec Table` | `GET /api/store/catalog` | Sorts by `custom_priority`, `priceUsd`, or `custom_release_year` |
| Product Card (`ProductCard.tsx`) | Card Fields & Tags | Image (`ProductImage`), Wishlist `Heart` button, `Brand · Item Group`, `SKU`, `nameEn/Ar`, top 2 key `specs`, `Verified Match` tag *(when compat active)*, stock tag (`In Stock` / `Low Stock (qty)` / `Out of Stock`), `· Sale / · عرض` tag, active price + strikethrough `originalPrice`, `Add to Cart` button | `GET /api/store/catalog`, `/api/store/offers`, `/api/store/media` | `Item`, `Item Price`, `Pricing Rule`, `Bin` (`Main Warehouse - RTQ`), `Ratiq Item Technical Spec` |
| Product Detail Page (`ProductDetailPage.tsx`) | Purchase + Tabs | Breadcrumb, `4:3` sticky image, `brand`, `category`, `itemCode`, `shortDescEn/Ar`, selectable `variants[]` buttons (`label` + final price), stock qty (`units left`), `Save Part`/`Saved` toggle, `Add to Cart`, `Filter Catalog by Compatibility` button, **Technical Specifications** table, **Compatible Hardware** tab (`compatibleCompanions` + category filter tabs) | `GET /api/store/catalog/:sku`, `GET /api/store/compatibility/:sku` | `Item` templates (`variant_of`), `Ratiq Item Technical Spec`, `Ratiq Compatibility Rule`, `Bin` |

### D. Checkout, Auth, Account, Orders & Footer
| UI Element / Area | Kind | Label / Tag / Fetchable Field | Middleware API Endpoint | ERPNext Source / Behavior |
| :--- | :--- | :--- | :--- | :--- |
| Checkout Address Form (`CheckoutPage.tsx`) | Form Fields + Select | `Fill from Saved Address`, `Full Name *`, `Libyan Mobile Number *`, `Email Address`, `City *`, `District`, `Street *`, `Delivery Notes` | `GET /api/store/shipping-zones` *(city list)* | Populated from `Ratiq Libya Shipping Zone` (fallback `LIBYAN_CITIES`) & `profile.addresses` |
| Checkout Payment Section | Radio Buttons + Label | Active: `Cash on Delivery (Libya)`, `Bank Transfer / Order Reservation`; Deferred notice: `Sadad`, `Tadawul`, `MobiCash` | `POST /api/store/orders` | Maps to `Sales Order.custom_store_payment_method`; electronic gateways deferred to Phase 2 |
| Checkout Summary & Confirm Receipt | Summary + Buttons | `Subtotal`, `Total Due` (`shipping = 0`), `Submit Order` button; Receipt: `Order Reference` (`orderId`), `Date`, `Total Due`, line items, `View Order History`, `Print Receipt` | `POST /api/store/orders` | Creates `Sales Order` (`Main Warehouse - RTQ`) with server-computed prices |
| Authentication Gate (`AuthPage.tsx`) | Forms + Buttons | Mode tabs (`Log In` \| `Sign Up` + `Forgot password?`), `Continue as guest`/Logo home button, `Password Strength` meter, Google Sign-In button, Language/Theme toggles | `GET /api/store/auth/google-config`, `POST /api/store/auth/register`, `POST /api/store/auth/login`, `POST /api/store/auth/forgot-password`, `POST /api/store/auth/reset-password`, `POST /api/store/auth/google` | Register syncs `Customer` to ERPNext when live; session stored in the HttpOnly `ratiq_session` cookie |
| Account Settings, Orders & Addresses (`AccountPage.tsx`) | Tabs, Orders, Forms | `Settings & Profile`, `Saved Addresses (N)`, `Open Order History`, `Save Profile`, `Sign In / Sign Out`, Order filter tabs (`All`, `Active`, `Delivered`, `Cancelled`), `OrderStatus` tags (`Confirmed`, `Packing`, `Dispatched`, `Delivered`, `Cancelled`), 4-step progress tracker, `Reorder Items`, Add Address form (`Address Label` / `اسم العنوان`, `City`, `District`, `Street *`, `Phone`), `Set Default`, `Delete` | `GET /api/store/orders`, `POST /api/store/auth/logout` *(+ planned `/api/store/customer`, `/api/store/addresses`)* | Maps `Sales Order` + `Delivery Note` lifecycle; address & profile changes queued for ERPNext `Customer`/`Contact`/`Address` persistence |
| Footer (`Footer.tsx`) | Links, Info & Modals | Horizontal `BrandMark`, Social links, Customer Service buttons (`Order Tracking`, `Addresses`, `Compatibility`, `Warranty`), Call Us (`+218 91-084-8873`, `+218 91-586-0309`, `sales@ratiq.ly`, Hours), Policies modal (`Privacy`, `Return & Warranty`, `Terms`, `Currency Pricing Policy`), Copyright & Disclaimer | — | Static storefront legal/contact info & navigation triggers |

---

## 10. ERPNext Webhook Setup (Optional — Instant Cache Refresh)

To keep Tripoli stock, `Pricing Rule` offers, `Website Slideshow` banners, and dual-currency prices accurate within 1 second while maintaining 60s TTL caching:
1. In ERPNext go to **Integrations → Webhook → New**.
2. Create webhooks on `Item`, `Item Price`, `Pricing Rule`, `Website Slideshow`, and `Bin` (`on_update` / `after_insert`).
3. Target `POST https://<your-middleware-domain>/api/store/cache/invalidate` with a shared HMAC-SHA256 header (`X-Ratiq-Webhook-Signature`) verified strictly server-side before clearing `catalogCache` and `slideshowCache`.
