import fs from 'node:fs/promises';
import path from 'node:path';
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.webmanifest':'application/manifest+json; charset=utf-8'};
const assets={};
async function scan(dir){for(const e of await fs.readdir(dir,{withFileTypes:true})){const file=path.join(dir,e.name);if(e.isDirectory()){if(!['server','.openai','drizzle'].includes(e.name))await scan(file)}else if(types[path.extname(file)]){const b=await fs.readFile(file);assets['/'+path.relative('dist',file).replaceAll('\\','/')]={type:types[path.extname(file)],base64:b.toString('base64')}}}}
await scan('dist');
const source=(await fs.readFile('worker/index.js','utf8')).replace('/* LOCATION_RULES */',await fs.readFile('dist/location-rules.js','utf8')),seed=JSON.parse(await fs.readFile('catalog.json','utf8'));
if(!source.includes('/* ASSETS */ {}')||!source.includes('/* SEED */ []'))throw Error('Missing build markers');
await fs.mkdir('dist/server',{recursive:true});
await fs.writeFile('dist/server/index.js',source.replace('/* ASSETS */ {}',JSON.stringify(assets)).replace('/* SEED */ []',JSON.stringify(seed)));


