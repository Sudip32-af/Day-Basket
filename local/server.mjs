import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes} from 'node:crypto';
import {mkdirSync,existsSync,readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import worker from '../dist/server/index.js';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const port=Number(process.env.PORT||3000);
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('PORT must be between 1024 and 65535.');
const host='127.0.0.1',origin='http://'+host+':'+port;
const dataDir=resolve(process.env.DAYBASKET_DATA_DIR||resolve(root,'local-data'));
mkdirSync(dataDir,{recursive:true});
const db=new DatabaseSync(resolve(dataDir,'daybasket.sqlite'));
db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
db.exec('CREATE TABLE IF NOT EXISTS _local_migrations (name TEXT PRIMARY KEY)');
for(const name of readdirSync(resolve(root,'drizzle')).filter(x=>x.endsWith('.sql')).sort()){
 if(db.prepare('SELECT 1 FROM _local_migrations WHERE name=?').get(name))continue;
 db.exec('BEGIN');
 try{for(const sql of readFileSync(resolve(root,'drizzle',name),'utf8').split('--> statement-breakpoint'))if(sql.trim())db.exec(sql);db.prepare('INSERT INTO _local_migrations VALUES(?)').run(name);db.exec('COMMIT')}
 catch(error){db.exec('ROLLBACK');throw error}
}
// Synchronous SQLite mimics the D1 statements needed by the exact cloud Worker.
class LocalDB{
 prepare(sql){
  return {bind(...args){return{
   runSync(){return db.prepare(sql).run(...args)},
   async run(){return this.runSync()},
   async all(){return {results:db.prepare(sql).all(...args)}},
   async first(){return db.prepare(sql).get(...args)||null}
  }}}
 }
 async batch(stmts){
  db.exec('BEGIN IMMEDIATE');
  try{const out=stmts.map(x=>x.runSync());db.exec('COMMIT');return out}
  catch(error){db.exec('ROLLBACK');throw error}
 }
}
const passwordFile=resolve(dataDir,'admin-code.txt');
if(!existsSync(passwordFile))writeFileSync(passwordFile,randomBytes(16).toString('hex')+'\n',{mode:0o600,flag:'wx'});
const password=(process.env.DAYBASKET_ADMIN_CODE||readFileSync(passwordFile,'utf8')).trim();
if(password.length<12||password.length>200)throw Error('Local admin password must contain 12–200 characters.');
const username=(process.env.DAYBASKET_ADMIN_USERNAME||'admin').trim().toLowerCase();
if(!/^[a-z0-9][a-z0-9._-]{1,99}$/.test(username))throw Error('Invalid local admin login ID.');
const env={DB:new LocalDB(),ADMIN_USERNAME:username,ADMIN_PASSWORD:password,GOOGLE_MAPS_BROWSER_KEY:process.env.GOOGLE_MAPS_BROWSER_KEY};
const validHost=new Set([host+':'+port,'localhost:'+port]);
if(process.env.DAYBASKET_PREVIEW==='1'){validHost.add('127.0.0.1:4173');validHost.add('localhost:4173')}
const identities={qa1:{name:'Local QA Customer 1',email:'customer1@example.invalid'},qa2:{name:'Local QA Customer 2',email:'customer2@example.invalid'}};
const session=(req)=>{const match=req.headers.cookie?.match(/(?:^|;\s*)db_local_user=(qa1|qa2)(?:;|$)/);return match?.[1]||'qa1'};

function localAccount(req,res){
 const who=session(req);
 if(req.method==='POST'){
  let size=0,buf='';req.on('data',chunk=>{size+=chunk.length;if(size>2000)req.destroy();else buf+=chunk});
  req.on('end',()=>{const selected=new URLSearchParams(buf).get('account');if(!Object.hasOwn(identities,selected)){res.writeHead(400);return res.end('Unknown test account.')}res.writeHead(303,{'Location':'/','Set-Cookie':['db_local_user='+selected+'; HttpOnly; SameSite=Strict; Path=/','db_admin=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0']});res.end()});return;
 }
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
 res.end('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Local test accounts • DayBasket</title><style>body{font:16px system-ui;background:#f5f6fa;color:#182840;padding:24px}main{max-width:520px;margin:8vh auto;background:white;border-radius:18px;padding:32px}button{background:#283e61;color:white;border:0;border-radius:8px;padding:12px 16px;margin:10px 8px 10px 0;font:inherit;cursor:pointer}a{color:#283e61}</style><main><h1>Local test accounts</h1><p>Active: '+identities[who].name+'</p><p>Switch between two fictional customers to test separate order histories. This local-only identity adapter does not use your real ChatGPT account.</p><form method="post"><button name="account" value="qa1">Customer 1</button><button name="account" value="qa2">Customer 2</button></form><p><a href="/">Storefront</a> · <a href="/admin">Admin console</a></p></main></html>');
}

const server=createServer(async(req,res)=>{
 try{
  if(!validHost.has(req.headers.host)){res.writeHead(403);return res.end('This QA server accepts localhost requests only.')}
  const url=new URL(req.url,origin),source=req.headers.origin;
  if(source&&!new Set([...validHost].map(h=>'http://'+h)).has(source)){res.writeHead(403);return res.end('Invalid request origin.')}
  if(url.pathname==='/local-account'){if(!['GET','POST','HEAD'].includes(req.method)){res.writeHead(405);return res.end('Method not allowed.')}if(req.method==='POST'&&req.headers['sec-fetch-site']==='cross-site'){res.writeHead(403);return res.end('Invalid origin.')}return localAccount(req,res);}
  const headers=new Headers();
  for(const [key,value] of Object.entries(req.headers))if(value&&!key.startsWith('oai-authenticated-')&&key!=='host'&&key!=='content-length'&&key!=='transfer-encoding')headers.set(key,Array.isArray(value)?value.join(', '):value);
  const id=session(req);if(req.headers['x-daybasket-local-account']&&req.headers['x-daybasket-local-account']!==id){res.writeHead(409,{'Content-Type':'application/json'});return res.end(JSON.stringify({message:'Test account changed in another tab. Refresh before continuing.'}))}headers.set('oai-authenticated-user-id','local-'+id);headers.set('oai-authenticated-user-email',identities[id].email);headers.set('oai-authenticated-user-full-name',identities[id].name);
  const method=req.method||'GET',opts={method,headers};
  if(!['GET','HEAD'].includes(method)){let size=0,chunks=[];for await(const chunk of req){size+=chunk.length;if(size>50000){res.writeHead(413);return res.end('Request too large.')}chunks.push(chunk)}opts.body=Buffer.concat(chunks)}
  // Honor localhost or 127.0.0.1 origin checks in the original deployed Worker.
  const r=await worker.fetch(new Request('http://'+req.headers.host+url.pathname+url.search,opts),{...env,LOCAL_ACCOUNT:id});
  const outHeaders={};for(const [key,value] of r.headers)if(key!=='set-cookie')outHeaders[key]=value;
  const cookies=r.headers.getSetCookie();if(cookies.length)outHeaders['set-cookie']=cookies.map(c=>c.replace(/; Secure(?=;|$)/g,'')); // loopback HTTP only
  res.writeHead(r.status,outHeaders);
  res.end(method==='HEAD'?'':Buffer.from(await r.arrayBuffer()));
 }catch(error){console.error('Local server error:',error.message);if(!res.headersSent)res.writeHead(500,{'Content-Type':'application/json'});res.end(JSON.stringify({message:'Local server error. Check the terminal.'}))}
});
server.listen(port,host,()=>{
 console.log('\nDayBasket is running locally.\nStorefront: '+origin+'\nAdmin panel: '+origin+'/admin\nTest account switch: '+origin+'/local-account\nAdmin login ID: '+username+'\nAdmin password: '+password+'\nDatabase: '+resolve(dataDir,'daybasket.sqlite')+'\nPress Ctrl+C to stop.\n');
 if(process.argv.includes('--open')){const cmd=process.platform==='win32'?'cmd':process.platform==='darwin'?'open':'xdg-open';const args=process.platform==='win32'?['/c','start','',origin]:[origin];const child=spawn(cmd,args,{detached:true,stdio:'ignore',windowsHide:true});child.on('error',()=>console.log('Open the storefront URL manually.'));child.unref()}
});
server.on('error',e=>{if(e.code==='EADDRINUSE')console.error('Port '+port+' is already in use. Set PORT to another value, such as 3001.');else console.error(e.message);process.exitCode=1;db.close()});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(()=>{db.close();process.exit(0)}));
