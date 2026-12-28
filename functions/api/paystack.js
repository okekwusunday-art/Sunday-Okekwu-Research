const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const json=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:H});
const id=()=>crypto.randomUUID();
const clean=(v,n=300)=>String(v??"").trim().slice(0,n);
const enc=new TextEncoder();
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,"0")).join("");
async function hmac(secret,data){const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-512"},false,["sign"]);return hex(await crypto.subtle.sign("HMAC",key,data));}
function equal(a,b){a=String(a||"").toLowerCase();b=String(b||"").toLowerCase();if(a.length!==b.length)return false;let x=0;for(let i=0;i<a.length;i++)x|=a.charCodeAt(i)^b.charCodeAt(i);return x===0;}
function minorAmount(value){const n=Number(value);if(!Number.isFinite(n)||n<=0||n>100000000)return null;const minor=Math.round(n*100);return Math.abs(n*100-minor)<0.000001?minor:null;}
async function paystack(path,secret,options={}){const r=await fetch("https://api.paystack.co"+path,{...options,headers:{authorization:"Bearer "+secret,accept:"application/json","content-type":"application/json",...(options.headers||{})}});let d={};try{d=await r.json();}catch{}if(!r.ok||d.status!==true)throw new Error(d.message||"Paystack request failed ("+r.status+").");return d.data;}
async function commission(env){try{const x=await env.GKE_DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='platform_commission_percent'").first();const n=Number(x?.setting_value??10);return Number.isFinite(n)&&n>=0&&n<=100?n:10;}catch{return 10;}}
async function completeOrder(env,reference,data){
 const order=await env.GKE_DB.prepare("SELECT * FROM publication_orders WHERE payment_reference=?").bind(reference).first();
 if(!order)return {ok:false,status:404,error:"GKE order not found."};
 if(data.status!=="success"||String(data.reference)!==reference||Number(data.amount)!==Number(order.amount_minor)||String(data.currency).toUpperCase()!==order.currency)return {ok:false,status:409,error:"Payment verification did not match the expected order amount, currency and reference."};
 if(order.order_status==="paid"){
  if(order.affiliate_account_id&&Number(order.affiliate_commission_minor||0)>0){
   let rate=5;try{const setting=await env.GKE_DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='affiliate_commission_percent'").first();const n=Number(setting?.setting_value??5);if(Number.isFinite(n)&&n>=0&&n<=100)rate=n;}catch{}
   await env.GKE_DB.prepare("INSERT OR IGNORE INTO publication_affiliate_commissions(id,order_id,affiliate_account_id,currency,eligible_amount_minor,commission_rate_basis_points,commission_minor) VALUES(?,?,?,?,?,?,?)")
    .bind(id(),order.id,order.affiliate_account_id,order.currency,order.amount_minor,Math.round(rate*100),Number(order.affiliate_commission_minor)).run();
  }
  return {ok:true,alreadyPaid:true,orderId:order.id,affiliateCommissionMinor:Number(order.affiliate_commission_minor||0)};
 }
 const pct=await commission(env),fee=Math.round(order.amount_minor*pct/100),net=order.amount_minor-fee;
 let affiliatePct=0;
 if(order.affiliate_account_id){try{const setting=await env.GKE_DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='affiliate_commission_percent'").first();const n=Number(setting?.setting_value??0);if(Number.isFinite(n)&&n>=0&&n<=100)affiliatePct=n;}catch{}}
 const affiliate=Math.min(net,Math.round(order.amount_minor*affiliatePct/100)),publisher=net-affiliate;
 const payload=JSON.stringify({status:data.status,reference:data.reference,amount:data.amount,currency:data.currency,transactionId:data.id,paidAt:data.paid_at||null,channel:data.channel||null});
 await env.GKE_DB.prepare("UPDATE publication_orders SET order_status='paid',platform_fee_minor=?,publisher_amount_minor=?,affiliate_commission_minor=?,provider_transaction_id=?,provider_payload=?,paid_at=COALESCE(?,strftime('%Y-%m-%dT%H:%M:%fZ','now')),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND order_status!='paid'").bind(fee,publisher,affiliate,String(data.id||""),payload,data.paid_at||null,order.id).run();
 if(order.affiliate_account_id&&affiliate>0){
  await env.GKE_DB.prepare("INSERT OR IGNORE INTO publication_affiliate_commissions(id,order_id,affiliate_account_id,currency,eligible_amount_minor,commission_rate_basis_points,commission_minor) VALUES(?,?,?,?,?,?,?)")
   .bind(id(),order.id,order.affiliate_account_id,order.currency,order.amount_minor,Math.round(affiliatePct*100),affiliate).run();
 }
 const final=await env.GKE_DB.prepare("SELECT order_status,platform_fee_minor,publisher_amount_minor,affiliate_commission_minor FROM publication_orders WHERE id=?").bind(order.id).first();
 return {ok:final?.order_status==="paid",orderId:order.id,alreadyPaid:false,platformFeeMinor:final?.platform_fee_minor,publisherAmountMinor:final?.publisher_amount_minor,affiliateCommissionMinor:final?.affiliate_commission_minor,currency:order.currency};
}
async function reverseAffiliateCommission(env,reference,refundAmount){
 const order=await env.GKE_DB.prepare("SELECT id,amount_minor,order_status FROM publication_orders WHERE payment_reference=?").bind(reference).first();
 if(!order)return {ok:false,reason:"order_not_found"};
 const commission=await env.GKE_DB.prepare("SELECT id,commission_minor,refunded_amount_minor,reversed_commission_minor FROM publication_affiliate_commissions WHERE order_id=?").bind(order.id).first();
 if(!commission)return {ok:true,ignored:true};
 const cumulative=Math.min(Number(order.amount_minor),Number(commission.refunded_amount_minor||0)+refundAmount);
 const reversed=Math.min(Number(commission.commission_minor),Math.round(Number(commission.commission_minor)*cumulative/Number(order.amount_minor)));
 const status=reversed>=Number(commission.commission_minor)?"reversed":"partially_reversed";
 await env.GKE_DB.prepare("UPDATE publication_affiliate_commissions SET refunded_amount_minor=?,reversed_commission_minor=?,status=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?")
  .bind(cumulative,reversed,status,commission.id).run();
 if(cumulative>=Number(order.amount_minor))await env.GKE_DB.prepare("UPDATE publication_orders SET order_status='refunded',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(order.id).run();
 return {ok:true,reversedCommissionMinor:reversed};
}
async function verifyReference(env,reference){
 const secret=String(env.PAYSTACK_SECRET_KEY||"").trim();if(!secret)throw new Error("Paystack secret key is not configured in Cloudflare.");
 const data=await paystack("/transaction/verify/"+encodeURIComponent(reference),secret,{method:"GET"});
 return completeOrder(env,reference,data);
}
async function validWebhook(request,env,raw){
 const secret=String(env.PAYSTACK_SECRET_KEY||"").trim(),webhookSecret=String(env.PAYSTACK_WEBHOOK_SECRET||"").trim();
 const newer=request.headers.get("Paystack-Signature")||"";
 if(newer&&webhookSecret){
  const parts=newer.split(",").map(x=>x.trim()),t=parts.find(x=>x.startsWith("t="))?.slice(2),v1=parts.filter(x=>x.startsWith("v1=")).map(x=>x.slice(3));
  if(!t||Math.abs(Math.floor(Date.now()/1000)-Number(t))>300)return false;
  const expected=await hmac(webhookSecret,enc.encode(t+"."+raw));
  if(v1.some(v=>equal(v.split(":").pop(),expected)))return true;
 }
 const legacy=request.headers.get("x-paystack-signature")||"";
 if(legacy&&secret){const expected=await hmac(secret,raw);if(equal(legacy,expected))return true;}
 return false;
}
export async function onRequest(ctx){
 const {request,env}=ctx;if(!env.GKE_DB)return json({error:"GKE database is unavailable."},503);
 const url=new URL(request.url),action=url.searchParams.get("action")||"";
 if(action==="webhook"&&request.method==="POST"){
  const raw=await request.text();if(!await validWebhook(request,env,raw))return json({error:"Invalid Paystack webhook signature."},401);
  let event;try{event=JSON.parse(raw)}catch{return json({error:"Invalid webhook JSON."},400);}
  const ref=clean(event?.data?.reference,100);if(!ref)return json({received:true,ignored:true});
  const eventKey=clean(event?.data?.id||ref+"-"+event?.event,160);
  try{
   const prior=await env.GKE_DB.prepare("SELECT id FROM payment_webhook_events WHERE event_key=?").bind(eventKey).first();
   if(prior)return json({received:true,duplicate:true});
   if(event.event==="charge.success"){const result=await verifyReference(env,ref);if(!result.ok)return json({received:true,verificationPending:true});}
   if(event.event==="refund.processed"){
    const refundRef=clean(event?.data?.transaction?.reference||event?.data?.reference||event?.data?.transaction_reference,100);
    const refundAmount=Number(event?.data?.amount);
    if(refundRef&&Number.isSafeInteger(refundAmount)&&refundAmount>0)await reverseAffiliateCommission(env,refundRef,refundAmount);
   }
   await env.GKE_DB.prepare("INSERT INTO payment_webhook_events(id,provider,event_key,event_type,payment_reference) VALUES(?,'paystack',?,?,?) ON CONFLICT(event_key) DO NOTHING").bind(id(),eventKey,clean(event.event,80),ref).run();
   return json({received:true});
  }catch{return json({received:true,processingPending:true});}
 }
 if(request.method==="POST"&&action==="initialize"){
  if(request.headers.get("Origin")&&request.headers.get("Origin")!==url.origin)return json({error:"Request origin rejected."},403);
  const secret=String(env.PAYSTACK_SECRET_KEY||"").trim();if(!secret)return json({error:"Paystack is not configured yet. Add PAYSTACK_SECRET_KEY in Cloudflare Pages secrets."},503);
  let b;try{b=await request.json()}catch{return json({error:"Send valid JSON."},400);}
  const publicationId=clean(b.publicationId,100),email=clean(b.email,254).toLowerCase();
  const affiliateCookie=(request.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("gke_affiliate_ref="))?.slice("gke_affiliate_ref=".length)||"";
  let affiliateCode="";try{affiliateCode=decodeURIComponent(affiliateCookie).slice(0,32);}catch{affiliateCode="";}
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return json({error:"Enter a valid email address for your receipt."},400);
  const publication=await env.GKE_DB.prepare("SELECT id,title,author,price,currency,publication_status,content_type,owner_account_id FROM site_publications WHERE id=? LIMIT 1").bind(publicationId).first();
  if(!publication||publication.publication_status!=="published"||publication.content_type!=="book")return json({error:"This book is not available for GKE checkout."},404);
  if(String(publication.currency||"NGN").toUpperCase()!=="NGN")return json({error:"GKE Paystack checkout currently accepts NGN prices. Keep other currency purchase links connected to their original distributors."},400);
  const amount=minorAmount(publication.price);if(!amount)return json({error:"This book needs a valid price greater than zero before GKE checkout can be used."},400);
  let affiliateAccountId=null;if(affiliateCode){const a=await env.GKE_DB.prepare("SELECT c.account_id FROM affiliate_codes c JOIN accounts a ON a.id=c.account_id JOIN account_roles r ON r.account_id=a.id AND r.role='affiliate' WHERE c.referral_code=? COLLATE NOCASE AND a.account_status='active'").bind(affiliateCode).first();if(a)affiliateAccountId=a.account_id;}
  const orderId=id(),reference="GKE-"+crypto.randomUUID().replace(/-/g,"");
  await env.GKE_DB.prepare("INSERT INTO publication_orders(id,publication_id,buyer_email,currency,amount_minor,affiliate_code,affiliate_account_id,payment_reference,seller_account_id) VALUES(?,?,?,'NGN',?,?,?,?,?)").bind(orderId,publication.id,email,amount,affiliateCode||null,affiliateAccountId,reference,publication.owner_account_id||null).run();
  try{
   const data=await paystack("/transaction/initialize",secret,{method:"POST",body:JSON.stringify({email,amount,currency:"NGN",reference,callback_url:new URL("/payment-callback.html",url.origin).toString(),metadata:{gke_order_id:orderId,publication_id:publication.id,publication_title:publication.title,affiliate_code:affiliateCode||null}})});
   if(!data.authorization_url||!data.reference)throw new Error("Paystack did not return a checkout URL.");
   await env.GKE_DB.prepare("UPDATE publication_orders SET authorization_url=?,access_code=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(data.authorization_url,data.access_code||"",orderId).run();
   return json({ok:true,orderId,reference:data.reference,authorizationUrl:data.authorization_url,amountMinor:amount,currency:"NGN"},201);
  }catch(error){await env.GKE_DB.prepare("UPDATE publication_orders SET order_status='failed',provider_payload=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(JSON.stringify({initializationError:String(error.message||error)}),orderId).run();return json({error:String(error.message||"Unable to start Paystack checkout.")},502);}
 }
 if(request.method==="GET"&&action==="verify"){
  const reference=clean(url.searchParams.get("reference"),100);if(!reference)return json({error:"Payment reference is required."},400);
  try{const result=await verifyReference(env,reference);if(!result.ok)return json({error:result.error||"Payment has not been confirmed.",status:"pending"},409);const order=await env.GKE_DB.prepare("SELECT o.id,o.buyer_email,o.amount_minor,o.currency,o.platform_fee_minor,o.publisher_amount_minor,o.order_status,o.paid_at,p.title FROM publication_orders o JOIN site_publications p ON p.id=o.publication_id WHERE o.id=?").bind(result.orderId).first();return json({ok:true,order:{id:order.id,title:order.title,email:order.buyer_email,amountMinor:order.amount_minor,currency:order.currency,platformFeeMinor:order.platform_fee_minor,publisherAmountMinor:order.publisher_amount_minor,status:order.order_status,paidAt:order.paid_at}});}catch(error){return json({error:String(error.message||"Payment verification failed.")},502);}
 }
 return json({error:"Unknown Paystack action."},404);
}
