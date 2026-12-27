# DayBasket integration readiness (v1.6.0)

## Current status

| Feature | State |
|---|---|
| Customer/admin in-app notifications | Implemented; persistent and access scoped. |
| Razorpay | Test-mode server adapter and mocked tests implemented. Not wired to public checkout, no account or credentials connected, no real transactions. |
| Borzo Business API India | Fixed test-host server adapter and mocked tests implemented. Not wired to dispatch, no account or credentials connected, no real bookings. |
| Email/SMS/WhatsApp/push | Not connected. Requires a separate approved messaging provider and consent/recipient handling. |

Admin / Integrations displays safe readiness labels only. Setting credentials does **not** activate payments, delivery, external calls or webhooks. No live mode may be enabled by changing an environment value. DayBasket remains a demo and must not handle real personal or payment data at this stage.

## Accounts and information needed

1. **Razorpay merchant**: create or sign into a merchant account and complete business/KYC and settlement bank requirements; review pricing and merchant terms. Obtain separate **test** API key ID (`rzp_test_...`), API secret, and a separate webhook secret. Do not share secrets in chat or commit them. Use Netlify environment variables limited to Functions/runtime: `DAYBASKET_PAYMENT_MODE=test`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`. The adapter rejects live credentials. Test mode requires at least ₹1 for gateway payments. A fully discounted order needs a separate free-order rule. [Official setup](https://razorpay.com/docs/payments/set-up/), [integration steps](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/), [pricing](https://razorpay.com/pricing/).
2. **Borzo Business API India**: register or sign into a business account, confirm test API access, test token and callback secret in the provider cabinet, and confirm actual city coverage, pickup address/contact, package weight, delivery fees and any COD remittance arrangements. The adapter uses only `https://robotapitest-in.borzodelivery.com/api/business/1.8` and never activates live dispatch. Test configuration readiness uses `DAYBASKET_DELIVERY_MODE=test`, `BORZO_TEST_TOKEN`, `BORZO_CALLBACK_SECRET`. [Official API](https://borzodelivery.com/in/business-api/doc), [Kolkata service area](https://borzodelivery.com/in/kolkata).
3. Provide accurate business identity/contact, shipping, privacy, cancellation/refund and payment policy information before offering real purchases. No fabricated terms, ETA or courier rates.

## Remaining work before actual activation

- Migrate the bounded 4 MiB SQLite Blob demo to a durable production database with backups and recovery. Introduce durable payment and dispatch intent tables, provider ID/receipt uniqueness, status history and expiry/reconciliation. Keep existing order data and access control.
- Razorpay hosted Checkout: reserve stock and persist the server-calculated amount/receipt before creating a provider order. Never take card numbers, CVV or UPI PIN in DayBasket. Verify checkout HMAC against the stored provider order, verify provider-captured payment and fully paid INR amount before allowing fulfillment. Verify raw webhook HMAC, deduplicate provider events, handle late capture after expiry/cancellation and refund only after provider confirms captured payment. Use stable refund idempotency keys and reconcile uncertain outcomes. Real mode requires a separate approval and end-to-end test with the merchant.
- Borzo: confirm quote/serviceability on precise pickup/drop details and weight; no real-person data is used in a mock. Persist unique dispatch intent first, quote and explicitly confirm booking outside retried database transaction, then persist provider reference. Handle unknown outcomes without creating duplicates, validate signed callbacks and reconcile status from provider. A courier-assigned state is not the same as parcel collected. Require explicit dispatch authorization and confirmed courier fee/COD process before live use.
- **Critical:** Netlify's Blob CAS retries the database transaction. Never call external order-create, capture, refund, courier creation or cancellation APIs inside the retried function; retries can cause duplicate charges/dispatch. Use durable pre/post write phases and reconcile by provider IDs and receipt. A timeout does not mean no external side effect occurred.
- Test genuine provider sandboxes after credentials are securely configured, then production readiness and business acceptance. Mock tests do not prove that a merchant account, billing, webhooks, actual payment, or real courier is activated.

## Tests

`npm.cmd run test:integrations` exercises the server provider adapters with mocked fetch only, including invalid/tampered responses, signature checks, reconciliation, explicit test dispatch and safe configuration. `npm.cmd run test:notifications` tests scoped notification creation/read, duplicate-order retries, stock threshold alerts and persisted state in a fake private Blob store.
