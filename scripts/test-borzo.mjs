import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {BORZO_TEST_BASE, createBorzoSandbox, buildBorzoTestPayload, verifyBorzoCallback, parseBorzoCallback} from '../netlify/lib/integrations/borzo.mjs';

const input = {
  clientOrderId:'QA-FICTIONAL-001', matter: 'Fictional groceries', weightKg:3,
  pickup:{address:'Fictional Pickup Lane, Example City 100001',name:'Sample merchant',phone:'919999990001'},
  drop:{address:'Fictional Drop Lane, Example City 100002',name:'Sample customer',phone:'+91 99999 90002'},
};
const token = 'sandbox-test-fixture-token', callbackSecret = 'callback-test-fixture-only';
const providerOrder = (orderStatus='available', deliveryStatus='planned', cost='85.00', visited=false) => ({
  order_id: 78123, status: orderStatus, payment_amount:cost, points:[
    {address:input.pickup.address,courier_visit_datetime:visited?'2026-12-27T00:00:00+05:30':null},
    {address:input.drop.address,client_order_id:input.clientOrderId, delivery:{status:deliveryStatus}},
  ],
  private_provider_data: 'should not be returned',
});
const price = (cost='85.00', warnings=[], parameterWarnings={}) => ({is_successful:true, order:{payment_amount:cost},warnings,parameter_warnings:parameterWarnings});
function fakeFetch(responses) {
  const calls=[];
  const fetchImpl=async(url,options) => {
    assert.ok(url.startsWith(BORZO_TEST_BASE+'/'), 'wrong API origin');
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers['X-DV-Auth-Token'],token);
    calls.push({path:url.slice(BORZO_TEST_BASE.length), method:options.method, body:options.body&&JSON.parse(options.body)});
    assert.ok(responses.length,'unexpected network request');
    const response=responses.shift();
    if (response instanceof Error) throw response;
    return {status: response.status ?? 200, json: async()=>response.json};
  };
  return {calls, client:createBorzoSandbox({mode:'test',authToken:token,fetchImpl})};
}
const tests=[];
const test=(name, fn)=>tests.push({name,fn});
const err = (code, uncertain=false) => e => e?.code===code && !!e.uncertain===uncertain && !e.message.includes(token) && !e.message.includes(input.pickup.address);

