import { isSameOriginRequest } from "./_security.js";
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
const enc=new TextEncoder();
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
async function encrypt(value,secret,schoolId){
 const raw=Uint8Array.from(atob(secret.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-secret.length%4)%4)),x=>x.charCodeAt(0));
 if(raw.length!==32)throw new Error("Invalid SchoolPay encryption key.");
 const key=await crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["encrypt"]),iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode(schoolId)},key,enc.encode(value));
 return b64(new Uint8Array([...iv,...new Uint8Array(cipher)]));
}
export async function onRequestGet({request,env}){
 const u=new URL(request.url),reference=String(u.searchParams.get("reference")||u.searchParams.get("trxref")||"").trim();
 const home=new URL("/schoolpay.html",request.url);
 if(!reference)return Response.redirect(new URL("/schoolpay.html?mandate_status=missing_reference",request.url),302);
 if(!env.GKE_DB||!env.PAYSTACK_SECRET_KEY||!env.GKE_SCHOOLPAY_ENCRYPTION_KEY)return Response.redirect(new URL("/schoolpay.html?mandate_status=verification_unavailable",request.url),302);
 const mandate=await env.GKE_DB.prepare("SELECT id,school_id,customer_email FROM gke_school_debit_mandates WHERE provider_mandate_reference=? AND provider='paystack'").bind(reference).first();
 if(!mandate)return Response.redirect(new URL("/schoolpay.html?mandate_status=reference_not_found",request.url),302);
 let result;
 try{
  const response=await fetch("https://api.paystack.co/customer/authorization/verify/"+encodeURIComponent(reference),{headers:{Authorization:"Bearer "+String(env.PAYSTACK_SECRET_KEY).trim()}});
  result=await response.json();
  if(!response.ok||!result.status)throw new Error("Paystack mandate verification failed.");
 }catch{return Response.redirect(new URL("/schoolpay.html?mandate_status=verification_pending",request.url),302);}
 const data=result.data||{},email=String(data.customer?.email||"").toLowerCase();
 if(email&&email!==String(mandate.customer_email).toLowerCase())return Response.redirect(new URL("/schoolpay.html?mandate_status=identity_mismatch",request.url),302);
 const active=data.active===true&&data.channel==="direct_debit"&&typeof data.authorization_code==="string"&&data.authorization_code.length>5;
 let encrypted=null;
 if(data.authorization_code&&data.channel==="direct_debit"){try{encrypted=await encrypt(data.authorization_code,String(env.GKE_SCHOOLPAY_ENCRYPTION_KEY),mandate.school_id);}catch{return Response.redirect(new URL("/schoolpay.html?mandate_status=secure_storage_error",request.url),302);}}
 await env.GKE_DB.prepare("UPDATE gke_school_debit_mandates SET authorization_code_encrypted=COALESCE(?,authorization_code_encrypted),provider_customer_id=?,bank_name=?,account_last_four=?,mandate_status=?,authorised_at=CASE WHEN ?=1 THEN COALESCE(authorised_at,strftime('%Y-%m-%dT%H:%M:%fZ','now')) ELSE authorised_at END,last_verified_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(encrypted,data.customer?.id?String(data.customer.id):null,String(data.bank||"").slice(0,100)||null,String(data.last4||"").slice(-4)||null,active?"active":"pending",active?1:0,mandate.id).run();
 if(active)await env.GKE_DB.prepare("UPDATE gke_school_service_charge_plans SET plan_status='awaiting_provider',mandate_id=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE school_id=? AND plan_status='awaiting_mandate'").bind(mandate.id,mandate.school_id).run();
 return Response.redirect(new URL("/schoolpay.html?mandate_status="+(active?"active":"pending"),request.url),302);
}
