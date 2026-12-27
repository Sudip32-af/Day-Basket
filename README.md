# DayBasket v1.6.0 – QA-reviewed local development package

This is a standalone local copy of DayBasket's navy/coral ecommerce storefront, admin console and commerce API. No cloud access, account connection, hosted admin password, npm installation or third-party payment/courier setup is needed.

## Start on Windows
1. Install **Node.js 24 or later** from https://nodejs.org/ (if not already installed).
2. Clone or download this repository to a local folder, e.g. `C:\Projects\Day-Basket`.
3. Double-click **Start-DayBasket.bat**. Keep the terminal window open.
4. Open the storefront at **http://127.0.0.1:3000/**, and the admin at **http://127.0.0.1:3000/admin**.
5. Sign in with **Login ID: admin** and the randomly generated **Admin password** shown in the terminal. The password is retained in `local-data/admin-code.txt` on that computer only. Existing local passwords are preserved. Neither password nor database is committed to GitHub.

Alternatively, open the extracted folder in VS Code, open its terminal, and run `npm.cmd start` on Windows PowerShell (or `npm run build` followed by `node local/server.mjs`). Stop using Ctrl+C. No dependencies must be downloaded.

### Reset your local admin password
Stop the server with Ctrl+C and run `npm.cmd run admin:reset`. It generates a new private password, prints the login ID and password, and invalidates existing admin sessions. Use `npm.cmd run admin:reset -- --choose-password` to enter your own password interactively (12–200 characters, no surrounding spaces). Start again with `npm.cmd start`. Products, orders and stock are preserved. Never share your local password or commit local-data.

### Test users
- http://127.0.0.1:3000/local-account lets you switch between two synthetic test customers.
- Orders are isolated by simulated user; switching also clears the admin session.
- This adapter runs only on loopback. It is deliberately NOT production authentication and should never be exposed to a public network.

## Main flows
- Customer: browse the live department mega menu (category previews, stock, price and offers filters, featured products, keyboard and touch controls) → search/filter → add item → change quantities → coupon → checkout with fictional information and COD / Card / UPI sandbox payment selection → My orders → tracking or cancellation.
- Administrator: sign in → dashboard → add/edit/archive product → stock movements → orders → Confirmed → Packed → Out for delivery → Delivered. Cancellation releases stock; invalid status transitions are refused. Manage coupons, delivery fees, customers, audit log, and CSV exports.
- Card and UPI options simulate payment only; no sensitive financial details are requested. Real payments, real delivery, externally linked stock and actual courier integration are not included. Use synthetic test data only.

## Updating from the previous Windows ZIP

Stop the existing local server. Back up its entire `local-data` folder before updating. Clone the current main branch into a new folder, then copy the old `local-data` directory into the new folder before starting. The migration preserves existing products, orders, stock, and admin code. The old shared browser basket is isolated by account in v1.1; you may need to rebuild an existing unsubmitted basket.

## Persistent local data
`local-data/daybasket.sqlite` starts with a clean seed of 16 products, example stock and FRESH50. Local orders and stock/setting changes remain after restarting. No production database records or credentials are included, and changes do not sync to the hosted site. Back up the entire local-data folder after stopping the server. To start a separate clean test database, stop the server and move the local-data folder to a backup location, then restart.

## Source folders
- `dist/`: editable HTML, JS, CSS and image assets, plus generated worker (built locally).
- `worker/index.js`: commerce API, authorization, order/stock rules.
- `drizzle/`: SQL schema and triggers.
- `local/server.mjs`: Node HTTP and SQLite adapter.
- `catalog.json`: original seed.
- `scripts/build-worker.mjs`: embeds frontend assets into worker.
- `scripts/test-commerce.mjs`: API regression checks (in-memory, isolated DB).

After editing frontend or Worker source, run `npm run build` before restarting the server. Run `npm test` to execute the regression checks without modifying your local database. Run `npm run test:local` for HTTP/concurrency/restart tests and `npm run test:upgrade` for the existing-data migration test. Run `npm run test:admin` for account provisioning, login and password resets. The existing Python `build.py` can regenerate the storefront HTML from its template (Python 3 is optional, not required to run).

### Alternative port
PowerShell: `$env:PORT="3001"; npm.cmd start`
Command Prompt: `set PORT=3001 && npm start`
Then open http://127.0.0.1:3001/.

This local QA setup is intended for personal development and testing, not production deployment.

## Responsive verification
The storefront and admin console use responsive phone, tablet and desktop layouts. Browser viewport checks at 320, 360, 390, 430, 768, 820, 834, 1024, 1180, 1440 and 1920 CSS pixels covered the home, shop, product, checkout, orders, help, admin login, dashboard and products views (99 layout checks). No page-level horizontal overflow was observed. Admin data tables and category navigation scroll within their own containers. These are browser viewport tests, not physical-device certification.

## Netlify deployment (online demo)
The Git-linked Netlify build runs `npm run build:netlify`. A serverless function serves `/api/*` and `/catalog.js` using the same commerce Worker and a private SQLite snapshot persisted in Netlify Blobs. Strong reads and conditional writes prevent lost updates. It is a bounded demo database (4 MiB), not a high-traffic production architecture. The online store is separate from localhost and the managed Site database. Browser order history is linked to a secure guest cookie, not a cross-device customer account. Admin credentials are salted/hashed in the private database; a one-time activation token is used only to set the first password. No real payments, deliveries, or real personal details. Free-plan use is subject to Netlify limits and credits.

## v1.5.1 QA fixes
- Delivery-area changes now synchronize across same-origin browser tabs. Checkout preserves entered address fields and requires review before ordering after an external location change. An in-flight order retains its submitted location.
- Orders, products, inventory and customers CSV exports match the visible search/filter. Orders CSV labels its timestamps UTC; the admin screen labels local time. Recent-record limits are disclosed; CSV is not a full data backup.
- Zero-fee or zero-threshold delivery displays free delivery on all baskets, without misleading threshold progress. The existing server totals and independent coupon minimum are unchanged.

## v1.6.0 notifications and integration preparation
- Open the bell on the storefront or admin console. Customer notifications cover Placed, Confirmed, Packed, Out for delivery, Delivered and Cancelled. Admin receives new orders, cancellations, low stock (crossing 10) and out-of-stock alerts. All/Unread, Mark as read, Mark all as read and linked orders/products are database-backed. Admin alerts refresh while the console is visible. Customer alerts refresh on navigation, focus and manual refresh. Existing orders are preserved; notifications start on future events after migration.
- Admin → Integrations shows readiness. Razorpay and Borzo server-only adapters are mock-tested, not connected to accounts; checkout and delivery are still demo. No provider requests are made by the site. See [INTEGRATIONS.md](INTEGRATIONS.md) for the remaining activation requirements and security design.
- `npm.cmd run test:notifications` runs isolated online-adapter notification tests; `npm.cmd run test:integrations` runs provider mocks and configuration checks.
