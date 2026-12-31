import { isSameOriginRequest } from "./_security.js";
const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:H});
const id=()=>crypto.randomUUID();
const clean=(v,n=200)=>String(v??"").trim().slice(0,n);
const enc=new TextEncoder();
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const digest=async s=>b64(await crypto.subtle.digest("SHA-256",enc.encode(s)));
const cookie=r=>(r.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("gke_session="))?.slice(12)||"";
async function currentAccount(ctx){
 const token=cookie(ctx.request);if(!token)return null;
 const hash=await digest(token);
 return ctx.env.GKE_DB.prepare("SELECT a.id,a.email,a.display_name FROM auth_sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now') AND a.account_status='active'").bind(hash).first();
}
async function encryptAuthorization(value,secret,schoolId){
 const raw=Uint8Array.from(atob(secret.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-secret.length%4)%4)),x=>x.charCodeAt(0));
 if(raw.length!==32)throw new Error("GKE_SCHOOLPAY_ENCRYPTION_KEY must decode to exactly 32 bytes.");
 const key=await crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["encrypt"]);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode(schoolId)},key,enc.encode(value));
 return b64(new Uint8Array([...iv,...new Uint8Array(cipher)]));
}
async function paystack(path,secret,options={}){
 const r=await fetch("https://api.paystack.co"+path,{...options,headers:{authorization:"Bearer "+secret,accept:"application/json","content-type":"application/json",...(options.headers||{})}});
 let d={};try{d=await r.json()}catch{}
 if(!r.ok||d.status!==true)throw new Error(d.message||"Paystack Direct Debit request failed ("+r.status+").");
 return d.data;
}
function dueDate(start,monthOffset,week){
 const [y,m]=start.split("-").map(Number);
 const first=new Date(Date.UTC(y,m-1+monthOffset,1));
 const last=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
 const day=1+(week-1)*7;
 if(day>last)return null;
 return new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth(),day)).toISOString().slice(0,10);
}
async function audit(env,schoolId,actor,event,entity,entityId,meta={}){
 await env.GKE_DB.prepare("INSERT INTO gke_school_audit_events(id,school_id,actor_account_id,event_type,entity_type,entity_id,metadata_json) VALUES(?,?,?,?,?,?,?)")
 .bind(id(),schoolId,actor,event,entity,entityId,JSON.stringify(meta)).run();
}
export async function onRequest(ctx){
 const {request,env}=ctx;
 if(!env.GKE_DB)return json({error:"SchoolPay database is unavailable."},503);
 const url=new URL(request.url),action=clean(url.searchParams.get("action"),40);
 const secret=String(env.PAYSTACK_SECRET_KEY||"").trim();
 if(request.method==="GET"&&action==="banks"){
  if(!secret)return json({error:"Paystack is not configured for Direct Debit yet."},503);
  try{
   const data=await paystack("/bank?available_for_direct_debit=true",secret,{method:"GET"});
   return json({banks:(data||[]).filter(x=>x.active!==false).map(x=>({name:x.name,code:String(x.code)}))});
  }catch(e){return json({error:String(e.message||"Could not retrieve supported banks.")},502);}
 }
 const account=await currentAccount(ctx);
 if(!account)return json({error:"Sign in to your GKE account before using SchoolPay."},401);
 if(request.method==="POST"&&action==="verify"){
  if(!isSameOriginRequest(request))return json({error:"Request origin rejected."},403);
  let verifyBody;try{verifyBody=await request.json()}catch{return json({error:"Send valid JSON."},400)}
  const schoolId=clean(verifyBody.schoolId,80),reference=clean(verifyBody.reference,120);
  const role=await env.GKE_DB.prepare("SELECT school_role FROM gke_school_users WHERE school_id=? AND account_id=? AND membership_status='active'").bind(schoolId,account.id).first();
  if(!role||role.school_role!=="owner")return json({error:"Only the registered school owner can verify this mandate."},403);
  const mandate=await env.GKE_DB.prepare("SELECT id,school_id,provider_mandate_reference FROM gke_school_debit_mandates WHERE school_id=? AND provider_mandate_reference=?").bind(schoolId,reference).first();
  if(!mandate)return json({error:"The Paystack mandate reference does not match this school's records."},404);
  try{
   const data=await paystack("/customer/authorization/verify/"+encodeURIComponent(reference),secret,{method:"GET"});
   if(data.channel!=="direct_debit")return json({error:"Paystack returned an authorization that is not a Direct Debit mandate."},409);
   if(data.active===true&&data.authorization_code){
    const encrypted=await encryptAuthorization(data.authorization_code,String(env.GKE_SCHOOLPAY_ENCRYPTION_KEY||""),schoolId);
    await env.GKE_DB.batch([
     env.GKE_DB.prepare("UPDATE gke_school_debit_mandates SET authorization_code_encrypted=?,provider_customer_id=?,mandate_status='active',authorised_at=COALESCE(authorised_at,strftime('%Y-%m-%dT%H:%M:%fZ','now')),last_verified_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(encrypted,clean(data.customer?.code,100)||null,mandate.id),
     env.GKE_DB.prepare("UPDATE gke_school_service_charge_plans SET plan_status='awaiting_provider',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE mandate_id=? AND plan_status='awaiting_mandate'").bind(mandate.id)
    ]);
    return json({ok:true,mandateStatus:"active",message:"Paystack confirms that the bank mandate is active. The instalment dates are recorded. Collection automation must be enabled and tested before any debit is initiated."});
   }
   if(data.status==="failed"){await env.GKE_DB.prepare("UPDATE gke_school_debit_mandates SET mandate_status='failed',last_verified_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(mandate.id);return json({ok:false,mandateStatus:"failed",message:"Paystack reports that mandate setup failed. No debit is authorised."},409);}
   await env.GKE_DB.prepare("UPDATE gke_school_debit_mandates SET last_verified_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(mandate.id);
   return json({ok:true,mandateStatus:"pending",message:"Paystack has not activated this mandate yet. GKE will not debit the account."});
  }catch(error){return json({error:String(error.message||"Paystack mandate verification failed.")},502);}
 }
 if(request.method==="GET"&&action==="status"){
  const schoolId=clean(url.searchParams.get("schoolId"),80);
  const role=await env.GKE_DB.prepare("SELECT school_role FROM gke_school_users WHERE school_id=? AND account_id=? AND membership_status='active'").bind(schoolId,account.id).first();
  if(!role||role.school_role!=="owner")return json({error:"Only the registered school owner can view this mandate."},403);
  const rows=await env.GKE_DB.prepare("SELECT p.id,p.term_id,p.plan_total_minor,p.plan_status,m.mandate_status,m.bank_name,m.account_last_four,m.customer_email,m.provider_mandate_reference FROM gke_school_service_charge_plans p LEFT JOIN gke_school_debit_mandates m ON m.id=p.mandate_id WHERE p.school_id=? ORDER BY p.created_at DESC LIMIT 10").bind(schoolId).all();
  return json({plans:rows.results||[]});
 }
 if(request.method!=="POST")return json({error:"Method not allowed."},405);
 if(!isSameOriginRequest(request))return json({error:"Request origin rejected."},403);
 if(action!=="initialize")return json({error:"Unknown Direct Debit action."},404);
 if(!secret)return json({error:"Paystack secret key is not configured in Cloudflare."},503);
 let b;try{b=await request.json()}catch{return json({error:"Send valid JSON."},400);}
 const schoolId=clean(b.schoolId,80),termId=clean(b.termId,80);
 const role=await env.GKE_DB.prepare("SELECT school_role FROM gke_school_users WHERE school_id=? AND account_id=? AND membership_status='active'").bind(schoolId,account.id).first();
 if(!role||role.school_role!=="owner")return json({error:"Only the registered school owner can create the school's Direct Debit mandate."},403);
 const school=await env.GKE_DB.prepare("SELECT id,display_name,verification_status,operating_status,affiliate_account_id FROM gke_schools WHERE id=? AND owner_account_id=?").bind(schoolId,account.id).first();
 if(!school)return json({error:"School account not found."},404);
 if(!await env.GKE_DB.prepare("SELECT id FROM gke_school_terms WHERE id=? AND school_id=?").bind(termId,schoolId).first())return json({error:"Select an academic term belonging to this school."},400);
 const email=clean(b.email,254).toLowerCase(),bankCode=clean(b.bankCode,12),accountNumber=String(b.accountNumber??"").trim();
 const street=clean(b.street,180),city=clean(b.city,100),state=clean(b.state,100),startDate=clean(b.startDate,10);
 const weeks=[Number(b.firstMonthWeek),Number(b.secondMonthWeek),Number(b.thirdMonthWeek)];
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!/^[0-9]{10}$/.test(accountNumber)||!bankCode||street.length<3||city.length<2||state.length<2||!/^\d{4}-\d{2}-01$/.test(startDate)||!weeks.every(x=>Number.isInteger(x)&&x>=1&&x<=5)||b.consent!==true){
  return json({error:"Complete the authorised account holder's contact, bank, account, address, start date, three collection weeks and explicit mandate consent."},400);
 }
 if(new Date(startDate+"T00:00:00Z")<new Date(new Date().toISOString().slice(0,10)+"T00:00:00Z"))return json({error:"Choose the first day of a future or current collection month."},400);
 const bankData=await paystack("/bank?available_for_direct_debit=true",secret,{method:"GET"});
 const bank=(bankData||[]).find(x=>String(x.code)===bankCode&&x.active!==false);
 if(!bank)return json({error:"This bank is not currently listed as available for Paystack Direct Debit. Choose a supported bank."},400);
 const existing=await env.GKE_DB.prepare("SELECT id FROM gke_school_service_charge_plans WHERE school_id=? AND term_id=? AND currency='NGN'").bind(schoolId,termId).first();
 if(existing)return json({error:"A GKE payment plan already exists for this school and term. Do not create a duplicate mandate; contact GKE support to review it."},409);
 const obligation=await env.GKE_DB.prepare("SELECT COALESCE(SUM(obligation_minor),0) AS total FROM gke_school_service_charge_obligations WHERE school_id=? AND term_id=? AND currency='NGN'").bind(schoolId,termId).first();
 const receipts=await env.GKE_DB.prepare("SELECT COALESCE(SUM(amount_minor),0) AS total FROM gke_school_service_charge_receipts WHERE school_id=? AND term_id=? AND currency='NGN' AND receipt_status='verified'").bind(schoolId,termId).first();
 const approved=Number(obligation?.total||0),verified=Number(receipts?.total||0),total=Math.max(0,approved-verified);
 if(!Number.isSafeInteger(total)||total<1)return json({error:"There is no outstanding verified GKE service-charge obligation for this term. Complete fee assessments and refresh the obligation first."},400);
 const ref="GKE-DD-"+crypto.randomUUID().replace(/-/g,"").toUpperCase(),mandateId=id(),planId=id();
 const callback=new URL("/schoolpay.html",url.origin);callback.searchParams.set("direct_debit_return","1");callback.searchParams.set("school",schoolId);
 try{
  const data=await paystack("/customer/authorization/initialize",secret,{method:"POST",body:JSON.stringify({
   email,channel:"direct_debit",callback_url:callback.toString(),use_hosted_url:true,
   account:{number:accountNumber,bank_code:bankCode},address:{street,city,state}
  })});
  if(!data.redirect_url||!data.reference)throw new Error("Paystack did not return a mandate authorisation link.");
  const due=[dueDate(startDate,0,weeks[0]),dueDate(startDate,1,weeks[1]),dueDate(startDate,2,weeks[2])];
  if(due.some(x=>!x))return json({error:"Week 5 is not available in one of the selected months. Choose a collection week that exists in each month."},400);
  const amounts=[Math.round(total*.5),Math.round(total*.3),0];amounts[2]=total-amounts[0]-amounts[1];
  const planStatus="awaiting_mandate";
  const batch=[
   env.GKE_DB.prepare("INSERT INTO gke_school_debit_mandates(id,school_id,provider,provider_mandate_reference,customer_email,bank_name,account_last_four,mandate_status,currency) VALUES(?,?,'paystack',?,?,?,?, 'pending','NGN')")
    .bind(mandateId,schoolId,data.reference,email,bank.name,accountNumber.slice(-4)),
   env.GKE_DB.prepare("INSERT INTO gke_school_service_charge_plans(id,school_id,term_id,currency,approved_obligation_minor,previously_verified_minor,plan_total_minor,affiliate_account_id,affiliate_rate_basis_points,mandate_id,plan_status,approved_by) VALUES(?,?,?,'NGN',?,?,?,?,?,?,?,?)")
    .bind(planId,schoolId,termId,approved,verified,total,school.affiliate_account_id||null,school.affiliate_account_id?500:0,mandateId,planStatus,account.id),
   env.GKE_DB.prepare("INSERT INTO gke_school_service_charge_instalments(id,plan_id,school_id,term_id,instalment_number,percentage_basis_points,amount_minor,due_on,provider_reference) VALUES(?,?,?,?,1,5000,?,?,?)")
    .bind(id(),planId,schoolId,termId,amounts[0],due[0],ref+"-1"),
   env.GKE_DB.prepare("INSERT INTO gke_school_service_charge_instalments(id,plan_id,school_id,term_id,instalment_number,percentage_basis_points,amount_minor,due_on,provider_reference) VALUES(?,?,?,?,2,3000,?,?,?)")
    .bind(id(),planId,schoolId,termId,amounts[1],due[1],ref+"-2"),
   env.GKE_DB.prepare("INSERT INTO gke_school_service_charge_instalments(id,plan_id,school_id,term_id,instalment_number,percentage_basis_points,amount_minor,due_on,provider_reference) VALUES(?,?,?,?,3,2000,?,?,?)")
    .bind(id(),planId,schoolId,termId,amounts[2],due[2],ref+"-3"),
   env.GKE_DB.prepare("INSERT INTO gke_school_service_charge_schedules(id,school_id,term_id,first_month_week,second_month_week,third_month_week,created_by) VALUES(?,?,?,?,?,?,?) ON CONFLICT(school_id,term_id) DO UPDATE SET first_month_week=excluded.first_month_week,second_month_week=excluded.second_month_week,third_month_week=excluded.third_month_week,created_by=excluded.created_by,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')")
    .bind(id(),schoolId,termId,weeks[0],weeks[1],weeks[2],account.id)
  ];
  await env.GKE_DB.batch(batch);
  await audit(env,schoolId,account.id,"gke_direct_debit_mandate_initialised","gke_school_debit_mandate",mandateId,{planId,termId,providerReference:data.reference,bankName:bank.name,accountLastFour:accountNumber.slice(-4),instalmentDueDates:due,consentRecorded:true});
  return json({ok:true,mandateId,planId,redirectUrl:data.redirect_url,mandateStatus:"pending",message:"Your payment plan has been recorded. Complete the secure Paystack authorisation. GKE will not debit the account until Paystack confirms that the mandate is active.",instalments:amounts.map((amount,i)=>({number:i+1,percentage:[50,30,20][i],amountMinor:amount,dueOn:due[i]}))},201);
 }catch(error){return json({error:String(error.message||"Unable to initialise the Paystack mandate.")},502);}
}
