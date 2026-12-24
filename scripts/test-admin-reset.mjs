import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
const dir=mkdtempSync(join(tmpdir(),'db-admin-reset-'));
const probe=createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));
const env={...process.env,PORT:String(port),DAYBASKET_DATA_DIR:dir};delete env.DAYBASKET_ADMIN_CODE;delete env.DAYBASKET_ADMIN_USERNAME;
const base='http://127.0.0.1:'+port;
let server;
async function start(){server=spawn(process.execPath,['local/server.mjs'],{env,stdio:['ignore','pipe','pipe']});await new Promise((r,j)=>{const t=setTimeout(()=>j(Error('startup timeout')),8000);server.once('exit',c=>j(Error('server exited '+c)));server.stdout.on('data',b=>{if(String(b).includes('DayBasket is running locally')){clearTimeout(t);r()}})})}
async function stop(){if(server&&server.exitCode===null)await new Promise(r=>{server.once('exit',r);server.kill()})}
const login=(username,password)=>fetch(base+'/api/admin/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password})});
try{
 await start();
 const old=readFileSync(join(dir,'admin-code.txt'),'utf8').trim();
 assert.ok(old.length>=12);
 const html=await (await fetch(base+'/admin')).text();assert.match(html,/autocomplete="username"/);assert.match(html,/autocomplete="current-password"/);assert.match(html,/id="show-password"/);
 const initial=await login('admin',old);assert.equal(initial.status,200);const cookie=initial.headers.get('set-cookie').split(';')[0];
 const catalog=await(await fetch(base+'/api/catalog')).json();
 const blocked=spawnSync(process.execPath,['local/reset-admin.mjs'],{env,encoding:'utf8'});assert.notEqual(blocked.status,0);
 await stop();
 const newPass='qa-reset-fixture-only-123456';
 const reset=spawnSync(process.execPath,['local/reset-admin.mjs','--choose-password'],{env,input:newPass+'\n',encoding:'utf8'});assert.equal(reset.status,0,reset.stderr);
 assert.equal(readFileSync(join(dir,'admin-code.txt'),'utf8').trim(),newPass);
 await start();
 assert.equal((await fetch(base+'/api/admin/dashboard',{headers:{Cookie:cookie}})).status,403);
 assert.equal((await login('admin',old)).status,403);
 assert.equal((await login('wrong',newPass)).status,403);
 assert.equal((await login('admin',newPass)).status,200);
 assert.deepEqual(await(await fetch(base+'/api/catalog')).json(),catalog);
 await stop();
 const generated=spawnSync(process.execPath,['local/reset-admin.mjs'],{env,encoding:'utf8'});assert.equal(generated.status,0,generated.stderr);const fresh=readFileSync(join(dir,'admin-code.txt'),'utf8').trim();assert.notEqual(fresh,newPass);assert.ok(fresh.length>=12);
 await start();assert.equal((await login('admin',fresh)).status,200);
 console.log('PASS local admin: generated account, login form, invalid credentials, reset while running blocked, chosen and generated password reset, session revoked and catalog preserved.');
}finally{await stop();rmSync(dir,{recursive:true,force:true})}
