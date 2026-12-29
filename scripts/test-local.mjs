import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
const probe=createServer();
await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));
const port=probe.address().port;
await new Promise(resolve=>probe.close(resolve));
const data=mkdtempSync(join(tmpdir(),'daybasket-test-')),base='http://127.0.0.1:'+port,password=crypto.randomUUID()+crypto.randomUUID();
let server;
async function start(){
 server=spawn(process.execPath,['local/server.mjs'],{env:{...process.env,PORT:String(port),DAYBASKET_DATA_DIR:data,DAYBASKET_ADMIN_CODE:password},stdio:['ignore','pipe','pipe']});
 await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('Server start timeout')),8000);server.once('error',reject);server.once('exit',c=>reject(Error('Server exited '+c)));server.stdout.on('data',chunk=>{if(String(chunk).includes('DayBasket is running locally')){clearTimeout(timeout);resolve()}})})
}
async function stop(){if(!server||server.exitCode!==null)return;await new Promise(resolve=>{server.once('exit',resolve);server.kill()})}
let cookie='';
async function api(path,method='GET',obj,account='qa1',admin=false){
 const hdr={Cookie:'db_local_user='+account+(admin?'; '+cookie:'')};if(obj)hdr['Content-Type']='application/json';
 const response=await fetch(base+path,{method,headers:hdr,body:obj?JSON.stringify(obj):undefined});
 const val=await response.json();return {response,val};
}
try{
 await start();
 assert.equal((await fetch(base+'/')).status,200);assert.equal((await fetch(base+'/admin')).status,200);
 const initial=await api('/api/catalog');assert.equal(initial.val.products.length,28);
 assert.equal((await api('/api/admin/dashboard')).response.status,403);
 const log=await api('/api/admin/login','POST',{username:'admin',password});assert.equal(log.response.status,200);cookie=log.response.headers.get('set-cookie').split(';')[0];
 assert.equal((await api('/api/admin/dashboard','GET',undefined,'qa1',true)).response.status,200);
 const q=await api('/api/quote','POST',{items:{bananas:2}});
 const o=await api('/api/orders','POST',{items:{bananas:2},expected_total:q.val.total,name:'QA Synthetic',phone:'+12025550100',address:'Example test address',city:'Kolkata',pin:'700001',request_id:'test-local-http-001'});
 assert.equal(o.response.status,201);const id=o.val.order.id;
 assert.equal((await api('/api/orders','GET',undefined,'qa2')).val.orders.length,0);
 assert.equal((await api('/api/admin/orders/'+id,'PUT',{status:'Confirmed'},'qa1',true)).response.status,200);
 await stop();await start();
 const after=await api('/api/orders');assert.equal(after.val.orders[0].id,id);assert.equal(after.val.orders[0].status,'Confirmed');
 const cat=await api('/api/catalog');assert.equal(cat.val.products.find(p=>p.id==='bananas').stock,38);
 const payload={items:{bananas:2},expected_total:q.val.total,name:'QA Synthetic',phone:'+12025550100',address:'Example test address',city:'Kolkata',pin:'700001',request_id:'test-local-cancel-002'};
 const repeated=await Promise.all([api('/api/orders','POST',payload),api('/api/orders','POST',payload)]);
 assert.equal(repeated[0].val.order.id,repeated[1].val.order.id);
 assert.deepEqual(repeated.map(x=>x.response.status).sort(),[200,201]);
 const cancelId=repeated[0].val.order.id;
 const cancellations=await Promise.all([api('/api/orders/'+cancelId,'PUT',{status:'Cancelled'}),api('/api/orders/'+cancelId,'PUT',{status:'Cancelled'})]);
 assert.deepEqual(cancellations.map(x=>x.response.status).sort(),[200,409]);
 await stop();await start();
 const cancelled=(await api('/api/orders')).val.orders.find(x=>x.id===cancelId);
 assert.equal(cancelled.status,'Cancelled');assert.equal(cancelled.events.filter(x=>x.status==='Cancelled').length,1);
 assert.equal((await api('/api/catalog')).val.products.find(p=>p.id==='bananas').stock,38);
 assert.equal((await api('/api/admin/dashboard','GET',undefined,'qa1',true)).response.status,200);
 const inventory=await api('/api/admin/inventory','GET',undefined,'qa1',true);
 assert.equal(inventory.val.events.filter(e=>e.order_id===cancelId&&e.reason==='Order cancelled').length,1);
 const staleAccount=await fetch(base+'/api/orders',{headers:{Cookie:'db_local_user=qa2','X-DayBasket-Local-Account':'qa1'}});assert.equal(staleAccount.status,409);
 const signedOut=await api('/api/admin/logout','POST',{},'qa1',true);assert.equal(signedOut.response.status,200);
 assert.equal((await api('/api/admin/dashboard','GET',undefined,'qa1',true)).response.status,403);
 const crossOrigin=await fetch(base+'/api/quote',{method:'POST',headers:{Origin:'https://example.invalid','Content-Type':'application/json'},body:JSON.stringify({items:{bananas:1}})});assert.equal(crossOrigin.status,403);

 console.log('PASS local HTTP: storefront, admin login/revocation, order/customer isolation, concurrent idempotency and cancellation, single stock restore, persistence across two restarts, stale account and cross-origin rejection.');
}finally{await stop();rmSync(data,{recursive:true,force:true})}
