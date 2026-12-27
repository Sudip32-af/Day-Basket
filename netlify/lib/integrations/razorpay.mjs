// Server-side Razorpay test-mode transport. No checkout routes or database side effects.
// Do not call provider writes inside retryable database transactions. Persist commands first.
import { createHmac, timingSafeEqual } from 'node:crypto';

const BASE = 'https://api.razorpay.com/v1';
const MAX_BODY_BYTES = 1024 * 1024;
const ID_PATTERNS = {
  order: /^order_[A-Za-z0-9]{1,100}$/,
  payment: /^pay_[A-Za-z0-9]{1,100}$/,
  refund: /^rfnd_[A-Za-z0-9]{1,100}$/,
};
const RECEIPT = /^[A-Za-z0-9_-]{1,40}$/;
const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{10,128}$/;
const SIGNATURE = /^[0-9a-f]{64}$/i;

export class RazorpayAdapterError extends Error {
  constructor(code, message, status) {
    super(message);
    this.name = 'RazorpayAdapterError';
    this.code = code;
    if (status !== undefined) this.status = status;
  }
}
const fail = (code, message, status) => { throw new RazorpayAdapterError(code, message, status); };
const string = (x) => typeof x === 'string';
const validSecret = (x) => string(x) && x.length >= 16 && x.length <= 512 && !/\s/u.test(x);
const validKeyId = (x) => string(x) && /^rzp_test_[A-Za-z0-9]{1,100}$/.test(x);
const obj = x => x !== null && typeof x === 'object' && !Array.isArray(x);

function validateConfig(config) {
  if (!obj(config)) fail('CONFIG_INVALID', 'Payment configuration is invalid');
  if (config.mode === 'live') fail('LIVE_DISABLED', 'Live payment is not enabled in this integration');
  if (config.mode !== 'test') fail('PAYMENT_DISABLED', 'Razorpay test mode is disabled');
  if (!validKeyId(config.keyId) || !validSecret(config.keySecret) || !validSecret(config.webhookSecret)) {
    fail('CONFIG_INVALID', 'Test-mode key ID, API secret and webhook secret are required');
  }
  if (config.keySecret === config.webhookSecret) {
    fail('CONFIG_INVALID', 'Use a separate webhook secret');
  }
}

// Demo defaults to disabled regardless of stray credential variables. It never activates externally.
export function readRazorpayConfig(env = process.env) {
  const mode = env.DAYBASKET_PAYMENT_MODE === undefined ? 'demo' : env.DAYBASKET_PAYMENT_MODE;
  if (mode === 'demo' || mode === 'disabled') return Object.freeze({mode: 'demo', enabled:false});
  if (mode === 'live') fail('LIVE_DISABLED', 'Live payment is not enabled in this integration');
  if (mode !== 'test') fail('CONFIG_INVALID', 'Unsupported payment mode');
  const config = {mode:'test', keyId:env.RAZORPAY_KEY_ID, keySecret:env.RAZORPAY_KEY_SECRET, webhookSecret:env.RAZORPAY_WEBHOOK_SECRET};
  validateConfig(config);
  return Object.freeze({...config, enabled:true});
}

