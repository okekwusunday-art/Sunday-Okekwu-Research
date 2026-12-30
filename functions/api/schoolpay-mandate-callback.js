const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
const enc=new TextEncoder();
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\\+/g,"-").replace(/\\//g,"_").replace(/=+$/,"");
async function encrypt(value,secret,schoolId){
 const raw=Uint8Array.from(atob(secret.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-secret.length%4)%4)),x=>x.charCodeAt(0));
 if(raw.length!==32)throw new Error("Invalid SchoolPay encryption key.");
 const key=await crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["encrypt"]),iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode(schoolId)},key,enc.encode(value));
 return b64(new Uint8Array([...iv,...new Uint8Array(cipher)]));
}
const redirect=(request,status)=>Response.redirect(new URL("/schoolpay.html?mandate_status="+encodeURIComponent(status),request.url),302);
export async function onRequestGet({request,env}){
 const u=new URL(request.url),reference=String(u.searchParams.get("reference")||u.searchParams.get("trxref")||"").trim();
 if(!reference)return redirect(request,"missing_reference");
 if(!env.GKE_DB||!env.PAYSTACK_SECRET_KEY||!env.GKE_SCHOOLPAY_ENCRYPTION_KEY)return redirect(request,"verification_unavailable");
 const mandate=await env.GKE_DB.prepare("SELECT id,school_id,customer_email FROM gke_school_debit_mandates WHERE provider_mandate_reference=? AND provider='paystack'").bind(reference).first();
 if(!mandate)return redirect(request,"reference_not_found");
 let result;
 try{
  const response=await fetch("https://api.paystack.co/customer/authorization/verify/"+encodeURIComponent(reference),{headers:{Authorization:"Bearer "+String(env.PAYSTACK_SECRET_KEY).trim()}});
  result=await response.json();
  if(!response.ok||!result.status)throw new Error("Paystack mandate verification failed.");
 }catch{return redirect(request,"verification_pending");}
 const data=result.data||{},verifiedReference=String(data.reference||"").trim(),email=String(data.customer?.email||"").trim().toLowerCase();
 if(verifiedReference!==reference)return redirect(request,"reference_mismatch");
 if(!email||email!==String(mandate.customer_email||"").trim().toLowerCase())return redirect(request,"identity_mismatch");
 const channel=String(data.channel||data.authorization?.channel||"");
 const authorizationCode=String(data.authorization_code||data.authorization?.authorization_code||"");
 const active=data.active===true&&channel==="direct_debit"&&authorizationCode.length>5;
 let encrypted=null;
 if(authorizationCode&&channel==="direct_debit"){
  try{encrypted=await encrypt(authorizationCode,String(env.GKE_SCHOOLPAY_ENCRYPTION_KEY),mandate.school_id);}catch{return redirect(request,"secure_storage_error");}
 }
 const nextStatus=active?"active":String(data.status||"").toLowerCase()==="failed"?"failed":"pending";
 const statements=[
  env.GKE_DB.prepare("UPDATE gke_school_debit_mandates SET authorization_code_encrypted=COALESCE(?,authorization_code_encrypted),provider_customer_id=?,bank_name=?,account_last_four=?,mandate_status=?,authorised_at=CASE WHEN ?=1 THEN COALESCE(authorised_at,strftime('%Y-%m-%dT%H:%M:%fZ','now')) ELSE authorised_at END,last_verified_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND provider_mandate_reference=?").bind(encrypted,String(data.customer?.code||data.customer?.id||"")||null,String(data.bank||"").slice(0,100)||null,String(data.last4||"").slice(-4)||null,nextStatus,active?1:0,mandate.id,reference),
  env.GKE_DB.prepare("INSERT INTO gke_school_audit_events(id,school_id,actor_account_id,event_type,entity_type,entity_id,metadata_json) VALUES(?,?,NULL,?,?,?,?)").bind(crypto.randomUUID(),mandate.school_id,active?"schoolpay_mandate_activated":"schoolpay_mandate_verification_returned","gke_school_debit_mandate",mandate.id,JSON.stringify({provider:"paystack",reference,status:nextStatus}))
 ];
 if(active)statements.push(env.GKE_DB.prepare("UPDATE gke_school_service_charge_plans SET plan_status='awaiting_provider',mandate_id=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE school_id=? AND plan_status='awaiting_mandate'").bind(mandate.id,mandate.school_id));
 try{
  const saved=await env.GKE_DB.batch(statements);
  if(Number(saved[0]?.meta?.changes||0)!==1)throw new Error("Mandate update did not match a saved reference.");
 }catch{return redirect(request,"save_failed");}
 return redirect(request,nextStatus);
}
