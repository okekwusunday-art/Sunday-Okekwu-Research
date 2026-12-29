const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const json=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:H});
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
async function refreshServiceChargeObligation(env,schoolId,studentId,termId,currency,actor){
 if(!termId)return;
 const total=await env.GKE_DB.prepare("SELECT COALESCE(SUM(amount_minor),0) AS assessed_minor FROM gke_student_fee_assessments WHERE school_id=? AND student_id=? AND term_id=? AND currency=? AND assessment_status IN ('active','adjusted')").bind(schoolId,studentId,termId,currency).first();
 const assessed=Number(total?.assessed_minor||0),charge=Math.round(assessed*0.02);
 await env.GKE_DB.prepare("INSERT INTO gke_school_service_charge_obligations(id,school_id,student_id,term_id,currency,assessed_base_minor,rate_basis_points,obligation_minor,last_updated_by) VALUES(?,?,?,?,?,?,200,?,?) ON CONFLICT(school_id,student_id,term_id,currency) DO UPDATE SET assessed_base_minor=excluded.assessed_base_minor,rate_basis_points=200,obligation_minor=excluded.obligation_minor,last_updated_by=excluded.last_updated_by,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(id(),schoolId,studentId,termId,currency,assessed,charge,actor).run();
}
export async function onRequest(ctx){
 const {request,env}=ctx;if(!env.GKE_DB)return json({error:"SchoolPay database is unavailable."},503);
 const u=new URL(request.url);if(request.headers.get("Origin")&&request.headers.get("Origin")!==u.origin)return json({error:"Request origin rejected."},403);
 const a=await account(ctx);if(!a)return json({error:"Sign in to your GKE account before using SchoolPay."},401);
 if(request.method==="GET"&&u.searchParams.get("action")==="founder-schoolpay-review-queue"){
  const roles=await env.GKE_DB.prepare("SELECT role FROM account_roles WHERE account_id=?").bind(a.id).all();
  const token=cookie(request),sessionHash=token?await digest(token):"";
  const session=await env.GKE_DB.prepare("SELECT 1 AS ok FROM auth_sessions WHERE token_hash=? AND founder_mfa_verified=1 AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(sessionHash).first();
  if(!(roles.results||[]).some(x=>x.role==="owner")||!session)return json({error:"Founder account with verified MFA is required."},403);
  const [schools,accounts]=await Promise.all([
   env.GKE_DB.prepare("SELECT s.id,s.school_code,s.display_name,s.legal_name,s.country_code,s.state_region,s.address,s.contact_email,s.contact_phone,s.verification_status,s.operating_status,s.created_at,a.display_name AS owner_name,a.email AS owner_email FROM gke_schools s JOIN accounts a ON a.id=s.owner_account_id WHERE s.verification_status IN ('pending','in_review') ORDER BY s.created_at ASC LIMIT 200").all(),
   env.GKE_DB.prepare("SELECT b.id,b.school_id,b.provider_name,b.masked_account_number,b.account_name,b.bank_name,b.currency,b.verification_status,b.created_at,s.display_name AS school_name,s.school_code FROM gke_school_bank_accounts b JOIN gke_schools s ON s.id=b.school_id WHERE b.verification_status='pending' ORDER BY b.created_at ASC LIMIT 200").all()
  ]);
  return json({schools:schools.results||[],collectionAccounts:accounts.results||[]});
 }
 if(request.method==="GET"&&u.searchParams.get("action")==="gke-remittance-review"){
  const roles=await env.GKE_DB.prepare("SELECT role FROM account_roles WHERE account_id=?").bind(a.id).all();
  const token=cookie(request),sessionHash=token?await digest(token):"";
  const session=await env.GKE_DB.prepare("SELECT 1 AS ok FROM auth_sessions WHERE token_hash=? AND founder_mfa_verified=1 AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(sessionHash).first();
  if(!(roles.results||[]).some(x=>x.role==="owner")||!session)return json({error:"Founder account with verified MFA is required."},403);
  const pending=await env.GKE_DB.prepare("SELECT r.id,r.school_id,s.display_name AS school_name,s.school_code,r.term_id,t.academic_session,t.term_name,r.currency,r.amount_minor,r.payer_reference,r.payment_channel,r.evidence_note,r.created_at,a.display_name AS affiliate_name,a.email AS affiliate_email FROM gke_school_service_charge_receipts r JOIN gke_schools s ON s.id=r.school_id JOIN gke_school_terms t ON t.id=r.term_id LEFT JOIN accounts a ON a.id=s.affiliate_account_id WHERE r.receipt_status='pending' ORDER BY r.created_at ASC LIMIT 200").all();
  return json({pending:pending.results||[]});
 }
 if(request.method==="GET"){
  const schools=await env.GKE_DB.prepare("SELECT s.id,s.school_code,s.display_name,s.legal_name,s.country_code,s.state_region,s.verification_status,s.operating_status,m.school_role FROM gke_school_users m JOIN gke_schools s ON s.id=m.school_id WHERE m.account_id=? AND m.membership_status='active' ORDER BY s.created_at DESC").bind(a.id).all();
  const selected=clean(u.searchParams.get("schoolId"),80);if(!selected)return json({schools:schools.results||[]});
  const selectedMembership=await membership(env,selected,a.id);if(!selectedMembership)return json({error:"School access denied."},403);
  const staff=["owner"].includes(selectedMembership.school_role)?await env.GKE_DB.prepare("SELECT u.id,u.account_id,u.school_role,u.membership_status,u.created_at,a.display_name,a.email FROM gke_school_users u JOIN accounts a ON a.id=u.account_id WHERE u.school_id=? ORDER BY CASE u.school_role WHEN 'owner' THEN 0 WHEN 'administrator' THEN 1 WHEN 'bursar' THEN 2 WHEN 'registrar' THEN 3 ELSE 4 END,a.display_name").bind(selected).all():{results:[]};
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
  const serviceChargeLedger=["owner","administrator"].includes(selectedMembership.school_role)?await env.GKE_DB.prepare("SELECT o.id,o.student_id,o.term_id,o.currency,o.assessed_base_minor,o.rate_basis_points,o.obligation_minor,o.updated_at,st.first_name,st.last_name,st.class_id,cl.class_name,t.academic_session,t.term_name FROM gke_school_service_charge_obligations o JOIN gke_students st ON st.id=o.student_id LEFT JOIN gke_school_classes cl ON cl.id=st.class_id JOIN gke_school_terms t ON t.id=o.term_id WHERE o.school_id=? ORDER BY t.academic_session DESC,t.term_name,cl.class_name,st.last_name,st.first_name").bind(selected).all():{results:[]};
  const serviceChargeSchedules=["owner","administrator"].includes(selectedMembership.school_role)?await env.GKE_DB.prepare("SELECT id,term_id,first_month_week,second_month_week,third_month_week,updated_at FROM gke_school_service_charge_schedules WHERE school_id=? ORDER BY updated_at DESC").bind(selected).all():{results:[]};
  const serviceChargeReceipts=["owner","administrator"].includes(selectedMembership.school_role)?await env.GKE_DB.prepare("SELECT id,term_id,currency,amount_minor,payer_reference,payment_channel,evidence_note,receipt_status,created_at,reviewed_at,gke_bank_reference FROM gke_school_service_charge_receipts WHERE school_id=? ORDER BY created_at DESC LIMIT 100").bind(selected).all():{results:[]};
  const assessments=["owner","administrator","bursar"].includes(selectedMembership.school_role)?await env.GKE_DB.prepare("SELECT x.id,x.student_id,x.term_id,x.description,x.amount_minor,x.currency,x.assessment_status,st.first_name,st.last_name,t.academic_session,t.term_name FROM gke_student_fee_assessments x JOIN gke_students st ON st.id=x.student_id LEFT JOIN gke_school_terms t ON t.id=x.term_id WHERE x.school_id=? AND x.assessment_status IN ('active','adjusted') ORDER BY x.created_at DESC LIMIT 300").bind(selected).all():{results:[]};
  const feeAdjustments=["owner","administrator","bursar"].includes(selectedMembership.school_role)?await env.GKE_DB.prepare("SELECT f.id,f.student_id,f.assessment_id,f.adjustment_type,f.amount_minor,f.currency,f.reason,f.created_at,a.display_name AS approved_by_name,st.first_name,st.last_name FROM gke_school_fee_adjustments f JOIN gke_students st ON st.id=f.student_id LEFT JOIN accounts a ON a.id=f.approved_by WHERE f.school_id=? ORDER BY f.created_at DESC LIMIT 300").bind(selected).all():{results:[]};
  return json({schools:schools.results||[],selectedSchoolId:selected,schoolRole:selectedMembership.school_role,terms:terms.results||[],classes:classes.results||[],students:students.results||[],fees:fees.results||[],assessments:assessments.results||[],feeAdjustments:feeAdjustments.results||[],guardians:guardians.results||[],bankAccounts:bankAccounts.results||[],disputes:disputes.results||[],ledgerSummary:ledgerSummary.results||[],offlinePayments:offlinePayments.results||[],serviceChargeLedger:serviceChargeLedger.results||[],serviceChargeReceipts:serviceChargeReceipts.results||[],serviceChargeSchedules:serviceChargeSchedules.results||[],staff:staff.results||[],gkePaymentAccount:["owner","administrator"].includes(selectedMembership.school_role)&&env.GKE_SERVICE_CHARGE_BANK_NAME&&env.GKE_SERVICE_CHARGE_ACCOUNT_NAME&&env.GKE_SERVICE_CHARGE_ACCOUNT_NUMBER?{bankName:String(env.GKE_SERVICE_CHARGE_BANK_NAME),accountName:String(env.GKE_SERVICE_CHARGE_ACCOUNT_NAME),accountNumber:String(env.GKE_SERVICE_CHARGE_ACCOUNT_NUMBER),currency:String(env.GKE_SERVICE_CHARGE_CURRENCY||"NGN")}:null});
 }
 if(request.method!=="POST")return json({error:"Method not allowed."},405);
 let b;try{b=await request.json()}catch{return json({error:"Invalid JSON."},400)}
 const action=clean(b.action,60);
 const founderOnly=async()=>{const roles=await env.GKE_DB.prepare("SELECT role FROM account_roles WHERE account_id=?").bind(a.id).all();const token=cookie(request),hash=token?await digest(token):"";const session=await env.GKE_DB.prepare("SELECT 1 AS ok FROM auth_sessions WHERE token_hash=? AND founder_mfa_verified=1 AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(hash).first();return !!((roles.results||[]).some(x=>x.role==="owner")&&session);};
 if(action==="founder-schoolpay-review-queue"){
  if(!await founderOnly())return json({error:"Founder account with verified MFA is required."},403);
  const [schools,accounts]=await Promise.all([
   env.GKE_DB.prepare("SELECT s.id,s.school_code,s.display_name,s.legal_name,s.country_code,s.state_region,s.address,s.contact_email,s.contact_phone,s.verification_status,s.operating_status,s.created_at,a.display_name AS owner_name,a.email AS owner_email FROM gke_schools s JOIN accounts a ON a.id=s.owner_account_id WHERE s.verification_status IN ('pending','in_review') ORDER BY s.created_at ASC LIMIT 200").all(),
   env.GKE_DB.prepare("SELECT b.id,b.school_id,b.provider_name,b.masked_account_number,b.account_name,b.bank_name,b.currency,b.verification_status,b.created_at,s.display_name AS school_name,s.school_code FROM gke_school_bank_accounts b JOIN gke_schools s ON s.id=b.school_id WHERE b.verification_status='pending' ORDER BY b.created_at ASC LIMIT 200").all()
  ]);
  return json({schools:schools.results||[],collectionAccounts:accounts.results||[]});
 }
 if(action==="founder-review-school"){
  if(!await founderOnly())return json({error:"Founder account with verified MFA is required."},403);
  const target=clean(b.schoolId,80),decision=clean(b.decision,20),note=clean(b.note,500);
  if(!target||!["verified","rejected","in_review"].includes(decision))return json({error:"Choose a school and a valid verification decision."},400);
  const school=await env.GKE_DB.prepare("SELECT id,verification_status FROM gke_schools WHERE id=?").bind(target).first();
  if(!school)return json({error:"School record not found."},404);
  if(school.verification_status==="suspended")return json({error:"A suspended school cannot be verified through this review action."},409);
  await env.GKE_DB.prepare("UPDATE gke_schools SET verification_status=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(decision,target).run();
  await audit(env,target,a.id,"school_verification_reviewed","school",target,{decision,note,paymentActivation:"not_enabled"});
  return json({ok:true,message:decision==="verified"?"School identity review recorded. This does not activate Paystack or enable online collection.":decision==="rejected"?"School verification rejected. Online collection remains disabled.":"School verification marked in review."});
 }
 if(action==="founder-review-collection-account"){
  if(!await founderOnly())return json({error:"Founder account with verified MFA is required."},403);
  const accountId=clean(b.collectionAccountId,80),decision=clean(b.decision,20),note=clean(b.note,500);
  if(!accountId||!["verified","rejected"].includes(decision)||note.length<10)return json({error:"Select a decision and record at least 10 characters explaining the independent account-ownership check."},400);
  const account=await env.GKE_DB.prepare("SELECT id,school_id,verification_status,masked_account_number,account_name,bank_name,currency FROM gke_school_bank_accounts WHERE id=?").bind(accountId).first();
  if(!account)return json({error:"School collection-account record not found."},404);
  if(account.verification_status!=="pending")return json({error:"This collection account has already been reviewed."},409);
  await env.GKE_DB.prepare("UPDATE gke_school_bank_accounts SET verification_status=?,is_active=0,verified_at=CASE WHEN ?='verified' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NULL END WHERE id=? AND verification_status='pending'").bind(decision,decision,accountId).run();
  await audit(env,account.school_id,a.id,"school_collection_account_reviewed","collection_account",accountId,{decision,note,bankName:account.bank_name,accountName:account.account_name,maskedAccountNumber:account.masked_account_number,providerActivation:"disabled"});
  return json({ok:true,message:decision==="verified"?"Account ownership review recorded. Provider settlement activation remains disabled pending Paystack approval.":"Collection account rejected. No payment route was activated."});
 }
 if(action==="verify-gke-remittance"||action==="reject-gke-remittance"){
  const roles=await env.GKE_DB.prepare("SELECT role FROM account_roles WHERE account_id=?").bind(a.id).all();
  const token=cookie(request),sessionHash=token?await digest(token):"";
  const session=await env.GKE_DB.prepare("SELECT 1 AS ok FROM auth_sessions WHERE token_hash=? AND founder_mfa_verified=1 AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(sessionHash).first();
  if(!(roles.results||[]).some(x=>x.role==="owner")||!session)return json({error:"Only the GKE founder with verified MFA can verify GKE bank receipts."},403);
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
  const legal=clean(b.legalName,160),display=clean(b.displayName||b.legalName,160),country=clean(b.countryCode||"NG",2).toUpperCase(),region=clean(b.stateRegion,100),address=clean(b.address,300),phone=clean(b.phone,30),affiliateCode=clean(b.affiliateCode,32).toUpperCase();
  if(legal.length<2||display.length<2||!/^[A-Z]{2}$/.test(country)||!/^\+?[0-9 ()-]{7,24}$/.test(phone))return json({error:"Enter the school name, valid two-letter country code and contact telephone."},400);
  let affiliateAccountId=null;if(affiliateCode){const ref=await env.GKE_DB.prepare("SELECT c.account_id FROM affiliate_codes c JOIN accounts a ON a.id=c.account_id JOIN account_roles ar ON ar.account_id=a.id AND ar.role='affiliate' WHERE c.referral_code=? COLLATE NOCASE AND a.account_status='active'").bind(affiliateCode).first();if(ref)affiliateAccountId=ref.account_id;}
  const schoolId=id(),schoolCode="GKS-"+randomCode(8);
  try{await env.GKE_DB.batch([
   env.GKE_DB.prepare("INSERT INTO gke_schools(id,school_code,owner_account_id,legal_name,display_name,country_code,state_region,address,contact_email,contact_phone,affiliate_account_id,affiliate_referral_code) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)").bind(schoolId,schoolCode,a.id,legal,display,country,region,address,a.email,phone,affiliateAccountId,affiliateAccountId?affiliateCode:null),
   env.GKE_DB.prepare("INSERT INTO gke_school_users(id,school_id,account_id,school_role) VALUES(?,?,?,'owner')").bind(id(),schoolId,a.id)
  ]);await audit(env,schoolId,a.id,"school_created","school",schoolId,{schoolCode});return json({ok:true,school:{id:schoolId,schoolCode,displayName:display,verificationStatus:"pending",operatingStatus:"setup"},message:"School account created. Verification is required before payment collection can be activated."},201);}catch{return json({error:"School registration could not be completed. Check the details or contact support."},409);}
 }
 const schoolId=clean(b.schoolId,80);if(!schoolId)return json({error:"School ID is required."},400);
 const member=await membership(env,schoolId,a.id,["owner","administrator","registrar","bursar"]);if(!member)return json({error:"You do not have permission to manage this school."},403);
 if(action==="add-school-user"||action==="update-school-user-role"||action==="remove-school-user"){
  if(member.school_role!=="owner")return json({error:"Only the school owner can manage staff access."},403);
  if(action==="add-school-user"){
   const email=clean(b.email,254).toLowerCase(),role=clean(b.role,30);
   if(!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)||!["administrator","bursar","registrar","viewer"].includes(role))return json({error:"Enter an existing GKE account email and a permitted school role."},400);
   const target=await env.GKE_DB.prepare("SELECT id,email,account_status FROM accounts WHERE email=? COLLATE NOCASE").bind(email).first();
   if(!target||target.account_status!=="active")return json({error:"The staff member must first have an active GKE account using this email."},404);
   try{const memberId=id();await env.GKE_DB.prepare("INSERT INTO gke_school_users(id,school_id,account_id,school_role,membership_status) VALUES(?,?,?,?, 'active')").bind(memberId,schoolId,target.id,role).run();await audit(env,schoolId,a.id,"school_staff_added","school_user",memberId,{staffAccountId:target.id,role});return json({ok:true,message:"Existing GKE account added to this school with the selected role."},201);}catch{return json({error:"This account is already a member of the school or could not be added."},409);}
  }
  const memberId=clean(b.memberId,80),target=await env.GKE_DB.prepare("SELECT id,account_id,school_role FROM gke_school_users WHERE id=? AND school_id=?").bind(memberId,schoolId).first();
  if(!target)return json({error:"School staff record not found."},404);
  if(target.school_role==="owner")return json({error:"The school owner role cannot be changed or removed through staff management."},403);
  if(action==="update-school-user-role"){
   const role=clean(b.role,30);if(!["administrator","bursar","registrar","viewer"].includes(role))return json({error:"Choose administrator, bursar, registrar or viewer."},400);
   await env.GKE_DB.prepare("UPDATE gke_school_users SET school_role=? WHERE id=? AND school_id=?").bind(role,memberId,schoolId).run();
   await audit(env,schoolId,a.id,"school_staff_role_updated","school_user",memberId,{oldRole:target.school_role,newRole:role});
   return json({ok:true,message:"School staff role updated."});
  }
  await env.GKE_DB.prepare("UPDATE gke_school_users SET membership_status='removed' WHERE id=? AND school_id=?").bind(memberId,schoolId).run();
  await audit(env,schoolId,a.id,"school_staff_removed","school_user",memberId,{oldRole:target.school_role});
  return json({ok:true,message:"Staff access removed from this school. The person's GKE account remains unchanged."});
 }
 if(action==="rotate-student-code"){
  if(!["owner","administrator","registrar"].includes(member.school_role))return json({error:"Only the owner, administrator or registrar can replace a student access code."},403);
  const studentId=clean(b.studentId,80),student=await env.GKE_DB.prepare("SELECT id,student_status FROM gke_students WHERE id=? AND school_id=?").bind(studentId,schoolId).first();
  if(!student||student.student_status!=="active")return json({error:"An active student in this school is required."},404);
  let rawCode="",hash="";for(let attempt=0;attempt<8;attempt++){rawCode=randomCode(12);hash=await digest(rawCode);if(!await env.GKE_DB.prepare("SELECT id FROM gke_student_access_codes WHERE code_hash=?").bind(hash).first())break;rawCode="";}
  if(!rawCode)return json({error:"A new secure code could not be generated. Retry."},503);
  const codeId=id();
  try{await env.GKE_DB.batch([
   env.GKE_DB.prepare("UPDATE gke_student_access_codes SET code_status='rotated',revoked_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE student_id=? AND school_id=? AND code_status='active'").bind(studentId,schoolId),
   env.GKE_DB.prepare("INSERT INTO gke_student_access_codes(id,school_id,student_id,code_hash,code_hint,created_by) VALUES(?,?,?,?,?,?)").bind(codeId,schoolId,studentId,hash,rawCode.slice(-4),a.id)
  ]);await audit(env,schoolId,a.id,"student_access_code_rotated","student",studentId,{codeHint:rawCode.slice(-4)});return json({ok:true,studentPaymentCode:rawCode,codeNotice:"The previous code is no longer valid. Copy this replacement now and share it privately with the verified parent/guardian."});
  }catch{return json({error:"The access code could not be replaced. No new code was issued."},409);}
 }
 if(action==="revoke-student-code"){
  if(!["owner","administrator"].includes(member.school_role))return json({error:"Only the owner or administrator can revoke a student access code."},403);
  const studentId=clean(b.studentId,80);const result=await env.GKE_DB.prepare("UPDATE gke_student_access_codes SET code_status='revoked',revoked_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE student_id=? AND school_id=? AND code_status='active'").bind(studentId,schoolId).run();
  if(!Number(result.meta?.changes||0))return json({error:"No active access code was found for this student."},404);
  await audit(env,schoolId,a.id,"student_access_code_revoked","student",studentId,{});
  return json({ok:true,message:"The active student access code has been revoked. A replacement must be generated before parent access resumes."});
 }
 if(action==="apply-fee-adjustment"){
  if(!["owner","administrator","bursar"].includes(member.school_role))return json({error:"Only the owner, administrator or bursar can approve a fee adjustment."},403);
  const assessmentId=clean(b.assessmentId,80),kind=clean(b.adjustmentType,30),amount=Number(b.amountMinor),direction=clean(b.direction||"credit",10),reason=clean(b.reason,500);
  if(!assessmentId||!["discount","scholarship","waiver","credit","correction"].includes(kind)||!Number.isSafeInteger(amount)||amount<1||reason.length<10||!["debit","credit"].includes(direction)||(["discount","scholarship","waiver","credit"].includes(kind)&&direction!=="credit"))return json({error:"Enter a valid adjustment type, positive amount, reason and permitted adjustment direction."},400);
  const assessment=await env.GKE_DB.prepare("SELECT id,student_id,term_id,amount_minor,currency,assessment_status FROM gke_student_fee_assessments WHERE id=? AND school_id=?").bind(assessmentId,schoolId).first();
  if(!assessment||assessment.assessment_status==="void")return json({error:"An active fee assessment in this school is required."},404);
  const prior=await env.GKE_DB.prepare("SELECT COALESCE(SUM(amount_minor),0) AS adjusted_minor FROM gke_school_fee_adjustments WHERE assessment_id=?").bind(assessmentId).first();
  if(amount+Number(prior?.adjusted_minor||0)>Number(assessment.amount_minor))return json({error:"Total adjustments against this assessment cannot exceed its original assessed amount."},400);
  const adjustmentId=id(),sourceReference="fee-adjustment:"+adjustmentId;
  try{await env.GKE_DB.batch([
   env.GKE_DB.prepare("INSERT INTO gke_school_fee_adjustments(id,school_id,student_id,assessment_id,adjustment_type,amount_minor,currency,reason,approved_by) VALUES(?,?,?,?,?,?,?,?,?)").bind(adjustmentId,schoolId,assessment.student_id,assessmentId,kind,amount,assessment.currency,reason,a.id),
   env.GKE_DB.prepare("INSERT INTO gke_student_ledger_entries(id,school_id,student_id,term_id,source_type,source_reference,description,debit_minor,credit_minor,currency,recorded_by) VALUES(?,?,?,?,'adjustment',?,?,?,?,?,?)").bind(id(),schoolId,assessment.student_id,assessment.term_id,sourceReference,kind+": "+reason,direction==="debit"?amount:0,direction==="credit"?amount:0,assessment.currency,a.id)
  ]);await audit(env,schoolId,a.id,"student_fee_adjustment_applied","fee_adjustment",adjustmentId,{studentId:assessment.student_id,assessmentId,adjustmentType:kind,amountMinor:amount,currency:assessment.currency,direction,reason});return json({ok:true,message:"Fee adjustment recorded in the student ledger with its reason and approving staff member.",adjustmentId},201);}catch{return json({error:"The fee adjustment could not be recorded. No partial adjustment was saved."},409);}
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
  const termId=clean(b.termId,80),currency=clean(b.currency||"NGN",3).toUpperCase(),amount=Number(b.amountMinor),reference=clean(b.payerReference,120),channel=clean(b.paymentChannel||"bank_transfer",30),note=clean(b.evidenceNote,500);
  if(!termId||!Number.isSafeInteger(amount)||amount<1||!/^[A-Z]{3}$/.test(currency)||reference.length<3||!["bank_transfer","pos","other"].includes(channel))return json({error:"Enter the term, amount in minor units, currency, transfer reference and payment channel."},400);
  if(!await env.GKE_DB.prepare("SELECT id FROM gke_school_terms WHERE id=? AND school_id=?").bind(termId,schoolId).first())return json({error:"The selected term does not belong to this school."},400);
  const due=await env.GKE_DB.prepare("SELECT COALESCE(SUM(obligation_minor),0) AS amount FROM gke_school_service_charge_obligations WHERE school_id=? AND term_id=? AND currency=?").bind(schoolId,termId,currency).first();
  const received=await env.GKE_DB.prepare("SELECT COALESCE(SUM(amount_minor),0) AS amount FROM gke_school_service_charge_receipts WHERE school_id=? AND term_id=? AND currency=? AND receipt_status IN ('pending','verified')").bind(schoolId,termId,currency).first();
  const outstanding=Math.max(0,Number(due?.amount||0)-Number(received?.amount||0));
  if(amount>outstanding)return json({error:"The submitted amount exceeds the outstanding GKE obligation after pending and verified submissions are counted. Refresh and check the amount."},400);
  const receiptId=id();try{await env.GKE_DB.prepare("INSERT INTO gke_school_service_charge_receipts(id,school_id,term_id,currency,amount_minor,payer_reference,payment_channel,evidence_note,submitted_by) VALUES(?,?,?,?,?,?,?,?,?)").bind(receiptId,schoolId,termId,currency,amount,reference,channel,note,a.id).run();await audit(env,schoolId,a.id,"gke_service_charge_receipt_submitted","gke_service_charge_receipt",receiptId,{amountMinor:amount,currency,termId,channel});return json({ok:true,receiptId,receiptStatus:"pending",message:"Your GKE remittance reference has been submitted. It reduces the outstanding balance only after GKE independently confirms cleared funds."},201);}catch{return json({error:"This payment reference may already have been submitted. No duplicate submission was created."},409);}
 }
 if(action==="create-class"){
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
  const fees=await env.GKE_DB.prepare("SELECT id,term_id,fee_name,fee_category,amount_minor,currency FROM gke_school_fee_items WHERE school_id=? AND is_active=1 AND fee_type='compulsory' AND (term_id IS NULL OR term_id=?) AND (class_id IS NULL OR class_id=?)").bind(schoolId,termId, classId||"").all();
  for(const fee of fees.results||[]){const assessmentId=id(),effectiveTerm=fee.term_id||termId;batch.push(
   env.GKE_DB.prepare("INSERT INTO gke_student_fee_assessments(id,school_id,student_id,fee_item_id,term_id,description,amount_minor,currency,created_by) VALUES(?,?,?,?,?,?,?,?,?)").bind(assessmentId,schoolId,studentId,fee.id,effectiveTerm,fee.fee_name,fee.amount_minor,fee.currency,a.id),
   env.GKE_DB.prepare("INSERT INTO gke_student_ledger_entries(id,school_id,student_id,term_id,source_type,source_reference,description,debit_minor,credit_minor,currency,recorded_by) VALUES(?,?,?,?,'assessment',?,?,?,0,?,?)").bind(id(),schoolId,studentId,effectiveTerm,assessmentId,fee.fee_name,fee.amount_minor,fee.currency,a.id)
  );}
  try{await env.GKE_DB.batch(batch);for(const key of new Set((fees.results||[]).map(f=>(f.term_id||termId)+"|"+f.currency))){const [chargeTerm,chargeCurrency]=key.split("|");await refreshServiceChargeObligation(env,schoolId,studentId,chargeTerm,chargeCurrency,a.id);}await audit(env,schoolId,a.id,"student_created_and_code_issued","student",studentId,{classId,assessedFeeCount:(fees.results||[]).length,guardianAdded:hasGuardian,codeHint:rawCode.slice(-4)});return json({ok:true,student:{id:studentId,firstName:first,lastName:last,classId},studentPaymentCode:rawCode,assessedFeeCount:(fees.results||[]).length,codeNotice:"Copy or print this code now and share it privately with the verified parent/guardian. The full code is shown only once."},201);}catch{return json({error:"Student record could not be saved. Check for a duplicate admission reference or fee configuration."},409);}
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
   const fees=await env.GKE_DB.prepare("SELECT id,term_id,fee_name,fee_category,amount_minor,currency FROM gke_school_fee_items WHERE school_id=? AND is_active=1 AND fee_type='compulsory' AND (term_id IS NULL OR term_id=?) AND (class_id IS NULL OR class_id=?)").bind(schoolId,termId,classId||"").all();
   for(const fee of fees.results||[]){const assessmentId=id(),effectiveTerm=fee.term_id||termId;batch.push(
    env.GKE_DB.prepare("INSERT INTO gke_student_fee_assessments(id,school_id,student_id,fee_item_id,term_id,description,amount_minor,currency,created_by) VALUES(?,?,?,?,?,?,?,?,?)").bind(assessmentId,schoolId,studentId,fee.id,effectiveTerm,fee.fee_name,fee.amount_minor,fee.currency,a.id),
    env.GKE_DB.prepare("INSERT INTO gke_student_ledger_entries(id,school_id,student_id,term_id,source_type,source_reference,description,debit_minor,credit_minor,currency,recorded_by) VALUES(?,?,?,?,'assessment',?,?,?,0,?,?)").bind(id(),schoolId,studentId,effectiveTerm,assessmentId,fee.fee_name,fee.amount_minor,fee.currency,a.id)
   );}
   batch.push(env.GKE_DB.prepare("INSERT INTO gke_school_audit_events(id,school_id,actor_account_id,event_type,entity_type,entity_id,metadata_json) VALUES(?,?,?,'student_created_and_code_issued','student',?,?)").bind(id(),schoolId,a.id,studentId,JSON.stringify({classId,termId,assessedFeeCount:(fees.results||[]).length,guardianAdded:!!guardianName,codeHint:rawCode.slice(-4),source:"bulk_csv"})));
   try{
    await env.GKE_DB.batch(batch);
    for(const key of new Set((fees.results||[]).map(f=>(f.term_id||termId)+"|"+f.currency))){const [chargeTerm,chargeCurrency]=key.split("|");await refreshServiceChargeObligation(env,schoolId,studentId,chargeTerm,chargeCurrency,a.id);}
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
  if(!studentId||!Number.isSafeInteger(amount)||amount<1||amount>100000000000||!/^[A-Z]{3}$/.test(currency)||reference.length<3||receivedFrom.length<2||!dateOk||!["cash","pos","bank_transfer","cheque","other"].includes(paymentMethod))return json({error:"Enter the student, amount, currency, payment date, payer name, payment method and unique receipt reference."},400);
  const student=await env.GKE_DB.prepare("SELECT id FROM gke_students WHERE id=? AND school_id=?").bind(studentId,schoolId).first();
  if(!student)return json({error:"Student not found in this school."},404);
  if(termId&&!await env.GKE_DB.prepare("SELECT id FROM gke_school_terms WHERE id=? AND school_id=?").bind(termId,schoolId).first())return json({error:"Selected academic term does not belong to this school."},400);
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
  for(const fee of fees.results||[]){const effectiveTerm=fee.term_id||termId;const exists=await env.GKE_DB.prepare("SELECT id FROM gke_student_fee_assessments WHERE school_id=? AND student_id=? AND fee_item_id=? AND term_id IS ? AND assessment_status='active'").bind(schoolId,studentId,fee.id,effectiveTerm).first();if(exists)continue;const assessmentId=id();batch.push(
   env.GKE_DB.prepare("INSERT INTO gke_student_fee_assessments(id,school_id,student_id,fee_item_id,term_id,description,amount_minor,currency,created_by) VALUES(?,?,?,?,?,?,?,?,?)").bind(assessmentId,schoolId,studentId,fee.id,effectiveTerm,fee.fee_name,fee.amount_minor,fee.currency,a.id),
   env.GKE_DB.prepare("INSERT INTO gke_student_ledger_entries(id,school_id,student_id,term_id,source_type,source_reference,description,debit_minor,credit_minor,currency,recorded_by) VALUES(?,?,?,?,'assessment',?,?,?,0,?,?)").bind(id(),schoolId,studentId,effectiveTerm,assessmentId,fee.fee_name,fee.amount_minor,fee.currency,a.id)
  );
  affectedChargeCurrencies.add(effectiveTerm+"|"+fee.currency);count++;}
  if(batch.length)await env.GKE_DB.batch(batch);for(const key of affectedChargeCurrencies){const [chargeTerm,chargeCurrency]=key.split("|");await refreshServiceChargeObligation(env,schoolId,studentId,chargeTerm,chargeCurrency,a.id);}await audit(env,schoolId,a.id,"student_fees_assessed","student",studentId,{termId,feeCount:count,serviceChargeRate:0.02,serviceChargeAppliesTo:"all_assessed_school_charges",feeItemIds:(fees.results||[]).map(x=>x.id)});return json({ok:true,assessedFeeCount:count,serviceChargeRecalculated:true,message:"School charges assessed. The separate GKE 2% obligation was recalculated from all active assessed charges for this student and term; no GKE amount was added to the student ledger."});
 }
 return json({error:"Unknown SchoolPay action."},404);
}
