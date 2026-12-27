// Borzo India Business API 1.8. Server-side only.
// Official API: https://borzodelivery.com/in/business-api/doc
// This staged adapter can use the TEST environment only. Do not call it inside
// a transaction/CAS retry loop. No live dispatch, real data or automatic booking.
import {createHmac, timingSafeEqual, createHash} from 'node:crypto';

export const BORZO_TEST_BASE = 'https://robotapitest-in.borzodelivery.com/api/business/1.8';
const orderStates = new Set(['new','available','active','completed','reactivated','draft','canceled','delayed']);
const deliveryStates = new Set(['invalid','draft','planned','active','finished','canceled','delayed','courier_assigned','courier_departed','courier_at_pickup','parcel_picked_up','courier_arrived','deleted','return_planned','return_courier_assigned','return_courier_departed','return_courier_picked_up','return_finished','reattempt_planned','reattempt_courier_assigned','reattempt_courier_departed','reattempt_courier_picked_up','reattempt_finished']);

export class BorzoError extends Error {
  constructor(code, message, {status = 502, uncertain = false} = {}) {
    super(message);
    this.name = 'BorzoError';
    this.code = code;
    this.status = status;
    this.uncertain = uncertain;
  }
}
const invalid = () => new BorzoError('BORZO_INVALID_INPUT', 'Invalid sandbox delivery details.', {status: 422});
const disabled = () => new BorzoError('BORZO_DISABLED', 'Borzo test integration is not configured or enabled.', {status: 503});
const unknown = (write) => new BorzoError(write ? 'BORZO_RESULT_UNKNOWN' : 'BORZO_UNAVAILABLE',
  write ? 'Courier action outcome is unknown. Reconcile by order reference before retrying.' : 'Courier service is unavailable. Try a new read-only request later.',
  {status: 503, uncertain: write});
