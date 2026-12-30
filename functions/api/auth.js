import { generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse } from "@simplewebauthn/server";
import { isSameOriginRequest } from "./_security.js";
const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const json=(d,s=200,extra={})=>{const headers=new Headers(H);for(const [k,v] of Object.entries(extra)){if(k.toLowerCase()==="set-cookie"&&Array.isArray(v)){for(const item of v)headers.append("set-cookie",item);}else headers.set(k,v);}return new Response(JSON.stringify(d),{status:s,headers});};
const enc=new TextEncoder();
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const random=n=>{const b=new Uint8Array(n);crypto.getRandomValues(b);return b64(b)};
const digest=async s=>b64(await crypto.subtle.digest("SHA-256",enc.encode(s)));
const passwordHash=async(p,salt,it=310000)=>{const key=await crypto.subtle.importKey("raw",enc.encode(p),"PBKDF2",false,["deriveBits"]);return b64(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:Uint8Array.from(atob(salt.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-salt.length%4)%4)),c=>c.charCodeAt(0)),iterations:it},key,256));};
const cookie=t=>"gke_session="+t+"; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=86400";
const clear="gke_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0";
const getCookie=r=>(r.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("gke_session="))?.slice(12)||"";
const id=()=>crypto.randomUUID();
const originOK=r=>!r.headers.get("Origin")||r.headers.get("Origin")===new URL(r.url).origin;
async function session(ctx){const token=getCookie(ctx.request);if(!token)return null;const row=await ctx.env.GKE_DB.prepare("SELECT a.id,a.email,a.display_name,a.account_status,a.auth_subject,s.auth_provider,s.expires_at,s.founder_mfa_verified FROM auth_sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now') AND a.account_status='active'").bind(await digest(token)).first();if(!row)return null;const roles=await ctx.env.GKE_DB.prepare("SELECT role FROM account_roles WHERE account_id=?").bind(row.id).all();return {...row,roles:(roles.results||[]).map(x=>x.role)};}
async function createSession(ctx,accountId,founderMfaVerified=false,authProvider="password"){const token=random(32),hash=await digest(token);await ctx.env.GKE_DB.prepare("INSERT INTO auth_sessions(token_hash,account_id,expires_at,founder_mfa_verified,auth_provider) VALUES(?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now','+1 day'),?,?)").bind(hash,accountId,founderMfaVerified?1:0,authProvider).run();return token;}
async function founderAccount(env,founderEmail){const a=await env.GKE_DB.prepare("SELECT a.id,a.email,a.display_name,a.account_status FROM accounts a JOIN account_roles r ON r.account_id=a.id WHERE a.email=? AND r.role IN ('owner','administrator') AND a.account_status='active' ORDER BY CASE r.role WHEN 'owner' THEN 0 ELSE 1 END LIMIT 1").bind(founderEmail).first();return a||null;}
async function makeRegistration(ctx,account){const origin=new URL(ctx.request.url).origin,rpID=new URL(ctx.request.url).hostname;const existing=await ctx.env.GKE_DB.prepare("SELECT credential_id,transports FROM founder_passkeys WHERE account_id=?").bind(account.id).all();const options=await generateRegistrationOptions({rpName:"Global Knowledge Exchange",rpID,userID:new TextEncoder().encode(account.id),userName:account.email,userDisplayName:account.display_name,attestationType:"none",authenticatorSelection:{authenticatorAttachment:"platform",residentKey:"required",userVerification:"required"},excludeCredentials:(existing.results||[]).map(x=>({id:x.credential_id,transports:JSON.parse(x.transports||"[]")}))});const flowId=id();await ctx.env.GKE_DB.prepare("INSERT INTO founder_auth_flows(id,account_id,challenge,purpose,origin,rp_id,expires_at) VALUES(?,?,?,'register',?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now','+5 minutes'))").bind(flowId,account.id,options.challenge,origin,rpID).run();return {options,flowId};}
async function body(r){try{return await r.json()}catch{return null}}

