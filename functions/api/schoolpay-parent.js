const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const json=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:H});
import { isSameOriginRequest } from "./_security.js";
const enc=new TextEncoder();
const digest=async s=>{const b=await crypto.subtle.digest("SHA-256",enc.encode(s));return btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");};
const cookie=r=>(r.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("gke_session="))?.slice(12)||"";
const clean=(v,n=120)=>String(v??"").trim().slice(0,n);
const id=()=>crypto.randomUUID();
async function decryptSchoolAccount(value,secret,schoolId){
 const raw=Uint8Array.from(atob(secret.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-secret.length%4)%4)),x=>x.charCodeAt(0));
 if(raw.length!==32)throw new Error("Invalid encryption key.");
 const encoded=String(value||""),bytes=Uint8Array.from(atob(encoded.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-encoded.length%4)%4)),x=>x.charCodeAt(0));
 const key=await crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["decrypt"]);
 const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes.slice(0,12),additionalData:enc.encode(schoolId)},key,bytes.slice(12));
 return new TextDecoder().decode(plain);
}

async function currentAccount(ctx){
 const token=cookie(ctx.request);if(!token)return null;
 const hash=await digest(token);
 return await ctx.env.GKE_DB.prepare("SELECT a.id,a.email,a.email_verified_at,a.phone_e164,a.phone_verified_at,a.account_status FROM auth_sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now') AND a.account_status='active'").bind(hash).first();
}
export async function onRequest(ctx){
 const {request,env}=ctx;if(!env.GKE_DB)return json({error:"SchoolPay database is unavailable."},503);
 const u=new URL(request.url);
 if(!isSameOriginRequest(request))return json({error:"Request origin rejected."},403);
 if(request.method!=="POST")return json({error:"Method not allowed."},405);
 const account=await currentAccount(ctx);
 if(!account||account.account_status!=="active")return json({error:"Sign in to an active GKE account to access the parent portal."},401);
 const email=account.email_verified_at?String(account.email||"").toLowerCase():"";
 const phone=account.phone_verified_at?String(account.phone_e164||""):"";
 if(!email&&!phone)return json({error:"Verify the email address or telephone number on your GKE account before accessing a child's school record."},403);
 const clientIp=request.headers.get("CF-Connecting-IP")||"";
 if(!clientIp)return json({error:"Secure request verification is unavailable. Please retry through the official GKE website."},503);
 const ipHash=await digest("schoolpay-parent-access:"+clientIp);
 let limit;
 try{limit=await env.GKE_DB.prepare("SELECT failed_attempts,blocked_until FROM gke_schoolpay_parent_access_limits WHERE ip_hash=?").bind(ipHash).first();}
 catch{return json({error:"Parent portal access controls are not ready. The required database migration must be applied first."},503);}
 if(limit?.blocked_until&&new Date(limit.blocked_until).getTime()>Date.now())return json({error:"Too many unsuccessful student-code attempts. Please wait 15 minutes before trying again."},429);
 let body;try{body=await request.json()}catch{return json({error:"Send a valid request."},400);}
 const ledgerOffset=body.ledgerOffset===undefined?0:Number(body.ledgerOffset);
 if(!Number.isSafeInteger(ledgerOffset)||ledgerOffset<0||ledgerOffset>100000)return json({error:"Invalid statement page."},400);
 const code=clean(body.studentPaymentCode,32).replace(/\s+/g,"").toUpperCase();
 if(!/^[A-HJ-NP-Z2-9]{12}$/.test(code)){await env.GKE_DB.prepare("INSERT INTO gke_schoolpay_parent_access_limits(ip_hash,failed_attempts,window_started_at) VALUES(?,1,strftime('%Y-%m-%dT%H:%M:%fZ','now')) ON CONFLICT(ip_hash) DO UPDATE SET failed_attempts=CASE WHEN window_started_at<strftime('%Y-%m-%dT%H:%M:%fZ','now','-15 minutes') THEN 1 ELSE failed_attempts+1 END,window_started_at=CASE WHEN window_started_at<strftime('%Y-%m-%dT%H:%M:%fZ','now','-15 minutes') THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE window_started_at END,blocked_until=CASE WHEN (CASE WHEN window_started_at<strftime('%Y-%m-%dT%H:%M:%fZ','now','-15 minutes') THEN 1 ELSE failed_attempts+1 END)>=10 THEN strftime('%Y-%m-%dT%H:%M:%fZ','now','+15 minutes') ELSE blocked_until END,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(ipHash).run();
  return json({error:"Enter the 12-character Student Payment Code supplied privately by the school."},400);
 }
 const codeHash=await digest(code);
 const access=await env.GKE_DB.prepare("SELECT st.id AS student_id,st.first_name,st.last_name,st.other_names,st.student_status,cl.class_name,cl.campus_name,s.id AS school_id,s.display_name AS school_name,s.school_code,g.id AS guardian_id FROM gke_student_access_codes ac JOIN gke_students st ON st.id=ac.student_id AND st.school_id=ac.school_id JOIN gke_schools s ON s.id=st.school_id LEFT JOIN gke_school_classes cl ON cl.id=st.class_id JOIN gke_student_guardians g ON g.student_id=st.id AND g.school_id=st.school_id WHERE ac.code_hash=? AND ac.code_status='active' AND g.verification_status='verified' AND ((?<>'' AND lower(COALESCE(g.guardian_email,''))=?) OR (?<>'' AND COALESCE(g.guardian_phone,'')=?)) LIMIT 1").bind(codeHash,email,email,phone,phone).first();
 if(!access){await env.GKE_DB.prepare("INSERT INTO gke_schoolpay_parent_access_limits(ip_hash,failed_attempts,window_started_at) VALUES(?,1,strftime('%Y-%m-%dT%H:%M:%fZ','now')) ON CONFLICT(ip_hash) DO UPDATE SET failed_attempts=CASE WHEN window_started_at<strftime('%Y-%m-%dT%H:%M:%fZ','now','-15 minutes') THEN 1 ELSE failed_attempts+1 END,window_started_at=CASE WHEN window_started_at<strftime('%Y-%m-%dT%H:%M:%fZ','now','-15 minutes') THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE window_started_at END,blocked_until=CASE WHEN (CASE WHEN window_started_at<strftime('%Y-%m-%dT%H:%M:%fZ','now','-15 minutes') THEN 1 ELSE failed_attempts+1 END)>=10 THEN strftime('%Y-%m-%dT%H:%M:%fZ','now','+15 minutes') ELSE blocked_until END,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(ipHash).run();
  return json({error:"We could not verify access to this student account. Check the code and ensure the school has verified your parent/guardian contact. No student information has been disclosed."},403);
 }
 await env.GKE_DB.prepare("DELETE FROM gke_schoolpay_parent_access_limits WHERE ip_hash=?").bind(ipHash).run();
 if(clean(body.action,40)==="raise-dispute"){
  const category=clean(body.category,60),description=clean(body.description,2000);
  if(!["payment_not_reflected","wrong_amount","wrong_student","duplicate_payment","refund_request","other"].includes(category)||description.length<15)return json({error:"Choose a valid issue category and describe the problem in at least 15 characters."},400);
  const disputeId=id();
  try{
   await env.GKE_DB.prepare("INSERT INTO gke_school_disputes(id,school_id,student_id,raised_by_type,category,description) VALUES(?,?,?,'parent_guardian',?,?)").bind(disputeId,access.school_id,access.student_id,category,description).run();
   await env.GKE_DB.prepare("INSERT INTO gke_school_audit_events(id,school_id,actor_account_id,event_type,entity_type,entity_id,metadata_json) VALUES(?,?,?,'parent_dispute_opened','dispute',?,?)").bind(id(),access.school_id,account.id,disputeId,JSON.stringify({studentId:access.student_id,category})).run();
   return json({ok:true,message:"Your report has been sent to the school. Keep any bank or payment reference for follow-up.",disputeReference:disputeId},201);
  }catch{return json({error:"Your report could not be saved. Please try again later."},503);}
 }
 const [terms,assessments,ledger,ledgerTotals,termBalances]=await Promise.all([
  env.GKE_DB.prepare("SELECT id,academic_session,term_name,starts_on,ends_on,resumes_on FROM gke_school_terms WHERE school_id=? ORDER BY starts_on DESC").bind(access.school_id).all(),
  env.GKE_DB.prepare("SELECT a.id,a.term_id,a.description,a.amount_minor,a.currency,a.created_at,t.academic_session,t.term_name FROM gke_student_fee_assessments a LEFT JOIN gke_school_terms t ON t.id=a.term_id WHERE a.school_id=? AND a.student_id=? AND a.assessment_status IN ('active','adjusted') ORDER BY a.created_at DESC").bind(access.school_id,access.student_id).all(),
  env.GKE_DB.prepare("SELECT source_type,source_reference,description,debit_minor,credit_minor,currency,payment_date,payment_received_from,payment_method,created_at FROM gke_student_ledger_entries WHERE school_id=? AND student_id=? ORDER BY created_at DESC LIMIT 251 OFFSET ?").bind(access.school_id,access.student_id,ledgerOffset).all(),
  env.GKE_DB.prepare("SELECT currency,SUM(CASE WHEN source_type='assessment' THEN debit_minor ELSE 0 END) AS assessed_minor,SUM(credit_minor) AS credited_minor,SUM(debit_minor-credit_minor) AS balance_minor FROM gke_student_ledger_entries WHERE school_id=? AND student_id=? GROUP BY currency").bind(access.school_id,access.student_id).all(),
  env.GKE_DB.prepare("SELECT l.term_id,l.currency,SUM(l.debit_minor-l.credit_minor) AS balance_minor,t.academic_session,t.term_name FROM gke_student_ledger_entries l LEFT JOIN gke_school_terms t ON t.id=l.term_id WHERE l.school_id=? AND l.student_id=? AND l.term_id IS NOT NULL GROUP BY l.term_id,l.currency ORDER BY t.academic_session DESC,t.term_name").bind(access.school_id,access.student_id).all()
 ]);
 const totals={};
 for(const row of ledgerTotals.results||[]){const net=Number(row.balance_minor||0);totals[row.currency]={assessedMinor:Number(row.assessed_minor||0),paidAndCreditedMinor:Number(row.credited_minor||0),balanceMinor:Math.max(0,net),creditBalanceMinor:Math.max(0,-net)};}
 const activePaystackRoute=await env.GKE_DB.prepare("SELECT ba.id FROM gke_schools s JOIN gke_school_bank_accounts ba ON ba.school_id=s.id WHERE s.id=? AND s.verification_status='verified' AND s.operating_status='active' AND ba.provider_name='paystack' AND ba.is_active=1 AND ba.verification_status='verified' AND ba.paystack_subaccount_status='verified' AND ba.provider_recipient_code IS NOT NULL LIMIT 1").bind(access.school_id).first();
 const directTransferRow=await env.GKE_DB.prepare("SELECT bank_name,encrypted_account_reference,account_name,currency,verification_status FROM gke_school_payment_accounts WHERE school_id=? AND account_purpose='direct_transfer' ORDER BY created_at DESC LIMIT 1").bind(access.school_id).first();
 let directTransferAccount=null;
 if(directTransferRow?.verification_status==="verified"&&env.GKE_SCHOOLPAY_ENCRYPTION_KEY){try{directTransferAccount={bankName:directTransferRow.bank_name,accountName:directTransferRow.account_name,accountNumber:await decryptSchoolAccount(directTransferRow.encrypted_account_reference,String(env.GKE_SCHOOLPAY_ENCRYPTION_KEY),access.school_id),currency:directTransferRow.currency,studentPaymentReference:code};}catch{}}
 const eventId=id();
 await env.GKE_DB.prepare("INSERT INTO gke_school_audit_events(id,school_id,actor_account_id,event_type,entity_type,entity_id,metadata_json) VALUES(?,?,?,'parent_statement_accessed','student',?,?)").bind(eventId,access.school_id,account.id,access.student_id,JSON.stringify({accessMethod:"verified_guardian_account"})).run();
 const ledgerRows=ledger.results||[],ledgerHasMore=ledgerRows.length>250;
 return json({ok:true,student:{firstName:access.first_name,lastName:access.last_name,otherNames:access.other_names,className:access.class_name,campusName:access.campus_name,status:access.student_status},school:{name:access.school_name,schoolCode:access.school_code},terms:terms.results||[],termBalances:(termBalances.results||[]).map(x=>({...x,balance_minor:Math.max(0,Number(x.balance_minor||0))})),assessments:assessments.results||[],ledger:ledgerRows.slice(0,250),totals,ledgerOffset,ledgerHasMore,collectionStatus:activePaystackRoute?"enabled":"not_enabled",directTransferAccount,message:activePaystackRoute?"School-approved online collection is available. The parent pays the exact amount selected; the school bears Paystack's actual processing fee and GKE's 2% remains separate.":"This is a read-only statement until the school completes GKE verification and its Paystack subaccount is provider-verified."});
}