const rejected = () => new BorzoError('BORZO_REJECTED', 'Courier service rejected this sandbox request. Verify its details.', {status: 422});
const text = (value, min, max) => {
  if (typeof value !== 'string') throw invalid();
  const valueTrimmed = value.trim();
  if (valueTrimmed.length < min || valueTrimmed.length > max || /[\u0000-\u001f\u007f]/.test(valueTrimmed)) throw invalid();
  return valueTrimmed;
};
const id = (value) => {
  if (typeof value === 'string' && /^[1-9][0-9]{0,15}$/.test(value)) value = Number(value);
  if (!Number.isSafeInteger(value) || value <= 0) throw invalid();
  return value;
};
const reference = (value) => {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,32}$/.test(value)) throw invalid();
  return value;
};
const phone = (value) => {
  const normal = text(value, 10, 20).replace(/[\s()-]/g, '');
  if (/^[6-9][0-9]{9}$/.test(normal)) return '91' + normal;
  if (/^\+?91[6-9][0-9]{9}$/.test(normal)) return normal.replace(/^\+/, '');
  throw invalid();
};
function coordinates(value, min, max) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^-?[0-9]+(?:\.[0-9]+)?$/.test(value))) throw invalid();
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) throw invalid();
  return String(number);
}
function point(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
  const p = {address: text(value.address, 5, 350), contact_person: {phone: phone(value.phone), name: text(value.name, 1, 100)}};
  const hasLat = value.latitude !== undefined && value.latitude !== null;
  const hasLon = value.longitude !== undefined && value.longitude !== null;
  if (hasLat !== hasLon) throw invalid();
  if (hasLat) {
    p.latitude = coordinates(value.latitude, -90, 90);
    p.longitude = coordinates(value.longitude, -180, 180);
  }
  return p;
}
export function buildBorzoTestPayload(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw invalid();
  const orderId = reference(input.clientOrderId);
  if (!Number.isSafeInteger(input.weightKg) || input.weightKg < 1 || input.weightKg > 20) throw invalid();
  // Deliberately no COD remittance/card, no notifications, no return auto-booking.
  // This represents a fictional, prepaid parcel in the provider test environment.
  const pickup = point(input.pickup), drop = point(input.drop);
  if (pickup.address.toLowerCase() === drop.address.toLowerCase()) throw invalid();
  return {
    type: 'standard',
    matter: text(input.matter, 1, 500),
    vehicle_type_id: 8, total_weight_kg: input.weightKg,
    is_client_notification_enabled: false,
    is_contact_person_notification_enabled: false,
    is_route_optimizer_enabled: false,
    points: [pickup, {...drop, client_order_id: orderId}],
  };
}
function moneyPaise(value) {
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]{0,7})\.[0-9]{2}$/.test(value)) return null;
  const [rupees, paise] = value.split('.');
  return Number(rupees) * 100 + Number(paise);
}
function meaningfulWarning(value) {
  if (value === null || value === undefined) return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') return Object.keys(value).length > 0;
  return true;
}
function readQuote(data) {
  const amountPaise = moneyPaise(data?.order?.payment_amount);
  const serviceable = Array.isArray(data?.warnings) && data.warnings.length === 0 &&
    !meaningfulWarning(data.parameter_warnings) && amountPaise !== null;
  return {mode: 'test', provider: 'borzo', serviceable,
    // Quote may return a price even for invalid addresses/phones. Never present this as deliverable.
    amountPaise: serviceable ? amountPaise : null, currency: 'INR',
    needsCorrection: !serviceable};
}
function orderProjection(value, expectedId = null, expectedClientOrderId = null, {write=false} = {}) {
  const order = value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  if (!order || !Number.isSafeInteger(order.order_id) || order.order_id <= 0 ||
      (expectedId !== null && order.order_id !== expectedId)) throw unknown(write);
  const points = Array.isArray(order.points) ? order.points : [];
  const matchedPoint = expectedClientOrderId === null ? points.find(p => p?.client_order_id) : points.find(p => p?.client_order_id === expectedClientOrderId);
  if (expectedClientOrderId !== null && !matchedPoint) throw unknown(write);
  const status = orderStates.has(order.status) ? order.status : 'unknown';
  const deliveryStatus = deliveryStates.has(matchedPoint?.delivery?.status) ? matchedPoint.delivery.status : 'unknown';
  const phase = ['finished','reattempt_finished'].includes(deliveryStatus) ? 'delivered' :
    ['parcel_picked_up','courier_arrived','reattempt_courier_picked_up'].includes(deliveryStatus) ? 'in_transit' :
    deliveryStatus.startsWith('return_') ? 'return' :
    deliveryStatus === 'canceled' || status === 'canceled' ? 'canceled' :
    deliveryStatus === 'delayed' || status === 'delayed' ? 'delayed' :
    ['courier_assigned','courier_departed','courier_at_pickup'].includes(deliveryStatus) || status === 'active' ? 'courier_assigned' :
    ['planned','new','available','reactivated'].includes(status) || deliveryStatus === 'planned' ? 'pending' : 'unknown';
  const visited = points.some(p => p?.courier_visit_datetime || ['parcel_picked_up','courier_arrived','finished','reattempt_courier_picked_up','reattempt_finished'].includes(p?.delivery?.status));
  return {
    mode: 'test', provider: 'borzo', providerOrderId: order.order_id,
    orderStatus: status, deliveryStatus, phase,
    amountPaise: moneyPaise(order.payment_amount), currency: 'INR',
    cancellationEligible: Boolean(points.length >= 2 && !visited && ['new','available','active','delayed'].includes(status)),
    clientOrderId: expectedClientOrderId,
  };
}
// Call only from a private server process. Failure to configure mode/token is fail-closed.
// The default mode is disabled and live mode always rejects. fetchImpl exists for deterministic tests.
export function createBorzoSandbox({mode = 'disabled', authToken, fetchImpl = globalThis.fetch, timeoutMs = 10000} = {}) {
  if (!['disabled','test'].includes(mode)) throw disabled();
  if (typeof fetchImpl !== 'function' || !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30000) throw invalid();
  function configured() {
    return mode === 'test' && typeof authToken === 'string' && authToken.trim().length >= 8 &&
      authToken === authToken.trim() && authToken.length <= 1024 && !/[\s\u0000-\u001f\u007f]/.test(authToken);
  }
  async function request(path, method, payload, action = false) {
    if (!configured()) throw disabled();
    // This function's paths are fixed by methods below; no arbitrary origin/redirects.
    const url = BORZO_TEST_BASE + path;
    let response, data;
    try {
      response = await fetchImpl(url, {
        method, headers: {'X-DV-Auth-Token': authToken, Accept: 'application/json',
          ...(method === 'POST' ? {'Content-Type': 'application/json'} : {})},
        ...(method === 'POST' ? {body: JSON.stringify(payload)} : {}),
        redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response || !Number.isInteger(response.status) || typeof response.json !== 'function') throw unknown(action);
      if (response.status >= 500 || response.status === 408 || response.status === 429 || response.status < 200 || response.status >= 300 && response.status < 400) throw unknown(action);
      data = await response.json();
    } catch (e) {
      // Never expose the upstream raw response, token, body or exception details.
      if (e instanceof BorzoError) throw e;
      throw unknown(action);
    }
    if (!data || typeof data !== 'object' || Array.isArray(data) || typeof data.is_successful !== 'boolean') throw unknown(action);
    if (response.status >= 400 || data.is_successful !== true) {
      // A documented rejection is a bad request; unrecognised codes are not proof of no action.
      if (data.is_successful === false && (response.status === 400 || response.status === 200)) throw rejected();
      throw unknown(action);
    }
    return data;
  }
  return Object.freeze({
    mode,
    configured,
    async quote(input) {
      const payload = buildBorzoTestPayload(input);
      return readQuote(await request('/calculate-order','POST',payload));
    },
    async create(input, {confirmTestBooking = false, expectedAmountPaise} = {}) {
      // This takes an explicit affirmation from the trusted admin-only caller and
      // a previously confirmed amount. Re-evaluate quote first; don't fall back.
      if (confirmTestBooking !== true || !Number.isSafeInteger(expectedAmountPaise) || expectedAmountPaise < 0) throw invalid();
      const payload = buildBorzoTestPayload(input);
      const quote = readQuote(await request('/calculate-order','POST',payload));
      if (!quote.serviceable || quote.amountPaise !== expectedAmountPaise) {
        throw new BorzoError('BORZO_QUOTE_CHANGED', 'Sandbox delivery quote is invalid or changed. Review the quote before booking.', {status: 409});
      }
      const result = orderProjection((await request('/create-order','POST',payload,true)).order, null, reference(input.clientOrderId), {write: true});
      // Creating a provider order has already happened; never retry it based on price mismatch.
      return {...result, requiresReview: result.amountPaise !== expectedAmountPaise};
    },
    async getStatus(providerOrderId, clientOrderId) {
      const providerId = id(providerOrderId), clientId = reference(clientOrderId);
      const data = await request('/orders?' + new URLSearchParams({order_id: String(providerId)}).toString(),'GET');
      if (!Array.isArray(data.orders) || data.orders.length !== 1) throw unknown(false);
      return orderProjection(data.orders[0], providerId, clientId);
    },
    async cancel(providerOrderId, clientOrderId, {confirmTestCancellation = false} = {}) {
      if (confirmTestCancellation !== true) throw invalid();
      const providerId = id(providerOrderId), clientId = reference(clientOrderId);
      const before = await this.getStatus(providerId, clientId);
      if (before.orderStatus === 'canceled') return before;
      if (!before.cancellationEligible) throw new BorzoError('BORZO_NOT_CANCELLABLE', 'Sandbox delivery cannot be cancelled in its current status.', {status: 409});
      const result = orderProjection((await request('/cancel-order','POST',{order_id: providerId},true)).order,providerId,clientId,{write: true});
      if (result.orderStatus !== 'canceled') throw unknown(true);
      return result;
    }
  });
}
const maxCallbackBytes = 256 * 1024;
function rawBuffer(raw) {
  if (typeof raw !== 'string' && !(raw instanceof Uint8Array)) return null;
  const rawLength = typeof raw === 'string' ? Buffer.byteLength(raw) : raw.byteLength;
  if (!rawLength || rawLength > maxCallbackBytes) return null;
  return Buffer.from(raw);
}
export function verifyBorzoCallback(rawBody, signature, callbackSecret) {
  const body = rawBuffer(rawBody);
  if (!body || typeof signature !== 'string' || !/^[0-9a-f]{64}$/i.test(signature) ||
      typeof callbackSecret !== 'string' || callbackSecret.length < 8 || callbackSecret.length > 1024) return false;
  const expected = createHmac('sha256', callbackSecret).update(body).digest();
  return timingSafeEqual(expected, Buffer.from(signature,'hex'));
}
// The callback is an observation, not proof of payment or authority to fulfill.
// Verify first, match an existing provider ID, dedup, and reconcile provider state
// server-side before mutating any order; never expose/store raw callback PII.
export function parseBorzoCallback(rawBody, signature, callbackSecret) {
  if (!verifyBorzoCallback(rawBody, signature, callbackSecret)) throw new BorzoError('BORZO_INVALID_SIGNATURE','Invalid delivery callback signature.', {status: 401});
  const bytes = rawBuffer(rawBody);
  let event;
  try { event = JSON.parse(bytes.toString('utf8')); } catch { throw invalid(); }
  if (!event || typeof event !== 'object' || Array.isArray(event)) throw invalid();
  const eventType = event.event_type;
  const knownOrder = ['order_created','order_changed'].includes(eventType);
  const knownDelivery = ['delivery_created','delivery_changed'].includes(eventType);
  if (!knownOrder && !knownDelivery) return {ignored: true};
  const instant = event.event_datetime;
  if (typeof instant !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/.test(instant) || !Number.isFinite(Date.parse(instant))) throw invalid();
  const source = knownOrder ? event.order : event.delivery;
  if (!source || typeof source !== 'object' || !Number.isSafeInteger(source.order_id) || source.order_id <= 0) throw invalid();
  return {mode: 'test', provider: 'borzo', ignored: false, eventType,
    providerOrderId: source.order_id, eventTime: new Date(instant).toISOString(),
    payloadDigest: createHash('sha256').update(bytes).digest('hex'),
    status: (knownOrder ? orderStates : deliveryStates).has(source.status) ? source.status : 'unknown'};
}
