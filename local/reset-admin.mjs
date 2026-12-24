import {randomBytes} from 'node:crypto';
import {mkdirSync,writeFileSync,renameSync,existsSync,unlinkSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createInterface} from 'node:readline/promises';
import {DatabaseSync} from 'node:sqlite';
import {createConnection} from 'node:net';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const dir=resolve(process.env.DAYBASKET_DATA_DIR||resolve(root,'local-data'));
if(process.env.DAYBASKET_ADMIN_CODE)throw Error('Remove the DAYBASKET_ADMIN_CODE environment override before resetting the stored password.');
const username=(process.env.DAYBASKET_ADMIN_USERNAME||'admin').trim().toLowerCase();
if(!/^[a-z0-9][a-z0-9._-]{1,99}$/.test(username))throw Error('Invalid local admin login ID.');
const port=Number(process.env.PORT||3000);
const running=await new Promise((resolve,reject)=>{const c=createConnection({host:'127.0.0.1',port});c.once('connect',()=>{c.destroy();resolve(true)});c.once('error',e=>e.code==='ECONNREFUSED'?resolve(false):reject(e));c.setTimeout(1500,()=>{c.destroy();reject(Error('Cannot check whether the local server is stopped.'))})});
if(running)throw Error('Stop the local server with Ctrl+C before resetting your password.');
let password=randomBytes(18).toString('base64url');
if(process.argv.includes('--choose-password')){
 const rl=createInterface({input:process.stdin,output:process.stdout});
 try{password=await rl.question('New admin password (12–200 characters, input visible): ')}finally{rl.close()}
 if(password.length<12||password.length>200||password!==password.trim())throw Error('Password must contain 12–200 characters and no surrounding spaces.');
}
mkdirSync(dir,{recursive:true});
const path=resolve(dir,'admin-code.txt'),temp=resolve(dir,'.admin-reset-'+randomBytes(8).toString('hex'));
try{writeFileSync(temp,password+'\n',{mode:0o600,flag:'wx'});renameSync(temp,path)}finally{if(existsSync(temp))unlinkSync(temp)}
const database=resolve(dir,'daybasket.sqlite');
if(existsSync(database)){
 const db=new DatabaseSync(database);try{
  db.exec('PRAGMA busy_timeout=5000; BEGIN IMMEDIATE;');
  for(const name of ['admin_sessions','login_limit'])if(db.prepare('SELECT name FROM sqlite_master WHERE type=? AND name=?').get('table',name))db.exec('DELETE FROM '+name);
  db.exec('COMMIT');
 }catch(e){db.exec('ROLLBACK');throw e}finally{db.close()}
}
console.log('\nLocal admin account ready.\nLogin ID: '+username+'\nPassword: '+password+'\nStart the server again. Existing orders, products and stock are unchanged.\n');