const oauthCookieName="gke_google_oauth";
const readCookie=(r,n)=>(r.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith(n+"="))?.slice(n.length+1)||"";
const oauthCookie=(v)=>oauthCookieName+"="+v+"; Path=/api/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=600";
const clearOauthCookie=oauthCookieName+"=; Path=/api/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=0";
const founderFlowCookie="gke_founder_passkey";
const flowCookie=v=>founderFlowCookie+"="+v+"; Path=/api/auth; HttpOnly; Secure; SameSite=Strict; Max-Age=300";
const clearFlowCookie=founderFlowCookie+"=; Path=/api/auth; HttpOnly; Secure; SameSite=Strict; Max-Age=0";
const b64json=o=>b64(enc.encode(JSON.stringify(o)));
const fromB64=s=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
async function signState(value,secret){const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);return b64(await crypto.subtle.sign("HMAC",key,enc.encode(value)));}
async function verifyState(value,signature,secret){const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);return crypto.subtle.verify("HMAC",key,fromB64(signature),enc.encode(value));}
async function googleIdentity(token,clientId,nonce){
 const parts=String(token||"").split(".");if(parts.length!==3)throw Error("Google returned an invalid identity token.");
 const header=JSON.parse(new TextDecoder().decode(fromB64(parts[0]))),claims=JSON.parse(new TextDecoder().decode(fromB64(parts[1])));
 if(header.alg!=="RS256"||!header.kid)throw Error("Google identity token algorithm is not accepted.");
 const keysResponse=await fetch("https://www.googleapis.com/oauth2/v3/certs",{headers:{"accept":"application/json"}});
 if(!keysResponse.ok)throw Error("Google signing keys are temporarily unavailable.");
 const keys=await keysResponse.json(),jwk=keys.keys?.find(k=>k.kid===header.kid&&k.kty==="RSA");
 if(!jwk)throw Error("Google signing key could not be verified.");
 const key=await crypto.subtle.importKey("jwk",jwk,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
 const valid=await crypto.subtle.verify("RSASSA-PKCS1-v1_5",key,fromB64(parts[2]),enc.encode(parts[0]+"."+parts[1]));
 const now=Math.floor(Date.now()/1000),issuer=["accounts.google.com","https://accounts.google.com"];
 if(!valid||!issuer.includes(claims.iss)||claims.aud!==clientId||!claims.sub||!claims.email||claims.email_verified!==true&&claims.email_verified!=="true"||Number(claims.exp)<=now||Number(claims.iat)>now+60||claims.nonce!==nonce)throw Error("Google identity verification failed. Please try again.");
 return {sub:String(claims.sub),email:String(claims.email).trim().toLowerCase(),name:String(claims.name||claims.given_name||"GKE user").slice(0,100)};
}


export async function onRequest(ctx){const {request,env}=ctx;if(!env.GKE_DB)return json({error:"Account database is unavailable."},503);const founderEmail=String(env.GKE_FOUNDER_EMAIL||"okekwusunday@gmail.com").trim().toLowerCase();const ownerCount=async()=>{const row=await env.GKE_DB.prepare("SELECT COUNT(*) AS n FROM account_roles WHERE role='owner'").first();return Number(row?.n||0);};const u=new URL(request.url),action=u.searchParams.get("action")||"me";
if(request.method==="POST"&&!isSameOriginRequest(request))return json({error:"Request origin rejected."},403);

if(request.method==="GET"&&action==="google-callback"){
 const raw=readCookie(request,oauthCookieName),parts=raw.split(".");
 const clearHeaders={"set-cookie":clearOauthCookie};
 if(parts.length!==2)return new Response("Google sign-in session expired. Return to the Founder Control Centre and try again.",{status:400,headers:{"content-type":"text/plain; charset=utf-8",...clearHeaders}});
 let flow;
 try{const ok=await verifyState(parts[0],parts[1],String(env.GOOGLE_CLIENT_SECRET||""));if(!ok)throw Error("bad signature");flow=JSON.parse(new TextDecoder().decode(fromB64(parts[0])));}catch{return new Response("Google sign-in verification failed. Please return to the Founder Control Centre and try again.",{status:400,headers:{"content-type":"text/plain; charset=utf-8",...clearHeaders}});}
 if(!flow||Date.now()-Number(flow.createdAt)>600000||!flow.state||u.searchParams.get("state")!==flow.state||!u.searchParams.get("code"))return new Response("Google sign-in request expired or did not match. Please try again.",{status:400,headers:{"content-type":"text/plain; charset=utf-8",...clearHeaders}});
 try{
  const clientId=String(env.GOOGLE_CLIENT_ID||"").trim(),clientSecret=String(env.GOOGLE_CLIENT_SECRET||"").trim();
  if(!clientId||!clientSecret)throw Error("Google sign-in is not configured on the server.");
  const redirectUri=new URL("/api/auth?action=google-callback",u.origin).toString();
  const tokenResponse=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({code:u.searchParams.get("code"),client_id:clientId,client_secret:clientSecret,redirect_uri:redirectUri,grant_type:"authorization_code",code_verifier:flow.verifier})});
  const tokenData=await tokenResponse.json().catch(()=>({}));if(!tokenResponse.ok||!tokenData.id_token){const oauthError=String(tokenData.error||"unknown_error").slice(0,80);const oauthDetail=String(tokenData.error_description||"Google returned no additional explanation.").replace(/[\\r\\n\\t]+/g," ").slice(0,240);throw Error("Google token exchange failed (HTTP "+tokenResponse.status+", "+oauthError+"): "+oauthDetail);}
  const identity=await googleIdentity(tokenData.id_token,clientId,flow.nonce);
  let account=await env.GKE_DB.prepare("SELECT id,email,display_name,account_status FROM accounts WHERE auth_subject=?").bind("google:"+identity.sub).first();
  if(!account){
   account=await env.GKE_DB.prepare("SELECT id,email,display_name,account_status,auth_subject FROM accounts WHERE email=?").bind(identity.email).first();
   if(!account){
    if(identity.email!==founderEmail||await ownerCount()!==0)throw Error("This Google account is not authorised for first-founder activation. Sign in with the registered founder Google email.");
    const founderId=id(),recoveryEmail=String(env.GKE_FOUNDER_RECOVERY_EMAIL||"okekw@gmail.com").trim().toLowerCase();
    await env.GKE_DB.batch([
     env.GKE_DB.prepare("INSERT INTO accounts(id,auth_subject,email,display_name,account_status,recovery_email,email_verified_at) SELECT ?,?,?,?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE NOT EXISTS (SELECT 1 FROM account_roles WHERE role='owner')").bind(founderId,"google:"+identity.sub,founderEmail,identity.name,"active",recoveryEmail),
     env.GKE_DB.prepare("INSERT INTO account_roles(account_id,role) SELECT ?, 'owner' WHERE EXISTS (SELECT 1 FROM accounts WHERE id=?) AND NOT EXISTS (SELECT 1 FROM account_roles WHERE role='owner')").bind(founderId,founderId),
     env.GKE_DB.prepare("INSERT INTO account_roles(account_id,role) SELECT ?, 'administrator' WHERE EXISTS (SELECT 1 FROM account_roles WHERE account_id=? AND role='owner') AND NOT EXISTS (SELECT 1 FROM account_roles WHERE account_id=? AND role='administrator')").bind(founderId,founderId,founderId),
     env.GKE_DB.prepare("INSERT INTO audit_events(id,actor_account_id,event_type,entity_type,entity_id,event_metadata) SELECT ?,?,'founder_google_bootstrap','account',?,'{}' WHERE EXISTS (SELECT 1 FROM account_roles WHERE account_id=? AND role='owner')").bind(id(),founderId,founderId,founderId)
    ]);
    account=await env.GKE_DB.prepare("SELECT id,email,display_name,account_status,auth_subject FROM accounts WHERE id=?").bind(founderId).first();
    const granted=account?await env.GKE_DB.prepare("SELECT 1 AS ok FROM account_roles WHERE account_id=? AND role='owner'").bind(founderId).first():null;
    if(!granted)throw Error("Founder activation was already completed by another session. Return to sign-in.");
   }else{
    if(String(account.auth_subject||"").startsWith("google:"))throw Error("This account is already linked to a different Google identity. Contact GKE support.");
    await env.GKE_DB.prepare("UPDATE accounts SET auth_subject=?,email_verified_at=COALESCE(email_verified_at,strftime('%Y-%m-%dT%H:%M:%fZ','now')),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind("google:"+identity.sub,account.id).run();
    if(identity.email===founderEmail&&await ownerCount()===0){
     await env.GKE_DB.batch([
      env.GKE_DB.prepare("UPDATE accounts SET account_status='active',recovery_email=COALESCE(recovery_email,?) WHERE id=?").bind(String(env.GKE_FOUNDER_RECOVERY_EMAIL||"okekw@gmail.com").trim().toLowerCase(),account.id),
      env.GKE_DB.prepare("INSERT INTO account_roles(account_id,role) SELECT ?, 'owner' WHERE NOT EXISTS (SELECT 1 FROM account_roles WHERE role='owner')").bind(account.id),
      env.GKE_DB.prepare("INSERT INTO account_roles(account_id,role) SELECT ?, 'administrator' WHERE EXISTS (SELECT 1 FROM account_roles WHERE account_id=? AND role='owner') AND NOT EXISTS (SELECT 1 FROM account_roles WHERE account_id=? AND role='administrator')").bind(account.id,account.id,account.id)
     ]);
     account=await env.GKE_DB.prepare("SELECT id,email,display_name,account_status,auth_subject FROM accounts WHERE id=?").bind(account.id).first();
    }
   }
  }
  if(["suspended","closed"].includes(account.account_status))throw Error("This account is not permitted to sign in. Contact GKE support.");
  const callbackAdmin=await env.GKE_DB.prepare("SELECT 1 AS ok FROM account_roles WHERE account_id=? AND role IN ('owner','administrator') LIMIT 1").bind(account.id).first();
  if(callbackAdmin){
   if(identity.email!==founderEmail||String(account.email||"").trim().toLowerCase()!==founderEmail||account.auth_subject!=="google:"+identity.sub)throw Error("This Google identity is not authorised for the Founder Control Centre.");
   const founderToken=await createSession(ctx,account.id,false,"google");
   const founderHeaders=new Headers({Location:"/admin.html","cache-control":"no-store"});
   founderHeaders.append("Set-Cookie",clearOauthCookie);founderHeaders.append("Set-Cookie",cookie(founderToken));
   return new Response(null,{status:302,headers:founderHeaders});
  }
  const token=await createSession(ctx,account.id,false,"google");
  const headers=new Headers({Location:"/admin.html","cache-control":"no-store"});headers.append("Set-Cookie",clearOauthCookie);headers.append("Set-Cookie",cookie(token));
  return new Response(null,{status:302,headers});
 }catch(error){return new Response("Google sign-in could not be completed: "+String(error.message||"Please try again."),{status:400,headers:{"content-type":"text/plain; charset=utf-8",...clearHeaders}});}
}

if(request.method==="GET"&&action==="google-config"){const clientId=String(env.GOOGLE_CLIENT_ID||"").trim();if(!clientId)return json({error:"Google sign-in is not configured for this deployment. Add GOOGLE_CLIENT_ID to this Cloudflare Pages environment."},503);const nonce=random(32);return json({clientId,nonce},200,{"set-cookie":"gke_google_nonce="+nonce+"; Path=/api/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=300"});}
if(request.method==="GET"&&action==="founder-status"){let count;try{count=await ownerCount();}catch{return json({error:"Founder status is temporarily unavailable."},503);}return json({setupAvailable:count===0,founderEmail:count===0?founderEmail:undefined});}
if(request.method==="GET"&&action==="me"){const a=await session(ctx);const isFounder=!!(a&&a.roles.some(r=>["owner","administrator"].includes(r)));const verified=!isFounder||Number(a.founder_mfa_verified)===1;return json({authenticated:!!a&&verified,account:a?{id:a.id,email:a.email,name:a.display_name,status:a.account_status,roles:a.roles}:null,passkeyRequired:isFounder&&!verified});}
if(request.method==="GET"&&action==="founder-passkey-status"){const current=await session(ctx);if(!current||current.auth_provider!=="google"||!current.roles.some(r=>["owner","administrator"].includes(r))||String(current.email||"").trim().toLowerCase()!==founderEmail)return json({error:"Complete authorised Google sign-in before checking Founder passkey status."},403);const account=await founderAccount(env,founderEmail);if(!account||account.id!==current.id)return json({error:"The active Founder account could not be confirmed."},403);const row=await env.GKE_DB.prepare("SELECT COUNT(*) AS n FROM founder_passkeys WHERE account_id=?").bind(account.id).first();return json({registered:Number(row?.n||0)>0,setupAvailable:Number(row?.n||0)===0,count:Number(row?.n||0)});}
if(request.method==="GET"&&action==="founder-passkey-enrol-options"){const current=await session(ctx);if(!current||current.auth_provider!=="google"||Number(current.founder_mfa_verified)!==0||!current.roles.some(r=>["owner","administrator"].includes(r))||String(current.email||"").trim().toLowerCase()!==founderEmail)return json({error:"Complete authorised Google sign-in before registering the first Founder passkey."},403);const account=await founderAccount(env,founderEmail);if(!account||account.id!==current.id)return json({error:"The active Founder account could not be confirmed."},403);const count=await env.GKE_DB.prepare("SELECT COUNT(*) AS n FROM founder_passkeys WHERE account_id=?").bind(account.id).first();if(Number(count?.n||0)!==0)return json({error:"A Founder passkey is already registered. Verify it instead."},409);const setup=await makeRegistration(ctx,account);await env.GKE_DB.prepare("UPDATE founder_auth_flows SET registration_mode='initial' WHERE id=? AND purpose='register'").bind(setup.flowId).run();return json({options:setup.options},200,{"set-cookie":flowCookie(setup.flowId)});}
if(request.method==="GET"&&action==="founder-passkey-add-options"){const current=await session(ctx);if(!current||current.auth_provider!=="google"||Number(current.founder_mfa_verified)!==1||!current.roles.some(r=>["owner","administrator"].includes(r)))return json({error:"Sign in with your existing passkey and Google account before registering another device."},403);const account=await founderAccount(env,founderEmail);if(!account||account.id!==current.id)return json({error:"The active Founder account could not be confirmed."},403);const setup=await makeRegistration(ctx,account);await env.GKE_DB.prepare("UPDATE founder_auth_flows SET registration_mode='additional' WHERE id=? AND purpose='register'").bind(setup.flowId).run();return json({options:setup.options},200,{"set-cookie":flowCookie(setup.flowId)});}
if(request.method==="GET"&&action==="founder-passkey-options"){const current=await session(ctx);if(!current||current.auth_provider!=="google"||Number(current.founder_mfa_verified)!==0||!current.roles.some(r=>["owner","administrator"].includes(r))||String(current.email||"").trim().toLowerCase()!==founderEmail)return json({error:"Complete authorised Google sign-in before verifying your Founder passkey."},403);const account=await founderAccount(env,founderEmail);if(!account||account.id!==current.id)return json({error:"The registered Founder account could not be confirmed."},403);const rows=await env.GKE_DB.prepare("SELECT credential_id,transports FROM founder_passkeys WHERE account_id=?").bind(account.id).all();if(!rows.results?.length)return json({error:"No Founder passkey is registered. Register this device first."},409);const origin=new URL(request.url).origin,rpID=new URL(request.url).hostname;const allowCredentials=rows.results.map(row=>{let transports=[];try{transports=JSON.parse(row.transports||"[]");}catch{}return {id:row.credential_id,transports};});const options=await generateAuthenticationOptions({rpID,userVerification:"required",allowCredentials});const flowId=id();await env.GKE_DB.prepare("INSERT INTO founder_auth_flows(id,account_id,challenge,purpose,origin,rp_id,expires_at) VALUES(?,?,?,'authenticate',?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now','+5 minutes'))").bind(flowId,account.id,options.challenge,origin,rpID).run();return json({options},200,{"set-cookie":flowCookie(flowId)});}
if(request.method!=="POST")return json({error:"Method not allowed."},405);
if(!originOK(request))return json({error:"Request origin rejected."},403);
const b=await body(request);if(!b)return json({error:"Send valid JSON."},400);

if(action==="founder-passkey-verify"){
 const flowId=readCookie(request,founderFlowCookie),credential=b.credential,current=await session(ctx),token=getCookie(request);
 if(!flowId||!credential)return json({error:"Start the passkey check again."},400);
 if(!current||current.auth_provider!=="google"||Number(current.founder_mfa_verified)!==0||!current.roles.some(r=>["owner","administrator"].includes(r))||String(current.email||"").trim().toLowerCase()!==founderEmail)return json({error:"An authorised, unverified Founder Google session is required before passkey verification."},403);
 const flow=await env.GKE_DB.prepare("SELECT * FROM founder_auth_flows WHERE id=? AND account_id=? AND purpose='authenticate' AND passkey_verified=0 AND consumed_at IS NULL AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(flowId,current.id).first();
 if(!flow)return json({error:"The passkey challenge expired or does not belong to this Founder session. Start again."},403);
 const stored=await env.GKE_DB.prepare("SELECT credential_id,credential_public_key,sign_count,transports FROM founder_passkeys WHERE account_id=? AND credential_id=?").bind(current.id,String(credential.id||"")).first();
 if(!stored)return json({error:"This passkey is not registered to the Founder account."},403);
 let verification;try{verification=await verifyAuthenticationResponse({response:credential,expectedChallenge:flow.challenge,expectedOrigin:flow.origin,expectedRPID:flow.rp_id,requireUserVerification:true,credential:{id:stored.credential_id,publicKey:fromB64(stored.credential_public_key),counter:Number(stored.sign_count||0),transports:JSON.parse(stored.transports||"[]")}});}catch{return json({error:"The registered passkey could not be verified. Choose the registered device and try again."},403);}
 if(!verification.verified)return json({error:"The passkey assertion was not valid."},403);
 const changed=await env.GKE_DB.batch([
  env.GKE_DB.prepare("UPDATE founder_auth_flows SET passkey_verified=1,consumed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND account_id=? AND passkey_verified=0 AND consumed_at IS NULL AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(flowId,current.id),
  env.GKE_DB.prepare("UPDATE founder_passkeys SET sign_count=?,last_used_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE account_id=? AND credential_id=?").bind(verification.authenticationInfo.newCounter,current.id,stored.credential_id),
  env.GKE_DB.prepare("UPDATE auth_sessions SET founder_mfa_verified=1 WHERE token_hash=? AND account_id=? AND founder_mfa_verified=0 AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(await digest(token),current.id)
 ]);
 if(Number(changed[0]?.meta?.changes||0)!==1||Number(changed[2]?.meta?.changes||0)!==1)return json({error:"The passkey challenge or Founder session was already used. Sign in again."},403);
 return json({ok:true,message:"Founder passkey verified. Your secure administration session is now active."},200,{"set-cookie":clearFlowCookie});
}
if(action==="founder-passkey-register-verify"){
 const flowId=readCookie(request,founderFlowCookie),credential=b.credential,current=await session(ctx),token=getCookie(request);
 if(!flowId||!credential)return json({error:"The registration session has expired. Start again with Google."},400);
 if(!current||current.auth_provider!=="google"||!current.roles.some(r=>["owner","administrator"].includes(r))||String(current.email||"").trim().toLowerCase()!==founderEmail)return json({error:"An authorised Founder Google session is required to register a passkey."},403);
 const flow=await env.GKE_DB.prepare("SELECT * FROM founder_auth_flows WHERE id=? AND account_id=? AND purpose='register' AND consumed_at IS NULL AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(flowId,current.id).first();
 if(!flow)return json({error:"The passkey registration challenge expired or does not belong to this Founder session."},403);
 if(flow.registration_mode==="additional"&&(Number(current.founder_mfa_verified)!==1||current.id!==flow.account_id))return json({error:"Your verified Founder session is required to add another passkey."},403);
 if(flow.registration_mode!=="additional"&&flow.registration_mode!=="initial")return json({error:"This passkey registration mode is not valid."},403);
 if(flow.registration_mode==="initial"&&Number(current.founder_mfa_verified)!==0)return json({error:"Initial passkey registration requires a new Google-authenticated Founder session."},403);
 if(flow.registration_mode==="initial"){const count=await env.GKE_DB.prepare("SELECT COUNT(*) AS n FROM founder_passkeys WHERE account_id=?").bind(current.id).first();if(Number(count?.n||0)!==0)return json({error:"A Founder passkey is already registered. Verify the existing passkey instead."},409);}
 let verification;try{verification=await verifyRegistrationResponse({response:credential,expectedChallenge:flow.challenge,expectedOrigin:flow.origin,expectedRPID:flow.rp_id,requireUserVerification:true});}catch{return json({error:"This device passkey could not be registered. Check that Windows Hello or your device screen lock is configured, then try again."},403);}
 if(!verification.verified||!verification.registrationInfo?.credential)return json({error:"The passkey registration was not verified."},403);
 const c=verification.registrationInfo.credential;
 try{
  if(flow.registration_mode==="initial"){
   const saved=await env.GKE_DB.batch([
    env.GKE_DB.prepare("INSERT INTO founder_passkeys(id,account_id,credential_id,credential_public_key,sign_count,transports,device_type,backed_up) SELECT ?,?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM founder_passkeys WHERE account_id=?)").bind(id(),current.id,c.id,b64(c.publicKey),Number(c.counter||0),JSON.stringify(c.transports||[]),String(verification.registrationInfo.credentialDeviceType||"unknown"),verification.registrationInfo.credentialBackedUp?1:0,current.id),
    env.GKE_DB.prepare("UPDATE founder_auth_flows SET consumed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND account_id=? AND consumed_at IS NULL AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(flowId,current.id),
    env.GKE_DB.prepare("UPDATE auth_sessions SET founder_mfa_verified=1 WHERE token_hash=? AND account_id=? AND founder_mfa_verified=0 AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(await digest(token),current.id)
   ]);
   if(Number(saved[0]?.meta?.changes||0)!==1||Number(saved[1]?.meta?.changes||0)!==1||Number(saved[2]?.meta?.changes||0)!==1)throw new Error("Initial passkey enrolment could not be completed safely.");
  }else{
   await env.GKE_DB.prepare("INSERT INTO founder_passkeys(id,account_id,credential_id,credential_public_key,sign_count,transports,device_type,backed_up) VALUES(?,?,?,?,?,?,?,?)").bind(id(),current.id,c.id,b64(c.publicKey),Number(c.counter||0),JSON.stringify(c.transports||[]),String(verification.registrationInfo.credentialDeviceType||"unknown"),verification.registrationInfo.credentialBackedUp?1:0).run();
   await env.GKE_DB.prepare("UPDATE founder_auth_flows SET consumed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND account_id=? AND consumed_at IS NULL").bind(flowId,current.id).run();
  }
 }catch{return json({error:"This passkey could not be saved. It may already be registered, or the registration session may have expired. No verified Founder session was granted."},409);}
 return json({ok:true,message:flow.registration_mode==="initial"?"Your first Founder passkey is registered and verified. Founder administration is now unlocked.":"Additional Founder passkey registered successfully."},200,{"set-cookie":clearFlowCookie});
}
if(action==="google-credential"){
 const credential=String(b.credential||""),nonce=String(b.nonce||""),cookieNonce=readCookie(request,"gke_google_nonce");
 if(!credential||!nonce||!cookieNonce||nonce!==cookieNonce)return json({error:"Google verification expired. Reload the Founder Login and try again."},403,{"set-cookie":"gke_google_nonce=; Path=/api/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=0"});
 let identity;try{identity=await googleIdentity(credential,String(env.GOOGLE_CLIENT_ID||"").trim(),nonce);}catch{return json({error:"Google could not verify this sign-in. Check that the Founder Login uses the authorised Google account, then try again."},401,{"set-cookie":"gke_google_nonce=; Path=/api/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=0"});}
 let account=await env.GKE_DB.prepare("SELECT id,email,display_name,account_status,auth_subject FROM accounts WHERE email=?").bind(identity.email).first();
 if(!account){
  if(identity.email!==founderEmail||await ownerCount()!==0)return json({error:"This Google account is not authorised for Founder Control Centre access."},403,{"set-cookie":"gke_google_nonce=; Path=/api/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=0"});
  const founderId=id(),recoveryEmail=String(env.GKE_FOUNDER_RECOVERY_EMAIL||"okekw@gmail.com").trim().toLowerCase();
  await env.GKE_DB.batch([
   env.GKE_DB.prepare("INSERT INTO accounts(id,auth_subject,email,display_name,account_status,recovery_email,email_verified_at) SELECT ?,?,?,?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE NOT EXISTS (SELECT 1 FROM account_roles WHERE role='owner')").bind(founderId,"google:"+identity.sub,founderEmail,identity.name,"active",recoveryEmail),
   env.GKE_DB.prepare("INSERT INTO account_roles(account_id,role) SELECT ?, 'owner' WHERE EXISTS (SELECT 1 FROM accounts WHERE id=?) AND NOT EXISTS (SELECT 1 FROM account_roles WHERE role='owner')").bind(founderId,founderId),
   env.GKE_DB.prepare("INSERT INTO account_roles(account_id,role) SELECT ?, 'administrator' WHERE EXISTS (SELECT 1 FROM account_roles WHERE account_id=? AND role='owner') AND NOT EXISTS (SELECT 1 FROM account_roles WHERE account_id=? AND role='administrator')").bind(founderId,founderId,founderId)
  ]);
  account=await env.GKE_DB.prepare("SELECT id,email,display_name,account_status,auth_subject FROM accounts WHERE id=?").bind(founderId).first();
 }
 if(!account||["suspended","closed"].includes(account.account_status))return json({error:"This account is not permitted to sign in."},403,{"set-cookie":"gke_google_nonce=; Path=/api/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=0"});
 const role=await env.GKE_DB.prepare("SELECT 1 AS ok FROM account_roles WHERE account_id=? AND role IN ('owner','administrator') LIMIT 1").bind(account.id).first();
 if(!role)return json({error:"This Google account is not authorised for Founder Control Centre access."},403,{"set-cookie":"gke_google_nonce=; Path=/api/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=0"});
 if(identity.email!==founderEmail||String(account.email||"").trim().toLowerCase()!==founderEmail)return json({error:"Only the registered Founder Google identity can enter the Founder Control Centre."},403,{"set-cookie":"gke_google_nonce=; Path=/api/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=0"});
 if(String(account.auth_subject||"").startsWith("google:")&&account.auth_subject!=="google:"+identity.sub)return json({error:"This founder account is already linked to a different Google identity."},403,{"set-cookie":"gke_google_nonce=; Path=/api/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=0"});
 if(account.auth_subject!=="google:"+identity.sub)await env.GKE_DB.prepare("UPDATE accounts SET auth_subject=?,email_verified_at=COALESCE(email_verified_at,strftime('%Y-%m-%dT%H:%M:%fZ','now')),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind("google:"+identity.sub,account.id).run();
 const adminRole=await env.GKE_DB.prepare("SELECT 1 AS ok FROM account_roles WHERE account_id=? AND role IN ('owner','administrator') LIMIT 1").bind(account.id).first();
 if(!adminRole)return json({error:"This Google account is not authorised for Founder Control Centre access."},403,{"set-cookie":"gke_google_nonce=; Path=/api/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=0"});
 const token=await createSession(ctx,account.id,false,"google");
 return json({ok:true,message:"Google identity verified. Complete the device passkey check to unlock Founder administration."},200,{"set-cookie":["gke_google_nonce=; Path=/api/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=0",cookie(token)]});
}
if(action==="phone-send-otp"){
 const phone=String(b.phoneE164||"").trim();
 if(!/^\+[1-9]\d{7,14}$/.test(phone))return json({error:"Enter your mobile number in international format, including + and your country calling code."},400);
 const apiKey=String(env.TERMII_API_KEY||"").trim(),base=String(env.TERMII_BASE_URL||"").trim().replace(/\/$/,""),sender=String(env.TERMII_SENDER_ID||"").trim();
 if(!apiKey||!base||!sender)return json({error:"Telephone verification is not configured yet. GKE must finish its Termii account setup before registrations can be verified."},503);
 const requestIp=String(request.headers.get("CF-Connecting-IP")||"unknown");
 const requestFingerprint=await digest(apiKey+":ip:"+requestIp);
 const ipRecent=await env.GKE_DB.prepare("SELECT COUNT(*) AS n FROM phone_verification_challenges WHERE request_fingerprint=? AND created_at>strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 hour')").bind(requestFingerprint).first();
 if(Number(ipRecent?.n||0)>=10)return json({error:"Too many verification requests from this connection. Try again later."},429);
 const existing=await env.GKE_DB.prepare("SELECT id FROM accounts WHERE phone_e164=?").bind(phone).first();
 if(existing)return json({error:"This telephone number is already registered. Sign in or contact GKE support."},409);
 const recent=await env.GKE_DB.prepare("SELECT COUNT(*) AS n FROM phone_verification_challenges WHERE phone_e164=? AND created_at>strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 hour')").bind(phone).first();
 if(Number(recent?.n||0)>=5)return json({error:"Too many verification requests for this number. Try again later."},429);
 const last=await env.GKE_DB.prepare("SELECT created_at FROM phone_verification_challenges WHERE phone_e164=? ORDER BY created_at DESC LIMIT 1").bind(phone).first();
 if(last&&Date.now()-Date.parse(last.created_at)<60000)return json({error:"Wait at least 60 seconds before requesting another code."},429);
 const challengeId=id(),otp=String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,"0");
 const otpHash=await digest(apiKey+":"+challengeId+":"+otp);
 await env.GKE_DB.prepare("INSERT INTO phone_verification_challenges(id,phone_e164,request_fingerprint,otp_hash,expires_at) VALUES(?,?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now','+10 minutes'))").bind(challengeId,phone,requestFingerprint,otpHash).run();
 try{
  const response=await fetch(base+"/api/sms/send",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({api_key:apiKey,to:phone.replace(/^\+/,""),from:sender,sms:"Your Global Knowledge Exchange verification code is "+otp+". It expires in 10 minutes. Do not share this code.",type:"plain",channel:"dnd"})});
  const result=await response.json().catch(()=>({}));
  if(!response.ok||String(result.code||"").toLowerCase()!=="ok")throw new Error("SMS provider rejected the request.");
  await env.GKE_DB.prepare("UPDATE phone_verification_challenges SET provider_message_reference=? WHERE id=?").bind(String(result.message_id||result.message_id_str||"").slice(0,160),challengeId).run();
 }catch{
  await env.GKE_DB.prepare("DELETE FROM phone_verification_challenges WHERE id=?").bind(challengeId).run();
  return json({error:"GKE could not deliver the verification SMS. Check Termii balance, sender approval and transactional DND-route activation."},503);
 }
 return json({ok:true,challengeId,message:"A verification code has been sent to your mobile number. It expires in 10 minutes."});
}

if(action==="phone-verify-otp"){
 const challengeId=String(b.challengeId||""),otp=String(b.otp||"").trim();
 if(!/^[0-9a-f-]{36}$/i.test(challengeId)||!/^\d{6}$/.test(otp))return json({error:"Enter the six-digit code sent to your telephone."},400);
 const challenge=await env.GKE_DB.prepare("SELECT id,phone_e164,otp_hash,attempts,expires_at,verified_at,consumed_at FROM phone_verification_challenges WHERE id=?").bind(challengeId).first();
 if(!challenge||challenge.consumed_at||Date.parse(challenge.expires_at)<=Date.now())return json({error:"This verification code has expired. Request a new code."},403);
 if(challenge.verified_at)return json({ok:true,phoneE164:challenge.phone_e164,message:"Telephone number already verified."});
 if(Number(challenge.attempts)>=5)return json({error:"Too many incorrect attempts. Request a new verification code."},429);
 const apiKey=String(env.TERMII_API_KEY||"").trim();
 if(!apiKey)return json({error:"Telephone verification is temporarily unavailable."},503);
 if(await digest(apiKey+":"+challengeId+":"+otp)!==challenge.otp_hash){
  await env.GKE_DB.prepare("UPDATE phone_verification_challenges SET attempts=attempts+1 WHERE id=? AND attempts<5").bind(challengeId).run();
  return json({error:"The verification code is incorrect. Check the SMS and try again."},403);
 }
 await env.GKE_DB.prepare("UPDATE phone_verification_challenges SET verified_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND verified_at IS NULL AND consumed_at IS NULL").bind(challengeId).run();
 return json({ok:true,phoneE164:challenge.phone_e164,message:"Telephone number verified. You can now submit your GKE application."});
}


if(action==="google-start"){
 if(!env.GOOGLE_CLIENT_ID||!env.GOOGLE_CLIENT_SECRET)return json({error:"Google OAuth is not configured for this deployment. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to this Cloudflare Pages environment."},503);
 const owners=await ownerCount();
 const state=random(32),nonce=random(32),verifier=random(48),challenge=b64(await crypto.subtle.digest("SHA-256",enc.encode(verifier)));
 const flow={state,nonce,verifier,createdAt:Date.now()};
 const payload=b64json(flow),signature=await signState(payload,String(env.GOOGLE_CLIENT_SECRET));
 const redirectUri=new URL("/api/auth?action=google-callback",u.origin).toString();
 const authUrl=new URL("https://accounts.google.com/o/oauth2/v2/auth");
 authUrl.search=new URLSearchParams({client_id:String(env.GOOGLE_CLIENT_ID).trim(),redirect_uri:redirectUri,response_type:"code",scope:"openid email profile",state,nonce,code_challenge:challenge,code_challenge_method:"S256",prompt:"select_account"}).toString();
 return json({authorizationUrl:authUrl.toString()},200,{"set-cookie":oauthCookie(payload+"."+signature)});
}

if(action==="register"){
 const email=String(b.email||"").trim().toLowerCase(),name=String(b.name||"").trim(),password=String(b.password||""),role=String(b.role||""),about=String(b.aboutYourself||"").trim(),phone=String(b.phoneE164||"").trim(),challengeId=String(b.phoneChallengeId||"");
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||name.length<2||name.length>100||password.length<12||password.length>200||!["publisher","affiliate","institution"].includes(role)||about.length<30||about.length>2000||!/^\+[1-9]\d{7,14}$/.test(phone)||!/^[0-9a-f-]{36}$/i.test(challengeId))return json({error:"Complete all required fields, enter a valid international mobile number, verify it by SMS, and use a password of at least 12 characters."},400);
 const challenge=await env.GKE_DB.prepare("SELECT id FROM phone_verification_challenges WHERE id=? AND phone_e164=? AND verified_at IS NOT NULL AND consumed_at IS NULL AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(challengeId,phone).first();
 if(!challenge)return json({error:"Verify your telephone number again before submitting this application."},403);
 const exists=await env.GKE_DB.prepare("SELECT id FROM accounts WHERE email=?").bind(email).first();if(exists)return json({error:"An account with this email already exists."},409);
 const phoneExists=await env.GKE_DB.prepare("SELECT id FROM accounts WHERE phone_e164=?").bind(phone).first();if(phoneExists)return json({error:"This telephone number is already registered."},409);
 const accountId=id(),salt=random(16),hash=await passwordHash(password,salt),affiliateCode=role==="affiliate"?"GKE"+crypto.randomUUID().replace(/-/g,"").slice(0,10).toUpperCase():null,accountStatus=role==="affiliate"?"active":"pending";
 try{await env.GKE_DB.batch([
  env.GKE_DB.prepare("INSERT INTO accounts(id,auth_subject,email,display_name,account_status,about_yourself,phone_e164,phone_verified_at) VALUES(?,?,?,?,?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now'))").bind(accountId,"local:"+accountId,email,name,accountStatus,about,phone),
  env.GKE_DB.prepare("INSERT INTO password_credentials(account_id,password_salt,password_hash,iterations) VALUES(?,?,?,310000)").bind(accountId,salt,hash),
  env.GKE_DB.prepare("INSERT INTO account_roles(account_id,role) VALUES(?,?)").bind(accountId,role),
  env.GKE_DB.prepare("UPDATE phone_verification_challenges SET consumed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND verified_at IS NOT NULL AND consumed_at IS NULL").bind(challengeId),
  env.GKE_DB.prepare("INSERT INTO affiliate_codes(id,account_id,referral_code) SELECT ?,?,? WHERE ?='affiliate'").bind(id(),accountId,affiliateCode||"",role)
 ]);}catch{return json({error:"Registration could not be completed. The email or telephone number may already be registered, or the referral code could not be issued. Please try again."},409);}
 if(role==="affiliate"){
  const schoolLink=new URL("/schoolpay?ref="+affiliateCode,request.url).toString();
  const affiliateSession=await createSession(ctx,accountId);
  return json({ok:true,status:"active",role:"affiliate",referralCode:affiliateCode,schoolReferralLink:schoolLink,message:"Congratulations! Your GKE Affiliate account is approved and active. Your permanent referral code is "+affiliateCode+". Your dashboard contains your personal referral links and earning rules. You earn 5% of the GKE 2% SchoolPay service-charge amount only after GKE receives and verifies the eligible service-charge payment. Clicks, school registration alone, tuition and school fees do not earn commission. At launch, every verified affiliate is eligible; future performance categories may be introduced as GKE grows, without cancelling commission already earned. Electronic bank payouts will start only after secure beneficiary verification and Paystack payout processing are approved and tested."},201,{"set-cookie":cookie(affiliateSession)});
 }
 return json({ok:true,status:"pending",message:"Your application has been received and your telephone number is verified. GKE administration must approve this account before publishing or institution facilities are enabled."},201);
}
if(action==="login"){
 const email=String(b.email||"").trim().toLowerCase(),password=String(b.password||"");const row=await env.GKE_DB.prepare("SELECT a.id,a.account_status,c.password_salt,c.password_hash,c.iterations FROM accounts a JOIN password_credentials c ON c.account_id=a.id WHERE a.email=?").bind(email).first();
 if(!row||await passwordHash(password,row.password_salt,row.iterations)!==row.password_hash)return json({error:"Email or password is incorrect."},401);
 const protectedAccount=await env.GKE_DB.prepare("SELECT 1 AS ok FROM account_roles WHERE account_id=? AND role IN ('owner','administrator') LIMIT 1").bind(row.id).first();if(protectedAccount)return json({error:"Founder access requires authorised Google sign-in."},403);
 if(["suspended","closed"].includes(row.account_status))return json({error:"This account is not permitted to sign in. Contact GKE support."},403);
 const token=await createSession(ctx,row.id);const a=await session({request:new Request(request.url,{headers:{Cookie:"gke_session="+token}}),env});return json({ok:true,account:{email:a.email,name:a.display_name,status:a.account_status,roles:a.roles}},200,{"set-cookie":cookie(token)});
}
if(action==="request-password-reset"){
 const email=String(b.email||"").trim().toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return json({error:"Enter a valid email address."},400);
 const from=String(env.GKE_EMAIL_FROM||"").trim();
 const hasEmailBinding=!!env.EMAIL&&typeof env.EMAIL.send==="function";
 const hasResend=!!env.RESEND_API_KEY;
 if(!from||(!hasEmailBinding&&!hasResend))return json({error:"Password-reset email delivery is not configured yet. Please contact GKE customer support for account recovery."},503);
 const generic={ok:true,message:"If an eligible GKE account uses that email address, password-reset instructions will be sent shortly. Check your inbox and spam folder."};
 const account=await env.GKE_DB.prepare("SELECT a.id,a.email FROM accounts a JOIN password_credentials c ON c.account_id=a.id WHERE a.email=? AND a.account_status NOT IN ('closed','suspended')").bind(email).first();
 if(!account)return json(generic);
 const recent=await env.GKE_DB.prepare("SELECT COUNT(*) AS n FROM password_reset_tokens WHERE account_id=? AND created_at>strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 hour')").bind(account.id).first();
 if(Number(recent?.n)>=3)return json(generic);
 const rawToken=random(32),tokenHash=await digest(rawToken),tokenId=id();
 const resetUrl=new URL("/reset-password.html",request.url);resetUrl.searchParams.set("token",rawToken);
 await env.GKE_DB.prepare("UPDATE password_reset_tokens SET used_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE account_id=? AND used_at IS NULL").bind(account.id).run();
 await env.GKE_DB.prepare("INSERT INTO password_reset_tokens(id,account_id,token_hash,expires_at) VALUES(?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now','+30 minutes'))").bind(tokenId,account.id,tokenHash).run();
 const subject="Reset your GKE account password";
 const textBody="A password reset was requested for your Global Knowledge Exchange account. Use this link within 30 minutes: "+resetUrl.toString()+" If you did not request this, ignore this email.";
 const htmlBody=`<p>A password reset was requested for your Global Knowledge Exchange account.</p><p><a href="${resetUrl.toString()}">Reset your password</a></p><p>This link expires in 30 minutes and can be used once. If you did not request this, ignore this email.</p>`;
 try{
  if(hasEmailBinding)await env.EMAIL.send({from,to:account.email,subject,text:textBody,html:htmlBody});
  else {const sent=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"authorization":"Bearer "+env.RESEND_API_KEY,"content-type":"application/json"},body:JSON.stringify({from,to:[account.email],subject,text:textBody,html:htmlBody})});if(!sent.ok)throw new Error("Email provider rejected the message.");}
 }catch{
  await env.GKE_DB.prepare("UPDATE password_reset_tokens SET used_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(tokenId).run();
  return json({error:"GKE could not send the password-reset email. Please contact customer support."},503);
 }
 return json(generic);
}
if(action==="reset-password"){
 const token=String(b.token||""),password=String(b.password||""),confirm=String(b.confirmPassword||"");
 if(token.length<30||token.length>100)return json({error:"This password-reset link is invalid or expired. Request a new link."},400);
 if(password.length<6||password.length>200)return json({error:"Use a password of at least 6 characters."},400);
 if(password!==confirm)return json({error:"The two passwords do not match."},400);
 const tokenHash=await digest(token);
 const reset=await env.GKE_DB.prepare("SELECT id,account_id FROM password_reset_tokens WHERE token_hash=? AND used_at IS NULL AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(tokenHash).first();
 if(!reset)return json({error:"This password-reset link is invalid, expired or already used. Request a new link."},400);
 const consumed=await env.GKE_DB.prepare("UPDATE password_reset_tokens SET used_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND used_at IS NULL AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(reset.id).run();
 if(Number(consumed.meta?.changes)!==1)return json({error:"This password-reset link has already been used. Request a new link."},400);
 const salt=random(16),hash=await passwordHash(password,salt);
 await env.GKE_DB.prepare("UPDATE password_credentials SET password_salt=?,password_hash=?,iterations=310000,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE account_id=?").bind(salt,hash,reset.account_id).run();
 await env.GKE_DB.prepare("DELETE FROM auth_sessions WHERE account_id=?").bind(reset.account_id).run();
 await env.GKE_DB.prepare("UPDATE password_reset_tokens SET used_at=COALESCE(used_at,strftime('%Y-%m-%dT%H:%M:%fZ','now')) WHERE account_id=? AND used_at IS NULL").bind(reset.account_id).run();
 return json({ok:true,message:"Your password has been changed. Please sign in using your new password."});
}
if(action==="logout"){const token=getCookie(request);if(token)await env.GKE_DB.prepare("DELETE FROM auth_sessions WHERE token_hash=?").bind(await digest(token)).run();return json({ok:true},200,{"set-cookie":clear});}

if(action==="founder-otp-request"||action==="founder-setup")return json({error:"Email-code Founder setup is disabled. Use the authorised Google account and register an Android passkey."},410);
if(action==="founder-otp-request"){
 let owners;
 try{owners=await ownerCount();}catch{return json({error:"Founder verification is temporarily unavailable because the account database could not be read. No account was changed."},503);}
 if(owners>0)return json({error:"Founder setup is already complete. Sign in with your founder email and password."},409);
 const email=String(b.email||"").trim().toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email!==founderEmail)return json({error:"Enter the authorised founder email address."},403);
 const from=String(env.GKE_EMAIL_FROM||"").trim();
 const hasEmailBinding=!!env.EMAIL&&typeof env.EMAIL.send==="function";
 const hasResend=!!env.RESEND_API_KEY;
 if(!from||(!hasEmailBinding&&!hasResend))return json({error:"One-time code delivery is not configured. The server needs a verified sender address and its email provider."},503);
 try{
  const recent=await env.GKE_DB.prepare("SELECT COUNT(*) AS n FROM founder_email_codes WHERE email=? AND delivery_status='sent' AND created_at>strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 hour')").bind(founderEmail).first();
  if(Number(recent?.n||0)>=3)return json({error:"For security, only three founder codes can be requested in one hour. Try again later."},429);
  const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,"0");
  const codeHash=await digest(code),codeId=id();
  await env.GKE_DB.prepare("UPDATE founder_email_codes SET used_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE email=? AND used_at IS NULL").bind(founderEmail).run();
  await env.GKE_DB.prepare("INSERT INTO founder_email_codes(id,email,code_hash,attempts,expires_at,delivery_status) VALUES(?,?,?,0,strftime('%Y-%m-%dT%H:%M:%fZ','now','+10 minutes'),'pending')").bind(codeId,founderEmail,codeHash).run();
  const subject="Your Global Knowledge Exchange founder verification code";
  const textBody="Your GKE founder verification code is "+code+". It expires in 10 minutes and can be used once. If you did not request this code, ignore this email.";
  const htmlBody="<p>Your GKE founder verification code is:</p><p style=\"font-size:28px;font-weight:700;letter-spacing:6px\">"+code+"</p><p>It expires in 10 minutes and can be used once. If you did not request this code, ignore this email.</p>";
  try{
   if(hasEmailBinding)await env.EMAIL.send({from,to:email,subject,text:textBody,html:htmlBody});
   else {const sent=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"authorization":"Bearer "+env.RESEND_API_KEY,"content-type":"application/json"},body:JSON.stringify({from,to:[email],subject,text:textBody,html:htmlBody})});if(!sent.ok)throw new Error("Email provider rejected the message.");}
  }catch{
   await env.GKE_DB.prepare("UPDATE founder_email_codes SET used_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),delivery_status='failed' WHERE id=?").bind(codeId).run();
   return json({error:"The verification code could not be delivered. Check the verified sender address and email-provider configuration; no account was changed."},503);
  }
  await env.GKE_DB.prepare("UPDATE founder_email_codes SET delivery_status='sent' WHERE id=?").bind(codeId).run();
  return json({ok:true,message:"A one-time verification code has been sent to your authorised founder email. It expires in 10 minutes."});
 }catch{return json({error:"The one-time code could not be prepared. Confirm database migration 0010 is applied to the existing GKE database. No account was changed."},503);}
}

if(action==="founder-setup"){
 let owners;
 try{owners=await ownerCount();}catch{return json({error:"Founder setup cannot read the owner records. No account was changed."},503);}
 if(owners>0)return json({error:"One-time founder registration is closed. Sign in with your founder email and password."},409);
 const otp=String(b.otp||"").trim(),email=founderEmail,name=String(b.name||"").trim(),password=String(b.password||"");
 const recoveryEmail=String(env.GKE_FOUNDER_RECOVERY_EMAIL||"okekwus@gmail.com").trim().toLowerCase();
 if(!/^\d{6}$/.test(otp))return json({error:"Enter the six-digit code sent to your founder recovery email."},400);
 if(name.length<2||name.length>100)return json({error:"Enter a valid founder name."},400);
 let challenge;
 try{challenge=await env.GKE_DB.prepare("SELECT id,code_hash FROM founder_email_codes WHERE email=? AND used_at IS NULL AND attempts<5 AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now') ORDER BY created_at DESC LIMIT 1").bind(email).first();}catch{return json({error:"Founder verification storage is unavailable. Confirm database migration 0010 is applied. No account was changed."},503);}
 if(!challenge)return json({error:"The verification code is missing or expired. Request a new code."},403);
 if(await digest(otp)!==challenge.code_hash){
  try{await env.GKE_DB.prepare("UPDATE founder_email_codes SET attempts=attempts+1 WHERE id=? AND used_at IS NULL").bind(challenge.id).run();}catch{}
  return json({error:"The verification code is incorrect. Check it and try again."},403);
 }
 try{
  const marked=await env.GKE_DB.prepare("UPDATE founder_email_codes SET used_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND used_at IS NULL AND attempts<5 AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(challenge.id).run();
  if(Number(marked?.meta?.changes||0)!==1)return json({error:"This verification code has already been used or expired. Request a new code."},403);
  const existing=await env.GKE_DB.prepare("SELECT id,email,display_name,account_status FROM accounts WHERE email=?").bind(email).first();
  if(!existing&&(password.length<12||password.length>200))return json({error:"No founder account exists yet. Create a password of at least 12 characters for the new founder account."},400);
  let accountId;
  if(existing){
   if(["suspended","closed"].includes(existing.account_status))return json({error:"The existing founder account is not active. Contact GKE support; no account details were changed."},403);
   const credentials=await env.GKE_DB.prepare("SELECT account_id FROM password_credentials WHERE account_id=?").bind(existing.id).first();
   if(!credentials){
    if(password.length<12||password.length>200)return json({error:"This existing founder record has no password yet. Enter a new password of at least 12 characters; no existing password will be replaced."},400);
    const salt=random(16),hash=await passwordHash(password,salt);
    await env.GKE_DB.prepare("INSERT INTO password_credentials(account_id,password_salt,password_hash,iterations) VALUES(?,?,?,310000)").bind(existing.id,salt,hash).run();
   }
   accountId=existing.id;
   await env.GKE_DB.batch([
    env.GKE_DB.prepare("UPDATE accounts SET account_status='active',email_verified_at=COALESCE(email_verified_at,strftime('%Y-%m-%dT%H:%M:%fZ','now')),recovery_email=COALESCE(recovery_email,?),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(recoveryEmail,accountId),
    env.GKE_DB.prepare("INSERT INTO account_roles(account_id,role) SELECT ?, 'owner' WHERE NOT EXISTS (SELECT 1 FROM account_roles WHERE role='owner')").bind(accountId),
    env.GKE_DB.prepare("INSERT INTO account_roles(account_id,role) SELECT ?, 'administrator' WHERE EXISTS (SELECT 1 FROM account_roles WHERE account_id=? AND role='owner') AND NOT EXISTS (SELECT 1 FROM account_roles WHERE account_id=? AND role='administrator')").bind(accountId,accountId,accountId),
    env.GKE_DB.prepare("INSERT INTO audit_events(id,actor_account_id,event_type,entity_type,entity_id,event_metadata) SELECT ?,?,'founder_otp_verified_existing_account','account',?,'{}' WHERE EXISTS (SELECT 1 FROM account_roles WHERE account_id=? AND role='owner')").bind(id(),accountId,accountId,accountId)
   ]);
  }else{
   accountId=id();const salt=random(16),hash=await passwordHash(password,salt);
   await env.GKE_DB.batch([
    env.GKE_DB.prepare("INSERT INTO accounts(id,auth_subject,email,display_name,account_status,recovery_email,email_verified_at) VALUES(?,?,?,?, 'active',?,strftime('%Y-%m-%dT%H:%M:%fZ','now'))").bind(accountId,"local:"+accountId,email,name,recoveryEmail),
    env.GKE_DB.prepare("INSERT INTO password_credentials(account_id,password_salt,password_hash,iterations) VALUES(?,?,?,310000)").bind(accountId,salt,hash),
    env.GKE_DB.prepare("INSERT INTO account_roles(account_id,role) SELECT ?, 'owner' WHERE NOT EXISTS (SELECT 1 FROM account_roles WHERE role='owner')").bind(accountId),
    env.GKE_DB.prepare("INSERT INTO account_roles(account_id,role) SELECT ?, 'administrator' WHERE EXISTS (SELECT 1 FROM account_roles WHERE account_id=? AND role='owner')").bind(accountId,accountId),
    env.GKE_DB.prepare("INSERT INTO audit_events(id,actor_account_id,event_type,entity_type,entity_id,event_metadata) SELECT ?,?,'founder_otp_setup_new_account','account',?,'{}' WHERE EXISTS (SELECT 1 FROM account_roles WHERE account_id=? AND role='owner')").bind(id(),accountId,accountId,accountId)
   ]);
  }
  const owner=await env.GKE_DB.prepare("SELECT 1 AS ok FROM account_roles WHERE account_id=? AND role='owner'").bind(accountId).first();
  if(!owner)return json({error:"The founder role was not granted because another owner setup may have completed first. No existing account was deleted or overwritten."},409);
  const token=await createSession(ctx,accountId);
  return json({ok:true,message:"Founder verification succeeded. Your founder account is ready and you are signed in.",account:{email,name:existing?.display_name||name,roles:["owner","administrator"]}},201,{"set-cookie":cookie(token)});
 }catch{return json({error:"Founder verification could not be completed because the database rejected a setup operation. Your existing account data was not intentionally overwritten. Check the production database schema before retrying."},503);}
}
return json({error:"Unknown account action."},404);
}