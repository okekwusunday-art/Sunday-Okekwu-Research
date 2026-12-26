const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const json=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:H});
const enc=new TextEncoder(),id=()=>crypto.randomUUID();
const digest=async s=>{const b=await crypto.subtle.digest("SHA-256",enc.encode(s));return btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");};
function token(r){return (r.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("gke_session="))?.slice(12)||"";}
async function account(ctx){const t=token(ctx.request);if(!t)return null;const hash=await digest(t),a=await ctx.env.GKE_DB.prepare("SELECT a.id,a.email,a.display_name,a.account_status FROM auth_sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now') AND a.account_status='active'").bind(hash).first();if(!a)return null;const roles=await ctx.env.GKE_DB.prepare("SELECT role FROM account_roles WHERE account_id=?").bind(a.id).all();a.roles=(roles.results||[]).map(x=>x.role);return a;}
export async function onRequest(ctx){
 const {request,env}=ctx;if(!env.GKE_DB)return json({error:"GKE database unavailable."},503);
 const a=await account(ctx);if(!a)return json({error:"Sign in to your GKE account first."},401);
 if(!a.roles.some(x=>["seller","owner","administrator"].includes(x)))return json({error:"A seller account is required to access marketplace withdrawals."},403);
 const u=new URL(request.url);
 if(request.method==="GET"){
  try{
   const balance=await env.GKE_DB.prepare("SELECT COALESCE(SUM(CASE WHEN direction='credit' THEN amount_minor ELSE -amount_minor END),0) AS available_minor FROM gke_marketplace_wallet_entries WHERE account_id=? AND currency='NGN' AND entry_status='posted'").bind(a.id).first();
   const withdrawals=await env.GKE_DB.prepare("SELECT id,amount_minor,currency,withdrawal_status,requested_at,updated_at,provider_reference FROM gke_marketplace_withdrawals WHERE account_id=? ORDER BY requested_at DESC LIMIT 50").bind(a.id).all();
   const beneficiaries=await env.GKE_DB.prepare("SELECT id,beneficiary_type,payout_currency,account_last_four,verification_status,verified_at FROM gke_beneficiaries WHERE account_id=? AND country_code='NG' ORDER BY created_at DESC").bind(a.id).all();
   const kyc=await env.GKE_DB.prepare("SELECT verification_status,provider_name,provider_case_reference,verified_at FROM gke_identity_verifications WHERE account_id=? AND country_code='NG' AND document_type='NIN'").bind(a.id).first();
   return json({ok:true,account:{name:a.display_name,email:a.email},currency:"NGN",availableMinor:Number(balance?.available_minor||0),withdrawals:withdrawals.results||[],beneficiaries:beneficiaries.results||[],ninVerification:kyc||{verification_status:"not_started",provider_name:null,provider_case_reference:null,verified_at:null},notice:"Balances represent posted GKE wallet entries. A withdrawal request is not a bank transfer; an approved payout provider and operator settlement step are required."});
  }catch{return json({error:"Marketplace wallet tables are not installed. Apply migration 0016 first."},503);}
 }
 if(request.method!=="POST")return json({error:"Method not allowed."},405);
 if(request.headers.get("Origin")&&request.headers.get("Origin")!==u.origin)return json({error:"Request origin rejected."},403);
 let b;try{b=await request.json()}catch{return json({error:"Invalid JSON."},400);}
 if(b.action!=="withdrawal_request")return json({error:"Unknown wallet action."},400);
 const amountText=String(b.amountNaira??"").trim(),amount=Number(amountText),minor=Math.round(amount*100),beneficiaryId=String(b.beneficiaryId||"").slice(0,100),key=String(b.idempotencyKey||"").slice(0,100);
 if(!/^(?:0|[1-9]\\d{0,8})(?:\\.\\d{1,2})?$/.test(amountText)||!Number.isSafeInteger(minor)||Math.abs(amount*100-minor)>0.000001||minor<100000||minor>10000000000)return json({error:"Enter a withdrawal amount between ₦1,000 and ₦100,000,000."},400);
 if(!beneficiaryId||key.length<16)return json({error:"Select a verified Nigerian bank beneficiary and submit again."},400);
 try{
  const prior=await env.GKE_DB.prepare("SELECT id,withdrawal_status FROM gke_marketplace_withdrawals WHERE idempotency_key=? AND account_id=?").bind(key,a.id).first();if(prior)return json({ok:true,withdrawal:prior,duplicate:true});
  const kyc=await env.GKE_DB.prepare("SELECT verification_status FROM gke_identity_verifications WHERE account_id=? AND country_code='NG' AND document_type='NIN'").bind(a.id).first();
  if(kyc?.verification_status!=="verified")return json({error:"Nigerian NIN verification must be completed by an authorised provider before withdrawals are enabled."},403);
  const beneficiary=await env.GKE_DB.prepare("SELECT id,verification_status,payout_currency FROM gke_beneficiaries WHERE id=? AND account_id=? AND country_code='NG'").bind(beneficiaryId,a.id).first();
  if(!beneficiary||beneficiary.verification_status!=="verified"||beneficiary.payout_currency!=="NGN")return json({error:"A verified Nigerian NGN bank beneficiary is required before withdrawal."},403);
  const wid=id(),hold=id();
  // Conditional INSERT checks the posted balance inside the same D1 batch that records the hold.
  // This prevents two simultaneous requests from spending the same available balance.
  const results=await env.GKE_DB.batch([
   env.GKE_DB.prepare("INSERT INTO gke_marketplace_withdrawals(id,account_id,beneficiary_id,amount_minor,currency,idempotency_key) SELECT ?,?,?,?,'NGN',? WHERE COALESCE((SELECT SUM(CASE WHEN direction='credit' THEN amount_minor ELSE -amount_minor END) FROM gke_marketplace_wallet_entries WHERE account_id=? AND currency='NGN' AND entry_status='posted'),0)>=?").bind(wid,a.id,beneficiaryId,minor,key,a.id,minor),
   env.GKE_DB.prepare("INSERT INTO gke_marketplace_wallet_entries(id,account_id,entry_type,direction,amount_minor,currency,entry_status,idempotency_key,description) SELECT ?,?,'withdrawal_hold','debit',?,'NGN','posted',?,'Seller withdrawal request hold' WHERE EXISTS(SELECT 1 FROM gke_marketplace_withdrawals WHERE id=?)").bind(hold,a.id,minor,"withdrawal-hold:"+key,wid)
  ]);
  if(Number(results?.[0]?.meta?.changes||0)!==1)return json({error:"Insufficient available seller balance. Refresh your wallet and try again."},409);\n  if(Number(results?.[1]?.meta?.changes||0)!==1)return json({error:"The withdrawal reserve could not be recorded. No withdrawal was accepted."},503);
  return json({ok:true,withdrawal:{id:wid,amountMinor:minor,currency:"NGN",status:"requested"},message:"Withdrawal request recorded. It will be reviewed; no money has been transferred yet."},201);
 }catch{return json({error:"Withdrawal request could not be recorded. Check that migration 0016 is applied and retry with a new request."},503);}
}
