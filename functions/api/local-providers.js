const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const json=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:H});
const enc=new TextEncoder(),id=()=>crypto.randomUUID();
const digest=async s=>{const b=await crypto.subtle.digest("SHA-256",enc.encode(s));return btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");};
const clean=(v,n)=>String(v??"").trim().slice(0,n);
async function account(ctx){const t=(ctx.request.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("gke_session="))?.slice(12)||"";if(!t)return null;const a=await ctx.env.GKE_DB.prepare("SELECT a.id,a.account_status FROM auth_sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(await digest(t)).first();if(!a||a.account_status!=="active")return null;const rs=await ctx.env.GKE_DB.prepare("SELECT role FROM account_roles WHERE account_id=?").bind(a.id).all();a.roles=(rs.results||[]).map(x=>x.role);return a;}
export async function onRequest(ctx){
 const {request,env}=ctx;if(!env.GKE_DB)return json({error:"GKE Local database is unavailable."},503);
 const u=new URL(request.url);
 if(request.method==="GET"){
  const q=clean(u.searchParams.get("q"),100),category=clean(u.searchParams.get("category"),100),place=clean(u.searchParams.get("place"),120),mode=clean(u.searchParams.get("mode"),80);
  try{
   const rows=await env.GKE_DB.prepare("SELECT p.id,p.public_name,p.business_name,p.contact_phone,p.state_region,p.town_area,p.category,p.service_mode,p.skills_description,p.indicative_fee,p.created_at FROM gke_local_providers p JOIN accounts a ON a.id=p.account_id WHERE p.provider_status='approved' AND p.registration_payment_status='paid' AND a.account_status='active' AND (?='' OR p.category LIKE '%'||?||'%') AND (?='' OR p.state_region LIKE '%'||?||'%' OR p.town_area LIKE '%'||?||'%') AND (?='' OR p.service_mode=?) AND (?='' OR p.public_name LIKE '%'||?||'%' OR p.business_name LIKE '%'||?||'%' OR p.skills_description LIKE '%'||?||'%') ORDER BY p.created_at DESC LIMIT 50").bind(category,category,place,place,place,mode,mode,q,q,q,q).all();
   return json({ok:true,providers:rows.results||[],count:(rows.results||[]).length});
  }catch{return json({error:"GKE Local directory is unavailable. Apply migration 0018."},503);}
 }
 if(request.method!=="POST")return json({error:"Method not allowed."},405);
 if(request.headers.get("Origin")&&request.headers.get("Origin")!==u.origin)return json({error:"Request origin rejected."},403);
 const a=await account(ctx);if(!a)return json({error:"Sign in to an active GKE account before submitting an artisan application."},401);
 if(!a.roles.some(x=>["seller","owner","administrator"].includes(x)))return json({error:"Your account must have the approved seller role before applying as an artisan."},403);
 let b;try{b=await request.json()}catch{return json({error:"Send valid JSON."},400);}
 if(b.consent!==true)return json({error:"Confirm the accuracy of your artisan details and consent to public provider listing."},400);const name=clean(b.name,100),business=clean(b.businessName,120),phone=clean(b.phone,30),state=clean(b.state,100),town=clean(b.town,120),category=clean(b.category,100),mode=clean(b.serviceMode,80),skills=clean(b.skills,1000),fee=clean(b.indicativeFee,100);
 if(name.length<2||business.length<2||!/^\+?[0-9][0-9\s()-]{7,24}$/.test(phone)||state.length<2||town.length<2||category.length<2||!["Workshop / fixed premises","Mobile / roadside","Home or office visit","Delivery / collection","Remote service","More than one service mode"].includes(mode))return json({error:"Complete the artisan name, business, phone, location, trade and service mode."},400);
 try{
  const old=await env.GKE_DB.prepare("SELECT id,registration_payment_status,provider_status FROM gke_local_providers WHERE account_id=?").bind(a.id).first();
  if(old)return json({ok:true,application:old,message:"An artisan application already exists for this account. Contact GKE support if you need to update it."},409);
  const providerId=id();
  await env.GKE_DB.prepare("INSERT INTO gke_local_providers(id,account_id,public_name,business_name,contact_phone,country_code,state_region,town_area,category,service_mode,skills_description,indicative_fee,registration_fee_minor,registration_payment_status,provider_status) VALUES(?,?,?, ?,?,'NG',?,?,?,?,?,?,500000,'pending','pending_review')").bind(providerId,a.id,name,business,phone,state,town,category,mode,skills,fee).run();
  await env.GKE_DB.prepare("INSERT INTO audit_events(id,actor_account_id,event_type,entity_type,entity_id,event_metadata) VALUES(?,?,'gke_local_application_submitted','gke_local_provider',?,?)").bind(id(),a.id,providerId,JSON.stringify({feeMinor:500000,country:"NG"})).run();
  return json({ok:true,application:{id:providerId,registrationFeeMinor:500000,paymentStatus:"pending",status:"pending_review"},message:"Your artisan application has been saved. The one-time ₦5,000 registration fee must be paid and the profile approved before it appears in GKE Local."},201);
 }catch{return json({error:"The artisan application could not be saved. Check migration 0018 and your account permissions."},503);}
}
