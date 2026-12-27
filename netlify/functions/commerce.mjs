import {getStore} from '@netlify/blobs';
import {createBackend} from '../lib/backend.mjs';
import {integrationStatus} from '../lib/integrations/status.mjs';
export const config={path:['/api/*','/catalog.js']};
export default async function handler(request,context){
 // The live site uses a private store; branch/preview hosts are isolated by hostname.
 const hostname=new URL(request.url).hostname;
 const store=getStore({name:hostname==='day-basket.netlify.app'?'daybasket-commerce':'daybasket-preview-'+hostname.replace(/[^a-z0-9-]/g,'-').slice(0,40),consistency:'strong'});
 return createBackend(store,{integrationStatus:integrationStatus()})(request,context);
}
