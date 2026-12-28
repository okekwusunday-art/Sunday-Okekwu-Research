const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const json=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:H});
const enc=new TextEncoder(),b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\\+/g,"-").replace(/\\//g,"_").replace(/=+$/,"");
const digest=async s=>b64(await crypto.subtle.digest("SHA-256",enc.encode(s)));
const cookie=r=>(r.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("gke_session="))?.slice(12)||"";
async function founder(ctx){
 const token=cookie(ctx.request);if(!token)return null;
 const hash=await digest(token);
 const account=await ctx.env.GKE_DB.prepare("SELECT a.id,a.email,a.display_name FROM auth_sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now') AND a.account_status='active' AND s.founder_mfa_verified=1").bind(hash).first();
 if(!account)return null;
 const role=await ctx.env.GKE_DB.prepare("SELECT 1 AS ok FROM account_roles WHERE account_id=? AND role IN ('owner','administrator') LIMIT 1").bind(account.id).first();
 return role?account:null;
}
export async function onRequest(ctx){
 const {request,env}=ctx;if(!env.GKE_DB)return json({error:"Database unavailable."},503);
 const u=new URL(request.url);
 if(request.headers.get("Origin")&&request.headers.get("Origin")!==u.origin)return json({error:"Request origin rejected."},403);
 if(request.method!=="GET")return json({error:"Method not allowed."},405);
 const actor=await founder(ctx);if(!actor)return json({error:"Founder sign-in with verified passkey and Google identity is required."},401);
 const schoolId=String(u.searchParams.get("schoolId")||"").trim().slice(0,80);
 const classId=String(u.searchParams.get("classId")||"").trim().slice(0,80);
 const termId=String(u.searchParams.get("termId")||"").trim().slice(0,80);
 const requestedOffset=Number(u.searchParams.get("offset")||0);const offset=Number.isSafeInteger(requestedOffset)&&requestedOffset>=0?Math.min(requestedOffset,10000000):0;
 try{
  const [schools,schoolTotals,serviceCharges]=await Promise.all([
   env.GKE_DB.prepare("SELECT s.id,s.school_code,s.display_name,s.legal_name,s.state_region,s.verification_status,s.operating_status,s.created_at,a.display_name AS owner_name,a.email AS owner_email,COUNT(DISTINCT st.id) AS student_count FROM gke_schools s LEFT JOIN accounts a ON a.id=s.owner_account_id LEFT JOIN gke_students st ON st.school_id=s.id GROUP BY s.id ORDER BY s.created_at DESC").all(),
   env.GKE_DB.prepare("SELECT l.school_id,l.currency,SUM(CASE WHEN l.source_type IN ('assessment','refund','reversal') THEN l.debit_minor WHEN l.source_type='adjustment' THEN l.debit_minor ELSE 0 END) AS assessed_and_debit_minor,SUM(CASE WHEN l.source_type IN ('payment','offline_payment','credit') THEN l.credit_minor WHEN l.source_type='adjustment' THEN l.credit_minor ELSE 0 END) AS paid_and_credit_minor,COUNT(*) AS ledger_entries FROM gke_student_ledger_entries l GROUP BY l.school_id,l.currency").all(),
   env.GKE_DB.prepare("WITH due AS (SELECT school_id,currency,SUM(obligation_minor) AS due_minor FROM gke_school_service_charge_obligations GROUP BY school_id,currency), receipts AS (SELECT school_id,currency,SUM(CASE WHEN receipt_status='verified' THEN amount_minor ELSE 0 END) AS verified_minor,SUM(CASE WHEN receipt_status='pending' THEN amount_minor ELSE 0 END) AS pending_minor FROM gke_school_service_charge_receipts GROUP BY school_id,currency) SELECT s.id AS school_id,COALESCE(d.currency,r.currency,'NGN') AS currency,COALESCE(d.due_minor,0) AS due_minor,COALESCE(r.verified_minor,0) AS verified_minor,COALESCE(r.pending_minor,0) AS pending_minor FROM gke_schools s LEFT JOIN due d ON d.school_id=s.id LEFT JOIN receipts r ON r.school_id=s.id AND r.currency=d.currency UNION SELECT r.school_id,r.currency,0,r.verified_minor,r.pending_minor FROM receipts r LEFT JOIN due d ON d.school_id=r.school_id AND d.currency=r.currency WHERE d.school_id IS NULL").all()
  ]);
  let classes={results:[]},transactions={results:[]},terms={results:[]},classOptions={results:[]},paymentOrders={results:[]},settlements={results:[]},gkeReceipts={results:[]},classServiceCharges={results:[]};
  if(schoolId){
   const school=await env.GKE_DB.prepare("SELECT id FROM gke_schools WHERE id=?").bind(schoolId).first();
   if(!school)return json({error:"Selected school was not found."},404);
   const where=["st.school_id=?"];const binds=[schoolId];
   if(termId){where.push("l.term_id=?");binds.push(termId);}
   if(classId){where.push("st.class_id=?");binds.push(classId);}
   const filter=where.join(" AND ");
   [classes,transactions,terms,classOptions,paymentOrders,settlements,gkeReceipts,classServiceCharges]=await Promise.all([
    env.GKE_DB.prepare("SELECT st.class_id,COALESCE(cl.class_name,'Unassigned') AS class_name,COALESCE(cl.campus_name,'') AS campus_name,l.term_id,COALESCE(t.academic_session,'Term not assigned') AS academic_session,COALESCE(t.term_name,'') AS term_name,COALESCE(l.currency,'NGN') AS currency,COUNT(DISTINCT st.id) AS student_count,SUM(CASE WHEN l.source_type IN ('assessment','refund','reversal') THEN l.debit_minor WHEN l.source_type='adjustment' THEN l.debit_minor ELSE 0 END) AS assessed_and_debit_minor,SUM(CASE WHEN l.source_type IN ('payment','offline_payment','credit') THEN l.credit_minor WHEN l.source_type='adjustment' THEN l.credit_minor ELSE 0 END) AS paid_and_credit_minor,COUNT(l.id) AS transaction_count FROM gke_students st LEFT JOIN gke_school_classes cl ON cl.id=st.class_id LEFT JOIN gke_student_ledger_entries l ON l.student_id=st.id LEFT JOIN gke_school_terms t ON t.id=l.term_id WHERE "+filter+" GROUP BY st.class_id,l.term_id,COALESCE(l.currency,'NGN') ORDER BY t.academic_session DESC,t.term_name,cl.class_name,l.currency").bind(...binds).all(),
    env.GKE_DB.prepare("SELECT l.id,l.school_id,l.student_id,l.term_id,l.source_type,l.source_reference,l.description,l.debit_minor,l.credit_minor,l.currency,l.payment_date,l.payment_received_from,l.payment_method,l.created_at,st.first_name,st.last_name,COALESCE(cl.class_name,'Unassigned') AS class_name,COALESCE(cl.campus_name,'') AS campus_name,COALESCE(t.academic_session,'') AS academic_session,COALESCE(t.term_name,'') AS term_name,a.display_name AS recorded_by_name FROM gke_student_ledger_entries l JOIN gke_students st ON st.id=l.student_id LEFT JOIN gke_school_classes cl ON cl.id=st.class_id LEFT JOIN gke_school_terms t ON t.id=l.term_id LEFT JOIN accounts a ON a.id=l.recorded_by WHERE l.school_id=?"+(termId?" AND l.term_id=?":"")+(classId?" AND st.class_id=?":"")+" ORDER BY COALESCE(l.payment_date,l.created_at) DESC,l.created_at DESC LIMIT 500 OFFSET ?").bind(...[schoolId,...(termId?[termId]:[]),...(classId?[classId]:[]),offset]).all(),
    env.GKE_DB.prepare("SELECT id,academic_session,term_name FROM gke_school_terms WHERE school_id=? ORDER BY academic_session DESC,term_name").bind(schoolId).all(),
    env.GKE_DB.prepare("SELECT id,class_name,campus_name FROM gke_school_classes WHERE school_id=? ORDER BY class_name,campus_name").bind(schoolId).all(),
    env.GKE_DB.prepare("SELECT o.id,o.provider,o.provider_reference,o.amount_minor,o.currency,o.purpose,o.order_status,o.provider_transaction_id,o.provider_fee_minor,o.school_net_minor,o.created_at,o.paid_at,st.first_name,st.last_name,COALESCE(cl.class_name,'Unassigned') AS class_name FROM gke_school_payment_orders o JOIN gke_students st ON st.id=o.student_id LEFT JOIN gke_school_classes cl ON cl.id=st.class_id WHERE o.school_id=?"+(classId?" AND st.class_id=?":"")+" ORDER BY o.created_at DESC LIMIT 1000").bind(...[schoolId,...(classId?[classId]:[])]).all(),
    env.GKE_DB.prepare("SELECT id,provider_name,provider_settlement_reference,currency,gross_amount_minor,provider_fee_minor,net_amount_minor,settlement_status,expected_settlement_at,settled_at,reconciliation_note,created_at FROM gke_school_settlements WHERE school_id=? ORDER BY created_at DESC LIMIT 500").bind(schoolId).all(),
    env.GKE_DB.prepare("SELECT r.id,r.term_id,r.currency,r.amount_minor,r.payer_reference,r.payment_channel,r.receipt_status,r.created_at,r.reviewed_at,r.gke_bank_reference,t.academic_session,t.term_name,submitted.display_name AS submitted_by_name,reviewed.display_name AS reviewed_by_name FROM gke_school_service_charge_receipts r JOIN gke_school_terms t ON t.id=r.term_id LEFT JOIN accounts submitted ON submitted.id=r.submitted_by LEFT JOIN accounts reviewed ON reviewed.id=r.reviewed_by WHERE r.school_id=? ORDER BY r.created_at DESC LIMIT 500").bind(schoolId).all(),
    env.GKE_DB.prepare("SELECT st.class_id,o.term_id,o.currency,SUM(o.assessed_base_minor) AS assessed_base_minor,SUM(o.obligation_minor) AS gke_due_minor FROM gke_school_service_charge_obligations o JOIN gke_students st ON st.id=o.student_id WHERE o.school_id=?"+(termId?" AND o.term_id=?":"")+(classId?" AND st.class_id=?":"")+" GROUP BY st.class_id,o.term_id,o.currency").bind(...[schoolId,...(termId?[termId]:[]),...(classId?[classId]:[])]).all()
   ]);
  }
  return json({founder:actor.display_name,schools:schools.results||[],schoolTotals:schoolTotals.results||[],serviceCharges:serviceCharges.results||[],selectedSchoolId:schoolId,selectedClassId:classId,selectedTermId:termId,classes:classes.results||[],classOptions:classOptions.results||[],transactions:transactions.results||[],paymentOrders:paymentOrders.results||[],settlements:settlements.results||[],gkeReceipts:gkeReceipts.results||[],classServiceCharges:classServiceCharges.results||[],terms:terms.results||[],transactionLimit:500,nextOffset:(transactions.results||[]).length===500?offset+500:null});
 }catch(error){return json({error:"Founder SchoolPay financial records could not be loaded. "+String(error?.message||"Database query failed.")},503);}
}