function checkId(kind, value) {
  if (!string(value) || !ID_PATTERNS[kind].test(value)) fail('INVALID_ID', 'Invalid Razorpay resource ID');
  return value;
}
function checkReceipt(receipt) {
  if (!string(receipt) || !RECEIPT.test(receipt)) fail('INVALID_RECEIPT', 'Receipt must contain 1-40 ASCII letters, numbers, underscore or hyphen');
  return receipt;
}
function checkAmount(amount) {
  if (!Number.isSafeInteger(amount) || amount < 100) fail('INVALID_AMOUNT', 'Amount must be a safe integer of at least 100 paise');
  return amount;
}
function checkIdempotencyKey(key) {
  if (!string(key) || !IDEMPOTENCY_KEY.test(key)) fail('INVALID_IDEMPOTENCY', 'Use a durable refund idempotency key of 10-128 characters');
  return key;
}
function assertMatch(ok) {
  if (!ok) fail('PROVIDER_MISMATCH', 'Provider response does not match the stored payment command');
}
function hmacMatches(secret, message, sent) {
  if (!string(sent) || !SIGNATURE.test(sent)) return false;
  const actual = Buffer.from(sent, 'hex');
  const expected = createHmac('sha256', secret).update(message).digest();
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

// Compare against the provider order ID stored on the server, never trust the browser's order ID.
export function verifyCheckoutSignature({storedOrderId, receivedOrderId, paymentId, signature, keySecret}) {
  if (!validSecret(keySecret) || !string(storedOrderId) || !ID_PATTERNS.order.test(storedOrderId) ||
      storedOrderId !== receivedOrderId || !string(paymentId) || !ID_PATTERNS.payment.test(paymentId)) return false;
  return hmacMatches(keySecret, `${storedOrderId}|${paymentId}`, signature);
}

// The EXACT raw HTTP request bytes are required. Do not parse then reserialize.
export function verifyWebhookSignature({rawBody, signature, webhookSecret}) {
  if (!validSecret(webhookSecret) || !(Buffer.isBuffer(rawBody) || rawBody instanceof Uint8Array) ||
      rawBody.byteLength > MAX_BODY_BYTES) return false;
  return hmacMatches(webhookSecret, rawBody, signature);
}

function normalizeOrder(order, command) {
  assertMatch(obj(order) && order.entity === 'order' &&
    string(order.id) && ID_PATTERNS.order.test(order.id) &&
    order.receipt === command.receipt && order.currency === 'INR' &&
    order.amount === command.amountPaise && ['created','attempted','paid'].includes(order.status) &&
    Number.isSafeInteger(order.amount_paid) && order.amount_paid >= 0 && order.amount_paid <= order.amount &&
    Number.isSafeInteger(order.amount_due) && order.amount_due >= 0 &&
    order.amount_paid + order.amount_due === order.amount &&
    (order.status !== 'paid' || order.amount_paid === order.amount));
  return {providerOrderId:order.id, receipt:order.receipt, amountPaise:order.amount, currency:'INR', status:order.status,
    amountPaidPaise:order.amount_paid, amountDuePaise:order.amount_due};
}
function normalizePayment(payment, expected) {
  assertMatch(obj(payment) && payment.entity === 'payment' &&
    payment.id === expected.paymentId && payment.order_id === expected.providerOrderId &&
    payment.amount === expected.amountPaise && payment.currency === 'INR' &&
    Number.isSafeInteger(payment.amount_refunded) && payment.amount_refunded >= 0 &&
    payment.amount_refunded <= payment.amount);
  return {providerPaymentId:payment.id, providerOrderId:payment.order_id, amountPaise:payment.amount, currency:'INR',
    status:payment.status, method:payment.method, captured:payment.captured===true, amountRefundedPaise:payment.amount_refunded};
}
function normalizeRefund(refund, expected) {
  assertMatch(obj(refund) && refund.entity === 'refund' && string(refund.id) && ID_PATTERNS.refund.test(refund.id) &&
    refund.payment_id === expected.paymentId && refund.amount === expected.amountPaise && refund.currency === 'INR' &&
    refund.receipt === expected.receipt && ['pending','processed','failed'].includes(refund.status));
  return {providerRefundId:refund.id, providerPaymentId:refund.payment_id, amountPaise:refund.amount, currency:'INR',
    receipt:refund.receipt, status:refund.status};
}

export function createRazorpayAdapter({config, fetchImpl, timeoutMs=10000}) {
  validateConfig(config);
  if (typeof fetchImpl !== 'function') fail('CONFIG_INVALID','An explicit server-side fetch implementation is required');
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 30000) fail('CONFIG_INVALID','Invalid provider timeout');
  const {keyId,keySecret,webhookSecret}=config;
  const basic = 'Basic ' + Buffer.from(`${keyId}:${keySecret}`,'utf8').toString('base64');

  async function request(method, path, body, extraHeaders={}) {
    const headers={Accept:'application/json',Authorization:basic,...extraHeaders};
    if (body!==undefined) headers['Content-Type']='application/json';
    let res;
    try {
      res=await fetchImpl(BASE+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),
        redirect:'error',signal:AbortSignal.timeout(timeoutMs)});
    } catch {
      fail('PROVIDER_UNREACHABLE','Provider request could not be confirmed');
    }
    if (!res || !Number.isInteger(res.status)) fail('PROVIDER_INVALID','Provider returned an invalid response');
    if (!res.ok) fail('PROVIDER_HTTP','Provider returned a non-success response',res.status);
    try {
      if (!res.body) throw new Error();
      const reader=res.body.getReader(), chunks=[]; let size=0;
      try {
        for (;;) {
          const {done,value}=await reader.read();
          if (done) break;
          size+=value.byteLength;
          if (size>MAX_BODY_BYTES) { await reader.cancel(); throw new Error(); }
          chunks.push(Buffer.from(value));
        }
      } finally { reader.releaseLock(); }
      const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (!obj(data)) throw new Error();
      return data;
    } catch {
      fail('PROVIDER_INVALID','Provider returned invalid or oversized data');
    }
  }

  // Commands must be generated and persisted by the application server. Reconcile before creating,
  // and after an ambiguous create outcome. No automatic second external write.
  async function findOrder({receipt,amountPaise}) {
    checkReceipt(receipt);checkAmount(amountPaise);
    const qs=new URLSearchParams({receipt,count:'100'});
    const collection=await request('GET','/orders?'+qs);
    if (!Array.isArray(collection.items) || collection.count!==collection.items.length ||
        collection.items.length>1) fail('AMBIGUOUS_ORDER','Cannot identify a unique provider order for receipt');
    if (collection.items.length===0) return null;
    return normalizeOrder(collection.items[0],{receipt,amountPaise});
  }

  async function createOrReconcileOrder({receipt,amountPaise}) {
    checkReceipt(receipt);checkAmount(amountPaise);
    const existing = await findOrder({receipt,amountPaise});
    if (existing) return {...existing,reconciled:true,keyId,mode:'test'};
    let result;
    try {
      result=await request('POST','/orders',{amount:amountPaise,currency:'INR',receipt,partial_payment:false});
    } catch (e) {
      // A provider may have accepted the request before a timeout/reset or receipt conflict.
      // Try the same receipt exactly once via read, never create a new order automatically.
      const uncertain = e.code==='PROVIDER_UNREACHABLE' || e.code==='PROVIDER_INVALID' ||
        (e.code==='PROVIDER_HTTP' && (e.status===400 || e.status===409 || e.status===429 || e.status>=500));
      if (!uncertain) throw e;
      const found=await findOrder({receipt,amountPaise});
      if (found) return {...found,reconciled:true,keyId,mode:'test'};
      fail('ORDER_UNCONFIRMED','Provider order could not be confirmed. Reconcile the same stored receipt before retrying.');
    }
    return {...normalizeOrder(result,{receipt,amountPaise}),reconciled:false,keyId,mode:'test'};
  }

  async function verifyCapturedPayment({providerOrderId,paymentId,receipt,amountPaise,expectedMethod}) {
    checkId('order',providerOrderId);checkId('payment',paymentId);checkReceipt(receipt);checkAmount(amountPaise);
    if (expectedMethod!==undefined && !['card','upi'].includes(expectedMethod)) fail('INVALID_METHOD','Invalid expected payment method');
    const [rawPayment,rawOrder]=await Promise.all([
      request('GET','/payments/'+paymentId),request('GET','/orders/'+providerOrderId)
    ]);
    const payment=normalizePayment(rawPayment,{providerOrderId,paymentId,amountPaise});
    const order=normalizeOrder(rawOrder,{receipt,amountPaise});
    assertMatch(order.providerOrderId===providerOrderId);
    if (payment.status!=='captured' || !payment.captured || payment.amountRefundedPaise!==0 ||
       order.status!=='paid' || order.amountPaidPaise!==amountPaise || order.amountDuePaise!==0) {
      fail('PAYMENT_NOT_CAPTURED','Payment has not been confirmed as fully captured and unrefunded');
    }
    if (expectedMethod!==undefined && payment.method!==expectedMethod) fail('PROVIDER_MISMATCH','Payment method does not match the stored payment command');
    return {...payment,receipt,mode:'test'};
  }

  async function verifyCheckout({providerOrderId,receivedOrderId,paymentId,signature,receipt,amountPaise,expectedMethod}) {
    if (!verifyCheckoutSignature({storedOrderId:providerOrderId,receivedOrderId,paymentId,signature,keySecret})) {
      fail('SIGNATURE_INVALID','Invalid checkout signature');
    }
    return verifyCapturedPayment({providerOrderId,paymentId,receipt,amountPaise,expectedMethod});
  }

  function parseWebhook({rawBody,signature,eventId}) {
    if (!verifyWebhookSignature({rawBody,signature,webhookSecret})) fail('SIGNATURE_INVALID','Invalid webhook signature');
    if (!string(eventId) || !/^[A-Za-z0-9_-]{1,180}$/.test(eventId)) fail('INVALID_EVENT_ID','Invalid webhook event ID');
    let data;
    try { data=JSON.parse(Buffer.from(rawBody).toString('utf8')); }
    catch { fail('INVALID_EVENT','Invalid webhook JSON'); }
    if (!obj(data) || !string(data.event) || !/^[a-z0-9_.-]{1,100}$/i.test(data.event) || !obj(data.payload)) {
      fail('INVALID_EVENT','Invalid webhook event');
    }
    // HMAC authenticity alone is NOT proof of payment. Deduplicate eventId in the DB and
    // use verifyCapturedPayment()/getRefund() against persisted IDs before any state changes.
    return {eventId,event:data.event,payload:data.payload};
  }

  async function createRefund({providerOrderId,paymentId,paymentAmountPaise,amountPaise,receipt,idempotencyKey}) {
    checkId('order',providerOrderId);checkId('payment',paymentId);
    checkAmount(paymentAmountPaise);checkAmount(amountPaise);checkReceipt(receipt);checkIdempotencyKey(idempotencyKey);
    if (amountPaise>paymentAmountPaise) fail('INVALID_AMOUNT','Refund exceeds the original payment amount');
    const payment=normalizePayment(await request('GET','/payments/'+paymentId),
      {providerOrderId,paymentId,amountPaise:paymentAmountPaise});
    // An already-processed full refund makes the original payment state/refund balance
    // differ. Read the original refund by persisted receipt instead of issuing a new write.
    if (payment.status==='refunded' || payment.amountRefundedPaise+amountPaise>paymentAmountPaise) {
      const result=await request('GET','/payments/'+paymentId+'/refunds?count=100');
      const matches=Array.isArray(result.items)?result.items.filter(x=>x.receipt===receipt):[];
      if (matches.length!==1) fail('REFUND_UNCONFIRMED','Refund cannot be reconciled safely');
      return {...normalizeRefund(matches[0],{paymentId,amountPaise,receipt}),reconciled:true,mode:'test'};
    }
    if (payment.status!=='captured' || !payment.captured) fail('PAYMENT_NOT_CAPTURED','Only captured payments can be refunded');
    // No automatic retry. The caller must persist and reuse the exact key and body on retries.
    const r=await request('POST','/payments/'+paymentId+'/refund',
      {amount:amountPaise,speed:'normal',receipt},{'X-Refund-Idempotency':idempotencyKey});
    return {...normalizeRefund(r,{paymentId,amountPaise,receipt}),reconciled:false,mode:'test'};
  }

  async function getRefund({paymentId,refundId,amountPaise,receipt}) {
    checkId('payment',paymentId);checkId('refund',refundId);checkAmount(amountPaise);checkReceipt(receipt);
    const result=normalizeRefund(await request('GET','/payments/'+paymentId+'/refunds/'+refundId),{paymentId,amountPaise,receipt});
    assertMatch(result.providerRefundId===refundId);
    return {...result,mode:'test'};
  }

  return Object.freeze({mode:'test',keyId,findOrder,createOrReconcileOrder,verifyCapturedPayment,verifyCheckout,parseWebhook,createRefund,getRefund});
}
