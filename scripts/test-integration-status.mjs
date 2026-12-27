import assert from 'node:assert/strict';
import {integrationStatus} from '../netlify/lib/integrations/status.mjs';
assert.deepEqual(integrationStatus({}),{payment:'not_configured',delivery:'not_configured'});
assert.deepEqual(integrationStatus({DAYBASKET_PAYMENT_MODE:'live',DAYBASKET_DELIVERY_MODE:'live'}),{payment:'configuration_invalid_or_live_disabled',delivery:'configuration_invalid_or_live_disabled'});
assert.deepEqual(integrationStatus({DAYBASKET_PAYMENT_MODE:'test',DAYBASKET_DELIVERY_MODE:'test',BORZO_CALLBACK_SECRET:'fixture-callback-secret'}),{payment:'configuration_invalid_or_live_disabled',delivery:'configuration_invalid_or_live_disabled'});
const fake={DAYBASKET_PAYMENT_MODE:'test',RAZORPAY_KEY_ID:'rzp_test_fixture',RAZORPAY_KEY_SECRET:'fixture-server-secret-111',RAZORPAY_WEBHOOK_SECRET:'fixture-webhook-secret-222',DAYBASKET_DELIVERY_MODE:'test',BORZO_TEST_TOKEN:'fixture-token-001',BORZO_CALLBACK_SECRET:'fixture-callback-secret-002'};
const result=integrationStatus(fake);assert.deepEqual(result,{payment:'test_configuration_present',delivery:'test_configuration_present'});assert(!JSON.stringify(result).includes('fixture'));
console.log('PASS 4 integration readiness checks; no secrets or network calls.');
