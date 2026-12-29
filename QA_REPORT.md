# DayBasket v1.1 – QA review and fix report

**Date:** 24 December 2026  
**Environment:** Local Node.js 24 / SQLite, isolated synthetic data. This report describes the local sandbox.  
**Result:** All executed regression suites passed. The reviewed version is a functional ecommerce QA sandbox; no actual payment gateway or courier is connected.

## Defects and improvements

| ID | Severity | Module | Finding | Fix / retest |
|---|---|---|---|---|
| DB-01 | High | Cart / promotions | Removing the final item did not clear the stored coupon; a rebuilt basket could inherit it. | Clears coupon and checkout token on empty cart. Browser confirmed FRESH50 applied at ₹636, total ₹586, then removed last item and re-added rice: coupon blank, total ₹184. |
| DB-02 | High | Customer accounts | Cart and saved products shared the same local storage across the two test accounts. | Customer-specific local storage; stale-account API guard. Browser QA1 added a product; QA2 saw empty basket and no orders. |
| DB-03 | High | Checkout | Request token regenerated after navigation/reload, increasing duplicate-order risk; reusing a token with altered details could return an unrelated previous result. | Persisted request fingerprint/token, exact same-request replay only, conflicting payload rejected. Concurrent HTTP test received one 201 and one 200 with the same order ID. |
| DB-04 | High | Admin authentication | Logout cleared the browser cookie but did not revoke an already-issued token. | Random, hashed server-side sessions with expiry, user binding, and deletion at logout. Replayed token rejected after sign-out. |
| DB-05 | High | Product management | Admin edits could overwrite intervening product or stock changes. | Atomic stock/revision match; stale editor returns 409. Inventory journal records real adjustments only. |
| DB-06 | High | Fulfillment | Concurrent transitions could write extra audit entries when the winning transition was already applied. | Conditional transactional update; audit/event only on successful transition. Two concurrent cancellation requests returned 200 and 409; one cancellation event and one stock restore after restart. |
| DB-07 | High | Pricing | A quote could become stale when delivery fee or coupon rules changed before the order transaction. | SQL trigger validates delivery, coupon and order total at insert; item trigger verifies current prices and stock. Stale checkout rejected. |
| DB-08 | Medium | Catalog and product detail | Inherited object property names could be interpreted as product IDs. | Map/own-property validation, not-found handling and regression tests for unknown IDs. |
| DB-09 | Medium | Navigation and merchandising | Mega-menu product links used seed records; newly added or recategorized products could be missing; home shelves could become stale. | Category menu rebuilt from current catalog; homepage shelves use current category/deal criteria. Browser created 'QA Synthetic Fruit' and confirmed it appeared in the mega menu and product detail. |
| DB-10 | Medium | Search and filtering | Filter/sort URL was not consistently saved; reload could lose selection. | URL reflects category, search, flags and sort. Browser search for rice returned one result and updated query while preserving category. |
| DB-11 | Medium | Catalog display | Equal MRP and sale price could show a misleading 0% discount and struck-through identical price. | Discount badge/strike-through shown only for a genuine reduction. Browser-created equal-price SKU displayed no discount. |
| DB-12 | Medium | Accessibility | Quantity button focus could disappear when cart controls re-rendered; product remove and coupon remove labels were ambiguous. | Restores focus, distinct accessible remove labels, cart drawer open/close tested after scrolling; body overflow restored. |
| DB-13 | Medium | Checkout form | Errors were not associated to their individual fields; could remain after editing. | Field-level aria-describedby and status, errors clear on input. Browser rejected blank fields and accepted synthetic valid values. |
| DB-14 | Medium | Admin UI | Navigating rapidly or back/forward could leave stale screen results; CSV formula-like values were not escaped after leading whitespace. | Navigation request guard, hash-change navigation, mobile menu ARIA state, CSV prefix protection. |
| DB-15 | Medium | Local release | Browser could cache stale JS/CSS after code changes and restart. A failed catalog load could leave unusable static controls. | Revalidate JS/CSS/HTML; catalog failure visibly reported; affected controls disabled. |
| DB-16 | Low | SEO/content | Admin meta description absent; My Orders metadata still described local-only summaries; sandbox copy and delivery message could diverge. | Complete title/description, corrected copy, sandbox noindex, dynamic threshold. Static audit passed on all seven HTML pages. |
| DB-17 | Low | Local server security | Local account route accepted unsupported methods/unsafe object keys; stale tab could act under a switched identity. | Strict account allowlist, method checks, origin and known loopback host checks, synthetic account assertion. |

All fixes are in the v1.1 local release. The preview database was deliberately separate from the downloadable package.

## Regression evidence

