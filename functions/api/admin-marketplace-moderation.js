const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const json=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:H});
const enc=new TextEncoder(),id=()=>crypto.randomUUID();
const digest=async s=>{const b=await crypto.subtle.digest("SHA-256",enc.encode(s));return btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");};
async function admin(ctx){const t=(ctx.request.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("gke_session="))?.slice(12)||"";if(!t)return null;const a=await ctx.env.GKE_DB.prepare("SELECT a.id FROM auth_sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now') AND a.account_status='active'").bind(await digest(t)).first();if(!a)return null;return await ctx.env.GKE_DB.prepare("SELECT 1 AS ok FROM account_roles WHERE account_id=? AND role IN ('owner','administrator')").bind(a.id).first()?a:null;}
export async function onRequest(ctx){
 const {request,env}=ctx;if(!env.GKE_DB)return json({error:"GKE database unavailable."},503);const actor=await admin(ctx);if(!actor)return json({error:"Founder or administrator access required."},401);const u=new URL(request.url);
 if(request.method==="GET"){
  try{
   const [sellers,products,providers]=await Promise.all([
    env.GKE_DB.prepare("SELECT s.id,s.account_id,s.business_name,s.country_code,s.contact_phone,s.location_text,s.verification_status,a.email,a.display_name FROM seller_profiles s JOIN accounts a ON a.id=s.account_id WHERE s.verification_status IN ('pending','not_submitted') ORDER BY s.created_at ASC LIMIT 100").all(),
    env.GKE_DB.prepare("SELECT p.id,p.title,p.category,p.currency,p.price_minor,p.created_at,s.business_name,s.verification_status AS seller_status,a.email FROM products p JOIN seller_profiles s ON s.id=p.seller_profile_id JOIN accounts a ON a.id=s.account_id WHERE p.product_status='pending_review' ORDER BY p.created_at ASC LIMIT 100").all(),
    env.GKE_DB.prepare("SELECT p.id,p.account_id,p.public_name,p.business_name,p.contact_phone,p.state_region,p.town_area,p.category,p.service_mode,p.registration_payment_status,p.registration_fee_minor,p.created_at,a.email FROM gke_local_providers p JOIN accounts a ON a.id=p.account_id WHERE p.provider_status='pending_review' ORDER BY p.created_at ASC LIMIT 100").all()
   ]);
   return json({ok:true,sellers:sellers.results||[],products:products.results||[],providers:providers.results||[]});
  }catch{return json({error:"Marketplace moderation queue unavailable. Apply migration 0018."},503);}
 }
 if(request.method!=="POST")return json({error:"Method not allowed."},405);if(request.headers.get("Origin")&&request.headers.get("Origin")!==u.origin)return json({error:"Request origin rejected."},403);
 let b;try{b=await request.json()}catch{return json({error:"Invalid JSON."},400);}
 const action=String(b.action||""),target=String(b.id||"").slice(0,100),reason=String(b.reason||"").trim().slice(0,500);if(!target)return json({error:"Record ID is required."},400);
 try{
  if(action==="seller_approve"||action==="seller_reject"){
   const status=action==="seller_approve"?"verified":"rejected";
   const r=await env.GKE_DB.prepare("UPDATE seller_profiles SET verification_status=? WHERE id=? AND verification_status IN ('pending','not_submitted')").bind(status,target).run();
   if(Number(r.meta?.changes||0)!==1)return json({error:"Seller profile not found or already reviewed."},409);
  }else if(action==="product_approve"){
   const product=await env.GKE_DB.prepare("SELECT p.id,s.verification_status FROM products p JOIN seller_profiles s ON s.id=p.seller_profile_id WHERE p.id=? AND p.product_status='pending_review'").bind(target).first();
   if(!product)return json({error:"Pending product not found."},404);if(product.verification_status!=="verified")return json({error:"Verify the seller profile before approving its products."},409);
   const results=await env.GKE_DB.batch([
    env.GKE_DB.prepare("UPDATE products SET product_status='active',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND product_status='pending_review'").bind(target),
    env.GKE_DB.prepare("INSERT INTO gke_marketplace_product_reviews(id,product_id,reviewer_account_id,decision,reason) VALUES(?,?,?,'approved',?)").bind(id(),target,actor.id,reason)
   ]);
   if(Number(results?.[0]?.meta?.changes||0)!==1)return json({error:"Product status changed during review. Refresh the queue."},409);
  }else if(action==="product_reject"){
   if(reason.length<5)return json({error:"Enter a rejection reason of at least five characters."},400);
   const r=await env.GKE_DB.prepare("UPDATE products SET product_status='rejected',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND product_status='pending_review'").bind(target).run();
   if(Number(r.meta?.changes||0)!==1)return json({error:"Pending product not found."},404);
   await env.GKE_DB.prepare("INSERT INTO gke_marketplace_product_reviews(id,product_id,reviewer_account_id,decision,reason) VALUES(?,?,?,'rejected',?)").bind(id(),target,actor.id,reason).run();
  }else if(action==="provider_approve"){
   const r=await env.GKE_DB.prepare("UPDATE gke_local_providers SET provider_status='approved',reviewed_by_account_id=?,reviewed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND provider_status='pending_review' AND registration_payment_status='paid'").bind(actor.id,target).run();
   if(Number(r.meta?.changes||0)!==1)return json({error:"Provider cannot be approved until the ₦5,000 registration payment is verified."},409);
  }else if(action==="provider_reject"){
   if(reason.length<5)return json({error:"Enter a rejection reason of at least five characters."},400);
   const r=await env.GKE_DB.prepare("UPDATE gke_local_providers SET provider_status='rejected',rejection_reason=?,reviewed_by_account_id=?,reviewed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND provider_status='pending_review' AND registration_payment_status!='paid'").bind(reason,actor.id,target).run();
   if(Number(r.meta?.changes||0)!==1)return json({error:"Pending provider application not found."},404);
  }else return json({error:"Unknown moderation action."},400);
  await env.GKE_DB.prepare("INSERT INTO audit_events(id,actor_account_id,event_type,entity_type,entity_id,event_metadata) VALUES(?,?,?,?,?,?)").bind(id(),actor.id,"gke_moderation_"+action,"gke_moderation",target,JSON.stringify({reason:reason||null})).run();
  return json({ok:true,message:"Moderation decision saved."});
 }catch{return json({error:"The moderation decision could not be saved safely."},503);}
}
