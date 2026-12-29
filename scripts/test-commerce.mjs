import {DatabaseSync} from 'node:sqlite';import assert from 'node:assert/strict';import fs from 'node:fs';import worker from '../dist/server/index.js';
class DB{constructor(){this.db=new DatabaseSync(':memory:');this.db.exec("PRAGMA foreign_keys=ON");for(const f of fs.readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort())for(const s of fs.readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint'))this.db.exec(s)}prepare(sql){const d=this.db;return{bind(...args){return{run:async()=>d.prepare(sql).run(...args),all:async()=>({results:d.prepare(sql).all(...args)}),first:async()=>d.prepare(sql).get(...args)||null}}}}async batch(stmts){this.db.exec('BEGIN');try{const out=[];for(const s of stmts)out.push(await s.run());this.db.exec('COMMIT');return out}catch(e){this.db.exec('ROLLBACK');throw e}}}
const fixturePassword=crypto.randomUUID()+crypto.randomUUID();
const DBx=new DB(),env={DB:DBx,ADMIN_USERNAME:'admin',ADMIN_PASSWORD:fixturePassword},base='https://daybasket-market.testing-8894.chatgpt.site';
let cookie='',count=0;async function req(path,method='GET',body,uid='customer1',admin=false){const headers={};if(uid){headers['oai-authenticated-user-id']=uid;headers['oai-authenticated-user-email']=uid+'@example.invalid'}if(admin)headers.cookie=cookie;if(body)headers['content-type']='application/json';const r=await worker.fetch(new Request(base+path,{method,headers,body:body?JSON.stringify(body):undefined}),env);const result=await r.json().catch(()=>null);return{status:r.status,result,headers:r.headers}}function ok(x,status=200){assert.equal(x.status,status,JSON.stringify(x.result));count++;return x.result}
const catalog=ok(await req('/api/catalog'));assert.equal(catalog.products.length,28);assert.equal(catalog.products.find(p=>p.id==='bananas').stock,40);
ok(await req('/api/admin/dashboard'),403);ok(await req('/api/orders','GET',undefined,''),401);ok(await req('/api/admin/login','POST',{username:'admin',password:'wrong'}),403);
ok(await req('/api/admin/login','POST',{password:fixturePassword}),403);ok(await req('/api/admin/login','POST',{username:'wrong',password:fixturePassword}),403);ok(await req('/api/admin/login','POST',{username:'admin',password:fixturePassword},''),401);
const login=await req('/api/admin/login','POST',{username:'admin',password:fixturePassword});ok(login);cookie=login.headers.get('set-cookie').split(';')[0];ok(await req('/api/admin/dashboard','GET',undefined,'customer1',true));ok(await req('/api/admin/dashboard','GET',undefined,'customer2',true),403);
const quote={items:{bananas:2,rice:3},coupon:'FRESH50'};const q=ok(await req('/api/quote','POST',quote));assert.equal(q.total,517);
const input={...quote,name:'Synthetic QA',phone:'+12025550100',address:'Example test address',city:'Kolkata',pin:'700001',request_id:'test-order-0000001',expected_total:q.total};
ok(await req('/api/orders','POST',{...input,expected_total:1}),409);
const o=ok(await req('/api/orders','POST',input),201).order;assert.equal(o.status,'Placed');assert.equal(o.items.length,2);
const dup=ok(await req('/api/orders','POST',input));assert.equal(dup.order.id,o.id);
let a=ok(await req('/api/catalog'));assert.equal(a.products.find(p=>p.id==='bananas').stock,38);
assert.equal(ok(await req('/api/orders','GET',undefined,'customer2')).orders.length,0);
ok(await req('/api/orders/'+o.id,'PUT',{status:'Cancelled'},'customer2'),404);
ok(await req('/api/admin/orders/'+o.id,'PUT',{status:'Delivered'},'customer1',true),409);
ok(await req('/api/admin/orders/'+o.id,'PUT',{status:'Confirmed'},'customer1',true));
ok(await req('/api/orders/'+o.id,'PUT',{status:'Cancelled'},'customer1'),409);
for(const status of ['Packed','Out for delivery','Delivered'])ok(await req('/api/admin/orders/'+o.id,'PUT',{status},'customer1',true));
assert.equal(ok(await req('/api/orders')).orders[0].events.length,5);
const second=ok(await req('/api/orders','POST',{...input,request_id:'test-order-0000002'}),201).order;
ok(await req('/api/orders/'+second.id,'PUT',{status:'Cancelled'}));a=ok(await req('/api/catalog'));assert.equal(a.products.find(p=>p.id==='bananas').stock,38);
ok(await req('/api/orders/'+second.id,'PUT',{status:'Cancelled'}),409);
const products=ok(await req('/api/admin/products','GET',undefined,'customer1',true));const p=products.products.find(x=>x.id==='bananas');
ok(await req('/api/admin/products/bananas','PUT',{...p,previous_stock:p.stock,previous_updated_at:p.updated_at,stock:0},'customer1',true));
ok(await req('/api/orders','POST',{...input,request_id:'test-order-0000003'}),409);
ok(await req('/api/admin/products','POST',{...p,id:'test-sku',name:'Synthetic product',stock:20},'customer1',true));
ok(await req('/api/admin/products/test-sku','PUT',{...p,id:'test-sku',name:'Synthetic product',active:0,stock:20,previous_stock:20,previous_updated_at:(await req('/api/admin/products','GET',undefined,'customer1',true)).result.products.find(x=>x.id==='test-sku').updated_at},'customer1',true));
assert(!ok(await req('/api/catalog')).products.some(p=>p.id==='test-sku'));
ok(await req('/api/admin/coupons','PUT',{code:'TEST10',minimum:100,discount:10,active:1},'customer1',true));
ok(await req('/api/admin/settings','PUT',{delivery_fee:30,free_delivery_min:400},'customer1',true));
assert.equal(ok(await req('/api/quote','POST',{items:{milk:4},coupon:'TEST10'})).total,136);
for(const path of ['inventory','customers','orders','audit','coupons','settings','dashboard'])ok(await req('/api/admin/'+path,'GET',undefined,'customer1',true));

for(const bad of ['constructor','toString','__proto__','missing-sku'])ok(await req('/api/quote','POST',{items:Object.fromEntries([[bad,1]])}),409);
ok(await req('/api/orders','POST',{...input,address:'Different synthetic address'}),409);
ok(await req('/api/orders','POST',{...input,items:{bananas:1}}),409);
ok(await req('/api/quote','POST',{items:{milk:0}}),409);
ok(await req('/api/quote','POST',{items:{milk:11}}),409);
ok(await req('/api/quote','POST',{items:{milk:1.5}}),409);
ok(await req('/api/quote','POST',{items:{milk:1},coupon:'NOTVALID'}),422);
const current=ok(await req('/api/admin/products','GET',undefined,'customer1',true)).products.find(x=>x.id==='milk');
ok(await req('/api/admin/products/milk','PUT',{...current,previous_stock:current.stock,previous_updated_at:current.updated_at,name:'New milk name'},'customer1',true));
ok(await req('/api/admin/products/milk','PUT',{...current,previous_stock:current.stock,previous_updated_at:current.updated_at,name:'Stale milk name'},'customer1',true),409);
const active=ok(await req('/api/catalog'));assert(!Object.hasOwn(active.products[0],'updated_at'));
// Payment method regression: only sandbox methods are accepted. No card numbers or UPI credentials are stored.
const paymentQuote=ok(await req('/api/quote','POST',{items:{milk:2}}));
const paymentInput={...input,items:{milk:2},coupon:'',expected_total:paymentQuote.total};
const methods={cod:'Demo COD • unpaid',card:'Demo Card • simulated',upi:'Demo UPI • simulated'};
for(const [method,label] of Object.entries(methods)){
 const v={...paymentInput,payment_method:method,request_id:'payment-qa-'+method+'-00001'};
 const o=ok(await req('/api/orders','POST',v),201).order;assert.equal(o.payment,label);
 assert.equal(ok(await req('/api/orders','POST',v)).order.id,o.id);
 ok(await req('/api/orders','POST',{...v,payment_method:method==='card'?'upi':'card'}),409);
 const adminDetail=ok(await req('/api/admin/orders/'+o.id,'GET',undefined,'customer1',true));assert.equal(adminDetail.order.payment,label);
 assert.equal(ok(await req('/api/orders/'+o.id,'PUT',{status:'Cancelled'})).order.payment,label);
}
for(const method of ['bitcoin','constructor','',null,1])ok(await req('/api/orders','POST',{...paymentInput,payment_method:method,request_id:'payment-qa-invalid-0001'}),422);
// Originals: each independently inventoried demo kit can be quoted, reserved and cancelled.
const originals=ok(await req('/api/catalog')).products.filter(p=>p.category==='DayBasket Originals');
assert.equal(originals.length,12);
assert.equal(new Set(originals.map(p=>p.image)).size,12);
const originalAdmin=ok(await req('/api/admin/products','GET',undefined,'customer1',true));
assert(originalAdmin.categories.includes('DayBasket Originals'));assert(originals.every(p=>originalAdmin.images.includes(p.image)));
for(const product of originals){
 const items={[product.id]:1},quote=ok(await req('/api/quote','POST',{items}));
 const placed=ok(await req('/api/orders','POST',{...input,items,coupon:'',expected_total:quote.total,request_id:'original-qa-'+product.id}),201).order;
 assert.equal(placed.items[0].product_id,product.id);
 assert.equal(ok(await req('/api/catalog')).products.find(p=>p.id===product.id).stock,product.stock-1);
 ok(await req('/api/orders/'+placed.id,'PUT',{status:'Cancelled'}));
 assert.equal(ok(await req('/api/catalog')).products.find(p=>p.id===product.id).stock,product.stock);
}
// Inline status review uses the same transition rules and checks the reviewed status.
const quickQuote=ok(await req('/api/quote','POST',{items:{'db-original-shukto-kit':2}}));
const quickBefore=ok(await req('/api/catalog')).products.find(p=>p.id==='db-original-shukto-kit').stock;
const quickOrder=ok(await req('/api/orders','POST',{...input,items:{'db-original-shukto-kit':2},coupon:'',expected_total:quickQuote.total,request_id:'quick-status-order-00001'}),201).order;
const listed=ok(await req('/api/admin/orders','GET',undefined,'customer1',true));
assert.deepEqual(listed.transitions.Placed,['Confirmed','Cancelled']);assert.deepEqual(listed.transitions.Delivered,[]);
assert.equal(listed.orders.find(x=>x.id===quickOrder.id).status,'Placed');
const review=ok(await req('/api/admin/orders/'+quickOrder.id,'GET',undefined,'customer1',true));assert.equal(review.order.items[0].quantity,2);assert.deepEqual(review.next,['Confirmed','Cancelled']);
ok(await req('/api/admin/orders/'+quickOrder.id,'PUT',{status:'Packed',expected_status:'Placed'},'customer1',true),409);
ok(await req('/api/admin/orders/'+quickOrder.id,'PUT',{status:'Confirmed',expected_status:'wrong'},'customer1',true),422);
ok(await req('/api/admin/orders/'+quickOrder.id,'PUT',{status:'Confirmed',expected_status:'Placed'},'customer2',true),403);
assert.equal(ok(await req('/api/admin/orders/'+quickOrder.id,'PUT',{status:'Confirmed',expected_status:'Placed'},'customer1',true)).order.status,'Confirmed');
ok(await req('/api/admin/orders/'+quickOrder.id,'PUT',{status:'Cancelled',expected_status:'Placed'},'customer1',true),409);
assert.equal(ok(await req('/api/catalog')).products.find(p=>p.id==='db-original-shukto-kit').stock,quickBefore-2);
assert.equal(ok(await req('/api/admin/orders/'+quickOrder.id,'PUT',{status:'Cancelled',expected_status:'Confirmed'},'customer1',true)).order.status,'Cancelled');
ok(await req('/api/admin/orders/'+quickOrder.id,'PUT',{status:'Cancelled',expected_status:'Confirmed'},'customer1',true),409);
assert.equal(ok(await req('/api/catalog')).products.find(p=>p.id==='db-original-shukto-kit').stock,quickBefore);
assert.deepEqual(ok(await req('/api/admin/orders/'+quickOrder.id,'GET',undefined,'customer1',true)).next,[]);
ok(await req('/api/admin/logout','POST',{},'customer1',true));
ok(await req('/api/admin/dashboard','GET',undefined,'customer1',true),403);
console.log('PASS '+count+' API checks including authorization, persistent orders, coupon, concurrency guards, status transitions, inventory releases, admin CRUD, reporting.');
