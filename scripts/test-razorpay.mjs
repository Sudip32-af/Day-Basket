import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {test} from 'node:test';
import {
  readRazorpayConfig,createRazorpayAdapter,verifyCheckoutSignature,verifyWebhookSignature
} from '../netlify/lib/integrations/razorpay.mjs';

const KEY='rzp_test_mockfixture', SECRET='synthetic-api-fixture-secret',
  WEBHOOK='synthetic-webhook-fixture-secret';
const config=readRazorpayConfig({
  DAYBASKET_PAYMENT_MODE:'test', RAZORPAY_KEY_ID:KEY, RAZORPAY_KEY_SECRET:SECRET,
  RAZORPAY_WEBHOOK_SECRET:WEBHOOK
});
const command = {receipt:'db_qa_111',amountPaise:25900};
const providerOrderId='order_QATest01', paymentId='pay_QATest01', refundId='rfnd_QATest01';
const order = {entity:'order',id:providerOrderId,receipt:command.receipt,currency:'INR',amount:25900,
  status:'created',amount_paid:0,amount_due:25900};
const paidOrder = {...order,status:'paid',amount_paid:25900,amount_due:0};
const payment = {entity:'payment',id:paymentId,order_id:providerOrderId,currency:'INR',amount:25900,
  status:'captured',captured:true,method:'upi',amount_refunded:0,email:'fictional@example.invalid',vpa:'fake@sample'};
const refundCommand = {providerOrderId,paymentId,paymentAmountPaise:25900,amountPaise:25900,
  receipt:'refund_qa_111',idempotencyKey:'refund_qa_key_111'};
const refund = {entity:'refund',id:refundId,payment_id:paymentId,currency:'INR',amount:25900,
  receipt:refundCommand.receipt,status:'pending',notes:{q:'not returned'}};
const hmac=(secret,text)=>createHmac('sha256',secret).update(text).digest('hex');
const checkoutSignature = hmac(SECRET,providerOrderId+'|'+paymentId);
const checkout = {...command,providerOrderId,receivedOrderId:providerOrderId,paymentId,
  signature:checkoutSignature,expectedMethod:'upi'};
const rejected = (code,status) => e=>e.code===code && (status===undefined || e.status===status);
const collection=items=>({entity:'collection',count:items.length,items});

