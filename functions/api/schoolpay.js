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
export async function onRequest(ctx){
 const {request,env}=ctx;if(!env.GKE_DB)return json({error:"SchoolPay database is unavailable."},503);
 const u=new URL(request.url);if(request.headers.get("Origin")&&request.headers.get("Origin")!==u.origin)return json({error:"Request origin rejected."},403);
 const a=await account(ctx);if(!a)return json({error:"Sign in to your GKE account before using SchoolPay."},401);
 if(request.method==="GET"){
  const schools=await env.GKE_DB.prepare("SELECT s.id,s.school_code,s.display_name,s.legal_name,s.country_code,s.state_region,s.verification_status,s.operating_status,m.school_role FROM gke_school_users m JOIN gke_schools s ON s.id=m.school_id WHERE m.account_id=? AND m.membership_status='active' ORDER BY s.created_at DESC").bind(a.id).all();
  const selected=clean(u.searchParams.get("schoolId"),80);if(!selected)return json({schools:schools.results||[]});
  const selectedMembership=await membership(env,selected,a.id);if(!selectedMembership)return json({error:"School access denied."},403);
  const [terms,classes,students,fees,guardians,bankAccounts,disputes,ledgerSummary]=await Promise.all([
   env.GKE_DB.prepare("SELECT id,academic_session,term_name,starts_on,ends_on,resumes_on,term_status FROM gke_school_terms WHERE school_id=? ORDER BY starts_on DESC").bind(selected).all(),
   env.GKE_DB.prepare("SELECT id,class_name,campus_name FROM gke_school_classes WHERE school_id=? ORDER BY class_name").bind(selected).all(),
   env.GKE_DB.prepare("SELECT st.id,st.class_id,st.first_name,st.last_name,st.other_names,st.admission_reference,st.student_status,cl.class_name,ac.code_hint FROM gke_students st LEFT JOIN gke_school_classes cl ON cl.id=st.class_id LEFT JOIN gke_student_access_codes ac ON ac.student_id=st.id AND ac.code_status='active' WHERE st.school_id=? ORDER BY st.last_name,st.first_name").bind(selected).all()
   env.GKE_DB.prepare("SELECT id,fee_name,fee_category,amount_minor,currency,fee_type,term_id,class_id,is_active FROM gke_school_fee_items WHERE school_id=? ORDER BY created_at DESC").bind(selected).all(),
   ["owner","administrator","registrar"].includes(selectedMembership.school_role)?env.GKE_DB.prepare("SELECT id,student_id,guardian_name,guardian_email,guardian_phone,relationship,verification_status FROM gke_student_guardians WHERE school_id=? ORDER BY created_at DESC").bind(selected).all():Promise.resolve({results:[]}),
   ["owner","administrator"].includes(selectedMembership.school_role)?env.GKE_DB.prepare("SELECT id,provider_name,masked_account_number,account_name,bank_name,currency,verification_status,is_active,created_at FROM gke_school_bank_accounts WHERE school_id=? ORDER BY created_at DESC").bind(selected).all():Promise.resolve({results:[]}),
   ["owner","administrator","bursar"].includes(selectedMembership.school_role)?env.GKE_DB.prepare("SELECT d.id,d.category,d.description,d.dispute_status,d.created_at,st.first_name,st.last_name FROM gke_school_disputes d LEFT JOIN gke_students st ON st.id=d.student_id WHERE d.school_id=? ORDER BY d.created_at DESC LIMIT 100").bind(selected).all():Promise.resolve({results:[]}),
   [
  return json({schools:schools.results||[],selectedSchoolId:selected,schoolRole:selectedMembership.school_role,terms:terms.results||[],classes:classes.results||[],students:students.results||[],fees:fees.results||[],guardians:guardians.results||[],bankAccounts:bankAccounts.results||[],disputes:disputes.results||[],ledgerSummary:ledgerSummary.results||[]}); details were stored."},503);}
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
    if(!name||(!email&&!phone)|| (email&&!/^[^\s@]+@[^\s@]+\\.[^\s@]+$/.test(email)) || (phone&&!/^\\+?[0-9]{7,24}$/.test(phone)) || !["parent","guardian","other_authorised_adult"].includes(relationship))return json({error:"Enter a name, valid email or phone number, and relationship."},400);
    const old=await env.GKE_DB.prepare("SELECT id,guardian_email,guardian_phone FROM gke_student_guardians WHERE id=? AND school_id=?").bind(recordId,schoolId).first();if(!old)return json({error:"Guardian record not found."},404);
    const changed=String(old.guardian_email||"").toLowerCase()!==email||String(old.guardian_phone||"")!==phone;
    await env.GKE_DB.prepare("UPDATE gke_student_guardians SET guardian_name=?,guardian_email=?,guardian_phone=?,relationship=?,verification_status=CASE WHEN ?=1 THEN 'unverified' ELSE verification_status END,consent_recorded_at=CASE WHEN ?=1 THEN NULL ELSE consent_recorded_at END WHERE id=? AND school_id=?").bind(name,email||null,phone||null,relationship,changed?1:0,changed?1:0,recordId,schoolId).run();
   }else if(type==="class"){
    const name=clean(b.className,80),campus=clean(b.campusName,100);if(!name)return json({error:"Class name is required."},400);
    const old=await env.GKE_DB.prepare("SELECT id FROM gke_school_classes WHERE id=? AND school_id=?").bind(recordId,schoolId).first();if(!old)return json({error:"Class record not found."},404);
    await env.GKE_DB.prepare("UPDATE gke_school_classes SET class_name=?,campus_name=? WHERE id=? AND school_id=?").bind(name,campus,recordId,schoolId).run();
   }else if(type==="term"){
    const session=clean(b.academicSession,40),term=clean(b.termName,40),start=clean(b.startsOn,10),end=clean(b.endsOn,10),resume=clean(b.resumesOn,10);
    const validDate=v=>{if(!v)return true;if(!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;const [y,m,d]=v.split("-").map(Number),x=new Date(Date.UTC(y,m-1,d));return x.getUTCFullYear()===y&&x.getUTCMonth()===m-1&&x.getUTCDate()===d;};
    if(!session||!term||!validDate(start)||!validDate(end)||!validDate(resume)||(start&&end&&start>end))return json({error:"Enter a valid session, term and calendar dates."},400);
    const old=await env.GKE_DB.prepare("SELECT id FROM gke_school_terms WHERE id=? AND school_id=?").bind(recordId,schoolId).first();if(!old)return json({error:"Academic term not found."},404);
    await env.GKE_DB.prepare("UPDATE gke_school_terms SET academic_session=?,term_name=?,starts_on=?,ends_on=?,resumes_on=? WHERE id=? AND school_id=?").bind(session,term,start||null,end||null,resume||null,recordId,schoolId).run();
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
  const studentId=clean(b.studentId,80),termId=clean(b.termId,80)||null,amount=Number(b.amount),currency=clean(b.currency||"NGN",3).toUpperCase(),reference=clean(b.receiptReference,100),description=clean(b.description||"School-recorded offline payment",180);
  if(!studentId||!Number.isSafeInteger(amount)||amount<1||amount>100000000000||!/^[A-Z]{3}$/.test(currency)||reference.length<3)return json({error:"Choose a student and enter a positive amount in minor units, currency and a unique receipt or bank reference."},400);
  const student=await env.GKE_DB.prepare("SELECT id FROM gke_students WHERE id=? AND school_id=?").bind(studentId,schoolId).first();
  if(!student)return json({error:"Student not found in this school."},404);
  if(termId&&!await env.GKE_DB.prepare("SELECT id FROM gke_school_terms WHERE id=? AND school_id=?").bind(termId,schoolId).first())return json({error:"Selected academic term does not belong to this school."},400);
  const entryId=id(),sourceReference="offline:"+reference;
  try{
   await env.GKE_DB.prepare("INSERT INTO gke_student_ledger_entries(id,school_id,student_id,term_id,source_type,source_reference,description,debit_minor,credit_minor,currency,recorded_by) VALUES(?,?,?,?,'offline_payment',?,?,0,?,?,?)").bind(entryId,schoolId,studentId,termId,sourceReference,description,amount,currency,a.id).run();
   await audit(env,schoolId,a.id,"offline_payment_recorded","student_ledger_entry",entryId,{studentId,amountMinor:amount,currency,receiptReference:reference});
   return json({ok:true,message:"Offline payment recorded as a school-entered credit. It is not represented as a provider-confirmed online payment.",entryId},201);
  }catch{return json({error:"This receipt or bank reference may already have been recorded. No duplicate credit was created."},409);}
 }
 if(action==="assess-fees"){
  if(!["owner","administrator","bursar"].includes(member.school_role))return json({error:"Only school owners, administrators or bursars can assess fees."},403);
  const studentId=clean(b.studentId,80),termId=clean(b.termId,80)||null;
  const student=await env.GKE_DB.prepare("SELECT id,class_id FROM gke_students WHERE id=? AND school_id=? AND student_status='active'").bind(studentId,schoolId).first();
  if(!student)return json({error:"Student not found in this school."},404);
  if(termId&&!await env.GKE_DB.prepare("SELECT id FROM gke_school_terms WHERE id=? AND school_id=?").bind(termId,schoolId).first())return json({error:"Selected term does not belong to this school."},400);
  const fees=await env.GKE_DB.prepare("SELECT id,term_id,fee_name,amount_minor,currency FROM gke_school_fee_items WHERE school_id=? AND is_active=1 AND fee_type='compulsory' AND (class_id IS NULL OR class_id=?) AND (term_id IS NULL OR term_id=?)").bind(schoolId,student.class_id||"",termId).all();
  const batch=[];let count=0;
  for(const fee of fees.results||[]){const exists=await env.GKE_DB.prepare("SELECT id FROM gke_student_fee_assessments WHERE school_id=? AND student_id=? AND fee_item_id=? AND term_id IS ? AND assessment_status='active'").bind(schoolId,studentId,fee.id,fee.term_id).first();if(exists)continue;const assessmentId=id();batch.push(
   env.GKE_DB.prepare("INSERT INTO gke_student_fee_assessments(id,school_id,student_id,fee_item_id,term_id,description,amount_minor,currency,created_by) VALUES(?,?,?,?,?,?,?,?,?)").bind(assessmentId,schoolId,studentId,fee.id,fee.term_id,fee.fee_name,fee.amount_minor,fee.currency,a.id),
   env.GKE_DB.prepare("INSERT INTO gke_student_ledger_entries(id,school_id,student_id,term_id,source_type,source_reference,description,debit_minor,credit_minor,currency,recorded_by) VALUES(?,?,?,?,'assessment',?,?,?,0,?,?)").bind(id(),schoolId,studentId,fee.term_id,assessmentId,fee.fee_name,fee.amount_minor,fee.currency,a.id)
  );count++;}
  if(batch.length)await env.GKE_DB.batch(batch);await audit(env,schoolId,a.id,"student_fees_assessed","student",studentId,{termId,feeCount:count});return json({ok:true,assessedFeeCount:count});
 }
 return json({error:"Unknown SchoolPay action."},404);
}