| Test group | Result | Evidence |
|---|---|---|
| API regression | PASS | 57 response checks plus associated state assertions: authentication, quote validation, checkout, idempotency, stock/price rules, SKU validation, catalog management, coupons, delivery, status transitions and reporting. |
| Local HTTP | PASS | Real loopback server: storefront/admin routes; sign-in and revocation; customer isolation; simultaneous same-key orders and cancellations; persisted order/status/stock after two restarts; cross-origin rejection. |
| Upgrade / data preservation | PASS | v1 database fixture migrated to v1.1; existing order, product, stock and local admin code preserved. |
| Browser | PASS | Desktop storefront nav, mega menu, cart after scroll, coupon/reset, checkout required validation, synthetic order, tracking and cancellation, admin dashboard/order details, product creation, inventory journal, customers, coupons, delivery settings, activity log, and test account switch. |
| Source / static HTML | PASS | 7 pages with unique IDs, nonempty title/meta description, labeled static form inputs, resolved local links/assets; 219 image occurrences, zero missing alt attributes. Empty alt attributes were decorative/redundant icons. Two admin H1s belong to mutually exclusive login and dashboard states. |
| Release package | PASS | Build and tests executed using Node.js 24; ZIP excludes private deployment config, local admin secrets, runtime SQLite files and synthetic QA orders. |

## Metadata audit (final static HTML)

| Page | Title | Title chars | Meta description | Description chars |
|---|---|---:|---|---:|
| /admin.html | DayBasket \| Admin Console | 25 | Manage DayBasket products, stock, orders, customers, discounts and delivery settings. | 85 |
| /checkout.html | Checkout \| DayBasket | 20 | Review your basket and place a simulated order without real payment or delivery. | 80 |
| /help.html | Help and FAQ \| DayBasket | 24 | Learn about this simulated grocery shopping experience and privacy. | 67 |
| /index.html | Fresh groceries, everyday essentials \| DayBasket | 48 | DayBasket grocery storefront concept. Explore fresh produce, dairy, pantry and everyday essentials. | 99 |
| /orders.html | My orders \| DayBasket | 21 | Track database-backed sandbox orders, fulfillment and cancellations. | 68 |
| /product.html | Product details \| DayBasket | 27 | Explore product information and add sample grocery products to your basket. | 75 |
| /shop.html | Shop groceries \| DayBasket | 26 | Search and filter a sample quick-commerce grocery assortment. | 61 |

## Release scope and remaining limitations

- This is a sandbox. No real money collection, payment processing, courier tracking or production load test.
- Local desktop UI tested in the cloud browser; responsive rules reviewed, but actual iPhone/Android device and cross-browser tests were not possible here.
- Security checks cover the tested sandbox paths and are not an independent penetration test or accessibility certification.
- Windows-specific installation was not verified on a physical PC. Local HTTP and desktop browser flow were verified in the test environment.
- Local data and any hosted data are separate environments.
- Keep any old local-data folder backed up. Updating to v1.1 applies additive migrations; do not replace it with a blank database if you need your previous records.

## Run

Clone the repo, install Node.js 24 if needed, then double-click Start-DayBasket.bat. It launches localhost on port 3000. The generated local admin code appears in the terminal. Read README.md for upgrade instructions and test commands.

## 2026-12-27 — v1.5.1 exploratory QA and retest

Tested the v1.5.0 GitHub main source and live Netlify read-only routes, then tested fixes in a separate local SQLite database with fictional orders. No live records or delivery settings were modified.

| ID | Severity | Reproduction | Original result | Fixed result |
|---|---|---|---|---|
| DB-QA-01 | High | Open checkout and storefront in same-origin tabs. Change Kolkata to Delhi in storefront and add an item. | Checkout shows Kolkata while basket syncs and saved location is Delhi. | Checkout shows Delhi, keeps entered address and blocks the first submit for delivery-address review. No order created before review. |
| DB-QA-02 | Medium | Place three test orders with mixed statuses, filter Placed and export CSV. | One visible order but three rows in CSV. | One visible order and one CSV row; zero-result export is header-only. UTC timestamps explicitly labeled. Products/inventory/customer searches also use the visible filter. |
| DB-QA-03 | Medium | Set delivery fee to ₹0 and threshold to ₹499; add a ₹45 item. | Drawer asks to add ₹454 for free delivery, but actual charge is FREE. | Home and drawer indicate free delivery on all baskets without progress bar; charge remains correct. |

Retest: 34/34 browser and API-backed flow scenarios passed including 99 rendered viewport checks (320–1920 px; 77 public/login and 22 authenticated admin). 81 core API checks, 24 Netlify adapter checks, local HTTP concurrency/persistence, migration, password-reset and 16 static WebP checks passed. Inventory test: 20 → 70 persisted, +50 history row. COD/card/UPI remain sandbox; no real payments or delivery. Live pre-fix smoke: 7 pages, 3 public endpoints, 16 images returned 200; 3 protected APIs denied anonymous access (403); invalid page returned 404. Live admin login and live order writes were not repeated during this pass.

Remaining demo limits: guest history is browser-cookie scoped, no payment gateway or courier integration, notification centre not implemented, online Blob SQLite database capped at 4 MiB. Orders/customer views are limited to latest 500 records and movement history to latest 200 across SKUs. Export is not a full backup. Physical iOS/Android device certification, penetration testing and production load testing are outside this pass.

## v1.6.0 — notifications and staged provider adapters (2026-12-27)

