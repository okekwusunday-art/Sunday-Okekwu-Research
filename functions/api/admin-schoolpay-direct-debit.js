const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const json=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:H});
import { getFounder } from "./_security.js";
export async function onRequest(ctx){
 const {request,env}=ctx;if(!env.GKE_DB)return json({error:"Database unavailable."},503);
 const u=new URL(request.url);
 if(request.headers.get("Origin")&&request.headers.get("Origin")!==u.origin)return json({error:"Request origin rejected."},403);
 if(request.method!=="GET")return json({error:"Method not allowed."},405);
 const founder=await getFounder(ctx);if(!founder)return json({error:"Verified Founder Control Centre access is required."},401);
 const schoolId=String(u.searchParams.get("schoolId")||"").trim().slice(0,80),termId=String(u.searchParams.get("termId")||"").trim().slice(0,80);
 try{
  const [debitSummary,affiliateSummary,providerFeeSummary]=await Promise.all([
   env.GKE_DB.prepare("SELECT p.school_id,i.currency,COUNT(DISTINCT p.id) AS plan_count,COUNT(DISTINCT CASE WHEN m.mandate_status='active' THEN p.id END) AS active_mandate_count,SUM(CASE WHEN i.instalment_status='paid' THEN i.amount_minor ELSE 0 END) AS collected_minor,SUM(CASE WHEN i.instalment_status NOT IN ('paid','cancelled') THEN i.amount_minor ELSE 0 END) AS outstanding_minor,SUM(CASE WHEN i.instalment_status='failed' THEN 1 ELSE 0 END) AS failed_instalments FROM gke_school_service_charge_plans p JOIN gke_school_service_charge_instalments i ON i.plan_id=p.id LEFT JOIN gke_school_debit_mandates m ON m.id=p.mandate_id GROUP BY p.school_id,i.currency").all(),
   env.GKE_DB.prepare("SELECT school_id,currency,SUM(commission_minor) AS commission_minor,COUNT(*) AS commission_count,SUM(CASE WHEN commission_status='payable' THEN commission_minor ELSE 0 END) AS payable_minor,SUM(CASE WHEN commission_status='paid' THEN commission_minor ELSE 0 END) AS paid_minor FROM gke_affiliate_commissions GROUP BY school_id,currency").all(),
   env.GKE_DB.prepare("SELECT r.school_id,r.currency,SUM(e.amount_minor) AS provider_fee_minor FROM gke_ledger_transactions t JOIN gke_ledger_entries e ON e.transaction_id=t.id JOIN gke_school_service_charge_receipts r ON r.payer_reference=t.source_reference WHERE t.transaction_type='provider_fee' AND e.ledger_account_code='PAYSTACK_PROCESSING_EXPENSE' GROUP BY r.school_id,r.currency").all()
  ]);
  let plans={results:[]},attempts={results:[]},mandates={results:[]};
  if(schoolId){
   const school=await env.GKE_DB.prepare("SELECT id FROM gke_schools WHERE id=?").bind(schoolId).first();
   if(!school)return json({error:"Selected school was not found."},404);
   [plans,attempts,mandates]=await Promise.all([
    env.GKE_DB.prepare("SELECT p.id,p.term_id,p.currency,p.approved_obligation_minor,p.previously_verified_minor,p.plan_total_minor,p.plan_status,p.created_at,m.mandate_status,m.bank_name,m.account_last_four,m.customer_email,COUNT(i.id) AS instalment_count,SUM(CASE WHEN i.instalment_status='paid' THEN i.amount_minor ELSE 0 END) AS collected_minor,SUM(CASE WHEN i.instalment_status NOT IN ('paid','cancelled') THEN i.amount_minor ELSE 0 END) AS outstanding_minor FROM gke_school_service_charge_plans p LEFT JOIN gke_school_debit_mandates m ON m.id=p.mandate_id LEFT JOIN gke_school_service_charge_instalments i ON i.plan_id=p.id WHERE p.school_id=?"+(termId?" AND p.term_id=?":"")+" GROUP BY p.id ORDER BY p.created_at DESC").bind(...[schoolId,...(termId?[termId]:[])]).all(),
    env.GKE_DB.prepare("SELECT a.id,a.instalment_id,a.requested_amount_minor,a.currency,a.attempt_status,a.provider_reference,a.provider_transaction_id,a.response_code,a.response_message,a.created_at,a.completed_at,i.instalment_number,i.due_on FROM gke_school_debit_attempts a JOIN gke_school_service_charge_instalments i ON i.id=a.instalment_id WHERE a.school_id=?"+(termId?" AND a.term_id=?":"")+" ORDER BY a.created_at DESC LIMIT 500").bind(...[schoolId,...(termId?[termId]:[])]).all(),
    env.GKE_DB.prepare("SELECT m.id,m.provider_mandate_reference,m.customer_email,m.bank_name,m.account_last_four,m.mandate_status,m.authorised_at,m.last_verified_at,m.created_at,p.term_id FROM gke_school_debit_mandates m LEFT JOIN gke_school_service_charge_plans p ON p.mandate_id=m.id WHERE m.school_id=? ORDER BY m.created_at DESC LIMIT 100").bind(schoolId).all()
   ]);
  }
  return json({founder:founder.display_name,selectedSchoolId:schoolId,selectedTermId:termId,debitSummary:debitSummary.results||[],affiliateSummary:affiliateSummary.results||[],providerFeeSummary:providerFeeSummary.results||[],plans:plans.results||[],attempts:attempts.results||[],mandates:mandates.results||[]});
 }catch(error){return json({error:"Founder Direct Debit reporting could not be loaded. "+String(error?.message||"Database query failed.")},503);}
}
