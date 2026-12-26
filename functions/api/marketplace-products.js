const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const json=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:H});
const enc=new TextEncoder(),id=()=>crypto.randomUUID();
const digest=async s=>{const b=await crypto.subtle.digest("SHA-256",enc.encode(s));return btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");};
const clean=(v,n)=>String(v??"").trim().slice(0,n);
function sessionToken(r){return (r.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("gke_session="))?.slice(12)||"";}
async function account(ctx){const t=sessionToken(ctx.request);if(!t)return null;const a=await ctx.env.GKE_DB.prepare("SELECT a.id,a.email,a.display_name,a.account_status FROM auth_sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(await digest(t)).first();if(!a||a.account_status!=="active")return null;const rs=await ctx.env.GKE_DB.prepare("SELECT role FROM account_roles WHERE account_id=?").bind(a.id).all();a.roles=(rs.results||[]).map(x=>x.role);return a;}
function slugify(s){return clean(s,120).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,90)||"product";}
function minor(value){const s=String(value??"").trim();if(!/^(?:0|[1-9]\d{0,8})(?:\.\d{1,2})?$/.test(s))return null;const n=Number(s)*100;return Number.isSafeInteger(Math.round(n))&&Math.abs(n-Math.round(n))<1e-7?Math.round(n):null;}
export async function onRequest(ctx){
 const {request,env}=ctx;if(!env.GKE_DB)return json({error:"Marketplace database is unavailable."},503);
 const u=new URL(request.url);
 if(request.method==="GET"){
  const q=clean(u.searchParams.get("q"),100),category=clean(u.searchParams.get("category"),80),currency=clean(u.searchParams.get("currency"),3).toUpperCase(),slug=clean(u.searchParams.get("slug"),110),limit=Math.min(50,Math.max(1,Number(u.searchParams.get("limit")||24)));
  try{
   const rows=await env.GKE_DB.prepare("SELECT p.id,p.slug,p.title,p.description,p.currency,p.price_minor,p.inventory_quantity,p.category,p.product_type,p.condition_label,p.delivery_method,p.delivery_details,p.returns_policy,p.image_urls_json,p.location_text,p.created_at,s.business_name AS seller_name,s.contact_phone AS seller_phone,s.location_text AS seller_location,s.verification_status AS seller_verification FROM products p JOIN seller_profiles s ON s.id=p.seller_profile_id JOIN accounts a ON a.id=s.account_id WHERE p.product_status='active' AND a.account_status='active' AND s.verification_status='verified' AND (?='' OR p.title LIKE '%'||?||'%' OR p.description LIKE '%'||?||'%' OR p.category LIKE '%'||?||'%') AND (?='' OR p.category=?) AND (?='' OR p.currency=?) AND (?='' OR p.slug=?) ORDER BY p.created_at DESC LIMIT ?").bind(q,q,q,q,category,category,currency,currency,slug,slug,limit).all();
   return json({ok:true,products:(rows.results||[]).map(x=>({...x,imageUrls:(()=>{try{return JSON.parse(x.image_urls_json||"[]")}catch{return []}})()})),count:(rows.results||[]).length});
  }catch{return json({error:"Product catalogue is unavailable. Apply migration 0018 and check the GKE database."},503);}
 }
 if(request.method!=="POST")return json({error:"Method not allowed."},405);
 if(request.headers.get("Origin")&&request.headers.get("Origin")!==u.origin)return json({error:"Request origin rejected."},403);
 const a=await account(ctx);if(!a)return json({error:"Sign in to an active GKE account before creating a listing."},401);
 if(!a.roles.some(x=>["seller","owner","administrator"].includes(x)))return json({error:"Your account does not have seller permission. Apply for the seller role and wait for account approval."},403);
 let b;try{b=await request.json()}catch{return json({error:"Send valid JSON."},400);}
 if(b.consent!==true)return json({error:"Confirm the product listing accuracy and publication rights before submitting."},400);const business=clean(b.sellerName,120),phone=clean(b.sellerPhone,30),location=clean(b.sellerLocation,160),title=clean(b.title,120),description=clean(b.description,3000),currency=clean(b.currency,3).toUpperCase(),price=minor(b.price),quantity=b.quantity===""||b.quantity===null||b.quantity===undefined?null:Number(b.quantity),category=clean(b.category,80),type=clean(b.productType,40),condition=clean(b.condition,50),delivery=clean(b.deliveryMethod,80),deliveryDetails=clean(b.deliveryDetails,300),returns=clean(b.returnsPolicy,1000);
 const currencies=["NGN","USD","GBP","EUR","KES","GHS"],types=["Physical product","Digital download","Book / publication","Educational product","Professional service"];
 const images=Array.isArray(b.imageUrls)?b.imageUrls.slice(0,6).map(x=>clean(x,500)):[];
 const imageKeys=images.map(x=>{try{const u=new URL(x,"https://gke.invalid");return u.pathname==="/api/media"?u.searchParams.get("key")||"":""}catch{return ""}});
 if(images.some((x,i)=>x.length>500||!x.startsWith("/api/media?")||!imageKeys[i].startsWith("marketplace/"+a.id+"/")))return json({error:"Product photos must be uploaded to the authenticated GKE Marketplace media store."},400);
 if(imageKeys.length){const marks=imageKeys.map(()=>"?").join(",");const assets=await env.GKE_DB.prepare("SELECT object_key FROM gke_marketplace_media_assets WHERE account_id=? AND asset_status='uploaded' AND object_key IN ("+marks+")").bind(a.id,...imageKeys).all();if((assets.results||[]).length!==imageKeys.length)return json({error:"One or more product photos are not owned by this seller or have already been attached."},403);}
 if(business.length<2||!/^\+?[0-9][0-9\s()-]{7,24}$/.test(phone)||location.length<2||title.length<3||description.length<20||!currencies.includes(currency)||price===null||price<=0||!category||!types.includes(type)||!condition||!delivery||!["New","Used — excellent condition","Used — good condition","Refurbished","Not applicable / digital"].includes(condition)||quantity!==null&&(!Number.isSafeInteger(quantity)||quantity<0||quantity>100000000))return json({error:"Complete the required product, seller, price, stock and fulfilment fields with valid values."},400);
 try{
  const existing=await env.GKE_DB.prepare("SELECT id,verification_status FROM seller_profiles WHERE account_id=?").bind(a.id).first();
  if(existing&&["rejected","suspended"].includes(existing.verification_status))return json({error:"Your seller profile is rejected or suspended. Contact GKE administration before submitting more listings."},403);
  let sellerId=existing?.id||id();
  if(existing){
   await env.GKE_DB.prepare("UPDATE seller_profiles SET business_name=?,country_code='NG',contact_phone=?,location_text=? WHERE id=? AND account_id=?").bind(business,phone,location,sellerId,a.id).run();
  }else{
   await env.GKE_DB.prepare("INSERT INTO seller_profiles(id,account_id,business_name,country_code,verification_status,contact_phone,location_text,seller_type) VALUES(?,?,?,'NG','pending',?,?,'individual')").bind(sellerId,a.id,business,phone,location).run();
  }
  const productId=id(),slug=slugify(title)+"-"+productId.slice(0,8);
  await env.GKE_DB.prepare("INSERT INTO products(id,seller_profile_id,slug,title,description,currency,price_minor,inventory_quantity,product_status,category,product_type,condition_label,delivery_method,delivery_details,returns_policy,image_urls_json,country_code,location_text) VALUES(?,?,?,?,?,?,?,?, 'pending_review',?,?,?,?,?,?,?,'NG',?)").bind(productId,sellerId,slug,title,description,currency,price,quantity,category,type,condition,delivery,deliveryDetails,returns,JSON.stringify(images),location).run();
  for(const key of imageKeys)await env.GKE_DB.prepare("UPDATE gke_marketplace_media_assets SET asset_status='attached',product_id=? WHERE account_id=? AND object_key=? AND asset_status='uploaded'").bind(productId,a.id,key).run();
  await env.GKE_DB.prepare("INSERT INTO audit_events(id,actor_account_id,event_type,entity_type,entity_id,event_metadata) VALUES(?,?,'marketplace_product_submitted','product',?,?)").bind(id(),a.id,productId,JSON.stringify({currency,priceMinor:price,category})).run();
  return json({ok:true,product:{id:productId,slug,title,status:"pending_review"},message:"Your product listing has been saved and submitted for moderation. It will appear publicly only after seller verification and product approval."},201);
 }catch{return json({error:"The listing could not be saved. Check that migration 0018 is installed and your seller profile is valid."},503);}
}