test('fixed test host, no live or implicit credentials', async()=>{
  assert.throws(()=>createBorzoSandbox({mode:'live',authToken:token,fetchImpl:()=>{throw Error('unexpected')} }), err('BORZO_DISABLED'));
  let n=0;
  const disabled=createBorzoSandbox({authToken:token,fetchImpl:async()=>{n++;throw Error()}});
  await assert.rejects(disabled.quote(input),err('BORZO_DISABLED'));
  const noToken=createBorzoSandbox({mode:'test',fetchImpl:async()=>{n++;throw Error()}});
  await assert.rejects(noToken.quote(input),err('BORZO_DISABLED'));
  assert.equal(n,0);
});
test('validated payload, no notifications, secret or COD collection', ()=>{
  const payload=buildBorzoTestPayload({...input, payment_method:'bank_card', taking_amount:'9999.00', is_client_notification_enabled:true, extra:'ignored'});
  assert.deepEqual(payload,{
    type:'standard',matter:input.matter,vehicle_type_id:8,total_weight_kg:3,
    is_client_notification_enabled:false,is_contact_person_notification_enabled:false,is_route_optimizer_enabled:false,
    points:[{address:input.pickup.address,contact_person:{phone:'919999990001',name:'Sample merchant'}},
      {address:input.drop.address,contact_person:{phone:'919999990002',name:'Sample customer'},client_order_id:input.clientOrderId}],
  });
  for(const bad of [
    null,{...input,weightKg:0},{...input,weightKg:21},{...input,weightKg:1.5},
    {...input,clientOrderId:'!bad!'},{...input,matter:''},{...input,pickup:{...input.pickup,phone:'123'}},
    {...input,pickup:{...input.pickup,address:'\nX'}},{...input,drop:{...input.drop,latitude:100,longitude:1}},
    {...input,pickup:{...input.pickup,latitude:12}},{...input,pickup:{...input.pickup,address:input.drop.address}},
  ]) assert.throws(()=>buildBorzoTestPayload(bad),err('BORZO_INVALID_INPUT'));
});
test('quote recognizes price in minor units and posts only to test endpoint', async()=>{
  const m=fakeFetch([{json:price('85.35')}]);
  assert.deepEqual(await m.client.quote(input),{mode:'test',provider:'borzo',serviceable:true,amountPaise:8535,currency:'INR',needsCorrection:false});
  assert.equal(m.calls.length,1);assert.equal(m.calls[0].path,'/calculate-order');assert.equal(m.calls[0].method,'POST');
});
test('quote price does not imply serviceability with warnings, parameter warnings, missing warnings or malformed amount', async()=>{
  for (const json of [
    price('85.35',['invalid_parameters']),
    price('85.35',[],{points:[{address:['invalid']}]}),
    {is_successful:true,order:{payment_amount:'85.35'}},
    price('85x35'),price('85.3'),price('-85.35'),price(85.35),price(null),
  ]) {
    const m=fakeFetch([{json}]);const q=await m.client.quote(input);
    assert.equal(q.serviceable,false);assert.equal(q.amountPaise,null);
  }
});
test('upstream rejection or exception does not expose PII or token', async()=>{
  for (const [response,code] of [
    [{status:400,json:{is_successful:false,errors:[token,input.pickup.address]}},'BORZO_REJECTED'],
    [new Error(token+' '+input.pickup.address),'BORZO_UNAVAILABLE'],
    [{status:503,json:{is_successful:false,errors:[token]}},'BORZO_UNAVAILABLE'],
  ]) {
    const m=fakeFetch([response]);await assert.rejects(m.client.quote(input),err(code));
  }
});
test('dispatch requires explicit test confirmation, valid expected price and successful current quote', async()=>{
  const m0=fakeFetch([]);
  await assert.rejects(m0.client.create(input),err('BORZO_INVALID_INPUT'));
  assert.equal(m0.calls.length,0);
  for(const json of [price('86.00'),price('85.00',['invalid_parameters'])]){
    const m=fakeFetch([{json}]);
    await assert.rejects(m.client.create(input,{confirmTestBooking:true,expectedAmountPaise:8500}),err('BORZO_QUOTE_CHANGED'));
    assert.equal(m.calls.length,1);assert.equal(m.calls[0].path,'/calculate-order');
  }
});
test('explicit sandbox booking re-quotes once and creates once; sanitized status',async()=>{
  const m=fakeFetch([{json:price()},{json:{is_successful:true,order:providerOrder()}}]);
  const result=await m.client.create(input,{confirmTestBooking:true,expectedAmountPaise:8500});
  assert.deepEqual(m.calls.map(c=>c.path),['/calculate-order','/create-order']);
  assert.deepEqual(m.calls[0].body,m.calls[1].body);
  assert.equal(result.providerOrderId,78123);assert.equal(result.amountPaise,8500);assert.equal(result.phase,'pending');assert.equal(result.requiresReview,false);
  assert.equal(result.private_provider_data,undefined);assert.equal(result.points,undefined);
});
test('changed actual booking amount marks review; timeout is unknown and never retried',async()=>{
  const m=fakeFetch([{json:price()},{json:{is_successful:true,order:providerOrder('available','planned','85.20')}}]);
  const result=await m.client.create(input,{confirmTestBooking:true,expectedAmountPaise:8500});
  assert.equal(result.requiresReview,true);assert.equal(m.calls.length,2);
  const t=fakeFetch([{json:price()},new Error('timeout '+token)]);
  await assert.rejects(t.client.create(input,{confirmTestBooking:true,expectedAmountPaise:8500}),err('BORZO_RESULT_UNKNOWN',true));
  assert.equal(t.calls.length,2);
});
test('malformed booking result and wrong client reference remain unknown',async()=>{
  for(const order of [{status:'available'}, {...providerOrder(), points:[{client_order_id:'another'}]}]){
    const m=fakeFetch([{json:price()},{json:{is_successful:true,order}}]);
    await assert.rejects(m.client.create(input,{confirmTestBooking:true,expectedAmountPaise:8500}),err('BORZO_RESULT_UNKNOWN',true));
  }
});
test('tracking uses provider ID plus stable client reference and derives phase from actual drop state',async()=>{
  for(const [orderStatus,deliveryStatus,expected] of [
    ['active','courier_assigned','courier_assigned'],['active','parcel_picked_up','in_transit'],
    ['completed','finished','delivered'],['completed','return_finished','return'],['completed','unknown','unknown'],
  ]){
    const m=fakeFetch([{json:{is_successful:true,orders:[providerOrder(orderStatus,deliveryStatus)]}}]);
    const value=await m.client.getStatus('78123',input.clientOrderId);
    assert.equal(value.phase,expected);assert.equal(m.calls[0].path,'/orders?order_id=78123');assert.equal(m.calls[0].method,'GET');
  }
  const foreign=fakeFetch([{json:{is_successful:true,orders:[providerOrder()]}}]);
  await assert.rejects(foreign.client.getStatus(78123,'OTHER'),err('BORZO_UNAVAILABLE'));
});
test('cancellation explicit only, preflight prevents cancel after courier visit or delivery',async()=>{
  const absent=fakeFetch([]);
  await assert.rejects(absent.client.cancel(78123,input.clientOrderId),err('BORZO_INVALID_INPUT'));assert.equal(absent.calls.length,0);
  const visited=fakeFetch([{json:{is_successful:true,orders:[providerOrder('active','parcel_picked_up','85.00',true)]}}]);
  await assert.rejects(visited.client.cancel(78123,input.clientOrderId,{confirmTestCancellation:true}),err('BORZO_NOT_CANCELLABLE'));
  assert.equal(visited.calls.length,1);
  const cancelled=fakeFetch([{json:{is_successful:true,orders:[providerOrder('canceled','canceled')]}}]);
  assert.equal((await cancelled.client.cancel(78123,input.clientOrderId,{confirmTestCancellation:true})).phase,'canceled');
  assert.equal(cancelled.calls.length,1);
  const m=fakeFetch([{json:{is_successful:true,orders:[providerOrder()]}},{json:{is_successful:true,order:providerOrder('canceled','canceled')}}]);
  assert.equal((await m.client.cancel(78123,input.clientOrderId,{confirmTestCancellation:true})).phase,'canceled');
  assert.deepEqual(m.calls.map(x=>[x.path,x.body]),[['/orders?order_id=78123',undefined],['/cancel-order',{order_id:78123}]]);
});
test('cancel ambiguous response does not imply cancellation',async()=>{
  const m=fakeFetch([{json:{is_successful:true,orders:[providerOrder()]}},{json:{is_successful:true,order:providerOrder()}}]);
  await assert.rejects(m.client.cancel(78123,input.clientOrderId,{confirmTestCancellation:true}),err('BORZO_RESULT_UNKNOWN',true));
});
test('callback must validate HMAC against exact raw bytes and produces minimal dedupe observation',()=>{
  const event={event_type:'order_changed',event_datetime:'2026-12-27T10:30:00+05:30',order:providerOrder()};
  const raw=Buffer.from(JSON.stringify(event,null,2));
  const sign=body=>createHmac('sha256',callbackSecret).update(body).digest('hex');
  const sig=sign(raw);
  assert.equal(verifyBorzoCallback(raw,sig,callbackSecret),true);
  assert.equal(verifyBorzoCallback(JSON.stringify(event),sig,callbackSecret),false);
  assert.equal(verifyBorzoCallback(raw,sig,'wrong-secret'),false);
  assert.equal(verifyBorzoCallback(raw,'abc',callbackSecret),false);
  assert.equal(verifyBorzoCallback(raw,'0'.repeat(64),callbackSecret),false);
  assert.equal(verifyBorzoCallback(Buffer.alloc(256*1024+1),sig,callbackSecret),false);
  assert.throws(()=>parseBorzoCallback(raw,'0'.repeat(64),callbackSecret),err('BORZO_INVALID_SIGNATURE'));
  const parsed=parseBorzoCallback(raw,sig,callbackSecret);
  assert.equal(parsed.providerOrderId,78123);assert.equal(parsed.status,'available');assert.equal(parsed.eventTime,'2026-12-27T05:00:00.000Z');
  assert.equal(parsed.payloadDigest,parseBorzoCallback(raw,sig,callbackSecret).payloadDigest);
  assert.equal(parsed.order,undefined);assert.equal(parsed.points,undefined);
  const delivery=Buffer.from(JSON.stringify({event_type:'delivery_changed',event_datetime:'2026-12-27T05:00:00Z',delivery:{order_id:78123,status:'finished'}}));
  assert.equal(parseBorzoCallback(delivery,sign(delivery),callbackSecret).status,'finished');
});
for (const {name,fn} of tests) {await fn();console.log('PASS',name);}
console.log('PASS '+tests.length+' Borzo sandbox adapter suites, injected mocked fetch only.');
