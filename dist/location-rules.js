// Shared by storefront and server build. Distances are straight-line estimates, not driving routes.
const LocationRules = (() => {
  const cityPins = Object.freeze({Kolkata:'700001',Delhi:'110001',Bengaluru:'560001',Mumbai:'400001',Pune:'411001',Hyderabad:'500001'});
  const centres = Object.freeze({Kolkata:[22.5726,88.3639],Delhi:[28.6139,77.2090],Bengaluru:[12.9716,77.5946],Mumbai:[19.0760,72.8777],Pune:[18.5204,73.8567],Hyderabad:[17.3850,78.4867]});
  const defaults=()=>({enabled:false,name:'Central Kolkata · sample zone',city:'Kolkata',pins:['700001','700012','700016','700020'],latitude:22.5726,longitude:88.3639,radius_km:5,fee_per_km:0});
  const validPin=v=>typeof v==='string'&&/^[1-9][0-9]{5}$/.test(v);
  const point=(lat,lng)=>typeof lat==='number'&&Number.isFinite(lat)&&lat>=-85&&lat<=85&&typeof lng==='number'&&Number.isFinite(lng)&&lng>=-180&&lng<=180;
  function coords(v){const lat=v?.latitude,lng=v?.longitude; if(lat==null&&lng==null)return null; if(!point(lat,lng))throw Error('Choose a valid map pin or clear both coordinates.');return {latitude:Math.round(lat*1e6)/1e6,longitude:Math.round(lng*1e6)/1e6}}
  function rule(v) {
    if(!v||typeof v!=='object'||Array.isArray(v)||typeof v.enabled!=='boolean'||typeof v.name!=='string'||v.name.trim().length<2||v.name.length>80||!Object.hasOwn(cityPins,v.city)||!Array.isArray(v.pins)||v.pins.length<1||v.pins.length>100||!v.pins.every(validPin)||!point(v.latitude,v.longitude)||!Number.isFinite(v.radius_km)||v.radius_km<0||v.radius_km>100||!Number.isInteger(v.fee_per_km)||v.fee_per_km<0||v.fee_per_km>1000||(v.fee_per_km>0&&v.radius_km===0))throw Error('Enter a zone name, supported city, 1–100 valid PIN codes, valid coordinates, radius 0–100 km and fee ₹0–1000/km. Distance fees need a non-zero radius.');
    return {enabled:v.enabled,name:v.name.trim(),city:v.city,pins:[...new Set(v.pins)],...coords(v),radius_km:v.radius_km,fee_per_km:v.fee_per_km};
  }
  function distance(lat1,lng1,lat2,lng2){const rad=Math.PI/180;const a=Math.sin((lat2-lat1)*rad/2)**2+Math.cos(lat1*rad)*Math.cos(lat2*rad)*Math.sin((lng2-lng1)*rad/2)**2;return 6371*2*Math.asin(Math.sqrt(Math.min(1,Math.max(0,a))))}
  function check(zone,v) {
    let p;
    try{p=coords(v)}catch(e){return {serviceable:false,reason:e.message,distance_km:null,surcharge:0}}
    const result={serviceable:true,reason:'Demo location selected. No real delivery is promised.',distance_km:null,surcharge:0,zone:null};
    if(!Object.hasOwn(cityPins,v?.city)||!validPin(v?.pin))return {...result,serviceable:false,reason:'Choose a supported city and valid six-digit PIN code.'};
    if(!zone.enabled)return result;
    result.zone=zone.name;
    if(v.city!==zone.city||!zone.pins.includes(v.pin))return {...result,serviceable:false,reason:'Delivery is not available for this city/PIN in the configured demo zone.'};
    if(zone.radius_km>0&&!p)return {...result,serviceable:false,reason:'Select a map pin or enter coordinates to check the delivery radius.'};
    if(p){const km=distance(zone.latitude,zone.longitude,p.latitude,p.longitude);result.distance_km=Math.round(km*100)/100;if(zone.radius_km>0&&km>zone.radius_km)return {...result,serviceable:false,reason:'This pin is outside the configured delivery radius.'};result.surcharge=Math.ceil(Math.round(result.distance_km*100)*zone.fee_per_km/100)}
    result.reason='Inside the configured demo delivery zone.';
    return result;
  }
  return {cityPins,centres,defaults,validPin,point,coords,rule,distance,check};
})();
