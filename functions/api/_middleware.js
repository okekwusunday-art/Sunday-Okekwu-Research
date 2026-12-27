const json=(data,status=403)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
const enc=new TextEncoder();
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const digest=async value=>b64(await crypto.subtle.digest("SHA-256",enc.encode(value)));
export async function onRequest(ctx){
 const {request,env}=ctx;
 const path=new URL(request.url).pathname;
 if(path==="/api/auth"||path==="/api/health"||!env.GKE_DB)return ctx.next();
 const token=(request.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("gke_session="))?.slice(12);
 if(!token)return ctx.next();
 try{
  const account=await env.GKE_DB.prepare("SELECT a.id,s.founder_mfa_verified FROM auth_sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now') AND a.account_status='active'").bind(await digest(token)).first();
  if(!account)return ctx.next();
  const role=await env.GKE_DB.prepare("SELECT 1 AS ok FROM account_roles WHERE account_id=? AND role IN ('owner','administrator') LIMIT 1").bind(account.id).first();
  if(role&&Number(account.founder_mfa_verified)!==1)return json({error:"Founder administration requires an Android passkey followed by Google sign-in."},403);
  return ctx.next();
 }catch{return json({error:"The Founder security check is temporarily unavailable. No administrative action was allowed."},503);}
}
