# DayBasket v1.1 – QA-reviewed local development package

This is a standalone local copy of DayBasket's navy/coral ecommerce storefront, admin console and commerce API. No cloud access, account connection, hosted admin password, npm installation or third-party payment/courier setup is needed.

## Start on Windows
1. Install **Node.js 24 or later** from https://nodejs.org/ (if not already installed).
2. Clone or download this repository to a local folder, e.g. `C:\Projects\Day-Basket`.
3. Double-click **Start-DayBasket.bat**. Keep the terminal window open.
4. Open the storefront at **http://127.0.0.1:3000/**, and the admin at **http://127.0.0.1:3000/admin**.
5. Copy the randomly generated **Local admin code** from the terminal to the admin login screen. It is retained in `local-data/admin-code.txt` on that computer only.

Alternatively, open the extracted folder in VS Code, open its terminal, and run `npm start` (or `npm run build` followed by `node local/server.mjs`). Stop using Ctrl+C. No dependencies must be downloaded.

### Test users
- http://127.0.0.1:3000/local-account lets you switch between two synthetic test customers.
- Orders are isolated by simulated user; switching also clears the admin session.
- This adapter runs only on loopback. It is deliberately NOT production authentication and should never be exposed to a public network.

## Main flows
- Customer: browse category/mega menus → search/filter → add item → change quantities → coupon → checkout with fictional information and COD / Card / UPI sandbox payment selection → My orders → tracking or cancellation.
- Administrator: sign in → dashboard → add/edit/archive product → stock movements → orders → Confirmed → Packed → Out for delivery → Delivered. Cancellation releases stock; invalid status transitions are refused. Manage coupons, delivery fees, customers, audit log, and CSV exports.
- Card and UPI options simulate payment only; no sensitive financial details are requested. Real payments, real delivery, externally linked stock and actual courier integration are not included. Use synthetic test data only.

## Updating from the previous Windows ZIP

Stop the existing local server. Back up its entire `local-data` folder before updating. Clone v1.1 into a new folder, then copy the old `local-data` directory into the new folder before starting. The migration preserves existing products, orders, stock, and admin code. The old shared browser basket is isolated by account in v1.1; you may need to rebuild an existing unsubmitted basket.

## Persistent local data
`local-data/daybasket.sqlite` starts with a clean seed of 16 products, example stock and FRESH50. Local orders and stock/setting changes remain after restarting. No production database records or credentials are included, and changes do not sync to the hosted site. Back up the entire local-data folder after stopping the server. To start a separate clean test database, stop the server and move the local-data folder to a backup location, then restart.

## Source folders
- `dist/`: editable HTML, JS, CSS and image assets, plus generated worker (built locally).
- `worker/index.js`: commerce API, authorization, order/stock rules.
- `drizzle/`: SQL schema and triggers.
- `local/server.mjs`: Node HTTP and SQLite adapter.
- `catalog.json`: original seed.
- `scripts/build-worker.mjs`: embeds frontend assets into worker.
- `scripts/test-commerce.mjs`: 57 API regression checks (in-memory, isolated DB).

After editing frontend or Worker source, run `npm run build` before restarting the server. Run `npm test` to execute the regression checks without modifying your local database. Run `npm run test:local` for HTTP/concurrency/restart tests and `npm run test:upgrade` for the existing-data migration test. The existing Python `build.py` can regenerate the storefront HTML from its template (Python 3 is optional, not required to run).

### Alternative port
PowerShell: `$env:PORT="3001"; npm start`
Command Prompt: `set PORT=3001 && npm start`
Then open http://127.0.0.1:3001/.

This local QA setup is intended for personal development and testing, not production deployment.
