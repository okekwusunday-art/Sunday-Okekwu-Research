const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const json=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:H});
import { isSameOriginRequest } from "./_security.js";
const id=()=>crypto.randomUUID();
const clean=(v,n=300)=>String(v??"").trim().slice(0,n);
const enc=new TextEncoder();
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,"0")).join("");
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\\+/g,"-").replace(/\\//g,"_").replace(/=+$/,"");
async function hmac(secret,data){const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-512"},false,["sign"]);return hex(await crypto.subtle.sign("HMAC",key,data));}
function equal(a,b){a=String(a||"").toLowerCase();b=String(b||"").toLowerCase();if(a.length!==b.length)return false;let x=0;for(let i=0;i<a.length;i++)x|=a.charCodeAt(i)^b.charCodeAt(i);return x===0;}
function minorAmount(value){const n=Number(value);if(!Number.isFinite(n)||n<=0||n>100000000)return null;const minor=Math.round(n*100);return Math.abs(n*100-minor)<0.000001?minor:null;}
async function paystack(path,secret,options={}){const r=await fetch("https://api.paystack.co"+path,{...options,headers:{authorization:"Bearer "+secret,accept:"application/json","content-type":"application/json",...(options.headers||{})}});let d={};try{d=await r.json();}catch{}if(!r.ok||d.status!==true)throw new Error(d.message||"Paystack request failed ("+r.status+").");return d.data;}
async function commission(env){try{const x=await env.GKE_DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='platform_commission_percent'").first();const n=Number(x?.setting_value??10);return Number.isFinite(n)&&n>=0&&n<=100?n:10;}catch{return 10;}}
async function encryptMandateAuthorization(value,secret,schoolId){
 const raw=Uint8Array.from(atob(secret.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-secret.length%4)%4)),x=>x.charCodeAt(0));
 if(raw.length!==32)throw new Error("GKE_SCHOOLPAY_ENCRYPTION_KEY must decode to exactly 32 bytes.");
 const key=await crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["encrypt"]);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode(schoolId)},key,enc.encode(value));
 return b64(new Uint8Array([...iv,...new Uint8Array(cipher)]));
}
async function completeOrder(env,reference,data){
 const order=await env.GKE_DB.prepare("SELECT * FROM publication_orders WHERE payment_reference=?").bind(reference).first();
 if(!order)return {ok:false,status:404,error:"GKE order not found."};
 if(String(data.reference)!==reference||Number(data.amount)!==Number(order.amount_minor)||String(data.currency).toUpperCase()!==order.currency)return {ok:false,status:409,error:"Payment verification did not match the expected order amount, currency and reference."};
 if(data.status==="failed"||data.status==="abandoned"){
  const failedPayload=JSON.stringify({status:data.status,reference:data.reference,amount:data.amount,currency:data.currency,transactionId:data.id||null,gatewayResponse:data.gateway_response||null,channel:data.channel||null});
  await env.GKE_DB.prepare("UPDATE publication_orders SET order_status='failed',provider_transaction_id=?,provider_payload=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND order_status='pending_payment'").bind(String(data.id||""),failedPayload,order.id).run();
  const final=await env.GKE_DB.prepare("SELECT order_status FROM publication_orders WHERE id=?").bind(order.id).first();
  return {ok:false,failed:final?.order_status==="failed",status:409,error:"Paystack confirms that this transaction failed or was abandoned."};
 }
 if(data.status!=="success")return {ok:false,status:409,error:"Paystack has not confirmed a successful payment."};
 if(order.order_status==="paid")return {ok:true,alreadyPaid:true,orderId:order.id};
 const pct=await commission(env),fee=Math.round(order.amount_minor*pct/100),net=order.amount_minor-fee;
 let affiliatePct=0;
 if(order.affiliate_account_id){try{const setting=await env.GKE_DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='affiliate_commission_percent'").first();const n=Number(setting?.setting_value??0);if(Number.isFinite(n)&&n>=0&&n<=100)affiliatePct=n;}catch{}}
 const affiliate=Math.round(net*affiliatePct/100),publisher=net-affiliate;
 const payload=JSON.stringify({status:data.status,reference:data.reference,amount:data.amount,currency:data.currency,transactionId:data.id,paidAt:data.paid_at||null,channel:data.channel||null});
 await env.GKE_DB.prepare("UPDATE publication_orders SET order_status='paid',platform_fee_minor=?,publisher_amount_minor=?,affiliate_commission_minor=?,provider_transaction_id=?,provider_payload=?,paid_at=COALESCE(?,strftime('%Y-%m-%dT%H:%M:%fZ','now')),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND order_status!='paid'").bind(fee,publisher,affiliate,String(data.id||""),payload,data.paid_at||null,order.id).run();
 const final=await env.GKE_DB.prepare("SELECT order_status,platform_fee_minor,publisher_amount_minor,affiliate_commission_minor FROM publication_orders WHERE id=?").bind(order.id).first();
 return {ok:final?.order_status==="paid",orderId:order.id,alreadyPaid:false,platformFeeMinor:final?.platform_fee_minor,publisherAmountMinor:final?.publisher_amount_minor,affiliateCommissionMinor:final?.affiliate_commission_minor,currency:order.currency};
}
async function completeSchoolServiceCharge(env,reference,data){
 const attempt=await env.GKE_DB.prepare("SELECT a.id AS attempt_id,a.school_id,a.plan_id,a.instalment_id,a.requested_amount_minor,a.attempt_status,i.term_id,i.currency,i.instalment_status,s.owner_account_id,s.affiliate_account_id FROM gke_school_debit_attempts a JOIN gke_school_service_charge_instalments i ON i.id=a.instalment_id JOIN gke_schools s ON s.id=a.school_id WHERE a.provider_reference=?").bind(reference).first();
 if(!attempt)return null;
 if(String(data.reference)!==reference||Number(data.amount)!==Number(attempt.requested_amount_minor)||String(data.currency).toUpperCase()!==attempt.currency)return {ok:false,status:409,error:"Paystack debit verification did not match the scheduled GKE instalment."};
 if(data.status==="failed"||data.status==="abandoned"){
  await env.GKE_DB.batch([
   env.GKE_DB.prepare("UPDATE gke_school_debit_attempts SET attempt_status='failed',provider_transaction_id=?,response_code=?,response_message=?,completed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND attempt_status NOT IN ('successful','reversed')")
    .bind(String(data.id||""),String(data.gateway_response||""),String(data.gateway_response||data.status),attempt.attempt_id),
   env.GKE_DB.prepare("UPDATE gke_school_service_charge_instalments SET instalment_status='failed',provider_transaction_id=? WHERE id=? AND instalment_status!='paid'")
    .bind(String(data.id||""),attempt.instalment_id)
  ]);
  return {ok:false,failed:true,status:409,error:"Paystack confirms that the GKE service-charge debit failed. The amount remains outstanding; no affiliate commission was created."};
 }
 if(data.status!=="success")return {ok:false,status:409,error:"Paystack has not confirmed a successful GKE service-charge debit."};
 if(attempt.attempt_status==="successful"||attempt.instalment_status==="paid")return {ok:true,alreadyPaid:true,attemptId:attempt.attempt_id};
 const amount=Number(attempt.requested_amount_minor),affiliateMinor=attempt.affiliate_account_id?Math.round(amount*.05):0,gkeMinor=amount-affiliateMinor;
 const receiptId=id(),ledgerId=id(),feeMinor=Math.max(0,Number(data.fees||0));
 const batch=[
  env.GKE_DB.prepare("INSERT INTO gke_school_service_charge_receipts(id,school_id,term_id,currency,amount_minor,payer_reference,payment_channel,evidence_note,receipt_status,submitted_by,reviewed_at,gke_bank_reference,provider_name) VALUES(?,?,?,? ,?,?,'other',?,'verified',?,strftime('%Y-%m-%dT%H:%M:%fZ','now'),?,'paystack')")
   .bind(receiptId,attempt.school_id,attempt.term_id,attempt.currency,amount,reference,"Paystack Direct Debit transaction "+String(data.id||reference),attempt.owner_account_id,reference),
  env.GKE_DB.prepare("INSERT INTO gke_ledger_transactions(id,transaction_type,source_reference,idempotency_key,transaction_status,description,posted_at) VALUES(?,'platform_commission',?,?,'posted',?,strftime('%Y-%m-%dT%H:%M:%fZ','now'))")
   .bind(ledgerId,reference,"gke-school-service-charge-"+reference,"Verified GKE SchoolPay service-charge receipt"),
  env.GKE_DB.prepare("INSERT INTO gke_ledger_entries(id,transaction_id,ledger_account_code,direction,amount_minor,currency) VALUES(?,?, 'PAYSTACK_CLEARING','debit',?,?)")
   .bind(id(),ledgerId,amount,attempt.currency),
  env.GKE_DB.prepare("INSERT INTO gke_ledger_entries(id,transaction_id,ledger_account_code,direction,amount_minor,currency) VALUES(?,?, 'GKE_SERVICE_CHARGE_REVENUE','credit',?,?)")
   .bind(id(),ledgerId,gkeMinor,attempt.currency),
  env.GKE_DB.prepare("UPDATE gke_school_debit_attempts SET attempt_status='successful',provider_transaction_id=?,response_code=?,response_message='Paystack verified successful debit',completed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND attempt_status!='successful'")
   .bind(String(data.id||""),String(data.gateway_response||"success"),attempt.attempt_id),
  env.GKE_DB.prepare("UPDATE gke_school_service_charge_instalments SET instalment_status='paid',provider_transaction_id=?,paid_at=COALESCE(?,strftime('%Y-%m-%dT%H:%M:%fZ','now')) WHERE id=? AND instalment_status!='paid'")
   .bind(String(data.id||""),data.paid_at||null,attempt.instalment_id)
 ];
 if(affiliateMinor>0){
  batch.push(
   env.GKE_DB.prepare("INSERT INTO gke_affiliate_commissions(id,affiliate_account_id,school_id,receipt_id,commission_rate_basis_points,commission_base_minor,commission_minor,currency,commission_status) VALUES(?,?,?,?,500,?,?,?,'payable')")
    .bind(id(),attempt.affiliate_account_id,attempt.school_id,receiptId,amount,affiliateMinor,attempt.currency),
   env.GKE_DB.prepare("INSERT INTO gke_ledger_entries(id,transaction_id,ledger_account_code,direction,amount_minor,currency) VALUES(?,?, 'GKE_AFFILIATE_PAYABLE','credit',?,?)")
    .bind(id(),ledgerId,affiliateMinor,attempt.currency)
  );
 }
 if(feeMinor>0){
  const feeLedgerId=id();
  batch.push(
   env.GKE_DB.prepare("INSERT INTO gke_ledger_transactions(id,transaction_type,source_reference,idempotency_key,transaction_status,description,posted_at) VALUES(?,'provider_fee',?,?,'posted','Paystack processing fee for GKE SchoolPay debit',strftime('%Y-%m-%dT%H:%M:%fZ','now'))")
    .bind(feeLedgerId,reference,"gke-schoolpay-provider-fee-"+reference),
   env.GKE_DB.prepare("INSERT INTO gke_ledger_entries(id,transaction_id,ledger_account_code,direction,amount_minor,currency) VALUES(?,?, 'PAYSTACK_PROCESSING_EXPENSE','debit',?,?)")
    .bind(id(),feeLedgerId,feeMinor,attempt.currency),
   env.GKE_DB.prepare("INSERT INTO gke_ledger_entries(id,transaction_id,ledger_account_code,direction,amount_minor,currency) VALUES(?,?, 'PAYSTACK_CLEARING','credit',?,?)")
    .bind(id(),feeLedgerId,feeMinor,attempt.currency)
  );
 }
 batch.push(env.GKE_DB.prepare("UPDATE gke_school_service_charge_plans SET plan_status=CASE WHEN NOT EXISTS(SELECT 1 FROM gke_school_service_charge_instalments WHERE plan_id=? AND instalment_status!='paid') THEN 'completed' ELSE plan_status END,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(attempt.plan_id,attempt.plan_id));
 try{
  await env.GKE_DB.batch(batch);
  return {ok:true,receiptId,amountMinor:amount,affiliateCommissionMinor:affiliateMinor,gkeRevenueMinor:gkeMinor,providerFeeMinor:feeMinor,currency:attempt.currency};
 }catch(error){
  const existing=await env.GKE_DB.prepare("SELECT id FROM gke_school_service_charge_receipts WHERE school_id=? AND payer_reference=?").bind(attempt.school_id,reference).first();
  if(existing)return {ok:true,alreadyPaid:true,receiptId:existing.id};
  throw error;
 }
}
async function verifyReference(env,reference){
 const secret=String(env.PAYSTACK_SECRET_KEY||"").trim();if(!secret)throw new Error("Paystack secret key is not configured in Cloudflare.");
 const data=await paystack("/transaction/verify/"+encodeURIComponent(reference),secret,{method:"GET"});
 const schoolResult=await completeSchoolServiceCharge(env,reference,data);
 if(schoolResult)return schoolResult;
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
  if(event.event==="direct_debit.authorization.created"||event.event==="direct_debit.authorization.active"){
   const d=event.data||{},email=clean(d.customer?.email,254).toLowerCase(),last4=clean(d.last4,4),bank=clean(d.bank||d.brand,120),authCode=clean(d.authorization_code,180);
   if(!email||!/^\\d{4}$/.test(last4)||!bank||!authCode)return json({error:"Direct Debit webhook is missing mandate identity fields."},422);
   const eventKey="paystack-dd-"+event.event+"-"+authCode;
   try{
    const duplicate=await env.GKE_DB.prepare("SELECT id FROM payment_webhook_events WHERE event_key=?").bind(eventKey).first();
    if(duplicate)return json({received:true,duplicate:true});
    const matches=await env.GKE_DB.prepare("SELECT id,school_id FROM gke_school_debit_mandates WHERE lower(customer_email)=? AND account_last_four=? AND lower(bank_name)=lower(?) AND mandate_status IN ('pending','active') ORDER BY created_at DESC LIMIT 2").bind(email,last4,bank).all();
    if((matches.results||[]).length!==1)return json({error:"Could not uniquely match this Direct Debit authorisation to a pending GKE mandate."},503);
    const mandate=matches.results[0],encrypted=await encryptMandateAuthorization(authCode,String(env.GKE_SCHOOLPAY_ENCRYPTION_KEY||""),mandate.school_id);
    const active=event.event==="direct_debit.authorization.active"&&d.active===true;
    await env.GKE_DB.batch([
     env.GKE_DB.prepare("UPDATE gke_school_debit_mandates SET authorization_code_encrypted=?,provider_customer_id=?,mandate_status=?,authorised_at=CASE WHEN ?=1 THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE authorised_at END,last_verified_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?")
      .bind(encrypted,clean(d.customer?.code,100)||null,active?"active":"pending",active?1:0,mandate.id),
     ...(active?[env.GKE_DB.prepare("UPDATE gke_school_service_charge_plans SET plan_status='awaiting_provider',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE mandate_id=? AND plan_status='awaiting_mandate'").bind(mandate.id)]:[]),
     env.GKE_DB.prepare("INSERT INTO payment_webhook_events(id,provider,event_key,event_type,payment_reference) VALUES(?,'paystack',?,?,?) ON CONFLICT(event_key) DO NOTHING").bind(id(),eventKey,clean(event.event,80),mandate.id)
    ]);
    return json({received:true,mandateStatus:active?"active":"pending"});
   }catch(error){return json({error:String(error.message||"Direct Debit webhook could not be processed.")},503);}
  }
  const ref=clean(event?.data?.reference,100);if(!ref)return json({received:true,ignored:true});
  const eventKey=clean(event?.data?.id||ref+"-"+event?.event,160);
  try{
   const prior=await env.GKE_DB.prepare("SELECT id FROM payment_webhook_events WHERE event_key=?").bind(eventKey).first();
   if(prior)return json({received:true,duplicate:true});
   if(event.event==="charge.success"){const result=await verifyReference(env,ref);if(!result.ok||result.failed)return json({received:true,verificationPending:true});}
   if(event.event==="charge.failed"){const result=await verifyReference(env,ref);if(!result.failed)return json({received:true,processingPending:true});}
   await env.GKE_DB.prepare("INSERT INTO payment_webhook_events(id,provider,event_key,event_type,payment_reference) VALUES(?,'paystack',?,?,?) ON CONFLICT(event_key) DO NOTHING").bind(id(),eventKey,clean(event.event,80),ref).run();
   return json({received:true});
  }catch{return json({received:true,processingPending:true});}
 }
 if(request.method==="POST"&&action==="initialize"){
  if(!isSameOriginRequest(request))return json({error:"Request origin rejected."},403);
  const secret=String(env.PAYSTACK_SECRET_KEY||"").trim();if(!secret)return json({error:"Paystack is not configured yet. Add PAYSTACK_SECRET_KEY in Cloudflare Pages secrets."},503);
  const provider=await env.GKE_DB.prepare("SELECT provider_status,secrets_configured FROM gke_payment_providers WHERE lower(provider_name)='paystack' LIMIT 1").first();
  const country=await env.GKE_DB.prepare("SELECT checkout_enabled FROM gke_country_profiles WHERE country_code='NG'").first();
  const testMode=secret.startsWith("sk_test_");
  const approvedLive=provider&&provider.provider_status==="approved"&&Number(provider.secrets_configured)===1&&country&&Number(country.checkout_enabled)===1;
  if(!provider||(!approvedLive&&!testMode))return json({error:"Live Paystack checkout is disabled until provider approval, production secrets and Nigeria checkout approval are recorded. A Paystack test secret may be used for sandbox testing only."},503);
  let b;try{b=await request.json()}catch{return json({error:"Send valid JSON."},400);}
  const publicationId=clean(b.publicationId,100),email=clean(b.email,254).toLowerCase(),affiliateCode=clean(b.affiliateCode,64);
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return json({error:"Enter a valid email address for your receipt."},400);
  const publication=await env.GKE_DB.prepare("SELECT id,title,author,price,currency,publication_status,content_type,owner_account_id FROM site_publications WHERE id=? LIMIT 1").bind(publicationId).first();
  if(!publication||publication.publication_status!=="published"||publication.content_type!=="book")return json({error:"This book is not available for GKE checkout."},404);
  if(String(publication.currency||"NGN").toUpperCase()!=="NGN")return json({error:"GKE Paystack checkout currently accepts NGN prices. Keep other currency purchase links connected to their original distributors."},400);
  const amount=minorAmount(publication.price);if(!amount)return json({error:"This book needs a valid price greater than zero before GKE checkout can be used."},400);
  let affiliateAccountId=null;if(affiliateCode){const a=await env.GKE_DB.prepare("SELECT account_id FROM affiliate_codes WHERE referral_code=? COLLATE NOCASE").bind(affiliateCode).first();if(a)affiliateAccountId=a.account_id;}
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
  try{const result=await verifyReference(env,reference);if(!result.ok)return json({error:result.error||"Payment has not been confirmed.",status:result.failed?"failed":"pending"},409);const order=await env.GKE_DB.prepare("SELECT o.id,o.buyer_email,o.amount_minor,o.currency,o.platform_fee_minor,o.publisher_amount_minor,o.order_status,o.paid_at,p.title FROM publication_orders o JOIN site_publications p ON p.id=o.publication_id WHERE o.id=?").bind(result.orderId).first();return json({ok:true,order:{id:order.id,title:order.title,amountMinor:order.amount_minor,currency:order.currency,status:order.order_status,paidAt:order.paid_at}});}catch(error){return json({error:String(error.message||"Payment verification failed.")},502);}
 }
 return json({error:"Unknown Paystack action."},404);
}
