const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const json=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:H});
import { getFounder, isSameOriginRequest } from "./_security.js";
import { splitMinorUnits } from "./_schoolpay-math.mjs";
const enc=new TextEncoder(),id=()=>crypto.randomUUID();
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const digest=async s=>b64(await crypto.subtle.digest("SHA-256",enc.encode(s)));
async function encryptAccountReference(value,secret,schoolId){
 const raw=Uint8Array.from(atob(secret.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-secret.length%4)%4)),x=>x.charCodeAt(0));
 if(raw.length!==32)throw new Error("GKE_SCHOOLPAY_ENCRYPTION_KEY must decode to exactly 32 bytes.");
 const key=await crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["encrypt"]);
 const iv=crypto.getRandomValues(new Uint8Array(12)),cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode(schoolId)},key,enc.encode(value));
 return b64(new Uint8Array([...iv,...new Uint8Array(cipher)]));
}
const clean=(v,n=200)=>String(v??"").trim().slice(0,n);
const cookie=r=>(r.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("gke_session="))?.slice(12)||"";
function randomCode(bytes=10){const alphabet="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";const a=new Uint8Array(bytes);crypto.getRandomValues(a);return Array.from(a,x=>alphabet[x%alphabet.length]).join("");}
async function account(ctx){const token=cookie(ctx.request);if(!token)return null;const hash=await digest(token);return await ctx.env.GKE_DB.prepare("SELECT a.id,a.email,a.display_name FROM auth_sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now') AND a.account_status='active'").bind(hash).first();}
async function membership(env,schoolId,accountId,roles){const row=await env.GKE_DB.prepare("SELECT school_role FROM gke_school_users WHERE school_id=? AND account_id=? AND membership_status='active'").bind(schoolId,accountId).first();return row&&(!roles||roles.includes(row.school_role))?row:null;}
async function audit(env,schoolId,actor,event,entity,idValue,meta={}){await env.GKE_DB.prepare("INSERT INTO gke_school_audit_events(id,school_id,actor_account_id,event_type,entity_type,entity_id,metadata_json) VALUES(?,?,?,?,?,?,?)").bind(id(),schoolId,actor,event,entity,idValue||null,JSON.stringify(meta)).run();}
function serviceChargeRefreshStatements(db,schoolId,studentId,termId,currency,actor){
 if(!termId)return [];
 return [
  db.prepare("INSERT INTO gke_school_service_charge_obligations(id,school_id,student_id,term_id,currency,assessed_base_minor,rate_basis_points,obligation_minor,last_updated_by) SELECT ?,?,?,?,?,COALESCE(SUM(amount_minor),0),200,CAST(COALESCE(SUM(amount_minor),0)/50 AS INTEGER)+CASE WHEN COALESCE(SUM(amount_minor),0)%50>=25 THEN 1 ELSE 0 END,? FROM gke_student_fee_assessments WHERE school_id=? AND student_id=? AND term_id=? AND currency=? AND assessment_status IN ('active','adjusted') ON CONFLICT(school_id,student_id,term_id,currency) DO UPDATE SET assessed_base_minor=excluded.assessed_base_minor,rate_basis_points=200,obligation_minor=excluded.obligation_minor,last_updated_by=excluded.last_updated_by,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(id(),schoolId,studentId,termId,currency,actor,schoolId,studentId,termId,currency),
  db.prepare("UPDATE gke_school_service_charge_plans SET plan_status='paused',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE school_id=? AND term_id=? AND currency=? AND plan_status IN ('awaiting_provider','scheduled')").bind(schoolId,termId,currency)
 ];
}
export async function onRequest(ctx){
 const {request,env}=ctx;if(!env.GKE_DB)return json({error:"SchoolPay database is unavailable."},503);
 const u=new URL(request.url);if(request.method!=="GET"&&!isSameOriginRequest(request))return json({error:"Request origin rejected."},403);
 const a=await account(ctx);if(!a)return json({error:"Sign in to your GKE account before using SchoolPay."},401);
 if(request.method==="GET"&&u.searchParams.get("action")==="gke-remittance-review"){
  const founder=await getFounder(ctx);
  if(!founder)return json({error:"The verified GKE founder account is required."},403);
  const pending=await env.GKE_DB.prepare("SELECT r.id,r.school_id,s.display_name AS school_name,s.school_code,r.term_id,t.academic_session,t.term_name,r.currency,r.amount_minor,r.payer_reference,r.payment_channel,r.evidence_note,r.created_at,a.display_name AS affiliate_name,a.email AS affiliate_email FROM gke_school_service_charge_receipts r JOIN gke_schools s ON s.id=r.school_id JOIN gke_school_terms t ON t.id=r.term_id LEFT JOIN accounts a ON a.id=s.affiliate_account_id WHERE r.receipt_status='pending' ORDER BY r.created_at ASC LIMIT 200").all();
  return json({pending:pending.results||[]});
 }
 if(request.method==="GET"){
  const schools=await env.GKE_DB.prepare("SELECT s.id,s.school_code,s.display_name,s.legal_name,s.country_code,s.state_region,s.address,s.contact_email,s.contact_phone,s.verification_status,s.operating_status,m.school_role FROM gke_school_users m JOIN gke_schools s ON s.id=m.school_id WHERE m.account_id=? AND m.membership_status='active' ORDER BY s.created_at DESC").bind(a.id).all();
  const selected=clean(u.searchParams.get("schoolId"),80);if(!selected)return json({schools:schools.results||[]});
  const selectedMembership=await membership(env,selected,a.id);if(!selectedMembership)return json({error:"School access denied."},403);
  const [terms,classes,students,fees,guardians,bankAccounts,disputes,ledgerSummary,offlinePayments]=await Promise.all([
   env.GKE_DB.prepare("SELECT id,academic_session,term_name,starts_on,ends_on,resumes_on,term_status FROM gke_school_terms WHERE school_id=? ORDER BY starts_on DESC").bind(selected).all(),
   env.GKE_DB.prepare("SELECT id,class_name,campus_name FROM gke_school_classes WHERE school_id=? ORDER BY class_name").bind(selected).all(),
   env.GKE_DB.prepare("SELECT st.id,st.class_id,st.first_name,st.last_name,st.other_names,st.admission_reference,st.student_status,cl.class_name,ac.code_hint FROM gke_students st LEFT JOIN gke_school_classes cl ON cl.id=st.class_id LEFT JOIN gke_student_access_codes ac ON ac.student_id=st.id AND ac.code_status='active' WHERE st.school_id=? ORDER BY st.last_name,st.first_name").bind(selected).all(),
   env.GKE_DB.prepare("SELECT id,fee_name,fee_category,amount_minor,currency,fee_type,term_id,class_id,is_active FROM gke_school_fee_items WHERE school_id=? ORDER BY created_at DESC").bind(selected).all(),
   ["owner","administrator","registrar"].includes(selectedMembership.school_role)?env.GKE_DB.prepare("SELECT id,student_id,guardian_name,guardian_email,guardian_phone,relationship,verification_status FROM gke_student_guardians WHERE school_id=? ORDER BY created_at DESC").bind(selected).all():Promise.resolve({results:[]}),
   ["owner","administrator"].includes(selectedMembership.school_role)?env.GKE_DB.prepare("SELECT id,provider_name,masked_account_number,account_name,bank_name,currency,verification_status,is_active,created_at FROM gke_school_bank_accounts WHERE school_id=? ORDER BY created_at DESC").bind(selected).all():Promise.resolve({results:[]}),
   ["owner","administrator","bursar"].includes(selectedMembership.school_role)?env.GKE_DB.prepare("SELECT d.id,d.category,d.description,d.dispute_status,d.created_at,st.first_name,st.last_name FROM gke_school_disputes d LEFT JOIN gke_students st ON st.id=d.student_id WHERE d.school_id=? ORDER BY d.created_at DESC LIMIT 100").bind(selected).all():Promise.resolve({results:[]}),
   ["owner","administrator","bursar"].includes(selectedMembership.school_role)?env.GKE_DB.prepare("SELECT student_id,term_id,currency,SUM(CASE WHEN source_type='assessment' THEN debit_minor ELSE 0 END) AS assessed_minor,SUM(CASE WHEN source_type IN ('payment','offline_payment') THEN credit_minor ELSE 0 END) AS paid_minor,SUM(CASE WHEN source_type IN ('refund','reversal') THEN debit_minor ELSE 0 END) AS refunded_minor,SUM(CASE WHEN source_type='credit' THEN credit_minor ELSE 0 END) AS credit_minor,SUM(CASE WHEN source_type='adjustment' THEN debit_minor ELSE 0 END) AS adjustment_debit_minor,SUM(CASE WHEN source_type='adjustment' THEN credit_minor ELSE 0 END) AS adjustment_credit_minor FROM gke_student_ledger_entries WHERE school_id=? GROUP BY student_id,term_id,currency").bind(selected).all():Promise.resolve({results:[]}),
   ["owner","administrator","bursar"].includes(selectedMembership.school_role)?env.GKE_DB.prepare("SELECT le.id,le.student_id,le.term_id,le.description,le.credit_minor,le.currency,le.source_reference,le.payment_date,le.payment_received_from,le.payment_method,le.recorded_by,ac.display_name AS recorded_by_name,le.created_at,st.first_name,st.last_name FROM gke_student_ledger_entries le JOIN gke_students st ON st.id=le.student_id LEFT JOIN accounts ac ON ac.id=le.recorded_by WHERE le.school_id=? AND le.source_type='offline_payment' ORDER BY le.payment_date DESC,le.created_at DESC LIMIT 500").bind(selected).all():Promise.resolve({results:[]})
  ]);
  const schoolUsers=["owner","administrator"].includes(selectedMembership.school_role)?await env.GKE_DB.prepare("SELECT m.account_id,m.school_role,m.membership_status,m.created_at,a.display_name,a.email FROM gke_school_users m LEFT JOIN accounts a ON a.id=m.account_id WHERE m.school_id=? ORDER BY CASE m.membership_status WHEN 'active' THEN 0 ELSE 1 END,m.created_at").bind(selected).all():{results:[]};
  const activityEvents=["owner","administrator"].includes(selectedMembership.school_role)?await env.GKE_DB.prepare("SELECT e.id,e.event_type,e.entity_type,e.entity_id,e.metadata_json,e.created_at,a.display_name AS actor_name,a.email AS actor_email FROM gke_school_audit_events e LEFT JOIN accounts a ON a.id=e.actor_account_id WHERE e.school_id=? ORDER BY e.created_at DESC LIMIT 200").bind(selected).all():{results:[]};
  const serviceChargeLedger=["owner","administrator"].includes(selectedMembership.school_role)?await env.GKE_DB.prepare("SELECT o.id,o.student_id,o.term_id,o.currency,o.assessed_base_minor,o.rate_basis_points,o.obligation_minor,o.updated_at,st.first_name,st.last_name,st.class_id,cl.class_name,t.academic_session,t.term_name FROM gke_school_service_charge_obligations o JOIN gke_students st ON st.id=o.student_id LEFT JOIN gke_school_classes cl ON cl.id=st.class_id JOIN gke_school_terms t ON t.id=o.term_id WHERE o.school_id=? ORDER BY t.academic_session DESC,t.term_name,cl.class_name,st.last_name,st.first_name").bind(selected).all():{results:[]};
  const serviceChargeSchedules=["owner","administrator"].includes(selectedMembership.school_role)?await env.GKE_DB.prepare("SELECT id,term_id,first_month_week,second_month_week,third_month_week,updated_at FROM gke_school_service_charge_schedules WHERE school_id=? ORDER BY updated_at DESC").bind(selected).all():{results:[]};
  const serviceChargePlans=["owner","administrator"].includes(selectedMembership.school_role)?await env.GKE_DB.prepare("SELECT p.id,p.term_id,p.currency,p.approved_obligation_minor,p.previously_verified_minor,p.plan_total_minor,p.affiliate_rate_basis_points,p.plan_status,p.approved_at,m.mandate_status FROM gke_school_service_charge_plans p LEFT JOIN gke_school_debit_mandates m ON m.id=p.mandate_id WHERE p.school_id=? ORDER BY p.created_at DESC").bind(selected).all():{results:[]};
  const serviceChargeInstalments=["owner","administrator"].includes(selectedMembership.school_role)?await env.GKE_DB.prepare("SELECT i.id,i.plan_id,i.term_id,i.instalment_number,i.percentage_basis_points,i.amount_minor,i.due_on,i.instalment_status,i.provider_reference,i.paid_at FROM gke_school_service_charge_instalments i WHERE i.school_id=? ORDER BY i.due_on,i.instalment_number").bind(selected).all():{results:[]};
  const debitMandate=["owner","administrator"].includes(selectedMembership.school_role)?await env.GKE_DB.prepare("SELECT id,provider,provider_mandate_reference,mandate_status,currency,bank_name,account_last_four,authorised_at,last_verified_at,created_at FROM gke_school_debit_mandates WHERE school_id=? ORDER BY updated_at DESC LIMIT 1").bind(selected).first():null;
  const serviceChargeReceipts=["owner","administrator"].includes(selectedMembership.school_role)?await env.GKE_DB.prepare("SELECT id,term_id,class_id,currency,amount_minor,payer_reference,payment_channel,evidence_note,receipt_status,created_at,reviewed_at,gke_bank_reference FROM gke_school_service_charge_receipts WHERE school_id=? ORDER BY created_at DESC LIMIT 100").bind(selected).all():{results:[]};
  return json({schools:schools.results||[],selectedSchoolId:selected,schoolRole:selectedMembership.school_role,schoolUsers:schoolUsers.results||[],activityEvents:activityEvents.results||[],terms:terms.results||[],classes:classes.results||[],students:students.results||[],fees:fees.results||[],guardians:guardians.results||[],bankAccounts:bankAccounts.results||[],disputes:disputes.results||[],ledgerSummary:ledgerSummary.results||[],offlinePayments:offlinePayments.results||[],serviceChargeLedger:serviceChargeLedger.results||[],serviceChargeReceipts:serviceChargeReceipts.results||[],serviceChargeSchedules:serviceChargeSchedules.results||[],serviceChargePlans:serviceChargePlans.results||[],serviceChargeInstalments:serviceChargeInstalments.results||[],debitMandate:debitMandate||null,gkePaymentAccount:["owner","administrator"].includes(selectedMembership.school_role)&&env.GKE_SERVICE_CHARGE_BANK_NAME&&env.GKE_SERVICE_CHARGE_ACCOUNT_NAME&&env.GKE_SERVICE_CHARGE_ACCOUNT_NUMBER?{bankName:String(env.GKE_SERVICE_CHARGE_BANK_NAME),accountName:String(env.GKE_SERVICE_CHARGE_ACCOUNT_NAME),accountNumber:String(env.GKE_SERVICE_CHARGE_ACCOUNT_NUMBER),currency:String(env.GKE_SERVICE_CHARGE_CURRENCY||"NGN")}:null});
 }
 if(request.method!=="POST")return json({error:"Method not allowed."},405);
 let b;try{b=await request.json()}catch{return json({error:"Invalid JSON."},400)}
 const action=clean(b.action,60);
 if(action==="verify-gke-remittance"||action==="reject-gke-remittance"){
  const founder=await getFounder(ctx);
  if(!founder)return json({error:"Only the verified GKE founder can verify GKE bank receipts."},403);
  const receiptId=clean(b.receiptId,80),bankReference=clean(b.gkeBankReference,120);
  if(!receiptId||bankReference.length<3)return json({error:"Enter the receipt and matching GKE bank statement reference."},400);
  const receipt=await env.GKE_DB.prepare("SELECT r.*,s.affiliate_account_id FROM gke_school_service_charge_receipts r JOIN gke_schools s ON s.id=r.school_id WHERE r.id=?").bind(receiptId).first();
  if(!receipt)return json({error:"GKE remittance submission not found."},404);
  if(receipt.receipt_status!=="pending")return json({error:"This submission has already been reviewed."},409);
  if(action==="reject-gke-remittance"){
   const rejected=await env.GKE_DB.batch([
    env.GKE_DB.prepare("UPDATE gke_school_service_charge_receipts SET receipt_status='rejected',reviewed_by=?,reviewed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),gke_bank_reference=? WHERE id=? AND receipt_status='pending'").bind(a.id,bankReference,receiptId),
    env.GKE_DB.prepare("INSERT INTO gke_school_audit_events(id,school_id,actor_account_id,event_type,entity_type,entity_id,metadata_json) VALUES(?,?,?,'gke_service_charge_receipt_rejected','gke_school_service_charge_receipt',?,?)").bind(id(),receipt.school_id,a.id,receiptId,JSON.stringify({gkeBankReference:bankReference}))
   ]);
   if(Number(rejected[0]?.meta?.changes||0)!==1)return json({error:"This remittance was already reviewed. Refresh the register before taking another action."},409);
   return json({ok:true,receiptStatus:"rejected",message:"Submission rejected. No amount was credited and no affiliate commission was created."});
  }
  const commissionMinor=receipt.affiliate_account_id?Number((BigInt(receipt.amount_minor)*500n+5000n)/10000n):0;
  const batch=[env.GKE_DB.prepare("UPDATE gke_school_service_charge_receipts SET receipt_status='verified',reviewed_by=?,reviewed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),gke_bank_reference=? WHERE id=? AND receipt_status='pending'").bind(a.id,bankReference,receiptId)];
  if(receipt.affiliate_account_id)batch.push(env.GKE_DB.prepare("INSERT INTO gke_affiliate_commissions(id,affiliate_account_id,school_id,receipt_id,commission_rate_basis_points,commission_base_minor,commission_minor,currency,commission_status) SELECT ?,?,?,?,500,?,?,?,'payable' WHERE EXISTS(SELECT 1 FROM gke_school_service_charge_receipts WHERE id=? AND receipt_status='verified' AND reviewed_by=?)").bind(id(),receipt.affiliate_account_id,receipt.school_id,receiptId,receipt.amount_minor,commissionMinor,receipt.currency,receiptId,a.id));
  batch.push(env.GKE_DB.prepare("INSERT INTO gke_school_audit_events(id,school_id,actor_account_id,event_type,entity_type,entity_id,metadata_json) VALUES(?,?,?,'gke_service_charge_receipt_verified','gke_school_service_charge_receipt',?,?)").bind(id(),receipt.school_id,a.id,receiptId,JSON.stringify({amountMinor:receipt.amount_minor,currency:receipt.currency,affiliateCommissionMinor:commissionMinor,gkeBankReference:bankReference})));
  try{const saved=await env.GKE_DB.batch(batch);if(Number(saved[0]?.meta?.changes||0)!==1)throw new Error("Receipt was already reviewed.");return json({ok:true,receiptStatus:"verified",commissionMinor,currency:receipt.currency,message:receipt.affiliate_account_id?"GKE receipt verified. The referred affiliate's 5% commission has been recorded as payable.":"GKE receipt verified. No affiliate commission applies because this school has no recorded affiliate attribution."});}catch{return json({error:"Receipt verification and commission recording could not be completed atomically. Refresh the register before retrying."},409);}
 }
 if(action==="create-school"){
  const legal=clean(b.legalName,160),display=clean(b.displayName||b.legalName,160),country=clean(b.countryCode||"NG",2).toUpperCase(),region=clean(b.stateRegion,100),address=clean(b.address,300),phone=clean(b.phone,30),contactEmail=clean(b.contactEmail,254).toLowerCase(),affiliateCode=clean(b.affiliateCode,32).toUpperCase();
  if(legal.length<2||display.length<2||!/^[A-Z]{2}$/.test(country)||!/^\+?[0-9 ()-]{7,24}$/.test(phone)||(contactEmail&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)))return json({error:"Enter the school name, valid country code and contact telephone; check the optional school email if supplied."},400);
  let affiliateAccountId=null;if(affiliateCode){const ref=await env.GKE_DB.prepare("SELECT c.account_id FROM affiliate_codes c JOIN accounts a ON a.id=c.account_id JOIN account_roles ar ON ar.account_id=a.id AND ar.role='affiliate' WHERE c.referral_code=? COLLATE NOCASE AND a.account_status='active'").bind(affiliateCode).first();if(ref)affiliateAccountId=ref.account_id;}
  const schoolId=id(),schoolCode="GKS-"+randomCode(8);
  try{await env.GKE_DB.batch([
   env.GKE_DB.prepare("INSERT INTO gke_schools(id,school_code,owner_account_id,legal_name,display_name,country_code,state_region,address,contact_email,contact_phone,affiliate_account_id,affiliate_referral_code) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)").bind(schoolId,schoolCode,a.id,legal,display,country,region,address,contactEmail||a.email,phone,affiliateAccountId,affiliateAccountId?affiliateCode:null),
   env.GKE_DB.prepare("INSERT INTO gke_school_users(id,school_id,account_id,school_role) VALUES(?,?,?,'owner')").bind(id(),schoolId,a.id)
  ]);await audit(env,schoolId,a.id,"school_created","school",schoolId,{schoolCode});return json({ok:true,school:{id:schoolId,schoolCode,displayName:display,verificationStatus:"pending",operatingStatus:"setup"},message:"School account created. Verification is required before payment collection can be activated."},201);}catch{return json({error:"School registration could not be completed. Check the details or contact support."},409);}
 }
 const schoolId=clean(b.schoolId,80);if(!schoolId)return json({error:"School ID is required."},400);
 const member=await membership(env,schoolId,a.id,["owner","administrator","registrar","bursar"]);if(!member)return json({error:"You do not have permission to manage this school."},403);
 if(action==="initiate-school-bank-mandate"){
  if(member.school_role!=="owner")return json({error:"Only the registered school owner can authorise the school bank mandate."},403);
  if(String(env.GKE_SCHOOLPAY_DIRECT_DEBIT_ENABLED||"").toLowerCase()!=="true")return json({error:"Paystack Direct Debit has not yet been enabled for GKE's merchant account. School registration can continue, but bank authorisation is not available until Paystack approves the feature."},503);
  const secret=String(env.PAYSTACK_SECRET_KEY||"").trim();
  if(!secret)return json({error:"Paystack secret credentials are not configured. No bank-authorisation request was sent."},503);
  const active=await env.GKE_DB.prepare("SELECT id FROM gke_school_debit_mandates WHERE school_id=? AND mandate_status='active' LIMIT 1").bind(schoolId).first();
  const unmandatedPlan=await env.GKE_DB.prepare("SELECT id FROM gke_school_service_charge_plans WHERE school_id=? AND plan_status='awaiting_mandate' ORDER BY created_at DESC LIMIT 1").bind(schoolId).first();
  if(!active&&!unmandatedPlan)return json({error:"Approve the exact 50% / 30% / 20% settlement plan first. The bank mandate is then authorised once for that agreed collection arrangement."},409);
  const pendingMandate=await env.GKE_DB.prepare("SELECT id FROM gke_school_debit_mandates WHERE school_id=? AND mandate_status='pending' LIMIT 1").bind(schoolId).first();
  if(pendingMandate)return json({error:"A bank-authorisation request is already pending for this school. Complete that Paystack request or contact GKE support before starting another."},409);
  if(active)return json({ok:true,alreadyActive:true,message:"This school already has an active bank authorisation."});
  const callbackUrl=new URL("/api/schoolpay-mandate-callback",request.url).toString();
  let providerResponse;try{const response=await fetch("https://api.paystack.co/customer/authorization/initialize",{method:"POST",headers:{"Authorization":"Bearer "+secret,"Content-Type":"application/json"},body:JSON.stringify({email:a.email,channel:"direct_debit",callback_url:callbackUrl,use_hosted_url:true})});providerResponse=await response.json();if(!response.ok||!providerResponse.status||!providerResponse.data?.redirect_url||!providerResponse.data?.reference)throw new Error("Paystack did not return a valid authorisation request.");}catch(error){return json({error:"Paystack could not initialise the bank mandate. "+clean(error.message,180)},502);}
  const mandateId=id(),reference=clean(providerResponse.data.reference,120);
  try{await env.GKE_DB.prepare("INSERT INTO gke_school_debit_mandates(id,school_id,provider,provider_mandate_reference,authorization_code_encrypted,customer_email,mandate_status,currency) VALUES(?,?,'paystack',?,NULL,?,'pending','NGN')").bind(mandateId,schoolId,reference,a.email).run();await audit(env,schoolId,a.id,"school_direct_debit_mandate_initiated","gke_school_debit_mandate",mandateId,{provider:"paystack",reference});return json({ok:true,redirectUrl:providerResponse.data.redirect_url,reference,message:"Paystack bank authorisation has been initiated. The school owner must complete the hosted approval process. GKE will not enable collection until Paystack confirms the mandate is active."},201);}catch{return json({error:"Paystack created an authorisation request, but GKE could not save its reference. Contact GKE support before starting another request."},500);}
 }
 if(action==="create-gke-settlement-plan"){
  if(member.school_role!=="owner")return json({error:"Only the registered school owner can approve the GKE service-charge settlement plan."},403);
  const termId=clean(b.termId,80),dates=[clean(b.firstDueOn,10),clean(b.secondDueOn,10),clean(b.thirdDueOn,10)];
  const validDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&(()=>{const [y,m,d]=value.split("-").map(Number),x=new Date(Date.UTC(y,m-1,d));return x.getUTCFullYear()===y&&x.getUTCMonth()===m-1&&x.getUTCDate()===d;})();
  const todayParts=new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Lagos",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());const todayValues=Object.fromEntries(todayParts.map(x=>[x.type,x.value]));const today=todayValues.year+"-"+todayValues.month+"-"+todayValues.day;
  if(!termId||!dates.every(validDate)||!(dates[0]<dates[1]&&dates[1]<dates[2])||dates.some(x=>x<today))return json({error:"Choose three valid collection dates in strictly increasing order. Dates cannot be in the past."},400);
  if(!await env.GKE_DB.prepare("SELECT id FROM gke_school_terms WHERE id=? AND school_id=?").bind(termId,schoolId).first())return json({error:"The selected academic term does not belong to this school."},400);
  const schoolGate=await env.GKE_DB.prepare("SELECT verification_status,operating_status FROM gke_schools WHERE id=?").bind(schoolId).first();
  if(schoolGate?.verification_status!=="verified"||schoolGate?.operating_status!=="active")return json({error:"GKE must verify and activate this school before a bank-collection plan can be approved."},403);
  if(await env.GKE_DB.prepare("SELECT id FROM gke_school_service_charge_plans WHERE school_id=? AND term_id=? AND currency='NGN'").bind(schoolId,termId).first())return json({error:"A settlement plan already exists for this term. It cannot be duplicated. Contact GKE for a controlled amendment."},409);
  const pending=await env.GKE_DB.prepare("SELECT COUNT(*) AS count FROM gke_school_service_charge_receipts WHERE school_id=? AND term_id=? AND currency='NGN' AND receipt_status='pending'").bind(schoolId,termId).first();
  if(Number(pending?.count||0)>0)return json({error:"Unverified manual remittance submissions exist for this term. GKE must review them before approving automatic collection, to prevent double collection."},409);
  const due=await env.GKE_DB.prepare("SELECT COALESCE(SUM(obligation_minor),0) AS amount FROM gke_school_service_charge_obligations WHERE school_id=? AND term_id=? AND currency='NGN'").bind(schoolId,termId).first();
  const received=await env.GKE_DB.prepare("SELECT COALESCE(SUM(amount_minor),0) AS amount FROM gke_school_service_charge_receipts WHERE school_id=? AND term_id=? AND currency='NGN' AND receipt_status='verified'").bind(schoolId,termId).first();
  const approvedObligation=Number(due?.amount||0),previouslyVerified=Number(received?.amount||0),remaining=Math.max(0,approvedObligation-previouslyVerified);
  if(!Number.isSafeInteger(approvedObligation)||!Number.isSafeInteger(previouslyVerified)||remaining<3)return json({error:"There is no outstanding service-charge amount large enough to create three positive instalments."},400);
  const mandate=await env.GKE_DB.prepare("SELECT id FROM gke_school_debit_mandates WHERE school_id=? AND mandate_status='active' ORDER BY updated_at DESC LIMIT 1").bind(schoolId).first();
  const affiliate=await env.GKE_DB.prepare("SELECT affiliate_account_id FROM gke_schools WHERE id=?").bind(schoolId).first();
  const planId=id(),[first,second,third]=splitMinorUnits(remaining);
  if(first+second+third!==remaining||first<1||second<1||third<1)return json({error:"The outstanding amount cannot be divided into three positive instalments in minor currency units."},400);
  const planStatus=mandate?"awaiting_provider":"awaiting_mandate";
  const planMetadata={termId,approvedObligationMinor:approvedObligation,previouslyVerifiedMinor:previouslyVerified,planTotalMinor:remaining,instalments:[{number:1,percentageBasisPoints:5000,amountMinor:first,dueOn:dates[0]},{number:2,percentageBasisPoints:3000,amountMinor:second,dueOn:dates[1]},{number:3,percentageBasisPoints:2000,amountMinor:third,dueOn:dates[2]}],affiliateRateBasisPoints:affiliate?.affiliate_account_id?500:0,mandateStatus:mandate?"active":"not_authorised"};
  const statements=[env.GKE_DB.prepare("INSERT INTO gke_school_service_charge_plans(id,school_id,term_id,currency,approved_obligation_minor,previously_verified_minor,plan_total_minor,affiliate_account_id,affiliate_rate_basis_points,mandate_id,plan_status,approved_by) VALUES(?,?,?,'NGN',?,?,?,?,?,?,?,?)").bind(planId,schoolId,termId,approvedObligation,previouslyVerified,remaining,affiliate?.affiliate_account_id||null,affiliate?.affiliate_account_id?500:0,mandate?.id||null,planStatus,a.id)];
  const parts=[{number:1,bps:5000,amount:first,date:dates[0]},{number:2,bps:3000,amount:second,date:dates[1]},{number:3,bps:2000,amount:third,date:dates[2]}];
  for(const part of parts)statements.push(env.GKE_DB.prepare("INSERT INTO gke_school_service_charge_instalments(id,plan_id,school_id,term_id,instalment_number,percentage_basis_points,amount_minor,due_on,provider_reference) VALUES(?,?,?,?,?,?,?,?,?)").bind(id(),planId,schoolId,termId,part.number,part.bps,part.amount,part.date,"GKE-SC-"+planId.slice(0,8)+"-"+part.number));
  statements.push(env.GKE_DB.prepare("INSERT INTO gke_school_audit_events(id,school_id,actor_account_id,event_type,entity_type,entity_id,metadata_json) VALUES(?,?,?,'gke_service_charge_settlement_plan_approved','gke_school_service_charge_plan',?,?)").bind(id(),schoolId,a.id,planId,JSON.stringify(planMetadata)));
  try{await env.GKE_DB.batch(statements);return json({ok:true,planId,planStatus,message:mandate?"The exact 50% / 30% / 20% instalment plan has been approved. Paystack collection remains gated until the Direct Debit and split integration is enabled.":"The exact 50% / 30% / 20% instalment plan has been saved. School bank authorisation is still required before collection can be enabled.",instalments:parts.map(x=>({number:x.number,percentageBasisPoints:x.bps,amountMinor:x.amount,dueOn:x.date}))},201);}catch{return json({error:"The settlement plan and its audit record could not be saved. No debit was initiated."},409);}
 }
 if(action==="save-gke-instalment-schedule"){
  if(!["owner","administrator"].includes(member.school_role))return json({error:"Only the school owner or administrator can set GKE instalment collection weeks."},403);
  const termId=clean(b.termId,80),first=Number(b.firstMonthWeek),second=Number(b.secondMonthWeek),third=Number(b.thirdMonthWeek);
  if(!termId||![first,second,third].every(x=>Number.isInteger(x)&&x>=1&&x<=5))return json({error:"Choose one collection week from 1 to 5 for each of the first, second and third months."},400);
  if(!await env.GKE_DB.prepare("SELECT id FROM gke_school_terms WHERE id=? AND school_id=?").bind(termId,schoolId).first())return json({error:"The selected term does not belong to this school."},400);
  const existing=await env.GKE_DB.prepare("SELECT id FROM gke_school_service_charge_schedules WHERE school_id=? AND term_id=?").bind(schoolId,termId).first();
  const scheduleId=existing?.id||id();
  await env.GKE_DB.prepare("INSERT INTO gke_school_service_charge_schedules(id,school_id,term_id,first_month_week,second_month_week,third_month_week,created_by,updated_at) VALUES(?,?,?,?,?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now')) ON CONFLICT(school_id,term_id) DO UPDATE SET first_month_week=excluded.first_month_week,second_month_week=excluded.second_month_week,third_month_week=excluded.third_month_week,created_by=excluded.created_by,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(scheduleId,schoolId,termId,first,second,third,a.id).run();
  await audit(env,schoolId,a.id,"gke_service_charge_schedule_saved","gke_school_service_charge_schedule",scheduleId,{termId,firstMonthWeek:first,secondMonthWeek:second,thirdMonthWeek:third});
  return json({ok:true,scheduleId,message:"The 50% / 30% / 20% collection-week plan has been saved. It is a schedule preference only; no debit is activated."});
 }
 if(action==="submit-gke-remittance"){
  if(!["owner","administrator"].includes(member.school_role))return json({error:"Only the school owner or administrator can submit a GKE remittance."},403);
  const termId=clean(b.termId,80),classId=clean(b.classId,80),currency=clean(b.currency||"NGN",3).toUpperCase(),amount=Number(b.amountMinor),reference=clean(b.payerReference,120),channel=clean(b.paymentChannel||"bank_transfer",30),note=clean(b.evidenceNote,500);
  if(!termId||!Number.isSafeInteger(amount)||amount<1||!/^[A-Z]{3}$/.test(currency)||reference.length<3||!["bank_transfer","pos","other"].includes(channel))return json({error:"Enter the term, amount in minor units, currency, transfer reference and payment channel."},400);
  if(!await env.GKE_DB.prepare("SELECT id FROM gke_school_terms WHERE id=? AND school_id=?").bind(termId,schoolId).first())return json({error:"The selected term does not belong to this school."},400);
  if(classId&&!await env.GKE_DB.prepare("SELECT id FROM gke_school_classes WHERE id=? AND school_id=?").bind(classId,schoolId).first())return json({error:"The selected class does not belong to this school."},400);
  const [due,received,autoPaid,inFlight]=await Promise.all([
   env.GKE_DB.prepare("SELECT COALESCE(SUM(obligation_minor),0) AS amount FROM gke_school_service_charge_obligations WHERE school_id=? AND term_id=? AND currency=?").bind(schoolId,termId,currency).first(),
   env.GKE_DB.prepare("SELECT COALESCE(SUM(amount_minor),0) AS amount FROM gke_school_service_charge_receipts WHERE school_id=? AND term_id=? AND currency=? AND receipt_status IN ('pending','verified')").bind(schoolId,termId,currency).first(),
   env.GKE_DB.prepare("SELECT COALESCE(SUM(amount_minor),0) AS amount FROM gke_school_service_charge_instalments WHERE school_id=? AND term_id=? AND instalment_status='paid'").bind(schoolId,termId).first(),
   env.GKE_DB.prepare("SELECT COUNT(*) AS count FROM gke_school_debit_attempts a JOIN gke_school_service_charge_instalments i ON i.id=a.instalment_id WHERE a.school_id=? AND i.term_id=? AND a.attempt_status IN ('prepared','submitted')").bind(schoolId,termId).first()
  ]);
  if(Number(inFlight?.count||0)>0)return json({error:"A scheduled Paystack debit is already being processed. Do not make a separate bank transfer for this term until GKE confirms the transaction result."},409);
  const outstanding=Math.max(0,Number(due?.amount||0)-Number(received?.amount||0)-Number(autoPaid?.amount||0));
  if(amount>outstanding)return json({error:"The submitted amount exceeds the outstanding GKE obligation after pending and verified submissions are counted. Refresh and check the amount."},400);
  const receiptId=id();try{await env.GKE_DB.batch([
    env.GKE_DB.prepare("INSERT INTO gke_school_service_charge_receipts(id,school_id,term_id,class_id,currency,amount_minor,payer_reference,payment_channel,evidence_note,submitted_by) VALUES(?,?,?,?,?,?,?,?,?,?)").bind(receiptId,schoolId,termId,classId||null,currency,amount,reference,channel,note,a.id),
    env.GKE_DB.prepare("UPDATE gke_school_service_charge_plans SET plan_status='paused',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE school_id=? AND term_id=? AND currency=? AND plan_status IN ('awaiting_provider','scheduled')").bind(schoolId,termId,currency),
    env.GKE_DB.prepare("INSERT INTO gke_school_audit_events(id,school_id,actor_account_id,event_type,entity_type,entity_id,metadata_json) VALUES(?,?,?,'gke_service_charge_receipt_submitted','gke_school_service_charge_receipt',?,?)").bind(id(),schoolId,a.id,receiptId,JSON.stringify({amountMinor:amount,currency,termId,classId:classId||null,channel}))
   ]);return json({ok:true,receiptId,receiptStatus:"pending",message:"Your GKE remittance reference has been submitted. It reduces the outstanding balance only after GKE independently confirms cleared funds."},201);}catch{return json({error:"This payment reference may already have been submitted. No duplicate submission was created."},409);}
 }
 if(action==="create-class"){
  if(!["owner","administrator","registrar"].includes(member.school_role))return json({error:"Only school owners, administrators or registrars can create classes."},403);
  const name=clean(b.className,80),campus=clean(b.campusName,100);if(name.length<1)return json({error:"Enter a class name."},400);
  const classId=id();try{await env.GKE_DB.prepare("INSERT INTO gke_school_classes(id,school_id,class_name,campus_name) VALUES(?,?,?,?)").bind(classId,schoolId,name,campus).run();await audit(env,schoolId,a.id,"class_created","class",classId,{className:name,campus});return json({ok:true,classId},201);}catch{return json({error:"This class already exists or could not be saved."},409);}
 }
 if(action==="generate-standard-terms"){
  if(!["owner","administrator","registrar"].includes(member.school_role))return json({error:"Only school owners, administrators or registrars can generate an academic session."},403);
  const session=clean(b.academicSession,40);
  if(!/^\d{4}\/\d{4}$/.test(session))return json({error:"Enter the session in YYYY/YYYY format, for example 2027/2028."},400);
  const school=await env.GKE_DB.prepare("SELECT state_region FROM gke_schools WHERE id=?").bind(schoolId).first();
  if(!school?.state_region)return json({error:"Select the school's state or FCT in its registration details first."},400);
  const names=["First Term","Second Term","Third Term"];
  const existing=await env.GKE_DB.prepare("SELECT term_name FROM gke_school_terms WHERE school_id=? AND academic_session=?").bind(schoolId,session).all();
  const found=new Set((existing.results||[]).map(x=>String(x.term_name).toLowerCase()));
  const missing=names.filter(n=>!found.has(n.toLowerCase()));
  if(!missing.length)return json({ok:true,created:0,message:"All three standard terms already exist for this academic session. Existing dates and records were left unchanged."});
  const batch=missing.map(term=>env.GKE_DB.prepare("INSERT INTO gke_school_terms(id,school_id,academic_session,term_name,starts_on,ends_on,resumes_on) VALUES(?,?,?,?,NULL,NULL,NULL)").bind(id(),schoolId,session,term));
  await env.GKE_DB.batch(batch);
  await audit(env,schoolId,a.id,"academic_session_structure_generated","academic_session",session,{state:school.state_region,createdTerms:missing});
  return json({ok:true,created:missing.length,message:missing.length+" missing term record(s) created for "+session+". Dates remain blank until confirmed against the official "+school.state_region+" education calendar."},201);
 }
 if(action==="create-term"){
  if(!["owner","administrator","registrar"].includes(member.school_role))return json({error:"Only school owners, administrators or registrars can create academic terms."},403);
  const session=clean(b.academicSession,40),term=clean(b.termName,40),resume=clean(b.resumesOn,10);
  const validResume=!resume||(()=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(resume))return false;const [y,m,d]=resume.split("-").map(Number);const parsed=new Date(Date.UTC(y,m-1,d));return parsed.getUTCFullYear()===y&&parsed.getUTCMonth()===m-1&&parsed.getUTCDate()===d;})();
  if(!session||!term||!validResume)return json({error:"Enter a valid academic session, term name and resumption date."},400);
  const termId=id();try{await env.GKE_DB.prepare("INSERT INTO gke_school_terms(id,school_id,academic_session,term_name,starts_on,ends_on,resumes_on) VALUES(?,?,?,?,NULL,NULL,?)").bind(termId,schoolId,session,term,resume||null).run();await audit(env,schoolId,a.id,"term_created","term",termId,{session,term,resumptionDate:resume||null});return json({ok:true,termId,message:"Academic term saved. Only the resumption date is recorded."},201);}catch{return json({error:"This term already exists or could not be saved."},409);}
 }
 if(action==="create-fee"){
  if(!["owner","administrator"].includes(member.school_role))return json({error:"Only the school owner or an administrator can create or change fee items."},403);
  const name=clean(b.feeName,120),category=clean(b.category||"other",50),amount=Number(b.amount),currency=clean(b.currency||"NGN",3).toUpperCase(),feeType=clean(b.feeType||"compulsory",20),termId=clean(b.termId,80)||null,classId=clean(b.classId,80)||null;
  if(!name||!Number.isSafeInteger(amount)||amount<0||amount>100000000000||!/^[A-Z]{3}$/.test(currency)||!["compulsory","optional","conditional"].includes(feeType))return json({error:"Enter a valid fee name, amount in minor units, currency and fee type."},400);
  if(termId&&!await env.GKE_DB.prepare("SELECT id FROM gke_school_terms WHERE id=? AND school_id=?").bind(termId,schoolId).first())return json({error:"Selected term does not belong to this school."},400);
  if(classId&&!await env.GKE_DB.prepare("SELECT id FROM gke_school_classes WHERE id=? AND school_id=?").bind(classId,schoolId).first())return json({error:"Selected class does not belong to this school."},400);
  const feeId=id();await env.GKE_DB.prepare("INSERT INTO gke_school_fee_items(id,school_id,term_id,class_id,fee_name,fee_category,amount_minor,currency,fee_type,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)").bind(feeId,schoolId,termId,classId,name,category,amount,currency,feeType,a.id).run();await audit(env,schoolId,a.id,"fee_item_created","fee_item",feeId,{feeName:name,amountMinor:amount,currency});return json({ok:true,feeId},201);
 }
 if(action==="add-student"){
  if(!["owner","administrator","registrar"].includes(member.school_role))return json({error:"Only school owners, administrators or registrars can enrol students."},403);
  const first=clean(b.firstName,80),last=clean(b.lastName,80),other=clean(b.otherNames,100),admission=clean(b.admissionReference,80)||null,classId=clean(b.classId,80)||null,guardianName=clean(b.guardianName,160),guardianEmail=clean(b.guardianEmail,254).toLowerCase(),guardianPhoneInput=clean(b.guardianPhone,30).replace(/[ ()-]/g,""),guardianRelationship=clean(b.guardianRelationship||"parent",40),termId=clean(b.termId,80)||null;
  if(first.length<1||last.length<1)return json({error:"Enter the student's first and last name."},400);
  const schoolCountry=await env.GKE_DB.prepare("SELECT country_code FROM gke_schools WHERE id=?").bind(schoolId).first();
  const guardianPhone=schoolCountry?.country_code==="NG"?(guardianPhoneInput.startsWith("+")?guardianPhoneInput:guardianPhoneInput.startsWith("234")?"+"+guardianPhoneInput:guardianPhoneInput.startsWith("0")?"+234"+guardianPhoneInput.slice(1):guardianPhoneInput):guardianPhoneInput;
  const hasGuardian=!!(guardianName||guardianEmail||guardianPhone);
  if(hasGuardian&&!guardianName)return json({error:"Enter the parent/guardian name when adding contact details."},400);
  if(guardianName&&(!guardianPhone&&!guardianEmail))return json({error:"Add a parent/guardian phone number or email when entering guardian details."},400);
  if(guardianEmail&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guardianEmail))return json({error:"Enter a valid parent/guardian email address."},400);
  if(guardianPhone&&!/^\+?[0-9 ()-]{7,24}$/.test(guardianPhone))return json({error:"Enter a valid parent/guardian phone number."},400);
  if(classId&&!await env.GKE_DB.prepare("SELECT id FROM gke_school_classes WHERE id=? AND school_id=?").bind(classId,schoolId).first())return json({error:"Selected class does not belong to this school."},400);
  if(termId&&!await env.GKE_DB.prepare("SELECT id FROM gke_school_terms WHERE id=? AND school_id=?").bind(termId,schoolId).first())return json({error:"Selected academic term does not belong to this school."},400);
  const studentId=id();let rawCode="",hash="";
  for(let i=0;i<5;i++){rawCode=randomCode(12);hash=await digest(rawCode);if(!await env.GKE_DB.prepare("SELECT id FROM gke_student_access_codes WHERE code_hash=?").bind(hash).first())break;rawCode="";}
  if(!rawCode)return json({error:"A secure student code could not be generated. Please retry."},503);
  const codeId=id(),batch=[
   env.GKE_DB.prepare("INSERT INTO gke_students(id,school_id,class_id,admission_reference,first_name,last_name,other_names,created_by) VALUES(?,?,?,?,?,?,?,?)").bind(studentId,schoolId,classId,admission,first,last,other,a.id),
   env.GKE_DB.prepare("INSERT INTO gke_student_access_codes(id,school_id,student_id,code_hash,code_hint,created_by) VALUES(?,?,?,?,?,?)").bind(codeId,schoolId,studentId,hash,rawCode.slice(-4),a.id)
  ];
  if(hasGuardian)batch.push(env.GKE_DB.prepare("INSERT INTO gke_student_guardians(id,school_id,student_id,guardian_name,guardian_email,guardian_phone,relationship,verification_status) VALUES(?,?,?,?,?,?,?,'unverified')").bind(id(),schoolId,studentId,guardianName,guardianEmail||null,guardianPhone||null,guardianRelationship));
  const fees=termId?await env.GKE_DB.prepare("SELECT id,term_id,fee_name,fee_category,amount_minor,currency FROM gke_school_fee_items WHERE school_id=? AND is_active=1 AND fee_type='compulsory' AND (term_id IS NULL OR term_id=?) AND (class_id IS NULL OR class_id=?)").bind(schoolId,termId,classId||"").all():{results:[]};
  for(const fee of fees.results||[]){const assessmentId=id(),effectiveTerm=fee.term_id||termId;batch.push(
   env.GKE_DB.prepare("INSERT INTO gke_student_fee_assessments(id,school_id,student_id,fee_item_id,term_id,description,amount_minor,currency,created_by) VALUES(?,?,?,?,?,?,?,?,?)").bind(assessmentId,schoolId,studentId,fee.id,effectiveTerm,fee.fee_name,fee.amount_minor,fee.currency,a.id),
   env.GKE_DB.prepare("INSERT INTO gke_student_ledger_entries(id,school_id,student_id,term_id,source_type,source_reference,description,debit_minor,credit_minor,currency,recorded_by) VALUES(?,?,?,?,'assessment',?,?,?,0,?,?)").bind(id(),schoolId,studentId,effectiveTerm,assessmentId,fee.fee_name,fee.amount_minor,fee.currency,a.id)
  );}
  for(const key of new Set((fees.results||[]).map(f=>(f.term_id||termId)+"|"+f.currency))){const [chargeTerm,chargeCurrency]=key.split("|");batch.push(...serviceChargeRefreshStatements(env.GKE_DB,schoolId,studentId,chargeTerm,chargeCurrency,a.id));}
  batch.push(env.GKE_DB.prepare("INSERT INTO gke_school_audit_events(id,school_id,actor_account_id,event_type,entity_type,entity_id,metadata_json) VALUES(?,?,?,'student_created_and_code_issued','student',?,?)").bind(id(),schoolId,a.id,studentId,JSON.stringify({classId,assessedFeeCount:(fees.results||[]).length,guardianAdded:hasGuardian,codeHint:rawCode.slice(-4)})));
  try{await env.GKE_DB.batch(batch);return json({ok:true,student:{id:studentId,firstName:first,lastName:last,classId},studentPaymentCode:rawCode,assessedFeeCount:(fees.results||[]).length,codeNotice:"Copy or print this code now and share it privately with the parent/guardian. The full code is shown only once."+(termId?"":" No fee assessment was created because no academic term was selected; apply the charges from the fee-assessment section after selecting the correct term.")},201);}catch{return json({error:"Student record could not be saved. Check for a duplicate admission reference or fee configuration."},409);}
 }
 if(action==="bulk-add-students"){
  if(!["owner","administrator","registrar"].includes(member.school_role))return json({error:"Only school owners, administrators or registrars can enrol students."},403);
  if(!Array.isArray(b.students)||b.students.length<1||b.students.length>100)return json({error:"Upload between 1 and 100 student rows per batch."},400);
  const results=[];
  for(let index=0;index<b.students.length;index++){
   const row=b.students[index]||{},first=clean(row.firstName,80),last=clean(row.lastName,80),other=clean(row.otherNames,100),admission=clean(row.admissionReference,80)||null,className=clean(row.className,80),campus=clean(row.campusName,100),session=clean(row.academicSession,40),termName=clean(row.termName,40),guardianName=clean(row.guardianName,160),guardianEmail=clean(row.guardianEmail,254).toLowerCase(),guardianPhoneInput=clean(row.guardianPhone,30).replace(/[ ()-]/g,""),relationship=clean(row.guardianRelationship||"parent",40);
   const rowNumber=index+2;
   if(!first||!last){results.push({row:rowNumber,ok:false,error:"First name and last name are required."});continue;}
   if((guardianName||guardianEmail||guardianPhoneInput)&&(!guardianName||(!guardianEmail&&!guardianPhoneInput))){results.push({row:rowNumber,ok:false,error:"Guardian details require a name and at least one phone number or email."});continue;}
   if(guardianEmail&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guardianEmail)){results.push({row:rowNumber,ok:false,error:"Guardian email is invalid."});continue;}
   if(guardianPhoneInput&&!/^\+?[0-9]{7,24}$/.test(guardianPhoneInput)){results.push({row:rowNumber,ok:false,error:"Guardian phone number is invalid."});continue;}
   if(!["parent","guardian","other_authorised_adult"].includes(relationship)){results.push({row:rowNumber,ok:false,error:"Guardian relationship is invalid."});continue;}
   let classId=null,termId=null;
   if(className){
    const found=await env.GKE_DB.prepare("SELECT id FROM gke_school_classes WHERE school_id=? AND class_name=? AND campus_name=?").bind(schoolId,className,campus).first();
    if(!found){results.push({row:rowNumber,ok:false,error:"Class and campus do not match an existing school class."});continue;}classId=found.id;
   }else if(campus){results.push({row:rowNumber,ok:false,error:"A campus name requires a class name."});continue;}
   if(session||termName){
    if(!session||!termName){results.push({row:rowNumber,ok:false,error:"Academic session and term name must both be supplied."});continue;}
    const found=await env.GKE_DB.prepare("SELECT id FROM gke_school_terms WHERE school_id=? AND academic_session=? AND term_name=?").bind(schoolId,session,termName).first();
    if(!found){results.push({row:rowNumber,ok:false,error:"Academic session and term do not match an existing school term."});continue;}termId=found.id;
   }
   if(admission&&await env.GKE_DB.prepare("SELECT id FROM gke_students WHERE school_id=? AND admission_reference=?").bind(schoolId,admission).first()){results.push({row:rowNumber,ok:false,error:"Admission reference already exists in this school."});continue;}
   const school=await env.GKE_DB.prepare("SELECT country_code FROM gke_schools WHERE id=?").bind(schoolId).first();
   const guardianPhone=school?.country_code==="NG"?(guardianPhoneInput.startsWith("+")?guardianPhoneInput:guardianPhoneInput.startsWith("234")?"+"+guardianPhoneInput:guardianPhoneInput.startsWith("0")?"+234"+guardianPhoneInput.slice(1):guardianPhoneInput):guardianPhoneInput;
   let rawCode="",hash="";
   for(let attempt=0;attempt<5;attempt++){rawCode=randomCode(12);hash=await digest(rawCode);if(!await env.GKE_DB.prepare("SELECT id FROM gke_student_access_codes WHERE code_hash=?").bind(hash).first())break;rawCode="";}
   if(!rawCode){results.push({row:rowNumber,ok:false,error:"A secure student code could not be generated. Retry this row."});continue;}
   const studentId=id(),codeId=id(),batch=[
    env.GKE_DB.prepare("INSERT INTO gke_students(id,school_id,class_id,admission_reference,first_name,last_name,other_names,created_by) VALUES(?,?,?,?,?,?,?,?)").bind(studentId,schoolId,classId,admission,first,last,other,a.id),
    env.GKE_DB.prepare("INSERT INTO gke_student_access_codes(id,school_id,student_id,code_hash,code_hint,created_by) VALUES(?,?,?,?,?,?)").bind(codeId,schoolId,studentId,hash,rawCode.slice(-4),a.id)
   ];
   if(guardianName)batch.push(env.GKE_DB.prepare("INSERT INTO gke_student_guardians(id,school_id,student_id,guardian_name,guardian_email,guardian_phone,relationship,verification_status) VALUES(?,?,?,?,?,?,?,'unverified')").bind(id(),schoolId,studentId,guardianName,guardianEmail||null,guardianPhone||null,relationship));
   const fees=termId?await env.GKE_DB.prepare("SELECT id,term_id,fee_name,fee_category,amount_minor,currency FROM gke_school_fee_items WHERE school_id=? AND is_active=1 AND fee_type='compulsory' AND (term_id IS NULL OR term_id=?) AND (class_id IS NULL OR class_id=?)").bind(schoolId,termId,classId||"").all():{results:[]};
   for(const fee of fees.results||[]){const assessmentId=id(),effectiveTerm=fee.term_id||termId;batch.push(
    env.GKE_DB.prepare("INSERT INTO gke_student_fee_assessments(id,school_id,student_id,fee_item_id,term_id,description,amount_minor,currency,created_by) VALUES(?,?,?,?,?,?,?,?,?)").bind(assessmentId,schoolId,studentId,fee.id,effectiveTerm,fee.fee_name,fee.amount_minor,fee.currency,a.id),
    env.GKE_DB.prepare("INSERT INTO gke_student_ledger_entries(id,school_id,student_id,term_id,source_type,source_reference,description,debit_minor,credit_minor,currency,recorded_by) VALUES(?,?,?,?,'assessment',?,?,?,0,?,?)").bind(id(),schoolId,studentId,effectiveTerm,assessmentId,fee.fee_name,fee.amount_minor,fee.currency,a.id)
   );}
   batch.push(env.GKE_DB.prepare("INSERT INTO gke_school_audit_events(id,school_id,actor_account_id,event_type,entity_type,entity_id,metadata_json) VALUES(?,?,?,'student_created_and_code_issued','student',?,?)").bind(id(),schoolId,a.id,studentId,JSON.stringify({classId,termId,assessedFeeCount:(fees.results||[]).length,guardianAdded:!!guardianName,codeHint:rawCode.slice(-4),source:"bulk_csv"})));
   for(const key of new Set((fees.results||[]).map(f=>(f.term_id||termId)+"|"+f.currency))){const [chargeTerm,chargeCurrency]=key.split("|");batch.push(...serviceChargeRefreshStatements(env.GKE_DB,schoolId,studentId,chargeTerm,chargeCurrency,a.id));}
   try{
    await env.GKE_DB.batch(batch);
    results.push({row:rowNumber,ok:true,studentId,studentName:first+" "+last,studentPaymentCode:rawCode,assessedFeeCount:(fees.results||[]).length});
   }catch{
    results.push({row:rowNumber,ok:false,error:"Student could not be saved. Check for a duplicate admission reference or database conflict."});
   }
  }
  const created=results.filter(x=>x.ok).length;
  return json({ok:true,created,rejected:results.length-created,results,message:created+" student record(s) created; "+(results.length-created)+" row(s) need review. Copy or securely print each generated code now; full codes are shown only once."},200);
 }
 if(action==="submit-collection-account"){
  if(!["owner","administrator"].includes(member.school_role))return json({error:"Only the school owner or an administrator can submit collection-account details."},403);
  const bankName=clean(b.bankName,120),accountName=clean(b.accountName,160),accountNumber=clean(b.accountNumber,34).replace(/[^0-9]/g,""),currency=clean(b.currency||"NGN",3).toUpperCase();
  if(bankName.length<2||accountName.length<2||accountNumber.length<8||accountNumber.length>34||!/^[A-Z]{3}$/.test(currency))return json({error:"Enter a valid bank name, account name, account number and three-letter currency."},400);
  const secret=String(env.GKE_SCHOOLPAY_ENCRYPTION_KEY||"").trim();
  if(!secret)return json({error:"Secure collection-account storage is not configured yet. GKE must first add the SchoolPay encryption key in Cloudflare Pages secrets. No bank details were stored."},503);
  let encrypted;try{encrypted=await encryptAccountReference(accountNumber,secret,schoolId);}catch{return json({error:"The SchoolPay encryption key is invalid. No bank details were stored."},503);}
  const recordId=id(),masked="••••"+accountNumber.slice(-4);
  try{
   await env.GKE_DB.prepare("INSERT INTO gke_school_bank_accounts(id,school_id,provider_name,encrypted_account_reference,masked_account_number,account_name,bank_name,currency,verification_status,is_active,created_by) VALUES(?,?,'manual_review',?,?,?,?,?,'pending',0,?)").bind(recordId,schoolId,encrypted,masked,accountName,bankName,currency,a.id).run();
   await audit(env,schoolId,a.id,"school_collection_account_submitted","collection_account",recordId,{bankName,accountName,maskedAccountNumber:masked,currency});
   return json({ok:true,message:"Collection-account details were encrypted and submitted for manual verification. Online payments remain disabled until verification and an approved provider route are completed."},201);
  }catch{return json({error:"The collection-account submission could not be saved. No payment route was activated."},409);}
 }
 if(action==="edit-school-record"){
  const type=clean(b.recordType,30),recordId=clean(b.recordId,80);
  if(!recordId)return json({error:"Record ID is required."},400);
  const roles={student:["owner","administrator","registrar"],guardian:["owner","administrator","registrar"],class:["owner","administrator","registrar"],term:["owner","administrator","registrar"],fee:["owner","administrator"]};
  if(!roles[type])return json({error:"This record type cannot be edited here."},400);
  if(!roles[type].includes(member.school_role))return json({error:"Your school role does not permit editing this record."},403);
  try{
   if(type==="student"){
    const first=clean(b.firstName,80),last=clean(b.lastName,80),other=clean(b.otherNames,100),admission=clean(b.admissionReference,80)||null,classId=clean(b.classId,80)||null,status=clean(b.studentStatus,20);
    if(!first||!last||!["active","transferred","graduated","withdrawn","archived"].includes(status))return json({error:"Enter a first name, last name and valid student status."},400);
    if(classId&&!await env.GKE_DB.prepare("SELECT id FROM gke_school_classes WHERE id=? AND school_id=?").bind(classId,schoolId).first())return json({error:"Selected class does not belong to this school."},400);
    const old=await env.GKE_DB.prepare("SELECT id FROM gke_students WHERE id=? AND school_id=?").bind(recordId,schoolId).first();if(!old)return json({error:"Student record not found."},404);
    await env.GKE_DB.prepare("UPDATE gke_students SET first_name=?,last_name=?,other_names=?,admission_reference=?,class_id=?,student_status=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND school_id=?").bind(first,last,other,admission,classId,status,recordId,schoolId).run();
   }else if(type==="guardian"){
    const name=clean(b.guardianName,160),email=clean(b.guardianEmail,254).toLowerCase(),phone=clean(b.guardianPhone,30).replace(/[ ()-]/g,""),relationship=clean(b.relationship,40);
    if(!name||(!email&&!phone)|| (email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) || (phone&&!/^\+?[0-9]{7,24}$/.test(phone)) || !["parent","guardian","other_authorised_adult"].includes(relationship))return json({error:"Enter a name, valid email or phone number, and relationship."},400);
    const old=await env.GKE_DB.prepare("SELECT id,guardian_email,guardian_phone FROM gke_student_guardians WHERE id=? AND school_id=?").bind(recordId,schoolId).first();if(!old)return json({error:"Guardian record not found."},404);
    const changed=String(old.guardian_email||"").toLowerCase()!==email||String(old.guardian_phone||"")!==phone;
    await env.GKE_DB.prepare("UPDATE gke_student_guardians SET guardian_name=?,guardian_email=?,guardian_phone=?,relationship=?,verification_status=CASE WHEN ?=1 THEN 'unverified' ELSE verification_status END,consent_recorded_at=CASE WHEN ?=1 THEN NULL ELSE consent_recorded_at END WHERE id=? AND school_id=?").bind(name,email||null,phone||null,relationship,changed?1:0,changed?1:0,recordId,schoolId).run();
   }else if(type==="class"){
    const name=clean(b.className,80),campus=clean(b.campusName,100);if(!name)return json({error:"Class name is required."},400);
    const old=await env.GKE_DB.prepare("SELECT id FROM gke_school_classes WHERE id=? AND school_id=?").bind(recordId,schoolId).first();if(!old)return json({error:"Class record not found."},404);
    await env.GKE_DB.prepare("UPDATE gke_school_classes SET class_name=?,campus_name=? WHERE id=? AND school_id=?").bind(name,campus,recordId,schoolId).run();
   }else if(type==="term"){
    const session=clean(b.academicSession,40),term=clean(b.termName,40),resume=clean(b.resumesOn,10);
    const validResume=!resume||(()=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(resume))return false;const [y,m,d]=resume.split("-").map(Number),x=new Date(Date.UTC(y,m-1,d));return x.getUTCFullYear()===y&&x.getUTCMonth()===m-1&&x.getUTCDate()===d;})();
    if(!session||!term||!validResume)return json({error:"Enter a valid academic session, term and resumption date."},400);
    const old=await env.GKE_DB.prepare("SELECT id FROM gke_school_terms WHERE id=? AND school_id=?").bind(recordId,schoolId).first();if(!old)return json({error:"Academic term not found."},404);
    await env.GKE_DB.prepare("UPDATE gke_school_terms SET academic_session=?,term_name=?,resumes_on=? WHERE id=? AND school_id=?").bind(session,term,resume||null,recordId,schoolId).run();
   }else if(type==="fee"){
    const name=clean(b.feeName,120),category=clean(b.category,50),amount=Number(b.amount),currency=clean(b.currency,3).toUpperCase(),feeType=clean(b.feeType,20),termId=clean(b.termId,80)||null,classId=clean(b.classId,80)||null;
    if(!name||!Number.isSafeInteger(amount)||amount<0||amount>100000000000||!/^[A-Z]{3}$/.test(currency)||!["compulsory","optional","conditional"].includes(feeType))return json({error:"Enter a valid fee name, amount in minor units, currency and fee type."},400);
    if(termId&&!await env.GKE_DB.prepare("SELECT id FROM gke_school_terms WHERE id=? AND school_id=?").bind(termId,schoolId).first())return json({error:"Selected term does not belong to this school."},400);
    if(classId&&!await env.GKE_DB.prepare("SELECT id FROM gke_school_classes WHERE id=? AND school_id=?").bind(classId,schoolId).first())return json({error:"Selected class does not belong to this school."},400);
    const old=await env.GKE_DB.prepare("SELECT id FROM gke_school_fee_items WHERE id=? AND school_id=?").bind(recordId,schoolId).first();if(!old)return json({error:"Fee item not found."},404);
    await env.GKE_DB.prepare("UPDATE gke_school_fee_items SET fee_name=?,fee_category=?,amount_minor=?,currency=?,fee_type=?,term_id=?,class_id=? WHERE id=? AND school_id=?").bind(name,category,amount,currency,feeType,termId,classId,recordId,schoolId).run();
   }
   await audit(env,schoolId,a.id,"school_record_edited",type,recordId,{changedFields:Object.keys(b).filter(k=>!["action","schoolId","recordType","recordId"].includes(k))});
   return json({ok:true,message:type==="fee"?"Fee item updated. Existing student assessments and ledger entries were not changed. New fee settings apply to future assessments.":type==="guardian"?"Guardian details updated. If the verified email or phone changed, guardian verification was reset and must be completed again.":"Record updated successfully."});
  }catch{return json({error:"The record could not be updated. Check for duplicate values and try again."},409);}
 }
 if(action==="verify-guardian"){
  if(!["owner","administrator","registrar"].includes(member.school_role))return json({error:"Only school owners, administrators or registrars can verify a parent/guardian relationship."},403);
  const guardianId=clean(b.guardianId,80);
  if(!guardianId)return json({error:"Guardian record is required."},400);
  const guardian=await env.GKE_DB.prepare("SELECT id,student_id,guardian_name,guardian_email,guardian_phone,verification_status FROM gke_student_guardians WHERE id=? AND school_id=?").bind(guardianId,schoolId).first();
  if(!guardian)return json({error:"Guardian record was not found in this school."},404);
  if(!guardian.guardian_email&&!guardian.guardian_phone)return json({error:"Add a parent/guardian email or telephone number before verification."},400);
  if(guardian.verification_status==="verified")return json({ok:true,message:"This guardian is already verified."});
  await env.GKE_DB.prepare("UPDATE gke_student_guardians SET verification_status='verified',consent_recorded_at=COALESCE(consent_recorded_at,strftime('%Y-%m-%dT%H:%M:%fZ','now')) WHERE id=? AND school_id=?").bind(guardianId,schoolId).run();
  await audit(env,schoolId,a.id,"guardian_relationship_verified","guardian",guardianId,{studentId:guardian.student_id,verificationMethod:"school_staff_review"});
  return json({ok:true,message:"Guardian relationship marked as school-verified. Parent portal access still requires a signed-in GKE account with a verified matching contact."});
 }
 if(action==="update-dispute"){
  if(!["owner","administrator","bursar"].includes(member.school_role))return json({error:"Only school owners, administrators or bursars can update a payment report."},403);
  const disputeId=clean(b.disputeId,80),nextStatus=clean(b.status,30),note=clean(b.resolutionNote,2000);
  if(!["in_review","resolved","rejected"].includes(nextStatus))return json({error:"Choose a valid report status."},400);
  if(["resolved","rejected"].includes(nextStatus)&&note.length<10)return json({error:"Enter a resolution note of at least 10 characters."},400);
  const existing=await env.GKE_DB.prepare("SELECT id FROM gke_school_disputes WHERE id=? AND school_id=?").bind(disputeId,schoolId).first();
  if(!existing)return json({error:"Payment report not found in this school."},404);
  await env.GKE_DB.prepare("UPDATE gke_school_disputes SET dispute_status=?,resolution_note=?,resolved_at=CASE WHEN ? IN ('resolved','rejected') THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NULL END,assigned_to=? WHERE id=? AND school_id=?").bind(nextStatus,note,nextStatus,a.id,disputeId,schoolId).run();
  await audit(env,schoolId,a.id,"school_dispute_updated","dispute",disputeId,{status:nextStatus,resolutionNote:note});
  return json({ok:true,message:"Payment report status updated."});
 }
 if(action==="record-offline-payment"){
  if(!["owner","administrator","bursar"].includes(member.school_role))return json({error:"Only school owners, administrators or bursars can record a school-received payment."},403);
  const studentId=clean(b.studentId,80),termId=clean(b.termId,80)||null,amount=Number(b.amount),currency=clean(b.currency||"NGN",3).toUpperCase(),reference=clean(b.receiptReference,100),description=clean(b.description||"School-recorded offline payment",180),receivedFrom=clean(b.receivedFrom,160),paymentMethod=clean(b.paymentMethod||"cash",30),paymentDate=clean(b.paymentDate,10),dateOk=/^\d{4}-\d{2}-\d{2}$/.test(paymentDate)&&(()=>{const [y,m,d]=paymentDate.split("-").map(Number),v=new Date(Date.UTC(y,m-1,d));return v.getUTCFullYear()===y&&v.getUTCMonth()===m-1&&v.getUTCDate()===d;})();
  if(!studentId||!termId||!Number.isSafeInteger(amount)||amount<1||amount>100000000000||!/^[A-Z]{3}$/.test(currency)||reference.length<3||receivedFrom.length<2||!dateOk||!["cash","pos","bank_transfer","cheque","other"].includes(paymentMethod))return json({error:"Enter the student, academic term, amount, currency, payment date, payer name, payment method and unique receipt reference."},400);
  const student=await env.GKE_DB.prepare("SELECT id FROM gke_students WHERE id=? AND school_id=?").bind(studentId,schoolId).first();
  if(!student)return json({error:"Student not found in this school."},404);
  if(!await env.GKE_DB.prepare("SELECT id FROM gke_school_terms WHERE id=? AND school_id=?").bind(termId,schoolId).first())return json({error:"Selected academic term does not belong to this school."},400);
  const entryId=id(),sourceReference="offline:"+reference;
  try{
   await env.GKE_DB.prepare("INSERT INTO gke_student_ledger_entries(id,school_id,student_id,term_id,source_type,source_reference,description,debit_minor,credit_minor,currency,recorded_by,payment_date,payment_received_from,payment_method) VALUES(?,?,?,?,'offline_payment',?,?,0,?,?,?,?,?,?)").bind(entryId,schoolId,studentId,termId,sourceReference,description,amount,currency,a.id,paymentDate,receivedFrom,paymentMethod).run();
   await audit(env,schoolId,a.id,"offline_payment_recorded","student_ledger_entry",entryId,{studentId,amountMinor:amount,currency,receiptReference:reference,paymentDate,receivedFrom,paymentMethod});
   return json({ok:true,message:"Offline payment recorded as a school-entered credit. It is not represented as a provider-confirmed online payment.",entryId},201);
  }catch{return json({error:"This receipt or bank reference may already have been recorded. No duplicate credit was created."},409);}
 }
 if(action==="assess-fees"){
  if(!["owner","administrator","bursar"].includes(member.school_role))return json({error:"Only school owners, administrators or bursars can assess fees."},403);
  const studentId=clean(b.studentId,80),termId=clean(b.termId,80)||null,requested=Array.isArray(b.feeItemIds)?[...new Set(b.feeItemIds.map(x=>clean(x,80)).filter(Boolean))].slice(0,100):[];
  const student=await env.GKE_DB.prepare("SELECT id,class_id FROM gke_students WHERE id=? AND school_id=? AND student_status='active'").bind(studentId,schoolId).first();
  if(!student)return json({error:"Student not found in this school."},404);
  if(!termId)return json({error:"Choose the academic term for these charges."},400);
  if(!await env.GKE_DB.prepare("SELECT id FROM gke_school_terms WHERE id=? AND school_id=?").bind(termId,schoolId).first())return json({error:"Selected term does not belong to this school."},400);
  const fees=requested.length
   ?await env.GKE_DB.prepare(`SELECT id,term_id,fee_name,fee_category,amount_minor,currency FROM gke_school_fee_items WHERE school_id=? AND is_active=1 AND id IN (${requested.map(()=>"?").join(",")}) AND (class_id IS NULL OR class_id=?) AND (term_id IS NULL OR term_id=?)`).bind(schoolId,...requested,student.class_id||"",termId).all()
   :await env.GKE_DB.prepare("SELECT id,term_id,fee_name,fee_category,amount_minor,currency FROM gke_school_fee_items WHERE school_id=? AND is_active=1 AND fee_type='compulsory' AND (class_id IS NULL OR class_id=?) AND (term_id IS NULL OR term_id=?)").bind(schoolId,student.class_id||"",termId).all();
  if(requested.length&&(fees.results||[]).length!==requested.length)return json({error:"One or more selected charges are unavailable for this student, class or term."},400);
  const batch=[];let count=0;const affectedChargeCurrencies=new Set();
  for(const fee of fees.results||[]){const effectiveTerm=fee.term_id||termId;affectedChargeCurrencies.add(effectiveTerm+"|"+fee.currency);const exists=await env.GKE_DB.prepare("SELECT id FROM gke_student_fee_assessments WHERE school_id=? AND student_id=? AND fee_item_id=? AND term_id IS ? AND assessment_status='active'").bind(schoolId,studentId,fee.id,effectiveTerm).first();if(exists)continue;const assessmentId=id();batch.push(
   env.GKE_DB.prepare("INSERT INTO gke_student_fee_assessments(id,school_id,student_id,fee_item_id,term_id,description,amount_minor,currency,created_by) VALUES(?,?,?,?,?,?,?,?,?)").bind(assessmentId,schoolId,studentId,fee.id,effectiveTerm,fee.fee_name,fee.amount_minor,fee.currency,a.id),
   env.GKE_DB.prepare("INSERT INTO gke_student_ledger_entries(id,school_id,student_id,term_id,source_type,source_reference,description,debit_minor,credit_minor,currency,recorded_by) VALUES(?,?,?,?,'assessment',?,?,?,0,?,?)").bind(id(),schoolId,studentId,effectiveTerm,assessmentId,fee.fee_name,fee.amount_minor,fee.currency,a.id)
  );
  count++;}
  for(const key of affectedChargeCurrencies){const [chargeTerm,chargeCurrency]=key.split("|");batch.push(...serviceChargeRefreshStatements(env.GKE_DB,schoolId,studentId,chargeTerm,chargeCurrency,a.id));}
  if(batch.length)batch.push(env.GKE_DB.prepare("INSERT INTO gke_school_audit_events(id,school_id,actor_account_id,event_type,entity_type,entity_id,metadata_json) VALUES(?,?,?,'student_fees_assessed','student',?,?)").bind(id(),schoolId,a.id,studentId,JSON.stringify({termId,feeCount:count,serviceChargeRate:0.02,serviceChargeAppliesTo:"all_assessed_school_charges",feeItemIds:(fees.results||[]).map(x=>x.id)})));
  if(batch.length){try{await env.GKE_DB.batch(batch);}catch{return json({error:"Fee assessment and its GKE service-charge update were not committed. No partial update was accepted; review the record and retry."},409);}}
  return json({ok:true,assessedFeeCount:count,serviceChargeRecalculated:true,message:"School charges assessed. The separate GKE 2% obligation was recalculated from all active assessed charges for this student and term; no GKE amount was added to the student ledger."});
 }
 return json({error:"Unknown SchoolPay action."},404);
}
