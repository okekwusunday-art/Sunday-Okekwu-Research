const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const json=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:H});
import { isSameOriginRequest } from "./_security.js";
const id=()=>crypto.randomUUID();
const clean=(v,n=300)=>String(v??"").trim().slice(0,n);
const enc=new TextEncoder();
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,"0")).join("");
async function hmac(secret,data){const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-512"},false,["sign"]);return hex(await crypto.subtle.sign("HMAC",key,data));}

const digest=async value=>{const data=await crypto.subtle.digest("SHA-256",enc.encode(value));return btoa(String.fromCharCode(...new Uint8Array(data))).replace(/\\+/g,"-").replace(/\\//g,"_").replace(/=+$/,"");};
const cookie=request=>(request.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("gke_session="))?.slice(12)||"";
async function schoolPayAccount(request,env){
 const token=cookie(request);if(!token)return null;const hash=await digest(token);
 return await env.GKE_DB.prepare("SELECT a.id,a.email,a.email_verified_at,a.phone_e164,a.phone_verified_at,a.account_status FROM auth_sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now') AND a.account_status='active'").bind(hash).first();
}
async function initialiseSchoolPay(env,request,url,secret,body){
 const payer=await schoolPayAccount(request,env);if(!payer)return json({error:"Sign in to your verified GKE parent account before paying school fees."},401);
 const email=String(payer.email||"").trim().toLowerCase(),verifiedEmail=payer.email_verified_at?email:"",verifiedPhone=payer.phone_verified_at?String(payer.phone_e164||""):"";
 if(!verifiedEmail&&!verifiedPhone)return json({error:"Verify the email address or phone number on your GKE account before making a student payment."},403);
 if(!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email))return json({error:"A valid email address is required for the Paystack payment receipt."},400);
 const code=clean(body.studentPaymentCode,32).replace(/\\s+/g,"").toUpperCase(),termId=clean(body.termId,80),amount=Number(body.amountMinor),currency=clean(body.currency||"NGN",3).toUpperCase();
 if(!/^[A-HJ-NP-Z2-9]{12}$/.test(code)||!termId||!Number.isSafeInteger(amount)||amount<1||currency!=="NGN")return json({error:"Enter the student code, academic term and a valid payment amount in NGN."},400);
 const codeHash=await digest(code);
 const access=await env.GKE_DB.prepare("SELECT st.id AS student_id,st.school_id,s.display_name,s.verification_status AS school_verification_status,s.operating_status,ba.provider_recipient_code,ba.provider_subaccount_id FROM gke_student_access_codes ac JOIN gke_students st ON st.id=ac.student_id AND st.school_id=ac.school_id JOIN gke_schools s ON s.id=st.school_id JOIN gke_school_bank_accounts ba ON ba.school_id=s.id AND ba.provider_name='paystack' AND ba.is_active=1 AND ba.verification_status='verified' AND ba.paystack_subaccount_status='verified' AND ba.provider_recipient_code IS NOT NULL JOIN gke_student_guardians g ON g.student_id=st.id AND g.school_id=st.school_id WHERE ac.code_hash=? AND ac.code_status='active' AND ((?<>'' AND lower(COALESCE(g.guardian_email,''))=?) OR (?<>'' AND COALESCE(g.guardian_phone,'')=?)) AND g.verification_status='verified' LIMIT 1").bind(codeHash,verifiedEmail,verifiedEmail,verifiedPhone,verifiedPhone).first();
 if(!access)return json({error:"The student code, verified guardian relationship or school's approved Paystack settlement route could not be confirmed. No payment was initiated."},403);
 if(access.school_verification_status!=="verified"||access.operating_status!=="active")return json({error:"This school's online collection route is not active."},403);
 if(!access.provider_recipient_code)return json({error:"The school Paystack subaccount is not ready. Contact the school administrator."},409);
 const term=await env.GKE_DB.prepare("SELECT id FROM gke_school_terms WHERE id=? AND school_id=?").bind(termId,access.school_id).first();
 if(!term)return json({error:"The selected academic term does not belong to this school."},400);
 const balance=await env.GKE_DB.prepare("SELECT COALESCE(SUM(debit_minor-credit_minor),0) AS balance_minor FROM gke_student_ledger_entries WHERE school_id=? AND student_id=? AND term_id=? AND currency='NGN'").bind(access.school_id,access.student_id,termId).first();
 const outstanding=Math.max(0,Number(balance?.balance_minor||0));
 if(outstanding<1)return json({error:"There is no outstanding NGN balance for this student in the selected term."},409);
 if(amount>outstanding)return json({error:"The payment amount exceeds the outstanding student balance for the selected term."},400);
 const orderId=id(),reference="GKE-SCH-"+crypto.randomUUID().replace(/-/g,""),idempotencyKey=crypto.randomUUID();
 await env.GKE_DB.prepare("INSERT INTO gke_school_payment_orders(id,school_id,student_id,provider,provider_reference,amount_minor,currency,purpose,idempotency_key,initiated_by,term_id,payer_account_id,fee_bearer) VALUES(?,?,?,'paystack',?,?,'NGN','student_fee_payment',?,?,?,?, 'school_subaccount')").bind(orderId,access.school_id,access.student_id,reference,amount,idempotencyKey,payer.id,termId,payer.id).run();
 try{
  const data=await paystack("/transaction/initialize",secret,{method:"POST",body:JSON.stringify({
   email,amount,currency:"NGN",reference,subaccount:access.provider_recipient_code,bearer:"subaccount",
   callback_url:new URL("/schoolpay-parent.html?schoolpay_return=1",url.origin).toString(),
   metadata:{gke_schoolpay_order_id:orderId,school_id:access.school_id,student_id:access.student_id,term_id:termId,fee_bearer:"school_subaccount",gke_service_charge_excluded:true}
  })});
  if(!data.authorization_url||String(data.reference)!==reference)throw new Error("Paystack did not return the expected school checkout reference.");
  await env.GKE_DB.prepare("UPDATE gke_school_payment_orders SET authorization_url=?,provider_access_code=? WHERE id=?").bind(data.authorization_url,data.access_code||"",orderId).run();
  return json({ok:true,orderId,reference,authorizationUrl:data.authorization_url,amountMinor:amount,currency:"NGN",feeBearer:"school_subaccount",message:"The parent pays the assessed amount only. Paystack deducts its actual processing fee from the school's settlement; GKE's 2% is separate."},201);
 }catch(error){
  await env.GKE_DB.prepare("UPDATE gke_school_payment_orders SET order_status='failed',provider_payload=? WHERE id=?").bind(JSON.stringify({initializationError:String(error.message||error)}),orderId).run();
  return json({error:String(error.message||"Unable to start school-fee checkout.")},502);
 }
}
async function completeSchoolPayOrder(env,reference,data){
 const order=await env.GKE_DB.prepare("SELECT * FROM gke_school_payment_orders WHERE provider_reference=? AND provider='paystack'").bind(reference).first();
 if(!order)return null;
 if(String(data.reference)!==reference||Number(data.amount)!==Number(order.amount_minor)||String(data.currency).toUpperCase()!==order.currency)return {ok:false,schoolPay:true,status:409,error:"Paystack verification did not match the expected school payment amount, currency and reference."};
 if(data.status==="failed"||data.status==="abandoned"){
  await env.GKE_DB.prepare("UPDATE gke_school_payment_orders SET order_status='failed',provider_transaction_id=?,provider_payload=? WHERE id=? AND order_status='pending'").bind(String(data.id||""),JSON.stringify({status:data.status,reference:data.reference,amount:data.amount,currency:data.currency}),order.id).run();
  return {ok:false,failed:true,schoolPay:true,status:409,error:"Paystack confirms that this school payment failed or was abandoned."};
 }
 if(data.status!=="success")return {ok:false,schoolPay:true,status:409,error:"Paystack has not confirmed a successful school payment."};
 if(order.order_status==="successful")return {ok:true,schoolPay:true,alreadyPaid:true,orderId:order.id};
 const sourceReference="paystack:"+reference;
 const existing=await env.GKE_DB.prepare("SELECT id FROM gke_student_ledger_entries WHERE school_id=? AND source_type='payment' AND source_reference=?").bind(order.school_id,sourceReference).first();
 const entryId=existing?.id||id(),chargeMinor=Math.round(Number(order.amount_minor)*0.02);
 const feeKnown=Number.isSafeInteger(Number(data.fees))&&Number(data.fees)>=0;
 const feeMinor=feeKnown?Number(data.fees):0,netMinor=feeKnown?Math.max(0,Number(order.amount_minor)-feeMinor):null;
 let paymentDate=null;try{if(data.paid_at)paymentDate=new Date(data.paid_at).toISOString().slice(0,10);}catch{}
 const providerPayload=JSON.stringify({status:data.status,reference:data.reference,amount:data.amount,currency:data.currency,transactionId:data.id||null,paidAt:data.paid_at||null,channel:data.channel||null,fees:feeKnown?feeMinor:null,feeBearer:"school_subaccount"});
 try{
  await env.GKE_DB.batch([
   env.GKE_DB.prepare("INSERT OR IGNORE INTO gke_student_ledger_entries(id,school_id,student_id,term_id,source_type,source_reference,description,debit_minor,credit_minor,currency,recorded_by,payment_date,payment_received_from,payment_method) VALUES(?,?,?,?,'payment',?,?,0,?,?,NULL,?,?,?)").bind(entryId,order.school_id,order.student_id,order.term_id,sourceReference,"Paystack school-fee payment",order.amount_minor,order.currency,paymentDate,String(data.customer?.email||""),String(data.channel||"paystack")),
   env.GKE_DB.prepare("INSERT OR IGNORE INTO gke_school_service_charge_earnings(id,school_id,student_id,term_id,payment_entry_id,payment_order_id,payment_source_reference,payment_amount_minor,rate_basis_points,service_charge_minor,currency,payment_channel,verification_source) VALUES(?,?,?,?,?,?,?, ?,200,?,?,?,'paystack_verified')").bind(id(),order.school_id,order.student_id,order.term_id,entryId,order.id,sourceReference,order.amount_minor,chargeMinor,order.currency,String(data.channel||"paystack")),
   env.GKE_DB.prepare("UPDATE gke_school_payment_orders SET order_status='successful',provider_transaction_id=?,provider_fee_minor=?,provider_fee_status=?,school_net_minor=?,provider_channel=?,provider_payload=?,paid_at=COALESCE(?,strftime('%Y-%m-%dT%H:%M:%fZ','now')) WHERE id=? AND order_status!='successful'").bind(String(data.id||""),feeMinor,feeKnown?"confirmed":"reconciliation_required",netMinor,String(data.channel||"paystack"),providerPayload,data.paid_at||null,order.id)
  ]);
  return {ok:true,schoolPay:true,orderId:order.id,alreadyPaid:false,amountMinor:order.amount_minor,providerFeeMinor:feeKnown?feeMinor:null,providerFeeStatus:feeKnown?"confirmed":"reconciliation_required",schoolNetMinor:netMinor,serviceChargeMinor:chargeMinor,currency:order.currency};
 }catch(error){
  const final=await env.GKE_DB.prepare("SELECT order_status FROM gke_school_payment_orders WHERE id=?").bind(order.id).first();
  if(final?.order_status==="successful")return {ok:true,schoolPay:true,alreadyPaid:true,orderId:order.id};
  return {ok:false,schoolPay:true,status:503,error:"The verified payment could not be posted to the SchoolPay ledger. It remains subject to reconciliation; no second credit was created."};
 }
}
function equal(a,b){a=String(a||"").toLowerCase();b=String(b||"").toLowerCase();if(a.length!==b.length)return false;let x=0;for(let i=0;i<a.length;i++)x|=a.charCodeAt(i)^b.charCodeAt(i);return x===0;}
function minorAmount(value){const n=Number(value);if(!Number.isFinite(n)||n<=0||n>100000000)return null;const minor=Math.round(n*100);return Math.abs(n*100-minor)<0.000001?minor:null;}
async function paystack(path,secret,options={}){const r=await fetch("https://api.paystack.co"+path,{...options,headers:{authorization:"Bearer "+secret,accept:"application/json","content-type":"application/json",...(options.headers||{})}});let d={};try{d=await r.json();}catch{}if(!r.ok||d.status!==true)throw new Error(d.message||"Paystack request failed ("+r.status+").");return d.data;}
async function commission(env){try{const x=await env.GKE_DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='platform_commission_percent'").first();const n=Number(x?.setting_value??10);return Number.isFinite(n)&&n>=0&&n<=100?n:10;}catch{return 10;}}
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
async function verifyReference(env,reference){
 const secret=String(env.PAYSTACK_SECRET_KEY||"").trim();if(!secret)throw new Error("Paystack secret key is not configured in Cloudflare.");
 const data=await paystack("/transaction/verify/"+encodeURIComponent(reference),secret,{method:"GET"});
 const schoolResult=await completeSchoolPayOrder(env,reference,data);if(schoolResult)return schoolResult;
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
   const schoolOrder=await env.GKE_DB.prepare("SELECT id FROM gke_school_payment_orders WHERE provider_reference=? AND provider='paystack'").bind(ref).first();
   if(schoolOrder){
    const priorSchool=await env.GKE_DB.prepare("SELECT id FROM gke_school_payment_events WHERE event_key=?").bind(eventKey).first();
    if(priorSchool)return json({received:true,duplicate:true});
    if(event.event==="charge.success"){const result=await verifyReference(env,ref);if(!result.ok||result.failed)return json({received:true,verificationPending:true});}
    if(event.event==="charge.failed"){const result=await verifyReference(env,ref);if(!result.failed)return json({received:true,processingPending:true});}
    await env.GKE_DB.prepare("INSERT INTO gke_school_payment_events(id,provider,event_key,provider_reference,event_type,payload_json) VALUES(?,'paystack',?,?,?,?) ON CONFLICT(event_key) DO NOTHING").bind(id(),eventKey,ref,clean(event.event,80),JSON.stringify({event:event.event,reference:ref,transactionId:event?.data?.id||null})).run();
    return json({received:true});
   }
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
  if(b.type==="schoolpay")return await initialiseSchoolPay(env,request,url,secret,b);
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
  try{const result=await verifyReference(env,reference);if(!result.ok)return json({error:result.error||"Payment has not been confirmed.",status:result.failed?"failed":"pending"},409);if(result.schoolPay){const order=await env.GKE_DB.prepare("SELECT id,amount_minor,currency,order_status,paid_at,provider_fee_minor,provider_fee_status,school_net_minor FROM gke_school_payment_orders WHERE id=?").bind(result.orderId).first();return json({ok:true,schoolPay:true,order:{id:order.id,amountMinor:order.amount_minor,currency:order.currency,status:order.order_status,paidAt:order.paid_at,providerFeeMinor:order.provider_fee_minor,providerFeeStatus:order.provider_fee_status,schoolNetMinor:order.school_net_minor,feeBearer:"school_subaccount"}});}const order=await env.GKE_DB.prepare("SELECT o.id,o.buyer_email,o.amount_minor,o.currency,o.platform_fee_minor,o.publisher_amount_minor,o.order_status,o.paid_at,p.title FROM publication_orders o JOIN site_publications p ON p.id=o.publication_id WHERE o.id=?").bind(result.orderId).first();return json({ok:true,order:{id:order.id,title:order.title,amountMinor:order.amount_minor,currency:order.currency,status:order.order_status,paidAt:order.paid_at}});}catch(error){return json({error:String(error.message||"Payment verification failed.")},502);}
 }
 return json({error:"Unknown Paystack action."},404);
}