function fixture(responses) {
  const calls=[];
  const queue=[...responses];
  const fetchImpl=async(url,options)=>{
    assert.match(url,/^https:\/\/api\.razorpay\.com\/v1\//);
    const next=queue.shift();
    assert.ok(next,`Unmocked request ${options.method} ${url}`);
    assert.equal(options.method,next.method);
    assert.equal(new URL(url).pathname+new URL(url).search,next.path);
    assert.equal(options.headers.Authorization,'Basic '+Buffer.from(KEY+':'+SECRET).toString('base64'));
    assert.equal(options.redirect,'error');
    assert.ok(options.signal instanceof AbortSignal);
    const body=options.body===undefined?undefined:JSON.parse(options.body);
    calls.push({method:options.method,path:next.path,body,headers:options.headers});
    if (next.error) throw new Error('synthetic provider timeout');
    return Response.json(next.data??{}, {status:next.status??200});
  };
  const adapter=createRazorpayAdapter({config,fetchImpl});
  return {adapter,calls,done:()=>assert.equal(queue.length,0,'All mocked requests must have been consumed')};
}
const listPath='/v1/orders?receipt=db_qa_111&count=100';
const list=items=>({method:'GET',path:listPath,data:collection(items)});
const postOrder=(data,status)=>({method:'POST',path:'/v1/orders',data,status});
const getPayment=data=>({method:'GET',path:'/v1/payments/'+paymentId,data});
const getOrder=data=>({method:'GET',path:'/v1/orders/'+providerOrderId,data});
const postRefund=(data,status)=>({method:'POST',path:'/v1/payments/'+paymentId+'/refund',data,status});

test('demo disables provider, even if credential environment exists',()=>{
  assert.deepEqual(readRazorpayConfig({RAZORPAY_KEY_ID:KEY}),{mode:'demo',enabled:false});
  assert.throws(()=>createRazorpayAdapter({config:{mode:'demo'},fetchImpl:()=>{}}),rejected('PAYMENT_DISABLED'));
});
test('explicit test config validates secrets and rejects live or unknown modes',()=>{
  assert.equal(config.enabled,true);
  assert.throws(()=>readRazorpayConfig({DAYBASKET_PAYMENT_MODE:'live'}),rejected('LIVE_DISABLED'));
  assert.throws(()=>readRazorpayConfig({DAYBASKET_PAYMENT_MODE:'typo'}),rejected('CONFIG_INVALID'));
  assert.throws(()=>readRazorpayConfig({DAYBASKET_PAYMENT_MODE:'test'}),rejected('CONFIG_INVALID'));
  assert.throws(()=>createRazorpayAdapter({config:{...config,keyId:'rzp_live_mock'},fetchImpl:()=>{}}),rejected('CONFIG_INVALID'));
  assert.throws(()=>createRazorpayAdapter({config:{...config,webhookSecret:SECRET},fetchImpl:()=>{}}),rejected('CONFIG_INVALID'));
  assert.throws(()=>createRazorpayAdapter({config}),rejected('CONFIG_INVALID'));
});
test('create provider order uses checked amount, receipt and no partial payment',async()=>{
  const f=fixture([list([]),postOrder(order)]);
  const result=await f.adapter.createOrReconcileOrder(command);
  assert.deepEqual(f.calls[1].body,{amount:25900,currency:'INR',receipt:'db_qa_111',partial_payment:false});
  assert.equal(result.providerOrderId,providerOrderId);
  assert.equal(result.amountPaise,25900);
  assert.equal(result.reconciled,false);
  assert.equal(result.mode,'test');
  assert.equal(result.keyId,KEY);
  assert.equal('keySecret' in result,false);
  f.done();
});
test('durable receipt reuses prior provider order without a second external write',async()=>{
  const f=fixture([list([order])]);
  const result=await f.adapter.createOrReconcileOrder(command);
  assert.equal(result.reconciled,true);
  assert.equal(result.providerOrderId,providerOrderId);
  assert.equal(f.calls.length,1);
  f.done();
});
test('lost create response reconciles original receipt by read only',async()=>{
  const f=fixture([list([]),{method:'POST',path:'/v1/orders',error:true},list([order])]);
  assert.equal((await f.adapter.createOrReconcileOrder(command)).reconciled,true);
  assert.equal(f.calls.filter(x=>x.method==='POST').length,1);
  f.done();
});
test('duplicate receipt HTTP 400 reconciles by receipt rather than creating twice',async()=>{
  const f=fixture([list([]),postOrder({},400),list([order])]);
  assert.equal((await f.adapter.createOrReconcileOrder(command)).reconciled,true);
  f.done();
});
test('ambiguous creation never retries POST or creates new receipt automatically',async()=>{
  const f=fixture([list([]),{method:'POST',path:'/v1/orders',error:true},list([])]);
  await assert.rejects(f.adapter.createOrReconcileOrder(command),rejected('ORDER_UNCONFIRMED'));
  assert.equal(f.calls.filter(x=>x.method==='POST').length,1);
  f.done();
});
test('duplicate provider matches, wrong amount, or wrong receipt are refused',async()=>{
  const f=fixture([list([order,order]),list([{...order,amount:999,amount_due:999}]),list([{...order,receipt:'OTHER'}])]);
  await assert.rejects(f.adapter.findOrder(command),rejected('AMBIGUOUS_ORDER'));
  await assert.rejects(f.adapter.findOrder(command),rejected('PROVIDER_MISMATCH'));
  await assert.rejects(f.adapter.findOrder(command),rejected('PROVIDER_MISMATCH'));
  f.done();
});
test('malformed receipt or non-integer/zero amount never calls provider',async()=>{
  const f=fixture([]);
  await assert.rejects(f.adapter.createOrReconcileOrder({...command,receipt:'a/b?bad'}),rejected('INVALID_RECEIPT'));
  await assert.rejects(f.adapter.createOrReconcileOrder({...command,receipt:'a'.repeat(41)}),rejected('INVALID_RECEIPT'));
  await assert.rejects(f.adapter.createOrReconcileOrder({...command,amountPaise:0}),rejected('INVALID_AMOUNT'));
  await assert.rejects(f.adapter.createOrReconcileOrder({...command,amountPaise:100.5}),rejected('INVALID_AMOUNT'));
  f.done();
});
test('checkout signature verified against stored order; forged callback causes no provider call',async()=>{
  assert.equal(verifyCheckoutSignature({storedOrderId:providerOrderId,receivedOrderId:providerOrderId,
    paymentId,signature:checkoutSignature,keySecret:SECRET}),true);
  const f=fixture([]);
  await assert.rejects(f.adapter.verifyCheckout({...checkout,signature:'0'.repeat(64)}),rejected('SIGNATURE_INVALID'));
  await assert.rejects(f.adapter.verifyCheckout({...checkout,receivedOrderId:'order_Other'}),rejected('SIGNATURE_INVALID'));
  await assert.rejects(f.adapter.verifyCheckout({...checkout,paymentId:'pay_Changed'}),rejected('SIGNATURE_INVALID'));
  f.done();
});
test('verified checkout requires exact captured payment and fully paid INR order',async()=>{
  const f=fixture([getPayment(payment),getOrder(paidOrder)]);
  const result=await f.adapter.verifyCheckout(checkout);
  assert.equal(result.providerPaymentId,paymentId);
  assert.equal(result.providerOrderId,providerOrderId);
  assert.equal(result.status,'captured');
  assert.equal(result.amountPaise,25900);
  assert.equal(result.method,'upi');
  assert.equal('vpa' in result,false);
  assert.equal('email' in result,false);
  f.done();
});
test('authorization alone or unpaid order cannot confirm fulfillment',async()=>{
  const f=fixture([getPayment({...payment,status:'authorized',captured:false}),getOrder(paidOrder),getPayment(payment),getOrder(order)]);
  await assert.rejects(f.adapter.verifyCheckout(checkout),rejected('PAYMENT_NOT_CAPTURED'));
  await assert.rejects(f.adapter.verifyCheckout(checkout),rejected('PAYMENT_NOT_CAPTURED'));
  f.done();
});
test('wrong provider currency, amount, order or method and any refunded amount fail closed',async()=>{
  const params=[
    {...payment,currency:'USD'},{...payment,amount:25899},{...payment,order_id:'order_Other'},
    {...payment,method:'card'},{...payment,amount_refunded:100}
  ];
  for (const p of params) {
    const f=fixture([getPayment(p),getOrder(paidOrder)]);
    await assert.rejects(f.adapter.verifyCheckout(checkout),e=>['PROVIDER_MISMATCH','PAYMENT_NOT_CAPTURED'].includes(e.code));
    f.done();
  }
});
test('valid webhook signature protects exact bytes and uses distinct webhook secret',()=>{
  const raw=Buffer.from('{ "event": "payment.captured", "payload": {"payment":{"entity":{"id":"pay_QATest01"}}} }');
  const signature=hmac(WEBHOOK,raw);
  const f=fixture([]);
  const r=f.adapter.parseWebhook({rawBody:raw,signature,eventId:'event_QA_1'});
  assert.equal(r.eventId,'event_QA_1');
  assert.equal(r.event,'payment.captured');
  assert.equal(verifyWebhookSignature({rawBody:raw,signature,webhookSecret:WEBHOOK}),true);
  const reformatted=Buffer.from(JSON.stringify(JSON.parse(raw.toString('utf8'))));
  assert.equal(verifyWebhookSignature({rawBody:reformatted,signature,webhookSecret:WEBHOOK}),false);
  assert.equal(verifyWebhookSignature({rawBody:raw,signature,webhookSecret:SECRET}),false);
  assert.throws(()=>f.adapter.parseWebhook({rawBody:raw,signature,eventId:'../unsafe'}),rejected('INVALID_EVENT_ID'));
  assert.throws(()=>f.adapter.parseWebhook({rawBody:raw,signature:'bad',eventId:'event_QA_1'}),rejected('SIGNATURE_INVALID'));
  f.done();
});
test('signed but malformed webhook cannot transition payment state',()=>{
  const raw=Buffer.from('not json');
  const f=fixture([]);
  assert.throws(()=>f.adapter.parseWebhook({rawBody:raw,signature:hmac(WEBHOOK,raw),eventId:'event_QA_2'}),rejected('INVALID_EVENT'));
  f.done();
});
test('refund API uses durable provider idempotency header and exact same body across retries',async()=>{
  const f=fixture([getPayment(payment),postRefund({},409),getPayment(payment),postRefund(refund)]);
  await assert.rejects(f.adapter.createRefund(refundCommand),rejected('PROVIDER_HTTP',409));
  const r=await f.adapter.createRefund(refundCommand);
  assert.deepEqual(f.calls[1].body,{amount:25900,speed:'normal',receipt:'refund_qa_111'});
  assert.deepEqual(f.calls[1].body,f.calls[3].body);
  assert.equal(f.calls[1].headers['X-Refund-Idempotency'],refundCommand.idempotencyKey);
  assert.equal(f.calls[1].headers['X-Refund-Idempotency'],f.calls[3].headers['X-Refund-Idempotency']);
  assert.equal(r.status,'pending');
  assert.equal('notes' in r,false);
  f.done();
});
test('full refund replay is reconciled by exact receipt without an extra write',async()=>{
  const f=fixture([getPayment({...payment,status:'refunded',amount_refunded:25900}),
    {method:'GET',path:'/v1/payments/'+paymentId+'/refunds?count=100',data:collection([{...refund,status:'processed'}])}]);
  const r=await f.adapter.createRefund(refundCommand);
  assert.equal(r.status,'processed');assert.equal(r.reconciled,true);
  assert.equal(f.calls.filter(x=>x.method==='POST').length,0);
  f.done();
});
test('refund validation rejects excessive amounts, bad key and uncaptured provider payment',async()=>{
  const f=fixture([getPayment({...payment,status:'authorized',captured:false})]);
  await assert.rejects(f.adapter.createRefund({...refundCommand,amountPaise:1}),rejected('INVALID_AMOUNT'));
  await assert.rejects(f.adapter.createRefund({...refundCommand,amountPaise:30000}),rejected('INVALID_AMOUNT'));
  await assert.rejects(f.adapter.createRefund({...refundCommand,idempotencyKey:'too-short'}),rejected('INVALID_IDEMPOTENCY'));
  await assert.rejects(f.adapter.createRefund(refundCommand),rejected('PAYMENT_NOT_CAPTURED'));
  f.done();
});
test('refund status read must match persisted amount, receipt and payment ID',async()=>{
  const path='/v1/payments/'+paymentId+'/refunds/'+refundId;
  const f=fixture([{method:'GET',path,data:{...refund,status:'processed'}},{method:'GET',path,data:{...refund,amount:100}}]);
  const r=await f.adapter.getRefund({paymentId,refundId,amountPaise:25900,receipt:refund.receipt});
  assert.equal(r.status,'processed');
  await assert.rejects(f.adapter.getRefund({paymentId,refundId,amountPaise:25900,receipt:refund.receipt}),rejected('PROVIDER_MISMATCH'));
  f.done();
});
