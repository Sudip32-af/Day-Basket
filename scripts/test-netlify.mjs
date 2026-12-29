import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createBackend} from '../netlify/lib/backend.mjs';
const fakeToken=crypto.randomUUID()+crypto.randomUUID();const pass=crypto.randomUUID()+crypto.randomUUID();
const verifier=createHash('sha256').update(fakeToken).digest('hex');
class MockStore{
 data=null;etag=null;version=0;
 async getWithMetadata(){return this.data?{data:this.data.slice(0),etag:this.etag}:null}
 async set(key,data,options){if(options.onlyIfNew&&this.data||options.onlyIfMatch&&options.onlyIfMatch!==this.etag)return{modified:false};this.data=data.slice(0);this.etag='"'+(++this.version)+'"';return{modified:true,etag:this.etag}}
}
const store=new MockStore();let backend=createBackend(store,{verifier});const base='https://day-basket.netlify.app';let cookie='',count=0;
async function call(path,method='GET',body,cookies=cookie,extra={}){
 const headers=new Headers(extra);if(cookies)headers.set('Cookie',cookies);if(body)headers.set('Content-Type','application/json');
 const res=await backend(new Request(base+path,{method,headers,...(body?{body:JSON.stringify(body)}:{})}),{ip:'203.0.113.7'});
 const payload=await res.json().catch(()=>({}));return{res,payload};
}
function ok(r,status=200){assert.equal(r.res.status,status,JSON.stringify(r.payload));count++;return r.payload}
const catalog=await call('/api/catalog');ok(catalog);assert.equal(catalog.payload.products.length,28);cookie=catalog.res.headers.getSetCookie()[0].split(';')[0];
assert.match(cookie,/^db_visitor=[a-f0-9]{64}\.[a-f0-9]{64}$/);
ok(await call('/api/admin/dashboard'),403);
ok(await call('/api/admin/dashboard','GET',null,'',{'oai-authenticated-user-id':'admin'}),403);
ok(await call('/api/admin/login','POST',{username:'admin',password:pass}),503);
ok(await call('/api/admin/setup','POST',{token:'wrong',password:pass}),403);
ok(await call('/api/admin/setup','POST',{token:fakeToken,password:pass}),201);
ok(await call('/api/admin/setup','POST',{token:fakeToken,password:pass}),409);
ok(await call('/api/admin/login','POST',{username:'admin',password:'wrong'}),403);
const login=await call('/api/admin/login','POST',{username:'admin',password:pass});ok(login);const admin=login.res.headers.getSetCookie().find(c=>c.startsWith('db_admin='));assert.ok(admin);cookie+='; '+admin.split(';')[0];
ok(await call('/api/me'));assert.equal((await call('/api/me')).payload.admin,true);
ok(await call('/api/admin/dashboard'));
backend=createBackend(store,{verifier});ok(await call('/api/admin/dashboard'));ok(await call('/api/admin/products'));
const quote=ok(await call('/api/quote','POST',{items:{bananas:2}}));
const payload={items:{bananas:2},expected_total:quote.total,name:'Synthetic QA',phone:'+12025550100',address:'Example address',city:'Kolkata',pin:'700001',request_id:'netlify-test-request-001',payment_method:'upi'};
const duplicates=await Promise.all([call('/api/orders','POST',payload),call('/api/orders','POST',payload)]);
assert.deepEqual(duplicates.map(x=>x.res.status).sort(),[200,201]);const order=duplicates[0].payload.order;assert.equal(order.id,duplicates[1].payload.order.id);count+=2;
const catAfter=ok(await call('/api/catalog'));assert.equal(catAfter.products.find(p=>p.id==='bananas').stock,38);
const foreign=ok(await call('/api/orders','GET',null,''));assert.equal(foreign.orders.length,0);
const ours=ok(await call('/api/orders'));assert.equal(ours.orders[0].id,order.id);
ok(await call('/api/admin/orders/'+order.id,'PUT',{status:'Confirmed'}));
const orderAdmin=ok(await call('/api/admin/orders/'+order.id));assert.equal(orderAdmin.order.status,'Confirmed');
const concurrentCancels=await Promise.all([call('/api/admin/orders/'+order.id,'PUT',{status:'Cancelled',expected_status:'Confirmed'}),call('/api/admin/orders/'+order.id,'PUT',{status:'Cancelled',expected_status:'Confirmed'})]);
assert.deepEqual(concurrentCancels.map(x=>x.res.status).sort(),[200,409]);count+=2;
const cancelled=ok(await call('/api/admin/orders/'+order.id));assert.equal(cancelled.order.events.filter(e=>e.status==='Cancelled').length,1);assert.equal(cancelled.order.status,'Cancelled');assert.deepEqual(cancelled.next,[]);
assert.equal(ok(await call('/api/catalog')).products.find(p=>p.id==='bananas').stock,40);
ok(await call('/api/admin/logout','POST',{}));ok(await call('/api/admin/dashboard'),403);
ok(await call('/api/admin/login','POST',{username:'admin',password:pass},'',{'Origin':'https://example.invalid'}),403);
console.log('PASS '+count+' Netlify backend checks including one-time setup, password, spoof rejection, persistence, atomic checkout idempotency, customer isolation and admin logout.');