- Added persistent customer/order and admin new-order/cancellation/stock notifications, scoped read/unread and link-to-record actions. Existing stores migrate additively, with no historical notifications fabricated. The stored events are generated in the same database transaction as order status/stock changes; duplicate request retries do not duplicate notifications.
- Browser test on a fresh isolated local database: 40/40 flow scenarios passed; 107 rendered viewport layouts (99 previous plus 8 notification layouts). Includes customer/admin Mark as read, Mark all as read, filter, deep-links, protected integration readiness and unchanged checkout/stock flows. Provider API calls were mocked; no actual provider, payment, dispatch or live personal data.
- Provider test-mode adapters: Razorpay checkout/order verification/refund; Borzo quotes/explicit test booking/tracking/cancellation/callback. Live modes hard-disabled; readiness display only. No real gateway capture, webhook handling endpoint, dispatch or production configuration in this version. See INTEGRATIONS.md.

## v1.7.0 — delivery location and PWA (2026-12-27)
- New location QA: **62/62 API checks** in an isolated Netlify-style database, including admin-only zone writes, cross-origin rejection, enabled/disabled and PIN-only mode, invalid coordinate/PIN, wrong city, missing pin, outside radius, within-zone distance surcharge and free threshold, stale fee rejection, order idempotency and location replay mismatch, scoped order access, persistence, cancellation stock restore, and browser-key format gating.
- Added a migration preserving existing orders and recording optional pin, distance, and zone per new order. Checkout validates the server-calculated quote; SQL checks policy/pricing snapshots and fee totals within the order transaction.
- Browser regression: **50/50 scenarios**, including 8 new location flows, 2 PWA flows, all earlier checkout/admin/notification flows, and **119 responsive viewport checks** (320–1920px). Simulated GPS permission denial/success, local saved address/reload/clear, admin zone activation and unsupported PIN/radius, checkout ₹31 delivery for ₹25 base + ₹6 distance example, stored order pin, and service worker activation verified. Separately opened an actual OpenStreetMap demo view for Kolkata, visually confirmed tiles rendered, and clicked a pin to populate coordinates. No real customer data or live orders used.
- **32/32 PWA checks**: standalone manifest, PNG icon sizes and Apple icon, per-page markup, service worker MIME, offline shell and exclusion of dynamic identity/admin/catalog/order/API requests. Active root-scope service worker and offline shell confirmed in Chromium preview. Physical Android/iPhone installation was not tested on devices; native store release and browser push are not implemented.
- Regression: 81 commerce API, 24 Netlify API, 55 notifications API, 36 mocked integration checks, local HTTP and restart/concurrency, local admin reset, old database upgrade, static assets all pass.
- Google Places optional browser-key configuration is implemented but no Google key or billing is enabled. Real Google suggestions/reverse geocoding, a real store address, actual courier serviceability and driving distance are not verified; manual GPS/PIN/map picker remains usable. Central Kolkata example is prefilled with enforcement off until the store admin enables it.

## v1.8.0 — DayBasket Originals (29 December 2026)
- 12 illustrative region-specific ingredient-kit SKUs added alongside the existing 16 grocery products. Unique WebP assets, editable stock, price, search, category, mega menu, home shelf and item detail, no existing SKU changes. See CATALOG_RESEARCH.md for scope and competitor evidence. No claim of exclusive products or verified real supply.
- Isolated browser retest **50/50 checks passed** across 320, 390, 768, 1024 and 1440 CSS px: homepage shelf, mega menu, quick access, category filters, all 12 correctly named loaded image paths, product details, search, basket and checkout, PWA markup and no page-level horizontal overflow. Physical Android/iOS testing not performed.
- API regression **143 checks passed** (81 prior + 62 Originals checks: quote, reserve and cancel for each kit, catalog and admin category/assets). 24 Netlify, 55 notifications, 62 location, 32 PWA, 36 mocked provider checks, local admin reset, local persistence and upgrade tests all passed. All 28 seed assets have distinct hashes and valid WebP signatures. Migration only inserts missing demo SKU IDs and preserves existing stock/orders/password.
- No new APK/IPA, production writes, real supplier, courier or payment activity. Netlify production deploys were paused for exhausted free credits at last dashboard verification. Do not unpublish or roll back to an older asset build against the migrated database blindly: previous frontends do not include the new SKU images or admin category. Verify private backup, migration/rollback compatibility and deployment SHA before publishing.

## v1.8.1 — inline admin order status (29 December 2026)
- **23/23 isolated browser checks**: row dropdown reflects saved status and allowed next states; selecting opens item/quantity/price/total review; Go back and X do not write; Confirm advances only the target order; filtered list updates with retained search/status and preserved View; stale request is rejected, list refreshed; rapid close/reopen is safe; cancellation warning and final-state disabled select; desktop, 768px tablet and 390px phone layouts and sticky View verified.
- **158 core API checks**, **28 Netlify adapter checks**, 55 notification, 32 PWA checks, local HTTP/restart and upgrade regressions pass. Stale expected_status rejected, invalid skips rejected, unauthorized updates denied, simultaneous cancellation permits one write and restores stock exactly once. Existing View transitions remain compatible. No live order or database mutation; no new native build.
