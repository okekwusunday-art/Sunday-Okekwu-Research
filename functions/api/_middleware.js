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

async function enforceApiRateLimit(request,env){
 const url=new URL(request.url),path=url.pathname;
 if(request.method!=="POST"||!path.startsWith("/api/")||!env.GKE_DB)return null;
 // Payment-provider callbacks are authenticated by their provider signature and must not be throttled here.
 if(path==="/api/paystack"||path==="/api/paystack-webhook")return null;
 const ip=request.headers.get("CF-Connecting-IP")||request.headers.get("True-Client-IP")||"unknown";
 const auth=path==="/api/auth";
 const support=path==="/api/support";
 const routeClass=auth?"auth":support?"support":"write";
 const windowSeconds=auth?600:support?3600:60;
 const maximum=auth?20:support?5:90;
 const bucket=await digest("gke-rate-v1|"+routeClass+"|"+ip);
 const now=Math.floor(Date.now()/1000),windowStart=now-(now%windowSeconds);
 try{
  const result=await env.GKE_DB.prepare(`INSERT INTO api_rate_limits(bucket_key,window_started_at,request_count,updated_at)
   VALUES(?,?,1,strftime('%Y-%m-%dT%H:%M:%fZ','now'))
   ON CONFLICT(bucket_key) DO UPDATE SET
    request_count=CASE WHEN api_rate_limits.window_started_at=? THEN api_rate_limits.request_count+1 ELSE 1 END,
    window_started_at=excluded.window_started_at,
    updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
   RETURNING request_count`).bind(bucket,windowStart,windowStart).first();
  // Periodically remove expired buckets without storing or exposing client IP addresses.
  if(now%97===0)await env.GKE_DB.prepare("DELETE FROM api_rate_limits WHERE updated_at < strftime('%Y-%m-%dT%H:%M:%fZ','now','-2 days')").run().catch(()=>{});
  if(Number(result?.request_count||0)>maximum){
   return json({error:"Too many requests. Please wait and try again.",retryAfterSeconds:windowSeconds-(now-windowStart)},429);
  }
  return null;
 }catch(error){
  // Fail closed for public write endpoints if abuse protection cannot be checked.
  console.error("GKE API rate-limit check failed.");
  return json({error:"This service is temporarily limiting requests. Please try again shortly."},503);
 }
}

export async function onRequest(ctx){
 const {request,env}=ctx;
 const path=new URL(request.url).pathname;
 let response;
 const limited=await enforceApiRateLimit(request,env);
 if(limited){response=limited;return secureApiResponse(response);}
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
  const account=await env.GKE_DB.prepare("SELECT a.id,s.founder_mfa_verified FROM auth_sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now') AND a.account_status='active'").bind(await digest(token)).first();
  if(!account){
   response=await ctx.next();
   return secureApiResponse(response);
  }
  const role=await env.GKE_DB.prepare("SELECT 1 AS ok FROM account_roles WHERE account_id=? AND role IN ('owner','administrator') LIMIT 1").bind(account.id).first();
  if(role&&Number(account.founder_mfa_verified)!==1)response=json({error:"Founder administration requires an authorised Google identity session."},403);
  else response=await ctx.next();
 }catch{
  response=json({error:"The Founder security check is temporarily unavailable. No administrative action was allowed."},503);
 }
 return secureApiResponse(response);
}
