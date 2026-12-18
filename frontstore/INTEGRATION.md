# Storefront ↔ Ratiq API integration

The storefront is a **React + Vite SPA**. It has no ERPNext code and no
ERPNext credentials. Every server call goes through the standalone
middleware/BFF in `../middleware`, which owns the ERPNext boundary and exposes
only `/api/store/*` DTOs.

```
browser ──/api/store/*──► middleware (:4000) ──/api/method/ratiq.api.*──► ERPNext (:8000)
```

The browser bundle contains no `ERPNEXT_URL`, API key or secret. In dev, Vite
proxies `/api` to the middleware; in production the static host must proxy
`/api/store/*` to the same service.

## Run it

```bash
# 1. ERPNext
cd /home/moha/work/OnlyPCshop/bench
source ../ops/env.sh
bench start                       # http://localhost:8000

# 2. Middleware (separate terminal)
cd /home/moha/work/OnlyPCshop/middleware
cp .env.example .env              # fill ERPNEXT_API_KEY / ERPNEXT_API_SECRET
npm install
npm run dev                       # http://localhost:4000

# 3. Storefront (separate terminal)
cd /home/moha/work/OnlyPCshop/frontstore
npm install --legacy-peer-deps    # repo pins esbuild 0.25, Vite 8 wants >=0.27
npm run dev                       # http://localhost:5173
```

The checkout flow is guest-first. Placing an order submits a real ERPNext
Sales Order via `ratiq.api.checkout.place_order`.

### Password-reset e-mail in development

Password reset e-mails real 6-digit codes with `frappe.sendmail`, so ERPNext
needs an outgoing mail transport. For local development, run the bundled SMTP
sink and point the site at it once:

```bash
# 4. Development mail sink (separate terminal)
node ../ops/dev-mail-sink.mjs       # 127.0.0.1:1025, writes ops/dev-mail/*.eml
../ops/setup_dev_mail.sh            # configure shop.localhost to use it
```

If no outgoing account exists, `request_password_reset` returns
`email_not_configured` instead of claiming a code was sent. On a real
deployment, configure an Email Account in Desk (or `mail_server` / `mail_port`
in `site_config.json`) rather than disabling the check.

## What is wired

| Storefront route | Middleware route | Ratiq API |
|---|---|---|
| – | `GET /api/store/health` | `health.ping` |
| – | `GET /api/store/context` | `site.get_context` |
| catalogue bootstrap | `GET /api/store/catalog` | catalogue reads (cached 60 s) |
| product detail | `GET /api/store/catalog/:sku` | catalogue reads |
| navigation | `GET /api/store/item-groups` | `Item Group` |
| brand directory | `GET /api/store/brands` | `Brand` |
| checkout zones | `GET /api/store/shipping-zones` | `delivery.list_zones` (one row per city) |
| cart totals | `POST /api/store/quote` | `checkout.quote` |
| place order | `POST /api/store/orders` | `checkout.place_order` |
| create account | `POST /api/store/auth/register` | `auth.register` + `/api/method/login` |
| sign in | `POST /api/store/auth/login` | `auth.resolve_login_email` + `/api/method/login` |
| session restore | `GET /api/store/auth/me` | cached Frappe session |
| sign out | `POST /api/store/auth/logout` | `/api/method/logout` |
| forgot password | `POST /api/store/auth/forgot-password` | `auth.request_password_reset` (e-mail) |
| reset password | `POST /api/store/auth/reset-password` | `auth.reset_password` |
| account profile | `GET /api/store/customer` | `account.get_profile` |
| update profile | `POST /api/store/customer/profile` | `auth.update_profile` |
| address book | `GET/POST /api/store/customer/addresses` | `account.list_addresses` / `create_address` |
| edit/delete address | `PUT/DELETE /api/store/customer/addresses/:name` | `account.update_address` / `delete_address` |
| default address | `POST /api/store/customer/addresses/:name/default` | `account.update_address` |
| product images | `GET /api/store/media/*` | authenticated file proxy |

The browser keeps an opaque Bearer token; the middleware maps it to a real
ERPNext `sid` + CSRF token, so profile and address writes are attributed to the
signed-in Website User. Accounts, passwords, Customers and Addresses therefore
live in ERPNext, not in middleware memory.

The middleware keeps a 60 s catalogue cache and falls back to the bundled
sample catalogue if ERPNext is unreachable, so the UI still renders during
backend restarts. Checkout is never faked: if ERPNext is not configured the
middleware returns `503`.

## Mapping notes

- Prices are authoritative in **LYD**. The UI's USD value is derived at
  `LYD / ERPNEXT_FALLBACK_LYD_RATE` for display only.
- `CatalogItem.category` is inferred from the ERPNext Item Group; `itemGroup`
  keeps the live parent group name and `subItemGroups` lists the leaf Sub Item
  Groups selected on the Item form. Live groups are merged under the curated
  department tabs so navigation keeps working with flat ERP data.
- `CatalogItem.tags` comes from ERPNext `Item._user_tags` (plain values such as
  `AM5`, `ATX`, `850W`, `UHD`, `15.6 Inch`). The middleware derives the
  `compatibility` profile from those tags (`middleware/src/lib/specTags.ts`), so
  the Compatibility Filter and the free tag filter are driven by the same Desk
  data. Tags supplement the Item Group tree; they do not replace it.
- Delivery zones are collapsed to one entry per city (lowest fee). The
  middleware resolves the city back to a real `Delivery Zone` for both
  `checkout.quote` and `checkout.place_order`, so the cart preview matches the
  server total.
- Order status maps `order_stage` → storefront status:
  `Draft/Pending Payment/Confirmed → confirmed`, `Picking → packing`,
  `Dispatched → dispatched`, `Delivered/Closed → delivered`,
  `Cancelled/Expired/Returned → cancelled`.
- The raw Ratiq order payload (including `tracking_token` and bank-transfer
  `payment_instructions`) is returned under `ratiq` on the order response.

## Verified

```bash
curl -s http://localhost:4000/api/store/health
curl -s http://localhost:4000/api/store/catalog | head -c 300
curl -s http://localhost:4000/api/store/shipping-zones
curl -s -X POST http://localhost:4000/api/store/quote \
  -H 'Content-Type: application/json' \
  -d '{"items":[{"itemCode":"DEMO-WEBCAM-1080P","quantity":1}],"city":"Tripoli"}'
cd ../middleware && npm run typecheck
cd ../frontstore && npm run lint && npm run build
```

## Not linked yet

1. Customer order history and guest order tracking (`orders.track`).
2. Bank-transfer instructions screen (`payments.get_instructions`).
3. OTP flow for high-value COD (`auth.request_otp` / `verify_otp`).
4. Newsletter endpoints.
5. Staff/admin dashboard (`ratiq.api.admin.*`).
