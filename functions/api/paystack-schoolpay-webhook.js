const enc=new TextEncoder();
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
async function digest(value){return b64(await crypto.subtle.digest("SHA-256",enc.encode(value)));}
async function validSignature(body,signature,secret){
 const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-512"},false,["sign"]);
 const raw=new Uint8Array(await crypto.subtle.sign("HMAC",key,body)),hex=Array.from(raw,x=>x.toString(16).padStart(2,"0")).join("");
 const supplied=String(signature||"").trim().toLowerCase();
 if(hex.length!==supplied.length)return false;
 let diff=0;for(let i=0;i<hex.length;i++)diff|=hex.charCodeAt(i)^supplied.charCodeAt(i);
 return diff===0;
}
async function encrypt(value,secret,schoolId){
 const raw=Uint8Array.from(atob(secret.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-secret.length%4)%4)),x=>x.charCodeAt(0));
 if(raw.length!==32)throw new Error("Invalid SchoolPay encryption key.");
 const key=await crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["encrypt"]),iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode(schoolId)},key,enc.encode(value));
 return b64(new Uint8Array([...iv,...new Uint8Array(cipher)]));
}
async function claimEvent(env,eventKey,reference,event,payload){
 const inserted=await env.GKE_DB.prepare("INSERT OR IGNORE INTO gke_school_payment_events(id,provider,event_key,provider_reference,event_type,payload_json,processing_status) VALUES(?,'paystack',?,?,?,?, 'processing')")
  .bind(crypto.randomUUID(),eventKey,reference||null,event,JSON.stringify(payload)).run();
 if(Number(inserted.meta?.changes||0)===1)return {claimed:true};
 const existing=await env.GKE_DB.prepare("SELECT processing_status,received_at FROM gke_school_payment_events WHERE event_key=?").bind(eventKey).first();
 if(existing?.processing_status==="processed")return {duplicate:true};
 const reclaimed=await env.GKE_DB.prepare("UPDATE gke_school_payment_events SET processing_status='processing',last_error=NULL,received_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE event_key=? AND (processing_status='failed' OR (processing_status='processing' AND received_at<strftime('%Y-%m-%dT%H:%M:%fZ','now','-5 minutes')))").bind(eventKey).run();
 return Number(reclaimed.meta?.changes||0)===1?{claimed:true}:{busy:true};
}
async function finishEvent(env,eventKey){
 await env.GKE_DB.prepare("UPDATE gke_school_payment_events SET processing_status='processed',processed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),last_error=NULL WHERE event_key=? AND processing_status='processing'").bind(eventKey).run();
}
async function failEvent(env,eventKey,error){
 await env.GKE_DB.prepare("UPDATE gke_school_payment_events SET processing_status='failed',last_error=?,received_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE event_key=? AND processing_status='processing'").bind(String(error?.message||error||"Processing failed").slice(0,500),eventKey).run();
}
async function handleChargeEvent(env,event,data,eventKey){
 const reference=String(data.reference||"").trim();
 if(!reference)return json({received:true,ignored:true,reason:"Missing transaction reference."});
 const attempt=await env.GKE_DB.prepare("SELECT a.id,a.school_id,a.plan_id,a.instalment_id,a.requested_amount_minor,a.provider_reference,a.attempt_status,i.amount_minor,i.provider_reference AS instalment_reference,i.instalment_status,p.plan_status FROM gke_school_debit_attempts a JOIN gke_school_service_charge_instalments i ON i.id=a.instalment_id JOIN gke_school_service_charge_plans p ON p.id=a.plan_id WHERE a.provider_reference=? AND i.provider_reference=? ORDER BY a.created_at DESC LIMIT 1").bind(reference,reference).first();
 if(!attempt)return json({received:true,ignored:true,reason:"No GKE SchoolPay debit matches this reference."});
 const amount=Number(data.amount),transactionId=String(data.id||"");
 const valid=Number.isSafeInteger(amount)&&amount>0&&amount===Number(attempt.requested_amount_minor)&&amount===Number(attempt.amount_minor)&&String(data.currency||"").toUpperCase()==="NGN"&&transactionId.length>0;
 const payload={event,reference,transactionId,status:String(data.status||""),amount:Number.isFinite(amount)?amount:null,currency:String(data.currency||"")};
 const claim=await claimEvent(env,eventKey,reference,event,payload);
 if(claim.duplicate)return json({received:true,duplicate:true});
 if(claim.busy)return json({error:"This Paystack event is already being processed. Retry shortly."},503);
 try{
  if(event==="charge.success"){
   if(!valid||data.status!=="success"){
    await env.GKE_DB.batch([
     env.GKE_DB.prepare("UPDATE gke_school_debit_attempts SET response_message='Paystack reported success but amount, currency, status or transaction ID did not match the approved instalment. Manual reconciliation required.' WHERE id=? AND attempt_status IN ('prepared','submitted')").bind(attempt.id),
     env.GKE_DB.prepare("UPDATE gke_school_service_charge_plans SET plan_status='paused',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(attempt.plan_id),
     env.GKE_DB.prepare("INSERT INTO gke_school_audit_events(id,school_id,actor_account_id,event_type,entity_type,entity_id,metadata_json) VALUES(?,?,NULL,'schoolpay_provider_mismatch','gke_school_debit_attempt',?,?)").bind(crypto.randomUUID(),attempt.school_id,attempt.id,JSON.stringify({reference,amountMinor:payload.amount,currency:payload.currency,providerTransactionId:transactionId}))
    ]);
    await finishEvent(env,eventKey);
    return json({received:true,instalmentStatus:"paused_manual_reconciliation"});
   }
   if(attempt.instalment_status==="paid"){
    const existing=await env.GKE_DB.prepare("SELECT provider_transaction_id FROM gke_school_service_charge_instalments WHERE id=?").bind(attempt.instalment_id).first();
    if(String(existing?.provider_transaction_id||"")!==transactionId)throw new Error("Instalment is already paid with a different provider transaction.");
   }else if(attempt.instalment_status!=="processing"){
    await env.GKE_DB.batch([
     env.GKE_DB.prepare("UPDATE gke_school_debit_attempts SET response_message='Paystack success arrived after the GKE instalment left processing. Manual reconciliation required; do not retry.' WHERE id=?").bind(attempt.id),
     env.GKE_DB.prepare("UPDATE gke_school_service_charge_plans SET plan_status='paused',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(attempt.plan_id),
     env.GKE_DB.prepare("INSERT INTO gke_school_audit_events(id,school_id,actor_account_id,event_type,entity_type,entity_id,metadata_json) VALUES(?,?,NULL,'schoolpay_late_success_manual_reconciliation','gke_school_debit_attempt',?,?)").bind(crypto.randomUUID(),attempt.school_id,attempt.id,JSON.stringify({reference,amountMinor:amount,currency:"NGN",providerTransactionId:transactionId,instalmentStatus:attempt.instalment_status}))
    ]);
    await finishEvent(env,eventKey);
    return json({received:true,instalmentStatus:"manual_reconciliation_required"});
   }else{
    const result=await env.GKE_DB.batch([
     env.GKE_DB.prepare("UPDATE gke_school_debit_attempts SET attempt_status='successful',provider_transaction_id=?,response_message='Signed Paystack charge.success event matched the exact GKE instalment.',completed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND attempt_status IN ('prepared','submitted')").bind(transactionId,attempt.id),
     env.GKE_DB.prepare("UPDATE gke_school_service_charge_instalments SET instalment_status='paid',provider_transaction_id=?,paid_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND instalment_status='processing'").bind(transactionId,attempt.instalment_id),
     env.GKE_DB.prepare("INSERT INTO gke_school_audit_events(id,school_id,actor_account_id,event_type,entity_type,entity_id,metadata_json) VALUES(?,?,NULL,'schoolpay_debit_confirmed','gke_school_service_charge_instalment',?,?)").bind(crypto.randomUUID(),attempt.school_id,attempt.instalment_id,JSON.stringify({reference,amountMinor:amount,currency:"NGN",providerTransactionId:transactionId}))
    ]);
    if(Number(result[0]?.meta?.changes||0)!==1||Number(result[1]?.meta?.changes||0)!==1)throw new Error("Payment state changed before the webhook could reconcile it.");
   }
   const open=await env.GKE_DB.prepare("SELECT COUNT(*) count FROM gke_school_service_charge_instalments WHERE plan_id=? AND instalment_status NOT IN ('paid','cancelled')").bind(attempt.plan_id).first();
   if(Number(open?.count||0)===0)await env.GKE_DB.prepare("UPDATE gke_school_service_charge_plans SET plan_status='completed',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(attempt.plan_id).run();
   await finishEvent(env,eventKey);
   return json({received:true,instalmentStatus:"paid"});
  }
  if(attempt.attempt_status==="successful"||attempt.instalment_status==="paid"){
   await env.GKE_DB.prepare("INSERT INTO gke_school_audit_events(id,school_id,actor_account_id,event_type,entity_type,entity_id,metadata_json) VALUES(?,?,NULL,'schoolpay_conflicting_failure_event','gke_school_debit_attempt',?,?)").bind(crypto.randomUUID(),attempt.school_id,attempt.id,JSON.stringify({reference,providerTransactionId:transactionId})).run();
   await finishEvent(env,eventKey);
   return json({received:true,instalmentStatus:"already_paid_conflicting_failure_logged"});
  }
  await env.GKE_DB.batch([
   env.GKE_DB.prepare("UPDATE gke_school_debit_attempts SET attempt_status='failed',response_message='Paystack reported charge.failed.',completed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND attempt_status IN ('prepared','submitted')").bind(attempt.id),
   env.GKE_DB.prepare("UPDATE gke_school_service_charge_instalments SET instalment_status='failed' WHERE id=? AND instalment_status='processing'").bind(attempt.instalment_id),
   env.GKE_DB.prepare("UPDATE gke_school_service_charge_plans SET plan_status='paused',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(attempt.plan_id),
   env.GKE_DB.prepare("INSERT INTO gke_school_audit_events(id,school_id,actor_account_id,event_type,entity_type,entity_id,metadata_json) VALUES(?,?,NULL,'schoolpay_debit_failed','gke_school_service_charge_instalment',?,?)").bind(crypto.randomUUID(),attempt.school_id,attempt.instalment_id,JSON.stringify({reference,providerTransactionId:transactionId,status:String(data.status||"failed")}))
  ]);
  await finishEvent(env,eventKey);
  return json({received:true,instalmentStatus:"failed_and_plan_paused"});
 }catch(error){await failEvent(env,eventKey,error);return json({error:"Payment event could not be reconciled. Paystack may retry; the plan remains protected from further automatic collection."},500);}
}
export async function onRequestPost({request,env}){
 if(!env.GKE_DB||!env.PAYSTACK_SECRET_KEY)return json({error:"SchoolPay webhook is not configured."},503);
 const body=new Uint8Array(await request.arrayBuffer()),signature=request.headers.get("paystack-signature")||request.headers.get("x-paystack-signature")||"";
 if(!signature||!await validSignature(body,signature,String(env.PAYSTACK_SECRET_KEY).trim()))return json({error:"Invalid Paystack signature."},401);
 let event;try{event=JSON.parse(new TextDecoder().decode(body));}catch{return json({error:"Invalid webhook payload."},400);}
 if(!event||typeof event.event!=="string"||!event.data||typeof event.data!=="object")return json({error:"Invalid Paystack event structure."},400);
 const data=event.data;
 if(["charge.success","charge.failed"].includes(event.event)){
  const eventKey=await digest(event.event+"|"+String(data.id||"")+"|"+String(data.reference||""));
  return handleChargeEvent(env,event.event,data,eventKey);
 }
 if(!["direct_debit.authorization.created","direct_debit.authorization.active"].includes(event.event))return json({received:true,ignored:true});
 if(!env.GKE_SCHOOLPAY_ENCRYPTION_KEY)return json({error:"SchoolPay mandate encryption is not configured."},503);
 const reference=String(data.reference||"").trim(),email=String(data.customer?.email||"").trim().toLowerCase();
 const code=String(data.authorization_code||data.authorization?.authorization_code||"");
 if(!reference||!email||!code)return json({received:true,ignored:true,requiresReferenceVerification:true});
 const mandate=await env.GKE_DB.prepare("SELECT id,school_id,customer_email FROM gke_school_debit_mandates WHERE provider_mandate_reference=? AND provider='paystack'").bind(reference).first();
 if(!mandate)return json({received:true,ignored:true,reason:"No mandate matches the Paystack reference."});
 if(email!==String(mandate.customer_email||"").trim().toLowerCase())return json({error:"Paystack mandate customer does not match the saved school owner."},409);
 const eventKey=await digest(event.event+"|"+reference+"|"+code);
 const claim=await claimEvent(env,eventKey,reference,event.event,{event:event.event,reference,customerEmail:email,customerId:String(data.customer?.code||data.customer?.id||""),active:event.event==="direct_debit.authorization.active"});
 if(claim.duplicate)return json({received:true,duplicate:true});
 if(claim.busy)return json({error:"This Paystack mandate event is already being processed. Retry shortly."},503);
 try{
  const encrypted=await encrypt(code,String(env.GKE_SCHOOLPAY_ENCRYPTION_KEY),mandate.school_id);
  const active=event.event==="direct_debit.authorization.active"&&data.active!==false;
  const statements=[
   env.GKE_DB.prepare("UPDATE gke_school_debit_mandates SET authorization_code_encrypted=?,provider_customer_id=?,bank_name=?,account_last_four=?,mandate_status=?,authorised_at=CASE WHEN ?=1 THEN COALESCE(authorised_at,strftime('%Y-%m-%dT%H:%M:%fZ','now')) ELSE authorised_at END,last_verified_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND provider_mandate_reference=?").bind(encrypted,String(data.customer?.code||data.customer?.id||"")||null,String(data.bank||"").slice(0,100)||null,String(data.last4||"").slice(-4)||null,active?"active":"pending",active?1:0,mandate.id,reference),
   env.GKE_DB.prepare("INSERT INTO gke_school_audit_events(id,school_id,actor_account_id,event_type,entity_type,entity_id,metadata_json) VALUES(?,?,NULL,?,?,?,?)").bind(crypto.randomUUID(),mandate.school_id,active?"schoolpay_mandate_activated":"schoolpay_mandate_approved","gke_school_debit_mandate",mandate.id,JSON.stringify({provider:"paystack",reference,active}))
  ];
  if(active)statements.push(env.GKE_DB.prepare("UPDATE gke_school_service_charge_plans SET plan_status='awaiting_provider',mandate_id=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE school_id=? AND plan_status='awaiting_mandate'").bind(mandate.id,mandate.school_id));
  const result=await env.GKE_DB.batch(statements);
  if(Number(result[0]?.meta?.changes||0)!==1)throw new Error("Mandate record was not updated.");
  await finishEvent(env,eventKey);
  return json({received:true,mandateStatus:active?"active":"pending"});
 }catch(error){await failEvent(env,eventKey,error);return json({error:"Mandate event could not be saved securely. Paystack may retry."},500);}
}
