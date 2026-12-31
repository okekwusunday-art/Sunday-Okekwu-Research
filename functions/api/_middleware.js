const json=(data,status=403)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
const enc=new TextEncoder();
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const digest=async value=>b64(await crypto.subtle.digest("SHA-256",enc.encode(value)));

function secureApiResponse(response){
 const secured=new Response(response.body,response);
 secured.headers.set("Cache-Control","no-store");
 secured.headers.set("X-Content-Type-Options","nosniff");
 secured.headers.set("X-Frame-Options","DENY");
 secured.headers.set("Referrer-Policy","no-referrer");
 secured.headers.set("Permissions-Policy","camera=(), microphone=(), geolocation=()");
 secured.headers.set("Content-Security-Policy","default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
 return secured;
}

export async function onRequest(ctx){
 const {request,env}=ctx;
 const path=new URL(request.url).pathname;
 let response;
 if(path==="/api/auth"||path==="/api/health"||!env.GKE_DB){
  response=await ctx.next();
  return secureApiResponse(response);
 }

 const token=(request.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("gke_session="))?.slice(12);
 if(!token){
  response=await ctx.next();
  return secureApiResponse(response);
 }

 try{
  const sessionColumns=await env.GKE_DB.prepare("PRAGMA table_info(auth_sessions)").all();
  const hasAuthProvider=(sessionColumns.results||[]).some(column=>column.name==="auth_provider");
  const sessionQuery=hasAuthProvider
   ?"SELECT a.id,a.auth_subject,s.founder_mfa_verified,s.auth_provider FROM auth_sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now') AND a.account_status='active'"
   :"SELECT a.id,a.auth_subject,s.founder_mfa_verified,'password' AS auth_provider FROM auth_sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now') AND a.account_status='active'";
  const account=await env.GKE_DB.prepare(sessionQuery).bind(await digest(token)).first();
  if(!account){
   response=await ctx.next();
   return secureApiResponse(response);
  }
  const role=await env.GKE_DB.prepare("SELECT 1 AS ok FROM account_roles WHERE account_id=? AND role IN ('owner','administrator') LIMIT 1").bind(account.id).first();
  const hostname=new URL(request.url).hostname.toLowerCase();
  const previewTestIdentity=env.CF_PAGES_BRANCH==="schoolpay-automated-settlement" &&
   hostname===String(env.GKE_PREVIEW_TEST_AUTH_HOST||"").trim().toLowerCase() &&
   hostname.endsWith(".pages.dev") &&
   String(account.auth_subject||"").startsWith("test-harness:");
  const previewTestEndpoint=path==="/api/schoolpay"||path==="/api/preview-test-auth";
  if(role&&previewTestIdentity&&previewTestEndpoint)response=await ctx.next();
  else if(role&&(Number(account.founder_mfa_verified)!==1||account.auth_provider!=="google"))response=json({error:"Founder administration requires an authorised Google identity session."},403);
  else response=await ctx.next();
 }catch{
  response=json({error:"The Founder security check is temporarily unavailable. No administrative action was allowed."},503);
 }
 return secureApiResponse(response);
}
