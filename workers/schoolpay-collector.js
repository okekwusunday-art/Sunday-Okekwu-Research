const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const id=()=>crypto.randomUUID();
const b64decode=value=>Uint8Array.from(atob(value.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-value.length%4)%4)),x=>x.charCodeAt(0));
async function decrypt(value,secret,schoolId){
 if(!value)throw new Error("No encrypted bank mandate is stored.");
 const raw=b64decode(secret);if(raw.length!==32)throw new Error("Invalid GKE SchoolPay encryption key.");
 const packed=b64decode(value),iv=packed.slice(0,12),cipher=packed.slice(12);
 const key=await crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["decrypt"]);
 return new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv,additionalData:new TextEncoder().encode(schoolId)},key,cipher));
}
function lagosDate(){const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Lagos",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));return p.year+"-"+p.month+"-"+p.day;}
async function remaining(env,row){
 const [due,verified,paid,pending]=await Promise.all([
  env.GKE_DB.prepare("SELECT COALESCE(SUM(obligation_minor),0) amount FROM gke_school_service_charge_obligations WHERE school_id=? AND term_id=? AND currency='NGN'").bind(row.school_id,row.term_id).first(),
  env.GKE_DB.prepare("SELECT COALESCE(SUM(amount_minor),0) amount FROM gke_school_service_charge_receipts WHERE school_id=? AND term_id=? AND currency='NGN' AND receipt_status='verified'").bind(row.school_id,row.term_id).first(),
  env.GKE_DB.prepare("SELECT COALESCE(SUM(amount_minor),0) amount FROM gke_school_service_charge_instalments WHERE school_id=? AND term_id=? AND instalment_status='paid'").bind(row.school_id,row.term_id).first(),
  env.GKE_DB.prepare("SELECT COUNT(*) count FROM gke_school_service_charge_receipts WHERE school_id=? AND term_id=? AND currency='NGN' AND receipt_status='pending'").bind(row.school_id,row.term_id).first()
 ]);
 return {due:Number(due?.amount||0),verified:Number(verified?.amount||0),paid:Number(paid?.amount||0),pending:Number(pending?.count||0)};
}
async function pause(env,row,message){
 await env.GKE_DB.batch([
  env.GKE_DB.prepare("UPDATE gke_school_service_charge_plans SET plan_status='paused',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND plan_status IN ('awaiting_provider','scheduled')").bind(row.plan_id),
  env.GKE_DB.prepare("UPDATE gke_school_debit_attempts SET response_message=? WHERE instalment_id=? AND attempt_status='prepared'").bind(message.slice(0,240),row.id),
  env.GKE_DB.prepare("INSERT INTO gke_school_audit_events(id,school_id,actor_account_id,event_type,entity_type,entity_id,metadata_json) VALUES(?,?,NULL,'schoolpay_automatic_collection_paused','gke_school_service_charge_instalment',?,?)").bind(id(),row.school_id,row.id,JSON.stringify({planId:row.plan_id,reason:message.slice(0,240)}))
 ]);
}
async function reconcileSuccess(env,row,attemptId,data,affiliateSubaccount=null){
 const transactionId=String(data.id||"");
 if(data.status!=="success"||!Number.isSafeInteger(Number(data.amount))||Number(data.amount)!==Number(row.amount_minor)||String(data.currency||"").toUpperCase()!=="NGN"||String(data.reference||"")!==String(row.provider_reference)||!transactionId){
  await env.GKE_DB.batch([
   env.GKE_DB.prepare("UPDATE gke_school_debit_attempts SET response_message='Paystack reported a successful charge but its amount, currency, reference or transaction ID did not match. Manual reconciliation required; do not retry.' WHERE id=? AND attempt_status IN ('prepared','submitted')").bind(attemptId),
   env.GKE_DB.prepare("UPDATE gke_school_service_charge_plans SET plan_status='paused',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(row.plan_id),
   env.GKE_DB.prepare("INSERT INTO gke_school_audit_events(id,school_id,actor_account_id,event_type,entity_type,entity_id,metadata_json) VALUES(?,?,NULL,'schoolpay_provider_mismatch','gke_school_debit_attempt',?,?)").bind(id(),row.school_id,attemptId,JSON.stringify({reference:String(data.reference||""),amountMinor:Number(data.amount)||null,currency:String(data.currency||""),transactionId}))
  ]);
  return false;
 }
 const result=await env.GKE_DB.batch([
  env.GKE_DB.prepare("UPDATE gke_school_debit_attempts SET attempt_status='successful',provider_transaction_id=?,response_message='Paystack confirmed the exact scheduled debit.',completed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND attempt_status IN ('prepared','submitted')").bind(transactionId,attemptId),
  env.GKE_DB.prepare("UPDATE gke_school_service_charge_instalments SET instalment_status='paid',provider_transaction_id=?,paid_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND instalment_status='processing'").bind(transactionId,row.id),
  env.GKE_DB.prepare("INSERT INTO gke_school_audit_events(id,school_id,actor_account_id,event_type,entity_type,entity_id,metadata_json) VALUES(?,?,NULL,'schoolpay_debit_confirmed','gke_school_service_charge_instalment',?,?)").bind(id(),row.school_id,row.id,JSON.stringify({reference:row.provider_reference,amountMinor:row.amount_minor,currency:"NGN",transactionId}))
 ]);
 if(Number(result[0]?.meta?.changes||0)!==1||Number(result[1]?.meta?.changes||0)!==1)throw new Error("Payment state changed before collector reconciliation completed.");
 const outstanding=await env.GKE_DB.prepare("SELECT COUNT(*) count FROM gke_school_service_charge_instalments WHERE plan_id=? AND instalment_status NOT IN ('paid','cancelled')").bind(row.plan_id).first();
 if(Number(outstanding?.count||0)===0)await env.GKE_DB.prepare("UPDATE gke_school_service_charge_plans SET plan_status='completed',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(row.plan_id).run();
 if(row.affiliate_account_id&&affiliateSubaccount){
  const share=Number((BigInt(row.amount_minor)*500n+5000n)/10000n);
  const splitReported=Boolean(data.split_code||data.split?.id||data.split?.split_code||data.fees_split?.subaccount);
  await env.GKE_DB.prepare("INSERT OR IGNORE INTO gke_schoolpay_affiliate_split_records(id,school_id,plan_id,instalment_id,affiliate_account_id,paystack_subaccount_code,service_charge_collected_minor,affiliate_share_basis_points,affiliate_share_minor,currency,paystack_transaction_id,split_status) VALUES(?,?,?,?,?,?,?,500,?,'NGN',?,?)").bind(id(),row.school_id,row.plan_id,row.id,row.affiliate_account_id,affiliateSubaccount,row.amount_minor,share,transactionId,splitReported?"provider_confirmed":"reconciliation_required").run();
 }
 return true;
}
async function runCollection(env){
 if(!env.GKE_DB||String(env.GKE_SCHOOLPAY_DIRECT_DEBIT_ENABLED||"").toLowerCase()!=="true"||String(env.GKE_SCHOOLPAY_AUTODEBIT_ENABLED||"").toLowerCase()!=="true"||!env.PAYSTACK_SECRET_KEY||!env.GKE_SCHOOLPAY_ENCRYPTION_KEY)return {skipped:true,reason:"Paystack Direct Debit and automated collection must be approved and configured before any debit."};
 const today=lagosDate(),q=await env.GKE_DB.prepare("SELECT i.id,i.amount_minor,i.due_on,i.provider_reference,i.plan_id,i.school_id,i.term_id,p.affiliate_account_id,p.affiliate_rate_basis_points,p.plan_status,m.authorization_code_encrypted,m.customer_email,m.mandate_status FROM gke_school_service_charge_instalments i JOIN gke_school_service_charge_plans p ON p.id=i.plan_id JOIN gke_school_debit_mandates m ON m.id=p.mandate_id JOIN gke_schools s ON s.id=i.school_id WHERE i.instalment_status IN ('scheduled','due') AND i.due_on<=? AND p.plan_status IN ('awaiting_provider','scheduled') AND m.mandate_status='active' AND s.verification_status='verified' AND s.operating_status='active' AND NOT EXISTS(SELECT 1 FROM gke_school_service_charge_instalments pending_i WHERE pending_i.plan_id=p.id AND pending_i.instalment_status='processing') ORDER BY i.due_on,i.instalment_number LIMIT 50").bind(today).all();
 const results=[];
 for(const row of q.results||[]){
  const bal=await remaining(env,row);
  if(bal.pending){await pause(env,row,"Pending manual remittance exists. Automatic collection paused to prevent duplicate collection.");results.push({instalmentId:row.id,status:"paused_pending_manual_receipt"});continue;}
  if(!Number.isSafeInteger(Number(row.amount_minor))||Number(row.amount_minor)<1||Number(row.amount_minor)>Math.max(0,bal.due-bal.verified-bal.paid)){await pause(env,row,"Scheduled instalment exceeds the current verified outstanding GKE 2% obligation.");results.push({instalmentId:row.id,status:"paused_amount_guard"});continue;}
  let affiliateSubaccount=null;
  if(row.affiliate_account_id){
   if(String(env.GKE_SCHOOLPAY_SPLIT_APPROVED||"").toLowerCase()!=="true"){await pause(env,row,"Paystack has not approved Direct Debit transaction splitting for GKE. No debit was attempted.");results.push({instalmentId:row.id,status:"paused_split_not_approved"});continue;}
   if(Number(row.affiliate_rate_basis_points)!==500){await pause(env,row,"Affiliate rate does not match the approved 5% policy.");results.push({instalmentId:row.id,status:"paused_affiliate_policy"});continue;}
   const sub=await env.GKE_DB.prepare("SELECT paystack_subaccount_code FROM gke_schoolpay_affiliate_subaccounts WHERE affiliate_account_id=? AND verification_status='active'").bind(row.affiliate_account_id).first();
   if(!sub?.paystack_subaccount_code){await pause(env,row,"A registered affiliate has no verified active Paystack subaccount. No debit was attempted.");results.push({instalmentId:row.id,status:"paused_affiliate_subaccount"});continue;}
   affiliateSubaccount=sub.paystack_subaccount_code;
  }
  const old=await env.GKE_DB.prepare("SELECT id,attempt_status FROM gke_school_debit_attempts WHERE instalment_id=? LIMIT 1").bind(row.id).first();
  if(old){results.push({instalmentId:row.id,status:"already_attempted_"+old.attempt_status});continue;}
  let auth;try{auth=await decrypt(row.authorization_code_encrypted,String(env.GKE_SCHOOLPAY_ENCRYPTION_KEY),row.school_id);}catch{await pause(env,row,"Mandate authorisation could not be securely decrypted. No debit was sent.");results.push({instalmentId:row.id,status:"mandate_storage_error"});continue;}
  const attemptId=id();
  const claim=await env.GKE_DB.batch([
   env.GKE_DB.prepare("INSERT OR IGNORE INTO gke_school_debit_attempts(id,school_id,plan_id,instalment_id,idempotency_key,requested_amount_minor,currency,attempt_status,provider_reference) VALUES(?,?,?,?,?,?,'NGN','prepared',?)").bind(attemptId,row.school_id,row.plan_id,row.id,"schoolpay:"+row.id,row.amount_minor,row.provider_reference),
   env.GKE_DB.prepare("UPDATE gke_school_service_charge_instalments SET instalment_status='processing' WHERE id=? AND instalment_status IN ('scheduled','due') AND EXISTS(SELECT 1 FROM gke_school_service_charge_plans p WHERE p.id=? AND p.plan_status IN ('awaiting_provider','scheduled')) AND EXISTS(SELECT 1 FROM gke_school_debit_attempts a WHERE a.id=? AND a.attempt_status='prepared') AND NOT EXISTS(SELECT 1 FROM gke_school_service_charge_receipts r WHERE r.school_id=? AND r.term_id=? AND r.currency='NGN' AND r.receipt_status='pending')").bind(row.id,row.plan_id,attemptId,row.school_id,row.term_id)
  ]);
  if(Number(claim[0]?.meta?.changes||0)!==1||Number(claim[1]?.meta?.changes||0)!==1){await env.GKE_DB.batch([
    env.GKE_DB.prepare("UPDATE gke_school_debit_attempts SET attempt_status='failed',response_message='Atomic instalment claim did not pass all guards.' WHERE id=? AND attempt_status='prepared'").bind(attemptId),
    env.GKE_DB.prepare("UPDATE gke_school_service_charge_plans SET plan_status='paused',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND plan_status IN ('awaiting_provider','scheduled')").bind(row.plan_id),
    env.GKE_DB.prepare("INSERT INTO gke_school_audit_events(id,school_id,actor_account_id,event_type,entity_type,entity_id,metadata_json) VALUES(?,?,NULL,'schoolpay_debit_claim_blocked','gke_school_service_charge_instalment',?,?)").bind(id(),row.school_id,row.id,JSON.stringify({planId:row.plan_id}))
   ]);results.push({instalmentId:row.id,status:"claim_guard_blocked"});continue;}
  const payload={email:row.customer_email,authorization_code:auth,amount:String(row.amount_minor),currency:"NGN",reference:row.provider_reference};
  if(affiliateSubaccount)payload.split={name:"GKE SchoolPay "+row.id.slice(0,8),type:"percentage",currency:"NGN",bearer_type:"account",subaccounts:[{subaccount:affiliateSubaccount,share:5}]};
  try{
   const response=await fetch("https://api.paystack.co/transaction/charge_authorization",{method:"POST",headers:{Authorization:"Bearer "+String(env.PAYSTACK_SECRET_KEY).trim(),"Content-Type":"application/json"},body:JSON.stringify(payload)});
   const result=await response.json(),data=result.data||{};
   if(!response.ok||!result.status){await env.GKE_DB.batch([
    env.GKE_DB.prepare("UPDATE gke_school_debit_attempts SET attempt_status='failed',response_code=?,response_message=?,completed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND attempt_status='prepared'").bind(String(response.status),String(result.message||"Paystack rejected the debit").slice(0,240),attemptId),
    env.GKE_DB.prepare("UPDATE gke_school_service_charge_instalments SET instalment_status='failed' WHERE id=? AND instalment_status='processing'").bind(row.id),
    env.GKE_DB.prepare("UPDATE gke_school_service_charge_plans SET plan_status='paused',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(row.plan_id),
    env.GKE_DB.prepare("INSERT INTO gke_school_audit_events(id,school_id,actor_account_id,event_type,entity_type,entity_id,metadata_json) VALUES(?,?,NULL,'schoolpay_debit_rejected','gke_school_service_charge_instalment',?,?)").bind(id(),row.school_id,row.id,JSON.stringify({provider:"paystack",responseCode:String(response.status),message:String(result.message||"Rejected").slice(0,160)}))
   ]);results.push({instalmentId:row.id,status:"provider_rejected_and_plan_paused"});continue;}
   await env.GKE_DB.prepare("UPDATE gke_school_debit_attempts SET attempt_status='submitted',provider_transaction_id=?,response_message=? WHERE id=? AND attempt_status='prepared'").bind(String(data.id||""),String(data.status||result.message||"Submitted").slice(0,240),attemptId).run();
   if(data.status==="success"){
    const verify=await fetch("https://api.paystack.co/transaction/verify/"+encodeURIComponent(row.provider_reference),{headers:{Authorization:"Bearer "+String(env.PAYSTACK_SECRET_KEY).trim()}});
    const verified=await verify.json();
    if(!verify.ok||!verified.status){
     await pause(env,row,"Paystack accepted the debit request but verification is unavailable. Manual reconciliation required; no retry will be attempted.");
     await env.GKE_DB.prepare("INSERT INTO gke_school_audit_events(id,school_id,actor_account_id,event_type,entity_type,entity_id,metadata_json) VALUES(?,?,NULL,'schoolpay_debit_verification_uncertain','gke_school_service_charge_instalment',?,?)").bind(id(),row.school_id,row.id,JSON.stringify({reference:row.provider_reference,transactionId:String(data.id||"")})).run();
     results.push({instalmentId:row.id,status:"verification_uncertain_plan_paused"});continue;
    }
    const ok=await reconcileSuccess(env,row,attemptId,verified.data||{},affiliateSubaccount);
    results.push({instalmentId:row.id,status:ok?"paid":"verification_or_reconciliation_required"});
   }else results.push({instalmentId:row.id,status:"submitted_waiting_for_charge_success_webhook"});
  }catch(error){
   await env.GKE_DB.batch([
    env.GKE_DB.prepare("UPDATE gke_school_debit_attempts SET response_message=? WHERE id=? AND attempt_status IN ('prepared','submitted')").bind("Provider response uncertain; no automatic retry. "+String(error.message||"network error").slice(0,180),attemptId),
    env.GKE_DB.prepare("UPDATE gke_school_service_charge_plans SET plan_status='paused',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(row.plan_id),
    env.GKE_DB.prepare("INSERT INTO gke_school_audit_events(id,school_id,actor_account_id,event_type,entity_type,entity_id,metadata_json) VALUES(?,?,NULL,'schoolpay_debit_uncertain','gke_school_debit_attempt',?,?)").bind(id(),row.school_id,attemptId,JSON.stringify({reference:row.provider_reference,error:String(error.message||"network error").slice(0,160)}))
   ]);
   results.push({instalmentId:row.id,status:"provider_response_uncertain_plan_paused_manual_reconciliation"});
  }
 }
 return {processed:(q.results||[]).length,results};
}
export default {
 async scheduled(event,env,ctx){ctx.waitUntil(runCollection(env));},
 async fetch(request,env){if(request.method!=="GET")return json({error:"Method not allowed."},405);return json({service:"GKE SchoolPay collector",status:"ready",automaticDebitEnabled:String(env.GKE_SCHOOLPAY_AUTODEBIT_ENABLED||"").toLowerCase()==="true"});}
};
