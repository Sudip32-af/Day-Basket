import fs from 'node:fs/promises';
await import('./build-worker.mjs');
await fs.mkdir('netlify/lib',{recursive:true});
await fs.copyFile('dist/server/index.js','netlify/lib/generated-worker.mjs');
const migrations=[];
for(const name of (await fs.readdir('drizzle')).filter(x=>x.endsWith('.sql')).sort())migrations.push({name,sql:await fs.readFile('drizzle/'+name,'utf8')});
await fs.writeFile('netlify/lib/generated-migrations.mjs','export const migrations='+JSON.stringify(migrations)+';\n');
await fs.rm('dist/server',{recursive:true,force:true});
