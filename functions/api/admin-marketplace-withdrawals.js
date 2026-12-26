const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const json=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:H});
const enc=new TextEncoder(),id=()=>crypto.randomUUID();
const digest=async s=>{const b=await crypto.subtle.digest("SHA-256",enc.encode(s));return btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\\+/g,"-").replace(/\\//g,"_").replace(/=+$/,"");};
function token(r){return (r.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("gke_session="))?.slice(12)||"";}
async function administrator(ctx){
 const t=token(ctx.request);if(!t)return null;
 const a=await ctx.env.GKE_DB.prepare("SELECT a.id,a.email,a.display_name FROM auth_sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now') AND a.account_status='active'").bind(await digest(t)).first();
 if(!a)return null;
 const role=await ctx.env.GKE_DB.prepare("SELECT 1 AS ok FROM account_roles WHERE account_id=? AND role IN ('owner','administrator') LIMIT 1").bind(a.id).first();
 return role?a:null;
}
export async function onRequest(ctx){
 const {request,env}=ctx;if(!env.GKE_DB)return json({error:"GKE database unavailable."},503);
 const admin=await administrator(ctx);if(!admin)return json({error:"Founder or administrator sign-in required."},401);
 const u=new URL(request.url);
 if(request.method==="GET"){
  try{
   const rows=await env.GKE_DB.prepare("SELECT w.id,w.account_id,w.beneficiary_id,w.amount_minor,w.currency,w.withdrawal_status,w.requested_at,w.updated_at,w.reviewed_at,w.rejection_reason,a.display_name AS seller_name,a.email AS seller_email,b.account_last_four,b.beneficiary_type FROM gke_marketplace_withdrawals w JOIN accounts a ON a.id=w.account_id JOIN gke_beneficiaries b ON b.id=w.beneficiary_id ORDER BY CASE w.withdrawal_status WHEN 'requested' THEN 0 WHEN 'under_review' THEN 1 WHEN 'approved' THEN 2 ELSE 3 END,w.requested_at ASC LIMIT 200").all();
   return json({ok:true,withdrawals:rows.results||[],notice:"Approval records authorisation only. It does not initiate or confirm a bank transfer."});
  }catch{return json({error:"Withdrawal review records are unavailable. Apply migration 0017."},503);}
 }
 if(request.method!=="POST")return json({error:"Method not allowed."},405);
 if(request.headers.get("Origin")&&request.headers.get("Origin")!==u.origin)return json({error:"Request origin rejected."},403);
 let b;try{b=await request.json()}catch{return json({error:"Invalid JSON."},400);}
 const withdrawalId=String(b.withdrawalId||"").slice(0,100),action=String(b.action||""),note=String(b.note||"").trim().slice(0,1000);
 if(!withdrawalId)return json({error:"Withdrawal reference is required."},400);
 const row=await env.GKE_DB.prepare("SELECT id,account_id,amount_minor,withdrawal_status FROM gke_marketplace_withdrawals WHERE id=?").bind(withdrawalId).first();
 if(!row)return json({error:"Withdrawal request not found."},404);
 const now="strftime('%Y-%m-%dT%H:%M:%fZ','now')";
 if(action==="review"){
  if(row.withdrawal_status!=="requested")return json({error:"Only newly requested withdrawals can be moved into review."},409);
  const r=await env.GKE_DB.prepare("UPDATE gke_marketplace_withdrawals SET withdrawal_status='under_review',reviewed_by_account_id=?,reviewed_at="+now+",updated_at="+now+" WHERE id=? AND withdrawal_status='requested'").bind(admin.id,withdrawalId).run();
  if(Number(r.meta?.changes||0)!==1)return json({error:"The request changed before it could be reviewed. Refresh the queue."},409);
 }else if(action==="approve"){
  if(!["requested","under_review"].includes(row.withdrawal_status))return json({error:"Only requested or reviewed withdrawals can be approved."},409);
  const r=await env.GKE_DB.prepare("UPDATE gke_marketplace_withdrawals SET withdrawal_status='approved',reviewed_by_account_id=?,reviewed_at="+now+",updated_at="+now+",rejection_reason=NULL WHERE id=? AND withdrawal_status IN ('requested','under_review')").bind(admin.id,withdrawalId).run();
  if(Number(r.meta?.changes||0)!==1)return json({error:"The request changed before approval. Refresh the queue."},409);
 }else if(action==="reject"){
  if(!["requested","under_review"].includes(row.withdrawal_status))return json({error:"Only requested or reviewed withdrawals can be rejected."},409);
  if(note.length<5)return json({error:"Enter a clear rejection reason of at least five characters."},400);
  try{
   const releaseKey="withdrawal-release:"+withdrawalId;
   const results=await env.GKE_DB.batch([
    env.GKE_DB.prepare("UPDATE gke_marketplace_withdrawals SET withdrawal_status='rejected',reviewed_by_account_id=?,reviewed_at="+now+",rejection_reason=?,updated_at="+now+" WHERE id=? AND withdrawal_status IN ('requested','under_review')").bind(admin.id,note,withdrawalId),
    env.GKE_DB.prepare("INSERT INTO gke_marketplace_wallet_entries(id,account_id,entry_type,direction,amount_minor,currency,entry_status,idempotency_key,description) SELECT ?,account_id,'withdrawal_release','credit',amount_minor,currency,'posted',?,? FROM gke_marketplace_withdrawals WHERE id=? AND withdrawal_status='rejected' ON CONFLICT(idempotency_key) DO NOTHING").bind(id(),releaseKey,"Release of rejected withdrawal "+withdrawalId,withdrawalId),
    env.GKE_DB.prepare("INSERT INTO audit_events(id,actor_account_id,event_type,entity_type,entity_id,event_metadata) VALUES(?,?,?,?,?,?)").bind(id(),admin.id,"marketplace_withdrawal_rejected","marketplace_withdrawal",withdrawalId,JSON.stringify({reason:note,accountId:row.account_id,amountMinor:row.amount_minor}))
   ]);
   if(Number(results?.[0]?.meta?.changes||0)!==1)return json({error:"The request was already changed by another administrator. Refresh the queue."},409);
  }catch{return json({error:"Rejection and wallet release could not be recorded safely. No confirmation was issued."},503);}
 }else return json({error:"Choose review, approve or reject."},400);
 try{await env.GKE_DB.prepare("INSERT INTO audit_events(id,actor_account_id,event_type,entity_type,entity_id,event_metadata) VALUES(?,?,?,?,?,?)").bind(id(),admin.id,"marketplace_withdrawal_"+action,"marketplace_withdrawal",withdrawalId,JSON.stringify({accountId:row.account_id,amountMinor:row.amount_minor,note:note||null})).run();}catch{}
 const updated=await env.GKE_DB.prepare("SELECT id,withdrawal_status,reviewed_at,rejection_reason FROM gke_marketplace_withdrawals WHERE id=?").bind(withdrawalId).first();
 return json({ok:true,withdrawal:updated,message:action==="approve"?"Withdrawal approved for settlement review. No bank transfer has been sent.":action==="reject"?"Withdrawal rejected and reserved balance released.":"Withdrawal moved into review."});
}
