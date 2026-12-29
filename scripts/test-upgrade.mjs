import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
const dir=mkdtempSync(join(tmpdir(),'db-upgrade-'));const db=new DatabaseSync(join(dir,'daybasket.sqlite'));
const now='2026-12-20T00:00:00Z';const fixturePassword=crypto.randomUUID()+crypto.randomUUID();
db.exec('PRAGMA foreign_keys=ON; CREATE TABLE _local_migrations(name TEXT PRIMARY KEY);');
for(const s of readFileSync('drizzle/0000_commerce.sql','utf8').split('--> statement-breakpoint'))db.exec(s);
db.prepare('INSERT INTO _local_migrations VALUES(?)').run('0000_commerce.sql');
db.exec("INSERT INTO settings VALUES('seeded','1'),('delivery_fee','25'),('free_delivery_min','499'); INSERT INTO coupons VALUES('FRESH50',50,499,1)");
db.prepare('INSERT INTO products VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').run('bananas','Existing bananas','1 pc','Fruits & vegetables',45,55,'Fresh','Old SKU','/assets/bananas.webp',40,1,now,now);
db.prepare('INSERT INTO customers VALUES(?,?,?,?,?)').run('local-qa1','Previous test customer','customer1@example.invalid',now,now);
db.prepare('INSERT INTO orders VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run('OLD-FIXTURE','local-qa1','old-fixture-request','Previous test customer','+12025550100','Example address','Kolkata','700001','Placed',90,25,0,115,'','Demo COD',now,now);
db.prepare('INSERT INTO order_items VALUES(?,?,?,?,?,?)').run('OLD-FIXTURE','bananas','Existing bananas','1 pc',45,2);
db.prepare('INSERT INTO order_events(order_id,status,created_at,actor) VALUES(?,?,?,?)').run('OLD-FIXTURE','Placed',now,'local-qa1');
db.close();writeFileSync(join(dir,'admin-code.txt'),fixturePassword+'\n');
const probe=createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));const p=spawn(process.execPath,['local/server.mjs'],{env:{...process.env,PORT:String(port),DAYBASKET_DATA_DIR:dir},stdio:['ignore','pipe','pipe']});
try{
 await new Promise((resolve,reject)=>{let t=setTimeout(()=>reject(Error('timeout')),8000);p.on('exit',code=>reject(Error('server exit '+code)));p.stdout.on('data',c=>{if(String(c).includes('DayBasket is running locally')){clearTimeout(t);resolve()}})});
 const base='http://127.0.0.1:'+port;
 const orders=await(await fetch(base+'/api/orders')).json();assert.equal(orders.orders[0].id,'OLD-FIXTURE');
 const catalog=await(await fetch(base+'/api/catalog')).json();assert.equal(catalog.products[0].stock,38);assert.equal(catalog.products.length,13);assert.equal(catalog.products.filter(p=>p.category==='DayBasket Originals').length,12);assert.equal(catalog.products.find(p=>p.id==='bananas').name,'Existing bananas');
 const res=await fetch(base+'/api/admin/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:'admin',password:fixturePassword})});assert.equal(res.status,200);
 const check=new DatabaseSync(join(dir,'daybasket.sqlite'));assert.equal(check.prepare('SELECT COUNT(*) AS n FROM _local_migrations').get().n,5);check.close();
 console.log('PASS v1-to-current database migration: existing order, product, stock and local admin code preserved.');
}finally{await new Promise(resolve=>{p.once('exit',resolve);p.kill()});rmSync(dir,{recursive:true,force:true})}
