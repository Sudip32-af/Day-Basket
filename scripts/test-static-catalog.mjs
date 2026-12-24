import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const context={window:{}};
runInNewContext(readFileSync('dist/catalog.js','utf8'),context,{timeout:1000});
const products=context.window.DAYBASKET_CATALOG;
assert.ok(Array.isArray(products)&&products.length>0);
for(const p of products){
 assert.equal(p.image,'/assets/'+p.id+'.webp');
 assert.ok(existsSync('dist'+p.image),p.image);
 const b=readFileSync('dist'+p.image);
 assert.equal(b.toString('ascii',0,4),'RIFF');
 assert.equal(b.toString('ascii',8,12),'WEBP');
}
console.log('PASS static catalog image paths and WebP signatures for '+products.length+' products.');
