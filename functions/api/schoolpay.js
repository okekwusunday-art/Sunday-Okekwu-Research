const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const json=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:H});
import { getFounder, isSameOriginRequest } from "./_security.js";
const enc=new TextEncoder(),id=()=>crypto.randomUUID();
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const digest=async s=>b64(await crypto.subtle.digest("SHA-256",enc.encode(s)));
async function decryptAccountReference(value,secret,schoolId){
 const raw=Uint8Array.from(atob(secret.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-secret.length%4)%4)),x=>x.charCodeAt(0));
 if(raw.length!==32)throw new Error("GKE_SCHOOLPAY_ENCRYPTION_KEY must decode to exactly 32 bytes.");
 const encoded=String(value||""),bytes=Uint8Array.from(atob(encoded.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-encoded.length%4)%4)),x=>x.charCodeAt(0));
 const key=await crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["decrypt"]);
 const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes.slice(0,12),additionalData:enc.encode(schoolId)},key,bytes.slice(12));
 return new TextDecoder().decode(plain);
}
async function paystackRequest(path,secret,method="GET",body){
 const response=await fetch("https://api.paystack.co"+path,{method,headers:{authorization:"Bearer "+secret,accept:"application/json","content-type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});
 let payload={};try{payload=await response.json();}catch{}
 if(!response.ok||payload.status!==true)throw new Error(payload.message||"Paystack request failed.");
 return payload.data;
}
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
async function syncServiceChargeInstalments(env,schoolId,termId){
 const totals=await env.GKE_DB.prepare("SELECT currency,SUM(service_charge_minor) AS total_minor FROM gke_school_service_charge_earnings WHERE school_id=? AND term_id=? GROUP BY currency").bind(schoolId,termId).all();
 const statements=[];
 for(const row of totals.results||[]){
  const total=Number(row.total_minor||0),first=Math.round(total*.5),second=Math.round(total*.3),third=total-first-second;
  for(const [number,bps,target] of [[1,5000,first],[2,3000,second],[3,2000,third]]){
   statements.push(env.GKE_DB.prepare("INSERT INTO gke_school_service_charge_instalments(id,school_id,term_id,currency,instalment_number,percentage_basis_points,target_minor) VALUES(?,?,?,?,?,?,?) ON CONFLICT(school_id,term_id,currency,instalment_number) DO UPDATE SET target_minor=excluded.target_minor,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(id(),schoolId,termId,row.currency,number,bps,target));
  }
 }
 if(statements.length)await env.GKE_DB.batch(statements);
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
  const [terms,classes,students,fees,guardians,bankAccounts,disputes,ledgerSummary,offlinePayments,paymentOrders]=await Promise.all([
   env.GKE_DB.prepare("SELECT id,academic_session,term_name,starts_on,ends_on,resumes_on,term_status FROM gke_school_terms WHERE school_id=? ORDER BY starts_on DESC").bind(selected).all(),
   env.GKE_DB.prepare("SELECT id,class_name,campus_name FROM gke_school_classes WHERE school_id=? ORDER BY class_name").bind(selected).all(),
   env.GKE_DB.prepare("SELECT st.id,st.class_id,st.first_name,st.last_name,st.other_names,st.admission_reference,st.student_status,cl.class_name,ac.code_hint FROM gke_students st LEFT JOIN gke_school_classes cl ON cl.id=st.class_id LEFT JOIN gke_student_access_codes ac ON ac.student_id=st.id AND ac.code_status='active' WHERE st.school_id=? ORDER BY st.last_name,st.first_name").bind(selected).all(),
   env.GKE_DB.prepare("SELECT id,fee_name,fee_category,amount_minor,currency,fee_type,term_id,class_id,is_active FROM gke_school_fee_items WHERE school_id=? ORDER BY created_at DESC").bind(selected).all(),
   ["owner","administrator","registrar"].includes(selectedMembership.school_role)?env.GKE_DB.prepare("SELECT id,student_id,guardian_name,guardian_email,guardian_phone,relationship,verification_status FROM gke_student_guardians WHERE school_id=? ORDER BY created_at DESC").bind(selected).all():Promise.resolve({results:[]}),
   ["owner","administrator"].includes(selectedMembership.school_role)?env.GKE_DB.prepare("SELECT id,provider_name,masked_account_number,account_name,bank_name,currency,verification_status,is_active,paystack_subaccount_status,owner_authorized_at,created_at FROM gke_school_bank_accounts WHERE school_id=? ORDER BY created_at DESC").bind(selected).all():Promise.resolve({results:[]}),
   ["owner","administrator","bursar"].includes(selectedMembership.school_role)?env.GKE_DB.prepare("SELECT d.id,d.category,d.description,d.dispute_status,d.created_at,st.first_name,st.last_name FROM gke_school_disputes d LEFT JOIN gke_students st ON st.id=d.student_id WHERE d.school_id=? ORDER BY d.created_at DESC LIMIT 100").bind(selected).all():Promise.resolve({results:[]}),
   ["owner","administrator","bursar"].includes(selectedMembership.school_role)?env.GKE_DB.prepare("SELECT student_id,term_id,currency,SUM(CASE WHEN source_type='assessment' THEN debit_minor ELSE 0 END) AS assessed_minor,SUM(CASE WHEN source_type IN ('payment','offline_payment') THEN credit_minor ELSE 0 END) AS paid_minor,SUM(CASE WHEN source_type IN ('refund','reversal') THEN debit_minor ELSE 0 END) AS refunded_minor,SUM(CASE WHEN source_type='credit' THEN credit_minor ELSE 0 END) AS credit_minor,SUM(CASE WHEN source_type='adjustment' THEN debit_minor ELSE 0 END) AS adjustment_debit_minor,SUM(CASE WHEN source_type='adjustment' THEN credit_minor ELSE 0 END) AS adjustment_credit_minor FROM gke_student_ledger_entries WHERE school_id=? GROUP BY student_id,term_id,currency").bind(selected).all():Promise.resolve({results:[]}),
   ["owner","administrator","bursar"].includes(selectedMembership.school_role)?env.GKE_DB.prepare("SELECT le.id,le.student_id,le.term_id,le.description,le.credit_minor,le.currency,le.source_reference,le.payment_date,le.payment_received_from,le.payment_method,le.recorded_by,ac.display_name AS recorded_by_name,le.created_at,st.first_name,st.last_name FROM gke_student_ledger_entries le JOIN gke_students st ON st.id=le.student_id LEFT JOIN accounts ac ON ac.id=le.recorded_by WHERE le.school_id=? AND le.source_type='offline_payment' ORDER BY le.payment_date DESC,le.created_at DESC LIMIT 500").bind(selected).all():Promise.resolve({results:[]})
,
   ["owner","administrator","bursar"].includes(selectedMembership.school_role)?env.GKE_DB.prepare("SELECT o.id,o.student_id,o.term_id,o.provider,o.provider_reference,o.amount_minor,o.currency,o.purpose,o.order_status,o.provider_transaction_id,o.provider_fee_minor,o.provider_fee_status,o.provider_channel,o.school_net_minor,o.fee_bearer,o.created_at,o.paid_at,st.first_name,st.last_name,t.academic_session,t.term_name FROM gke_school_payment_orders o JOIN gke_students st ON st.id=o.student_id LEFT JOIN gke_school_terms t ON t.id=o.term_id WHERE o.school_id=? ORDER BY o.created_at DESC LIMIT 500").bind(selected).all():Promise.resolve({results:[]})
  ]);
  const serviceChargeLedger=["owner","administrator"].includes(selectedMembership.school_role)?await env.GKE_DB.prepare("SELECT lower(hex(randomblob(16))) AS id,e.student_id,e.term_id,e.currency,SUM(e.payment_amount_minor) AS assessed_base_minor,200 AS rate_basis_points,SUM(e.service_charge_minor) AS obligation_minor,MAX(e.created_at) AS updated_at,st.first_name,st.last_name,st.class_id,cl.class_name,t.academic_session,t.term_name FROM gke_school_service_charge_earnings e JOIN gke_students st ON st.id=e.student_id LEFT JOIN gke_school_classes cl ON cl.id=st.class_id JOIN gke_school_terms t ON t.id=e.term_id WHERE e.school_id=? GROUP BY e.student_id,e.term_id,e.currency ORDER BY t.academic_session DESC,t.term_name,cl.class_name,st.last_name,st.first_name").bind(selected).all():{results:[]};
  const serviceChargeSchedules=["owner","administrator"].includes(selectedMembership.school_role)?await env.GKE_DB.prepare("SELECT id,term_id,first_month_week,second_month_week,third_month_week,updated_at,owner_accepted_at,owner_accepted_by,accepted_terms_version FROM gke_school_service_charge_schedules WHERE school_id=? ORDER BY updated_at DESC").bind(selected).all():{results:[]};
  const serviceChargeInstalments=["owner","administrator"].includes(selectedMembership.school_role)?await env.GKE_DB.prepare("SELECT i.id,i.term_id,i.currency,i.instalment_number,i.percentage_basis_points,i.target_minor,COALESCE(SUM(CASE WHEN r.receipt_status='verified' THEN al.amount_minor ELSE 0 END),0) AS verified_minor,COALESCE(SUM(CASE WHEN r.receipt_status='pending' THEN al.amount_minor ELSE 0 END),0) AS pending_minor FROM gke_school_service_charge_instalments i LEFT JOIN gke_school_service_charge_allocations al ON al.instalment_id=i.id LEFT JOIN gke_school_service_charge_receipts r ON r.id=al.receipt_id WHERE i.school_id=? GROUP BY i.id ORDER BY i.term_id,i.currency,i.instalment_number").bind(selected).all():{results:[]};
  const serviceChargeReceipts=["owner","administrator"].includes(selectedMembership.school_role)?await env.GKE_DB.prepare("SELECT r.id,r.term_id,r.class_id,r.currency,r.amount_minor,r.payer_reference,r.payment_channel,r.evidence_note,r.receipt_status,r.charge_basis,r.instalment_id,i.instalment_number,r.created_at,r.reviewed_at,r.gke_bank_reference FROM gke_school_service_charge_receipts r LEFT JOIN gke_school_service_charge_instalments i ON i.id=r.instalment_id WHERE r.school_id=? ORDER BY r.created_at DESC LIMIT 100").bind(selected).all():{results:[]};
  const [ownerVerification,paymentAccounts,serviceChargeMandate]=await Promise.all([
   ["owner","administrator"].includes(selectedMembership.school_role)?env.GKE_DB.prepare("SELECT owner_full_name,owner_phone,masked_nin,verification_status,verification_provider,verified_at FROM gke_school_owner_verifications WHERE school_id=?").bind(selected).first():null,
   ["owner","administrator"].includes(selectedMembership.school_role)?env.GKE_DB.prepare("SELECT id,account_purpose,bank_name,masked_account_number,account_name,currency,account_selection,verification_status,is_active FROM gke_school_payment_accounts WHERE school_id=? ORDER BY created_at").bind(selected).all():{results:[]},
   ["owner","administrator"].includes(selectedMembership.school_role)?env.GKE_DB.prepare("SELECT provider_name,mandate_status,provider_reference,provider_authorised_at,owner_consent_at,last_provider_message FROM gke_school_service_charge_mandates WHERE school_id=?").bind(selected).first():null
  ]);
  const schoolAgreement=["owner","administrator"].includes(selectedMembership.school_role)?await env.GKE_DB.prepare("SELECT representative_name,commitment_percentage,monthly_payment_week,agreement_version,agreement_reference,accepted_at FROM gke_school_agreements WHERE school_id=?").bind(selected).first():null;
  return json({schools:schools.results||[],selectedSchoolId:selected,schoolRole:selectedMembership.school_role,schoolAgreement,terms:terms.results||[],classes:classes.results||[],students:students.results||[],fees:fees.results||[],guardians:guardians.results||[],bankAccounts:bankAccounts.results||[],disputes:disputes.results||[],ledgerSummary:ledgerSummary.results||[],offlinePayments:offlinePayments.results||[],paymentOrders:paymentOrders.results||[],serviceChargeLedger:serviceChargeLedger.results||[],serviceChargeReceipts:serviceChargeReceipts.results||[],serviceChargeSchedules:serviceChargeSchedules.results||[],serviceChargeInstalments:serviceChargeInstalments.results||[],ownerVerification,paymentAccounts:paymentAccounts.results||[],serviceChargeMandate,gkePaymentAccount:["owner","administrator"].includes(selectedMembership.school_role)&&env.GKE_SERVICE_CHARGE_BANK_NAME&&env.GKE_SERVICE_CHARGE_ACCOUNT_NAME&&env.GKE_SERVICE_CHARGE_ACCOUNT_NUMBER?{bankName:String(env.GKE_SERVICE_CHARGE_BANK_NAME),accountName:String(env.GKE_SERVICE_CHARGE_ACCOUNT_NAME),accountNumber:String(env.GKE_SERVICE_CHARGE_ACCOUNT_NUMBER),currency:String(env.GKE_SERVICE_CHARGE_CURRENCY||"NGN")}:null});
 }
 if(request.method!=="POST")return json({error:"Method not allowed."},405);
 let b;try{b=await request.json()}catch{return json({error:"Invalid JSON."},400)}
 const action=clean(b.action,60);
 if(action==="provision-school-paystack-subaccount"||action==="refresh-school-paystack-subaccount"){
  const founder=await getFounder(ctx);if(!founder)return json({error:"Only the verified GKE founder can provision a school's Paystack settlement route."},403);
  const targetSchoolId=clean(b.targetSchoolId,80),accountId=clean(b.collectionAccountId,80);
  if(!targetSchoolId||!accountId)return json({error:"School and collection-account references are required."},400);
  const record=await env.GKE_DB.prepare("SELECT ba.*,s.display_name,s.contact_email,s.contact_phone,s.verification_status AS school_verification_status,s.operating_status FROM gke_school_bank_accounts ba JOIN gke_schools s ON s.id=ba.school_id WHERE ba.id=? AND ba.school_id=?").bind(accountId,targetSchoolId).first();
  if(!record)return json({error:"The school's submitted settlement account was not found."},404);
  if(!record.owner_authorized_at||!record.owner_authorized_by)return json({error:"The school owner has not authorised Paystack settlement onboarding."},409);
  if(record.verification_status==="rejected"||record.verification_status==="suspended")return json({error:"This collection account is not eligible for provisioning."},409);
  if(record.school_verification_status!=="verified"||record.operating_status!=="active")return json({error:"GKE must verify and activate the school before creating its Paystack subaccount."},409);
  const secret=String(env.PAYSTACK_SECRET_KEY||"").trim();if(!secret)return json({error:"PAYSTACK_SECRET_KEY is not configured in Cloudflare."},503);
  const testMode=secret.startsWith("sk_test_");
  const provider=await env.GKE_DB.prepare("SELECT provider_status,secrets_configured FROM gke_payment_providers WHERE lower(provider_name)='paystack' LIMIT 1").first();
  const country=await env.GKE_DB.prepare("SELECT checkout_enabled FROM gke_country_profiles WHERE country_code='NG'").first();
  if(!testMode&&(!provider||provider.provider_status!=="approved"||Number(provider.secrets_configured)!==1||!country||Number(country.checkout_enabled)!==1))return json({error:"Live Paystack subaccount provisioning is disabled until GKE's Paystack integration and Nigeria checkout are approved."},503);
  let providerData;
  try{
   if(action==="refresh-school-paystack-subaccount"){
    if(!record.provider_subaccount_id)return json({error:"No Paystack subaccount ID exists yet. Provision the account first."},409);
    providerData=await paystackRequest("/subaccount/"+encodeURIComponent(record.provider_subaccount_id),secret);
   }else{
    if(record.provider_recipient_code)return json({error:"A Paystack subaccount code is already recorded. Use the refresh action to check its verification status."},409);
    const encryptionKey=String(env.GKE_SCHOOLPAY_ENCRYPTION_KEY||"").trim();if(!encryptionKey)return json({error:"The SchoolPay encryption key is unavailable. No bank details were decrypted."},503);
    const accountNumber=await decryptAccountReference(record.encrypted_account_reference,encryptionKey,targetSchoolId);
    providerData=await paystackRequest("/subaccount",secret,"POST",{
     business_name:record.display_name,settlement_bank:record.settlement_bank_code,account_number:accountNumber,percentage_charge:0,
     description:"SchoolPay direct settlement for "+record.display_name+"; school bears Paystack processing fees.",
     primary_contact_email:record.contact_email,primary_contact_name:record.account_name,primary_contact_phone:record.contact_phone
    });
   }
  }catch(error){return json({error:"Paystack could not provision or verify this school subaccount: "+String(error.message||"Provider error")},502);}
  const subaccountCode=String(providerData.subaccount_code||record.provider_recipient_code||""),subaccountId=String(providerData.id||record.provider_subaccount_id||"");
  const verified=providerData.is_verified===true;
  if(!subaccountCode||!subaccountId)return json({error:"Paystack did not return a usable school subaccount reference. The account remains inactive."},502);
  await env.GKE_DB.prepare("UPDATE gke_school_bank_accounts SET provider_name='paystack',provider_recipient_code=?,provider_subaccount_id=?,paystack_subaccount_status=?,verification_status=?,is_active=?,verified_at=CASE WHEN ?=1 THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE verified_at END WHERE id=? AND school_id=?").bind(subaccountCode,subaccountId,verified?"verified":"pending",verified?"verified":"pending",verified?1:0,verified?1:0,accountId,targetSchoolId).run();
  await audit(env,targetSchoolId,founder.id,verified?"school_paystack_subaccount_verified":"school_paystack_subaccount_pending","collection_account",accountId,{subaccountCode,subaccountId,verified,feeBearer:"school_subaccount",schoolReceivesPercentage:100});
  return json({ok:true,verified,subaccountStatus:verified?"verified":"pending",message:verified?"Paystack has verified the school's subaccount. The route is active for checkout; the school receives the settlement net of Paystack's actual processing fee.":"Paystack created the school's subaccount but has not marked it verified. Checkout remains disabled until provider verification is confirmed.",subaccountCode});
 }

 if(action==="verify-gke-remittance"||action==="reject-gke-remittance"){
  const founder=await getFounder(ctx);
  if(!founder)return json({error:"Only the verified GKE founder can verify GKE bank receipts."},403);
  const receiptId=clean(b.receiptId,80),bankReference=clean(b.gkeBankReference,120);
  if(!receiptId||bankReference.length<3)return json({error:"Enter the receipt and matching GKE bank statement reference."},400);
  const receipt=await env.GKE_DB.prepare("SELECT r.*,s.affiliate_account_id FROM gke_school_service_charge_receipts r JOIN gke_schools s ON s.id=r.school_id WHERE r.id=?").bind(receiptId).first();
  if(!receipt)return json({error:"GKE remittance submission not found."},404);
  if(receipt.receipt_status!=="pending")return json({error:"This submission has already been reviewed."},409);
  if(action==="reject-gke-remittance"){
   await env.GKE_DB.prepare("UPDATE gke_school_service_charge_receipts SET receipt_status='rejected',reviewed_by=?,reviewed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),gke_bank_reference=? WHERE id=? AND receipt_status='pending'").bind(a.id,bankReference,receiptId).run();
   await audit(env,receipt.school_id,a.id,"gke_service_charge_receipt_rejected","gke_service_charge_receipt",receiptId,{gkeBankReference:bankReference});
   return json({ok:true,receiptStatus:"rejected",message:"Submission rejected. No amount was credited and no affiliate commission was created."});
  }
  const batch=[env.GKE_DB.prepare("UPDATE gke_school_service_charge_receipts SET receipt_status='verified',reviewed_by=?,reviewed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),gke_bank_reference=? WHERE id=? AND receipt_status='pending'").bind(a.id,bankReference,receiptId)];
  const commissionMinor=receipt.affiliate_account_id?Math.round(Number(receipt.amount_minor)*0.05):0;
  if(receipt.affiliate_account_id)batch.push(env.GKE_DB.prepare("INSERT INTO gke_affiliate_commissions(id,affiliate_account_id,school_id,receipt_id,commission_rate_basis_points,commission_base_minor,commission_minor,currency,commission_status) VALUES(?,?,?,?,500,?,?,?,'payable')").bind(id(),receipt.affiliate_account_id,receipt.school_id,receiptId,receipt.amount_minor,commissionMinor,receipt.currency));
  try{await env.GKE_DB.batch(batch);await audit(env,receipt.school_id,a.id,"gke_service_charge_receipt_verified","gke_service_charge_receipt",receiptId,{amountMinor:receipt.amount_minor,currency:receipt.currency,affiliateCommissionMinor:commissionMinor,gkeBankReference:bankReference});return json({ok:true,receiptStatus:"verified",commissionMinor,currency:receipt.currency,message:receipt.affiliate_account_id?"GKE receipt verified. The referred affiliate's 5% commission has been recorded as payable.":"GKE receipt verified. No affiliate commission applies because this school has no recorded affiliate attribution."});}catch{return json({error:"Receipt verification could not be completed. Check whether it was already processed."},409);}
 }
 if(action==="create-school"){
  const legal=clean(b.legalName,160),display=clean(b.displayName||b.legalName,160),phone=clean(b.phone,30),contactEmail=clean(b.contactEmail,254).toLowerCase(),ownerName=clean(b.ownerFullName,160),ownerPhone=clean(b.ownerPhone,30),nin=clean(b.ownerNin,11).replace(/\D/g,""),consent=b.registrationConsent===true,agreementAcceptance=b.agreementAcceptance===true,commitmentPercentage=Number(b.commitmentPercentage),monthlyPaymentWeek=Number(b.monthlyPaymentWeek),agreementVersion="GKE-SCHOOL-PARTICIPATION-2027-01-v1",agreementId=id(),agreementReference="GKE-AGR-"+randomCode(10),agreementAcceptedAt=new Date().toISOString(),affiliateCode=clean(b.affiliateCode,32).toUpperCase();
  const bankName=clean(b.schoolBankName,120),bankCode=clean(b.schoolBankCode,12),accountName=clean(b.schoolAccountName,160),accountNumber=clean(b.schoolAccountNumber,10).replace(/\D/g,""),currency=clean(b.schoolCurrency||"NGN",3).toUpperCase();
  const onlineChoice=clean(b.onlineAccountChoice,30)||"same_as_account1",serviceChoice=clean(b.serviceDebitChoice,30)||"same_as_account1";
  if(legal.length<2||display.length<2||ownerName.length<2||!/^[0-9]{11}$/.test(nin)||!/^\+?[0-9 ()-]{7,24}$/.test(phone)||!/^\+?[0-9 ()-]{7,24}$/.test(ownerPhone)||(contactEmail&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail))||bankName.length<2||!/^[0-9]{2,8}$/.test(bankCode)||accountName.length<2||!/^[0-9]{10}$/.test(accountNumber)||!/^[A-Z]{3}$/.test(currency)||!consent||!agreementAcceptance||![20,30,50].includes(commitmentPercentage)||!Number.isInteger(monthlyPaymentWeek)||monthlyPaymentWeek<1||monthlyPaymentWeek>4)return json({error:"Complete all required details, select one commitment percentage (50%, 30% or 20%) and one monthly payment week, and accept the School Participation Agreement."},400);
  if(!["same_as_account1","alternative"].includes(onlineChoice)||!["same_as_account1","same_as_account2","alternative"].includes(serviceChoice))return json({error:"Choose valid account arrangements."},400);
  const online=onlineChoice==="alternative"?{bankName:clean(b.onlineBankName,120),bankCode:clean(b.onlineBankCode,12),accountName:clean(b.onlineAccountName,160),accountNumber:clean(b.onlineAccountNumber,10).replace(/\D/g,""),currency:clean(b.onlineCurrency||"NGN",3).toUpperCase()}:{bankName,bankCode,accountName,accountNumber,currency};
  if(online.bankName.length<2||!/^[0-9]{2,8}$/.test(online.bankCode)||online.accountName.length<2||!/^[0-9]{10}$/.test(online.accountNumber)||!/^[A-Z]{3}$/.test(online.currency))return json({error:"Complete all alternative Account 2 details, including its bank code, account name and 10-digit account number."},400);
  const service=serviceChoice==="alternative"?{bankName:clean(b.serviceBankName,120),bankCode:clean(b.serviceBankCode,12),accountName:clean(b.serviceAccountName,160),accountNumber:clean(b.serviceAccountNumber,10).replace(/\D/g,""),currency:clean(b.serviceCurrency||"NGN",3).toUpperCase()}:serviceChoice==="same_as_account2"?online:{bankName,bankCode,accountName,accountNumber,currency};
  if(service.bankName.length<2||service.accountName.length<2||!/^[0-9]{10}$/.test(service.accountNumber)||!/^[A-Z]{3}$/.test(service.currency)||(service.bankCode&&!/^[0-9]{2,8}$/.test(service.bankCode)))return json({error:"Complete all alternative Account 3 details, including bank, account name and 10-digit account number."},400);
  const encryptionKey=String(env.GKE_SCHOOLPAY_ENCRYPTION_KEY||"").trim();if(!encryptionKey)return json({error:"Secure registration is not ready: GKE's encryption key is not configured. No NIN or bank details were stored. Please contact GKE support."},503);
  const schoolId=id(),schoolCode="GKS-"+randomCode(8);let ninEncrypted,schoolEncrypted,onlineEncrypted,serviceEncrypted;
  try{[ninEncrypted,schoolEncrypted,onlineEncrypted,serviceEncrypted]=await Promise.all([encryptAccountReference(nin,encryptionKey,schoolId),encryptAccountReference(accountNumber,encryptionKey,schoolId),encryptAccountReference(online.accountNumber,encryptionKey,schoolId),encryptAccountReference(service.accountNumber,encryptionKey,schoolId)]);}catch{return json({error:"Secure registration encryption failed. No school, NIN or bank details were stored."},503);}
  let affiliateAccountId=null;if(affiliateCode){const ref=await env.GKE_DB.prepare("SELECT c.account_id FROM affiliate_codes c JOIN accounts a ON a.id=c.account_id JOIN account_roles ar ON ar.account_id=a.id AND ar.role='affiliate' WHERE c.referral_code=? COLLATE NOCASE AND a.account_status='active'").bind(affiliateCode).first();if(ref)affiliateAccountId=ref.account_id;}
  const ownerVerificationId=id(),directAccountId=id(),serviceAccountId=id(),onlineAccountId=id(),legacyOnlineId=id(),mandateId=id(),maskedNin="•••••••"+nin.slice(-4);
  try{await env.GKE_DB.batch([
   env.GKE_DB.prepare("INSERT INTO gke_schools(id,school_code,owner_account_id,legal_name,display_name,country_code,state_region,address,contact_email,contact_phone,affiliate_account_id,affiliate_referral_code) VALUES(?,?,?,?,?,'NG','','',?,?,?,?)").bind(schoolId,schoolCode,a.id,legal,display,contactEmail||a.email,phone,affiliateAccountId,affiliateAccountId?affiliateCode:null),
   env.GKE_DB.prepare("INSERT INTO gke_school_users(id,school_id,account_id,school_role) VALUES(?,?,?,'owner')").bind(id(),schoolId,a.id),
   env.GKE_DB.prepare("INSERT INTO gke_school_owner_verifications(id,school_id,owner_account_id,owner_full_name,owner_phone,encrypted_nin,masked_nin,verification_status) VALUES(?,?,?,?,?,?,?,'pending')").bind(ownerVerificationId,schoolId,a.id,ownerName,ownerPhone,ninEncrypted,maskedNin),
   env.GKE_DB.prepare("INSERT INTO gke_school_payment_accounts(id,school_id,account_purpose,bank_name,bank_code,encrypted_account_reference,masked_account_number,account_name,currency,account_selection,verification_status,created_by) VALUES(?,?,'direct_transfer',?,?,?,?,?,?,'primary','pending',?)").bind(directAccountId,schoolId,bankName,bankCode,schoolEncrypted,"••••"+accountNumber.slice(-4),accountName,currency,a.id),
   env.GKE_DB.prepare("INSERT INTO gke_school_bank_accounts(id,school_id,provider_name,encrypted_account_reference,masked_account_number,account_name,bank_name,currency,verification_status,is_active,created_by,settlement_bank_code,owner_authorized_at,owner_authorized_by,paystack_subaccount_status) VALUES(?,?,'paystack',?,?,?,?,?,'pending',0,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now'),?,'not_created')").bind(legacyOnlineId,schoolId,onlineEncrypted,"••••"+online.accountNumber.slice(-4),online.accountName,online.bankName,online.currency,a.id,online.bankCode,a.id),
   env.GKE_DB.prepare("INSERT INTO gke_school_payment_accounts(id,school_id,account_purpose,bank_name,bank_code,encrypted_account_reference,masked_account_number,account_name,currency,account_selection,verification_status,created_by) VALUES(?,?,'online_settlement',?,?,?,?,?,?,?,'pending',?)").bind(onlineAccountId,schoolId,online.bankName,online.bankCode,onlineEncrypted,"••••"+online.accountNumber.slice(-4),online.accountName,online.currency,onlineChoice,a.id),
   env.GKE_DB.prepare("INSERT INTO gke_school_payment_accounts(id,school_id,account_purpose,bank_name,bank_code,encrypted_account_reference,masked_account_number,account_name,currency,account_selection,verification_status,created_by) VALUES(?,?,'service_charge_debit',?,?,?,?,?,?,?,'pending',?)").bind(serviceAccountId,schoolId,service.bankName,service.bankCode||"",serviceEncrypted,"••••"+service.accountNumber.slice(-4),service.accountName,service.currency,serviceChoice,a.id),
   env.GKE_DB.prepare("INSERT INTO gke_school_service_charge_mandates(id,school_id,payment_account_id,provider_name,mandate_status,owner_consent_at,owner_consent_by) VALUES(?,?,?,'not_selected','awaiting_provider_selection',strftime('%Y-%m-%dT%H:%M:%fZ','now'),?)").bind(mandateId,schoolId,serviceAccountId,a.id),
   env.GKE_DB.prepare("INSERT INTO gke_school_agreements(id,school_id,representative_name,commitment_percentage,monthly_payment_week,agreement_version,agreement_reference,accepted_at,accepted_by_account_id) VALUES(?,?,?,?,?,?,?,?,?)").bind(agreementId,schoolId,ownerName,commitmentPercentage,monthlyPaymentWeek,agreementVersion,agreementReference,agreementAcceptedAt,a.id)
  ]);await audit(env,schoolId,a.id,"school_created_with_payment_authorisation","school",schoolId,{schoolCode,ownerIdentityStatus:"pending_provider_verification",directTransferAccountStatus:"pending_verification",onlineSettlementAccountStatus:"pending_verification",serviceChargeDebitAccountStatus:"pending_verification",serviceChargeMandateStatus:"awaiting_provider_selection",ownerConsentRecorded:true,serviceChargeRateBasisPoints:200,instalmentAllocation:[50,30,20]});return json({ok:true,school:{id:schoolId,schoolCode,displayName:display,verificationStatus:"pending",operatingStatus:"setup"},agreement:{schoolName:display,representativeName:ownerName,commitmentPercentage,monthlyPaymentWeek,agreementVersion,agreementReference,acceptedAt:agreementAcceptedAt},verification:{owner:"pending",schoolFeeAccount:"pending",onlineSettlementAccount:"pending",serviceChargeDebitAccount:"pending"},mandate:{status:"awaiting_provider_selection"},message:"School registration received. Owner and bank verification records have been created. The service-charge mandate consent is recorded; GKE must select and configure an approved mandate provider before an external authorisation request can be sent. No debit is enabled."},201);}catch{return json({error:"School registration could not be completed. No payment route was activated. Check for an existing school record or contact GKE support."},409);}
 }
 const schoolId=clean(b.schoolId,80);if(!schoolId)return json({error:"School ID is required."},400);
 const member=await membership(env,schoolId,a.id,["owner","administrator","registrar","bursar"]);if(!member)return json({error:"You do not have permission to manage this school."},403);
 if(action==="save-gke-instalment-schedule"){
  if(!["owner","administrator"].includes(member.school_role))return json({error:"Only the school owner or administrator can set GKE instalment collection weeks."},403);
  const termId=clean(b.termId,80),first=Number(b.firstMonthWeek),second=Number(b.secondMonthWeek),third=Number(b.thirdMonthWeek);
  if(!termId||![first,second,third].every(x=>Number.isInteger(x)&&x>=1&&x<=5))return json({error:"Choose one collection week from 1 to 5 for each of the first, second and third months."},400);
  if(!await env.GKE_DB.prepare("SELECT id FROM gke_school_terms WHERE id=? AND school_id=?").bind(termId,schoolId).first())return json({error:"The selected term does not belong to this school."},400);
  const consent=await env.GKE_DB.prepare("SELECT owner_consent_at,owner_consent_by FROM gke_school_service_charge_mandates WHERE school_id=? AND mandate_status NOT IN ('cancelled','rejected')").bind(schoolId).first();
  if(!consent)return json({error:"The owner's registration consent is missing. Contact GKE support; a second approval is not required."},409);
  const existing=await env.GKE_DB.prepare("SELECT id FROM gke_school_service_charge_schedules WHERE school_id=? AND term_id=?").bind(schoolId,termId).first();
  const scheduleId=existing?.id||id();
  await env.GKE_DB.prepare("INSERT INTO gke_school_service_charge_schedules(id,school_id,term_id,first_month_week,second_month_week,third_month_week,created_by,updated_at,owner_accepted_at,owner_accepted_by,accepted_terms_version) VALUES(?,?,?,?,?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now'),?,?,'GKE-SCHOOLPAY-50-30-20-v1') ON CONFLICT(school_id,term_id) DO UPDATE SET first_month_week=excluded.first_month_week,second_month_week=excluded.second_month_week,third_month_week=excluded.third_month_week,created_by=excluded.created_by,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),owner_accepted_at=excluded.owner_accepted_at,owner_accepted_by=excluded.owner_accepted_by,accepted_terms_version=excluded.accepted_terms_version").bind(scheduleId,schoolId,termId,first,second,third,a.id,consent.owner_consent_at,consent.owner_consent_by).run();
  await syncServiceChargeInstalments(env,schoolId,termId);
  await audit(env,schoolId,a.id,"gke_service_charge_schedule_saved","gke_school_service_charge_schedule",scheduleId,{termId,firstMonthWeek:first,secondMonthWeek:second,thirdMonthWeek:third,registrationConsentReused:true});
  return json({ok:true,scheduleId,message:"The collection-week plan is saved under the owner's single registration consent. No second GKE approval is required."});
 }
 if(action==="accept-gke-instalment-schedule"){
  if(member.school_role!=="owner")return json({error:"Only the registered school owner can formally accept the GKE 50% / 30% / 20% arrangement."},403);
  if(b.accepted!==true)return json({error:"Explicit owner acceptance is required."},400);
  const termId=clean(b.termId,80),version="GKE-SCHOOLPAY-50-30-20-v1";
  const schedule=await env.GKE_DB.prepare("SELECT id,first_month_week,second_month_week,third_month_week FROM gke_school_service_charge_schedules WHERE school_id=? AND term_id=?").bind(schoolId,termId).first();
  if(!schedule)return json({error:"Save the three collection weeks before accepting the instalment arrangement."},409);
  await env.GKE_DB.prepare("UPDATE gke_school_service_charge_schedules SET owner_accepted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),owner_accepted_by=?,accepted_terms_version=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(a.id,version,schedule.id).run();
  await audit(env,schoolId,a.id,"gke_service_charge_terms_accepted","gke_school_service_charge_schedule",schedule.id,{termId,version,allocation:[50,30,20],firstMonthWeek:schedule.first_month_week,secondMonthWeek:schedule.second_month_week,thirdMonthWeek:schedule.third_month_week,manualRemittance:true,noAutomaticDebit:true});
  return json({ok:true,message:"The school owner’s acceptance of the 50% / 30% / 20% arrangement has been recorded with the account and timestamp."});
 }
 if(action==="submit-gke-remittance"){
  if(!["owner","administrator"].includes(member.school_role))return json({error:"Only the school owner or administrator can submit a GKE remittance."},403);
  const termId=clean(b.termId,80),classId=clean(b.classId,80),currency=clean(b.currency||"NGN",3).toUpperCase(),amount=Number(b.amountMinor),reference=clean(b.payerReference,120),channel=clean(b.paymentChannel||"bank_transfer",30),note=clean(b.evidenceNote,500),instalmentNumber=Number(b.instalmentNumber);
  if(!termId||!Number.isSafeInteger(amount)||amount<1||!/^[A-Z]{3}$/.test(currency)||reference.length<3||!["bank_transfer","pos","other"].includes(channel)||![1,2,3].includes(instalmentNumber))return json({error:"Enter the term, instalment, amount, currency, transfer reference and payment channel."},400);
  if(!await env.GKE_DB.prepare("SELECT id FROM gke_school_terms WHERE id=? AND school_id=?").bind(termId,schoolId).first())return json({error:"The selected term does not belong to this school."},400);
  if(classId&&!await env.GKE_DB.prepare("SELECT id FROM gke_school_classes WHERE id=? AND school_id=?").bind(classId,schoolId).first())return json({error:"The selected class does not belong to this school."},400);
  const schedule=await env.GKE_DB.prepare("SELECT owner_accepted_at FROM gke_school_service_charge_schedules WHERE school_id=? AND term_id=?").bind(schoolId,termId).first();
  if(!schedule?.owner_accepted_at)return json({error:"The school owner must formally accept the 50% / 30% / 20% instalment arrangement before remittance can be allocated."},409);
  await syncServiceChargeInstalments(env,schoolId,termId);
  const instalment=await env.GKE_DB.prepare("SELECT * FROM gke_school_service_charge_instalments WHERE school_id=? AND term_id=? AND currency=? AND instalment_number=?").bind(schoolId,termId,currency,instalmentNumber).first();
  if(!instalment)return json({error:"No GKE service-charge obligation exists for this instalment and currency yet."},409);
  const allocation=await env.GKE_DB.prepare("SELECT COALESCE(SUM(CASE WHEN r.receipt_status IN ('pending','verified') THEN al.amount_minor ELSE 0 END),0) AS committed FROM gke_school_service_charge_allocations al JOIN gke_school_service_charge_receipts r ON r.id=al.receipt_id WHERE al.instalment_id=?").bind(instalment.id).first();
  const outstanding=Math.max(0,Number(instalment.target_minor||0)-Number(allocation?.committed||0));
  if(amount>outstanding)return json({error:"The amount exceeds this instalment’s remaining balance after pending and verified submissions. Choose the correct instalment or enter the remaining amount."},400);
  const receiptId=id(),allocationId=id();
  try{
   await env.GKE_DB.batch([
    env.GKE_DB.prepare("INSERT INTO gke_school_service_charge_receipts(id,school_id,term_id,class_id,currency,amount_minor,payer_reference,payment_channel,evidence_note,submitted_by,charge_basis,instalment_id) VALUES(?,?,?,?,?,?,?,?,?,?,'verified_receipts',?)").bind(receiptId,schoolId,termId,classId||null,currency,amount,reference,channel,note,a.id,instalment.id),
    env.GKE_DB.prepare("INSERT INTO gke_school_service_charge_allocations(id,receipt_id,instalment_id,amount_minor) VALUES(?,?,?,?)").bind(allocationId,receiptId,instalment.id,amount)
   ]);
   await audit(env,schoolId,a.id,"gke_service_charge_receipt_submitted","gke_school_service_charge_receipt",receiptId,{amountMinor:amount,currency,termId,instalmentNumber,instalmentId:instalment.id,channel});
   return json({ok:true,receiptId,receiptStatus:"pending",instalmentNumber,message:"Your remittance has been allocated to instalment "+instalmentNumber+" and is pending GKE verification. It reduces that instalment only after cleared funds are independently confirmed."},201);
  }catch{return json({error:"This payment reference may already have been submitted, or its allocation could not be saved. No duplicate allocation was created."},409);}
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
  try{await env.GKE_DB.batch(batch);await audit(env,schoolId,a.id,"student_created_and_code_issued","student",studentId,{classId,assessedFeeCount:(fees.results||[]).length,guardianAdded:hasGuardian,codeHint:rawCode.slice(-4)});return json({ok:true,student:{id:studentId,firstName:first,lastName:last,classId},studentPaymentCode:rawCode,assessedFeeCount:(fees.results||[]).length,codeNotice:"Copy or print this code now and share it privately with the parent/guardian. The full code is shown only once."+(termId?"":" No fee assessment was created because no academic term was selected; apply the charges from the fee-assessment section after selecting the correct term.")},201);}catch{return json({error:"Student record could not be saved. Check for a duplicate admission reference or fee configuration."},409);}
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
  const bankName=clean(b.bankName,120),bankCode=clean(b.bankCode,12),accountName=clean(b.accountName,160),accountNumber=clean(b.accountNumber,34).replace(/[^0-9]/g,""),currency=clean(b.currency||"NGN",3).toUpperCase(),authorised=b.paystackAuthorisation===true;
  if(bankName.length<2||!/^\d{2,8}$/.test(bankCode)||accountName.length<2||accountNumber.length<8||accountNumber.length>34||!/^[A-Z]{3}$/.test(currency)||!authorised)return json({error:"Enter the bank name, Paystack bank code, account name, account number and currency, then confirm the Paystack settlement authorisation."},400);
  const secret=String(env.GKE_SCHOOLPAY_ENCRYPTION_KEY||"").trim();
  if(!secret)return json({error:"Secure collection-account storage is not configured yet. GKE must first add the SchoolPay encryption key in Cloudflare Pages secrets. No bank details were stored."},503);
  let encrypted;try{encrypted=await encryptAccountReference(accountNumber,secret,schoolId);}catch{return json({error:"The SchoolPay encryption key is invalid. No bank details were stored."},503);}
  const recordId=id(),masked="••••"+accountNumber.slice(-4);
  try{
   await env.GKE_DB.prepare("INSERT INTO gke_school_bank_accounts(id,school_id,provider_name,encrypted_account_reference,masked_account_number,account_name,bank_name,currency,verification_status,is_active,created_by,settlement_bank_code,owner_authorized_at,owner_authorized_by,paystack_subaccount_status) VALUES(?,?,'paystack',?,?,?,?,?,'pending',0,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now'),?,'not_created')").bind(recordId,schoolId,encrypted,masked,accountName,bankName,currency,a.id,bankCode,a.id).run();
   await audit(env,schoolId,a.id,"school_paystack_settlement_authorised","collection_account",recordId,{bankName,bankCode,accountName,maskedAccountNumber:masked,currency,authorisationRecorded:true});
   return json({ok:true,message:"The school settlement account and Paystack authorisation have been securely submitted. GKE must verify the school and provision the Paystack subaccount before online collection can be activated."},201);
  }catch{return json({error:"The collection-account submission could not be saved. No payment route was activated."},409);}
 }
 if(action==="edit-school-record"){
  const type=clean(b.recordType,30),recordId=clean(b.recordId,80);
  if(!recordId)return json({error:"Record ID is required."},400);
  const roles={student:["owner","administrator","registrar"],guardian:["owner","administrator","registrar"],class:["owner","administrator","registrar"],term:["owner","administrator","registrar"],fee:["owner","administrator","registrar","bursar"]};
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
  if(!await env.GKE_DB.prepare("SELECT id FROM gke_students WHERE id=? AND school_id=?").bind(studentId,schoolId).first())return json({error:"Student not found in this school."},404);
  if(!await env.GKE_DB.prepare("SELECT id FROM gke_school_terms WHERE id=? AND school_id=?").bind(termId,schoolId).first())return json({error:"Selected academic term does not belong to this school."},400);
  const entryId=id(),sourceReference="offline:"+reference,chargeMinor=Math.round(amount*0.02);
  try{
   await env.GKE_DB.batch([
    env.GKE_DB.prepare("INSERT INTO gke_student_ledger_entries(id,school_id,student_id,term_id,source_type,source_reference,description,debit_minor,credit_minor,currency,recorded_by,payment_date,payment_received_from,payment_method) VALUES(?,?,?,?,'offline_payment',?,?,0,?,?,?,?,?,?)").bind(entryId,schoolId,studentId,termId,sourceReference,description,amount,currency,a.id,paymentDate,receivedFrom,paymentMethod),
    env.GKE_DB.prepare("INSERT INTO gke_school_service_charge_earnings(id,school_id,student_id,term_id,payment_entry_id,payment_source_reference,payment_amount_minor,rate_basis_points,service_charge_minor,currency,payment_channel,verification_source,verified_by) VALUES(?,?,?,?,?,?,?,200,?,?,?,'school_confirmed',?)").bind(id(),schoolId,studentId,termId,entryId,sourceReference,amount,chargeMinor,currency,paymentMethod,a.id)
   ]);
   await audit(env,schoolId,a.id,"offline_payment_recorded","student_ledger_entry",entryId,{studentId,amountMinor:amount,currency,receiptReference:reference,paymentDate,receivedFrom,paymentMethod,gkeServiceChargeMinor:chargeMinor});
   return json({ok:true,message:"School-received payment recorded. GKE's separate 2% charge has been earned on this actual receipt; it is not added to the parent balance.",entryId,gkeServiceChargeMinor:chargeMinor},201);
  }catch{return json({error:"This receipt or bank reference may already have been recorded. No duplicate credit or GKE service charge was created."},409);}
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
  const batch=[];let count=0;
  for(const fee of fees.results||[]){const effectiveTerm=fee.term_id||termId;const exists=await env.GKE_DB.prepare("SELECT id FROM gke_student_fee_assessments WHERE school_id=? AND student_id=? AND fee_item_id=? AND term_id IS ? AND assessment_status='active'").bind(schoolId,studentId,fee.id,effectiveTerm).first();if(exists)continue;const assessmentId=id();batch.push(
   env.GKE_DB.prepare("INSERT INTO gke_student_fee_assessments(id,school_id,student_id,fee_item_id,term_id,description,amount_minor,currency,created_by) VALUES(?,?,?,?,?,?,?,?,?)").bind(assessmentId,schoolId,studentId,fee.id,effectiveTerm,fee.fee_name,fee.amount_minor,fee.currency,a.id),
   env.GKE_DB.prepare("INSERT INTO gke_student_ledger_entries(id,school_id,student_id,term_id,source_type,source_reference,description,debit_minor,credit_minor,currency,recorded_by) VALUES(?,?,?,?,'assessment',?,?,?,0,?,?)").bind(id(),schoolId,studentId,effectiveTerm,assessmentId,fee.fee_name,fee.amount_minor,fee.currency,a.id)
  );
  count++;}
  if(batch.length)await env.GKE_DB.batch(batch);for(const key of affectedChargeCurrencies){const [chargeTerm,chargeCurrency]=key.split("|");}await audit(env,schoolId,a.id,"student_fees_assessed","student",studentId,{termId,feeCount:count,serviceChargePolicy:"2_percent_of_actual_verified_receipts",feeItemIds:(fees.results||[]).map(x=>x.id)});return json({ok:true,assessedFeeCount:count,serviceChargeRecalculated:false,message:"School charges assessed. GKE's separate 2% is earned only when money is actually received and verified; no GKE amount is added to the student ledger."});
 }
 return json({error:"Unknown SchoolPay action."},404);
}
