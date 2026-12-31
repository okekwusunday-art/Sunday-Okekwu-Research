const encoder=new TextEncoder();
const id=()=>crypto.randomUUID();
function decode64(value){
 const raw=String(value||"").replace(/-/g,"+").replace(/_/g,"/");
 const bytes=atob(raw+"=".repeat((4-raw.length%4)%4));
 return Uint8Array.from(bytes,c=>c.charCodeAt(0));
}
async function decryptAuthorization(value,secret,schoolId){
 const raw=decode64(secret);
 if(raw.length!==32)throw new Error("GKE_SCHOOLPAY_ENCRYPTION_KEY must decode to exactly 32 bytes.");
 const packed=decode64(value);
 if(packed.length<29)throw new Error("Stored Paystack authorization is invalid.");
 const key=await crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["decrypt"]);
 const iv=packed.slice(0,12),cipher=packed.slice(12);
 const clear=await crypto.subtle.decrypt({name:"AES-GCM",iv,additionalData:encoder.encode(schoolId)},key,cipher);
 return new TextDecoder().decode(clear);
}
async function paystackCharge(secret,payload){
 const response=await fetch("https://api.paystack.co/transaction/charge_authorization",{
  method:"POST",
  headers:{authorization:"Bearer "+secret,"content-type":"application/json",accept:"application/json"},
  body:JSON.stringify(payload)
 });
 let result={};try{result=await response.json()}catch{}
 if(!response.ok||result.status!==true)throw new Error(result.message||"Paystack debit request failed ("+response.status+").");
 return result.data;
}
async function runDueInstalments(env){
 if(!env.GKE_DB)throw new Error("GKE_DB binding is unavailable.");
 const secret=String(env.PAYSTACK_SECRET_KEY||"").trim();
 const encryptionKey=String(env.GKE_SCHOOLPAY_ENCRYPTION_KEY||"").trim();
 if(!secret||!encryptionKey)throw new Error("Paystack or GKE encryption secret is not configured.");
 const due=await env.GKE_DB.prepare(
  "SELECT i.id AS instalment_id,i.school_id,i.plan_id,i.term_id,i.amount_minor,i.currency,i.due_on,i.provider_reference,p.mandate_id,m.authorization_code_encrypted,m.customer_email,m.mandate_status,s.owner_account_id FROM gke_school_service_charge_instalments i JOIN gke_school_service_charge_plans p ON p.id=i.plan_id JOIN gke_school_debit_mandates m ON m.id=p.mandate_id JOIN gke_schools s ON s.id=i.school_id WHERE p.plan_status IN ('awaiting_provider','scheduled') AND m.mandate_status='active' AND i.instalment_status='scheduled' AND i.due_on<=date('now') ORDER BY i.due_on,i.created_at LIMIT 50"
 ).all();
 const results=[];
 for(const item of due.results||[]){
  const prior=await env.GKE_DB.prepare("SELECT id,attempt_status FROM gke_school_debit_attempts WHERE instalment_id=? ORDER BY created_at DESC LIMIT 1").bind(item.instalment_id).first();
  if(prior){results.push({instalmentId:item.instalment_id,skipped:"attempt already exists",attemptStatus:prior.attempt_status});continue;}
  const attemptId=id(),key="gke-schoolpay-"+item.instalment_id+"-initial",reference=item.provider_reference;
  await env.GKE_DB.prepare("INSERT INTO gke_school_debit_attempts(id,school_id,plan_id,instalment_id,idempotency_key,requested_amount_minor,currency,attempt_status,provider_reference,response_message) VALUES(?,?,?,?,?,?,?,'prepared',?,'Debit request prepared by GKE scheduler') ON CONFLICT(idempotency_key) DO NOTHING")
   .bind(attemptId,item.school_id,item.plan_id,item.instalment_id,key,item.amount_minor,item.currency,reference).run();
  const reserved=await env.GKE_DB.prepare("SELECT id FROM gke_school_debit_attempts WHERE idempotency_key=?").bind(key).first();
  if(!reserved||reserved.id!==attemptId){results.push({instalmentId:item.instalment_id,skipped:"idempotency key already exists"});continue;}
  try{
   const authorization=await decryptAuthorization(item.authorization_code_encrypted,encryptionKey,item.school_id);
   const data=await paystackCharge(secret,{authorization_code:authorization,email:item.customer_email,amount:String(item.amount_minor),currency:item.currency,reference});
   const status=String(data.status||"").toLowerCase();
   if(status==="failed"||status==="abandoned"){
    await env.GKE_DB.batch([
     env.GKE_DB.prepare("UPDATE gke_school_debit_attempts SET attempt_status='failed',provider_reference=?,provider_transaction_id=?,response_code=?,response_message=?,completed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?")
      .bind(String(data.reference||reference),String(data.id||""),String(data.gateway_response||""),String(data.message||data.gateway_response||"Paystack declined the debit."),attemptId),
     env.GKE_DB.prepare("UPDATE gke_school_service_charge_instalments SET instalment_status='failed',provider_transaction_id=? WHERE id=? AND instalment_status='scheduled'")
      .bind(String(data.id||""),item.instalment_id)
    ]);
    results.push({instalmentId:item.instalment_id,status:"failed"});
   }else{
    await env.GKE_DB.batch([
     env.GKE_DB.prepare("UPDATE gke_school_debit_attempts SET attempt_status='submitted',provider_reference=?,provider_transaction_id=?,response_code=?,response_message=? WHERE id=?")
      .bind(String(data.reference||reference),String(data.id||""),String(data.gateway_response||""),String(data.status||"processing"),attemptId),
     env.GKE_DB.prepare("UPDATE gke_school_service_charge_instalments SET instalment_status='processing',provider_transaction_id=? WHERE id=? AND instalment_status='scheduled'")
      .bind(String(data.id||""),item.instalment_id),
     env.GKE_DB.prepare("UPDATE gke_school_service_charge_plans SET plan_status='scheduled',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND plan_status='awaiting_provider'")
      .bind(item.plan_id)
    ]);
    results.push({instalmentId:item.instalment_id,status:"submitted",providerStatus:status||"processing"});
   }
  }catch(error){
   await env.GKE_DB.batch([
    env.GKE_DB.prepare("UPDATE gke_school_debit_attempts SET attempt_status='failed',response_message=?,completed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?")
     .bind(String(error.message||"Paystack debit could not be submitted.").slice(0,500),attemptId),
    env.GKE_DB.prepare("UPDATE gke_school_service_charge_instalments SET instalment_status='failed' WHERE id=? AND instalment_status='scheduled'")
     .bind(item.instalment_id)
   ]);
   results.push({instalmentId:item.instalment_id,status:"failed",reason:String(error.message||"Debit submission failed.")});
  }
 }
 return {checked:(due.results||[]).length,results};
}
export default {
 async scheduled(controller,env,ctx){
  ctx.waitUntil(runDueInstalments(env).then(result=>console.log("GKE SchoolPay scheduler completed",JSON.stringify(result))).catch(error=>console.error("GKE SchoolPay scheduler failed",String(error.message||error))));
 },
 async fetch(){
  return new Response("GKE SchoolPay scheduler is active.",{status:200,headers:{"content-type":"text/plain; charset=utf-8","cache-control":"no-store"}});
 }
};
