import {DatabaseSync} from 'node:sqlite';
import {randomBytes,createHash,createHmac,scryptSync,timingSafeEqual} from 'node:crypto';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import worker from './generated-worker.mjs';
import {migrations} from './generated-migrations.mjs';
import {setupVerifier} from './setup-verifier.mjs';

const DB_KEY='commerce-v1.sqlite';
const MAX_BYTES=4*1024*1024;
const hash=value=>createHash('sha256').update(value).digest('hex');
const hmac=(secret,value)=>createHmac('sha256',secret).update(value).digest('hex');
const equalHex=(a,b)=>typeof a==='string'&&typeof b==='string'&&/^[0-9a-f]{64}$/.test(a)&&/^[0-9a-f]{64}$/.test(b)&&timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
const secret=()=>randomBytes(32).toString('hex');
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'same-origin'}});
const problem=(status,message)=>Object.assign(new Error(message),{status});
const visitorCookie=token=>'db_visitor='+token+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=31536000';
function readVisitor(cookie,secretKey){
 const match=(cookie||'').match(/(?:^|;\s*)db_visitor=([a-f0-9]{64})\.([a-f0-9]{64})(?:;|$)/);
 if(match&&equalHex(match[2],hmac(secretKey,'visitor:'+match[1])))return {token:match[1],fresh:false};
 return {token:secret(),fresh:true};
}
function passwordHash(password,salt){return scryptSync(password,salt,32).toString('hex')}
const validPassword=p=>typeof p==='string'&&p.length>=16&&p.length<=200&&p===p.trim();
function parseBody(bytes,headers){if(!headers.get('content-type')?.startsWith('application/json'))throw problem(415,'JSON required.');let v;try{v=JSON.parse(bytes.toString('utf8'))}catch{throw problem(400,'Invalid JSON.')}if(!v||Array.isArray(v)||typeof v!=='object')throw problem(400,'Invalid request.');return v}
function makeAdapter(db,markDirty){
 return {prepare(sql){return {bind(...args){return {
  runSync(){const result=db.prepare(sql).run(...args);markDirty();return result},
  async run(){return this.runSync()},
  async all(){return {results:db.prepare(sql).all(...args)}},
  async first(){return db.prepare(sql).get(...args)||null}
 }}}},async batch(stmts){db.exec('BEGIN IMMEDIATE');try{const results=stmts.map(s=>s.runSync());db.exec('COMMIT');markDirty();return results}catch(e){db.exec('ROLLBACK');throw e}}}
}
function initialize(db,dirty){
 db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=DELETE; PRAGMA busy_timeout=3000;');
 db.exec('CREATE TABLE IF NOT EXISTS _netlify_migrations(name TEXT PRIMARY KEY)');
 for(const m of migrations){if(db.prepare('SELECT 1 FROM _netlify_migrations WHERE name=?').get(m.name))continue;db.exec('BEGIN');try{for(const sql of m.sql.split('--> statement-breakpoint'))if(sql.trim())db.exec(sql);db.prepare('INSERT INTO _netlify_migrations VALUES(?)').run(m.name);db.exec('COMMIT');dirty()}catch(e){db.exec('ROLLBACK');throw e}}
 db.exec('CREATE TABLE IF NOT EXISTS _netlify_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);CREATE TABLE IF NOT EXISTS _netlify_login_limits(key TEXT PRIMARY KEY,attempts INTEGER NOT NULL,since INTEGER NOT NULL);');
 const get=k=>db.prepare('SELECT value FROM _netlify_meta WHERE key=?').get(k)?.value;
 const put=(k,v)=>{db.prepare('INSERT INTO _netlify_meta VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k,v);dirty()};
 let serverSecret=get('server_secret');if(!serverSecret){serverSecret=secret();put('server_secret',serverSecret)}
 return {get,put,serverSecret};
}
function limit(db,dirty,key,success){
 const now=Date.now(),previous=db.prepare('SELECT attempts,since FROM _netlify_login_limits WHERE key=?').get(key);
 if(previous&&previous.since>now-900000&&previous.attempts>=8)throw problem(429,'Too many login attempts. Try again in 15 minutes.');
 if(success){if(previous){db.prepare('DELETE FROM _netlify_login_limits WHERE key=?').run(key);dirty()}return}
 db.prepare('DELETE FROM _netlify_login_limits WHERE since<?').run(now-900000);
 db.prepare('INSERT INTO _netlify_login_limits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN since<? THEN 1 ELSE attempts+1 END,since=CASE WHEN since<? THEN ? ELSE since END').run(key,now,now-900000,now-900000,now);dirty();
}
function decorate(response,visitor,serverSecret){
 const headers=new Headers(response.headers);headers.set('Cache-Control','no-store');
 if(visitor.fresh)headers.append('Set-Cookie',visitorCookie(visitor.token+'.'+hmac(serverSecret,'visitor:'+visitor.token)));
 return new Response(response.body,{status:response.status,headers});
}
async function serve(db,dirty,request,raw,clientIp,verifier,integrationStatus){
 const meta=initialize(db,dirty),url=new URL(request.url),path=url.pathname,method=request.method;
 const visitor=readVisitor(request.headers.get('cookie'),meta.serverSecret);
 const headers=new Headers(request.headers);for(const k of [...headers.keys()])if(k.toLowerCase().startsWith('oai-authenticated-'))headers.delete(k);
 headers.delete('x-daybasket-local-account');
 headers.set('oai-authenticated-user-id','web-'+hash(visitor.token));headers.set('oai-authenticated-user-full-name','Browser guest');
 const env={DB:makeAdapter(db,dirty),ADMIN_USERNAME:'admin',ADMIN_PASSWORD:meta.serverSecret,INTEGRATION_STATUS:integrationStatus,GOOGLE_MAPS_BROWSER_KEY:process.env.GOOGLE_MAPS_BROWSER_KEY};
 let result;
 try{
  if(path==='/api/admin/setup'&&method==='POST'){
   if(meta.get('admin_hash'))throw problem(409,'Admin account is already configured.');
   const v=parseBody(raw,headers);
   if(typeof v.token!=='string'||v.token.length>150||!equalHex(hash(v.token),verifier))throw problem(403,'Invalid activation token.');
   if(!validPassword(v.password))throw problem(422,'Use a password of 16–200 characters.');
   const salt=randomBytes(16).toString('hex');meta.put('admin_salt',salt);meta.put('admin_hash',passwordHash(v.password,salt));
   result=json({ok:true,admin_configured:true},201);
  }else if(path==='/api/admin/login'&&method==='POST'){
   if(!meta.get('admin_hash'))throw problem(503,'Admin account not activated yet.');
   const v=parseBody(raw,headers);
   const key=hmac(meta.serverSecret,'login-ip:'+clientIp);
   const valid=typeof v.username==='string'&&v.username.trim().toLowerCase()==='admin'&&typeof v.password==='string'&&v.password.length<=200&&equalHex(passwordHash(v.password,meta.get('admin_salt')),meta.get('admin_hash'));
   limit(db,dirty,key,valid);
   if(!valid)throw problem(403,'Invalid login ID or password.');
   // The existing Worker verifies a server-only secret and issues its existing revocable session.
   const transformed=new Request(request.url,{method:'POST',headers,body:JSON.stringify({username:'admin',password:meta.serverSecret})});
   result=await worker.fetch(transformed,env);
  }else if(path==='/api/admin/change-password'&&method==='POST'){
   const session=await worker.fetch(new Request(url.origin+'/api/me',{headers}),env);
   if(!(await session.json()).admin)throw problem(403,'Admin sign-in required.');
   const v=parseBody(raw,headers);
   if(typeof v.current_password!=='string'||v.current_password.length>200||!equalHex(passwordHash(v.current_password,meta.get('admin_salt')),meta.get('admin_hash')))throw problem(403,'Current password is incorrect.');
   if(!validPassword(v.password))throw problem(422,'Use a password of 16–200 characters.');
   const salt=randomBytes(16).toString('hex');meta.put('admin_salt',salt);meta.put('admin_hash',passwordHash(v.password,salt));db.exec('DELETE FROM admin_sessions');dirty();
   result=json({ok:true});
  }else{
   const identityRequest=new Request(request.url,{method,headers,...(!['GET','HEAD'].includes(method)?{body:raw}: {})});
   result=await worker.fetch(identityRequest,env);
   if(path==='/api/me'&&method==='GET'){const v=await result.json();result=json({...v,admin_configured:!!meta.get('admin_hash'),identity:'browser-session'});}
  }
 }catch(e){result=json({message:e.status?e.message:'Service temporarily unavailable.'},e.status||503)}
 return decorate(result,visitor,meta.serverSecret);
}
export function createBackend(store,{verifier=setupVerifier,integrationStatus={}}={}){
 return async(request,context={})=>{
  const url=new URL(request.url),method=request.method;
  if(!(url.pathname==='/catalog.js'||url.pathname.startsWith('/api/')))return json({message:'Not found.'},404);
  if(!['GET','HEAD','POST','PUT'].includes(method))return json({message:'Method not allowed.'},405);
  if(!['GET','HEAD'].includes(method)){const origin=request.headers.get('origin');if((origin&&origin!==url.origin)||request.headers.get('sec-fetch-site')==='cross-site')return json({message:'Invalid origin.'},403)}
  let raw=Buffer.alloc(0);if(!['GET','HEAD'].includes(method)){const len=Number(request.headers.get('content-length')||0);if(len>30000)return json({message:'Request too large.'},413);try{const reader=request.body?.getReader();let size=0,chunks=[];if(reader){for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>30000){await reader.cancel();return json({message:'Request too large.'},413)}chunks.push(Buffer.from(value))}raw=Buffer.concat(chunks)}}catch{return json({message:'Invalid request.'},400)}}
  for(let attempt=0;attempt<5;attempt++){
   const dir=mkdtempSync(join(tmpdir(),'daybasket-')),path=join(dir,'db.sqlite');let db,modified=false;
   try{
    const entry=await store.getWithMetadata(DB_KEY,{type:'arrayBuffer',consistency:'strong'});
    if(entry){const bytes=Buffer.from(entry.data);if(bytes.length>MAX_BYTES)throw problem(507,'Demo database limit reached. Contact the administrator.');writeFileSync(path,bytes);if(!entry.etag)throw Error('Missing database version')}
    db=new DatabaseSync(path);const result=await serve(db,()=>{modified=true},request,raw,context.ip||'unknown',verifier,integrationStatus);
    db.close();db=null;
    if(modified||!entry){
     const bytes=readFileSync(path);if(bytes.length>MAX_BYTES) return json({message:'Demo database limit reached. No changes were saved.'},507);
     const data=Uint8Array.from(bytes).buffer;
     const saved=await store.set(DB_KEY,data,entry?{onlyIfMatch:entry.etag}:{onlyIfNew:true});
     if(!saved.modified){await new Promise(r=>setTimeout(r,20+Math.random()*45));continue}
    }
    return result;
   }catch(e){console.error('DayBasket storage failure:',e.status||'unavailable');return json({message:e.status?e.message:'Online database temporarily unavailable. Please retry.'},e.status||503)}
   finally{if(db)db.close();rmSync(dir,{recursive:true,force:true})}
  }
  return json({message:'Concurrent update. Please retry.'},409);
 };
}
