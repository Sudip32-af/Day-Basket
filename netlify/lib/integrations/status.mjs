import {readRazorpayConfig} from './razorpay.mjs';
import {createBorzoSandbox} from './borzo.mjs';
// Only return booleans/status labels; never expose any credentials or use them here.
export function integrationStatus(env=process.env){
 let payment='not_configured',delivery='not_configured';
 try{if(readRazorpayConfig(env).enabled)payment='test_configuration_present'}catch{payment='configuration_invalid_or_live_disabled'}
 const mode=env.DAYBASKET_DELIVERY_MODE||'disabled';
 if(mode==='test'){try{if(typeof env.BORZO_CALLBACK_SECRET!=='string'||env.BORZO_CALLBACK_SECRET.length<16)throw Error('Missing callback secret');if(!createBorzoSandbox({mode:'test',authToken:env.BORZO_TEST_TOKEN}).configured())throw Error('Missing test token');delivery='test_configuration_present'}catch{delivery='configuration_invalid_or_live_disabled'}}else if(!['demo','disabled'].includes(mode))delivery='configuration_invalid_or_live_disabled';
 return {payment,delivery};
}
