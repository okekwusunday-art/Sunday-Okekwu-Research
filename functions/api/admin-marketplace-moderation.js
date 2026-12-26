const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const json=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:H});
const enc=new TextEncoder(),id=()=>crypto.randomUUID();
const digest=async s=>{const b=await crypto.subtle.digest("SHA-256",enc.encode(s));return btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");};

async function admin(ctx){
 const token=(ctx.request.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("gke_session="))?.slice(12)||"";
 if(!token)return null;
 const account=await ctx.env.GKE_DB.prepare("SELECT a.id FROM auth_sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now') AND a.account_status='active'").bind(await digest(token)).first();
 if(!account)return null;
 const role=await ctx.env.GKE_DB.prepare("SELECT 1 AS ok FROM account_roles WHERE account_id=? AND role IN ('owner','administrator') LIMIT 1").bind(account.id).first();
 return role?account:null;
}

export async function onRequest(ctx){
 const {request,env}=ctx;
 if(!env.GKE_DB)return json({error:"GKE database unavailable."},503);
 if(!["GET","POST"].includes(request.method))return json({error:"Method not allowed."},405);
 const actor=await admin(ctx);
 if(!actor)return json({error:"Founder or administrator access required."},401);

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

 const origin=request.headers.get("Origin");
 if(!origin||origin!==new URL(request.url).origin)return json({error:"A same-origin request is required for moderation changes."},403);
 const contentType=request.headers.get("Content-Type")||"";
 if(!contentType.toLowerCase().startsWith("application/json"))return json({error:"Moderation changes require JSON."},415);
 let body;
 try{body=await request.json();}catch{return json({error:"Invalid JSON."},400);}
 const action=String(body.action||""),target=String(body.id||"").trim().slice(0,100),reason=String(body.reason||"").trim().slice(0,500);
 if(!target)return json({error:"Record ID is required."},400);
 if(action.endsWith("_reject")&&reason.length<5)return json({error:"Enter a rejection reason of at least five characters."},400);

 const eventId=id(),reviewId=id();
 const audit=(event)=>env.GKE_DB.prepare("INSERT INTO audit_events(id,actor_account_id,event_type,entity_type,entity_id,event_metadata) SELECT ?,?,?,?, ?,? WHERE changes()=1")
  .bind(eventId,actor.id,"gke_moderation_"+event,"gke_moderation",target,JSON.stringify({reason:reason||null}));
 const review=(decision)=>env.GKE_DB.prepare("INSERT INTO gke_marketplace_product_reviews(id,product_id,reviewer_account_id,decision,reason) SELECT ?,?,?,?,? WHERE changes()=1")
  .bind(reviewId,target,actor.id,decision,reason);

 try{
  let statements=[];
  if(action==="seller_approve"||action==="seller_reject"){
   const status=action==="seller_approve"?"verified":"rejected";
   statements=[
    env.GKE_DB.prepare("UPDATE seller_profiles SET verification_status=? WHERE id=? AND verification_status IN ('pending','not_submitted')").bind(status,target),
    audit(action)
   ];
  }else if(action==="product_approve"||action==="product_reject"){
   if(action==="product_approve"){
    statements=[
     env.GKE_DB.prepare("UPDATE products SET product_status='active',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND product_status='pending_review' AND EXISTS(SELECT 1 FROM seller_profiles s WHERE s.id=products.seller_profile_id AND s.verification_status='verified')").bind(target),
     review("approved"),
     audit(action)
    ];
   }else{
    statements=[
     env.GKE_DB.prepare("UPDATE products SET product_status='rejected',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND product_status='pending_review'").bind(target),
     review("rejected"),
     audit(action)
    ];
   }
  }else if(action==="provider_approve"){
   statements=[
    env.GKE_DB.prepare("UPDATE gke_local_providers SET provider_status='approved',reviewed_by_account_id=?,reviewed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND provider_status='pending_review' AND registration_payment_status='paid'").bind(actor.id,target),
    audit(action)
   ];
  }else if(action==="provider_reject"){
   statements=[
    env.GKE_DB.prepare("UPDATE gke_local_providers SET provider_status='rejected',rejection_reason=?,reviewed_by_account_id=?,reviewed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND provider_status='pending_review' AND registration_payment_status!='paid'").bind(reason,actor.id,target),
    audit(action)
   ];
  }else return json({error:"Unknown moderation action."},400);

  const results=await env.GKE_DB.batch(statements);
  if(Number(results?.[0]?.meta?.changes||0)!==1){
   if(action==="product_approve"){
    const product=await env.GKE_DB.prepare("SELECT p.id,s.verification_status FROM products p JOIN seller_profiles s ON s.id=p.seller_profile_id WHERE p.id=? AND p.product_status='pending_review'").bind(target).first();
    if(product&&product.verification_status!=="verified")return json({error:"Verify the seller profile before approving its products."},409);
   }
   if(action==="provider_approve")return json({error:"Provider cannot be approved until the ₦5,000 registration payment is verified."},409);
   if(action==="provider_reject")return json({error:"Paid or previously reviewed artisan applications cannot be rejected here. Confirm any required refund before changing the record."},409);
   return json({error:"Record not found or already reviewed. Refresh the moderation queue."},409);
  }
  if(Number(results?.[results.length-1]?.meta?.changes||0)!==1)return json({error:"The decision and audit record were not both confirmed. Refresh the queue before retrying."},503);
  return json({ok:true,message:"Moderation decision and audit record saved together."});
 }catch{return json({error:"The moderation decision could not be saved safely. No success confirmation was issued."},503);}
}
