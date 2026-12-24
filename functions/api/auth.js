const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const json=(d,s=200,extra={})=>new Response(JSON.stringify(d),{status:s,headers:{...H,...extra}});
const enc=new TextEncoder();
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const random=n=>{const b=new Uint8Array(n);crypto.getRandomValues(b);return b64(b)};
const digest=async s=>b64(await crypto.subtle.digest("SHA-256",enc.encode(s)));
const passwordHash=async(p,salt,it=310000)=>{const key=await crypto.subtle.importKey("raw",enc.encode(p),"PBKDF2",false,["deriveBits"]);return b64(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:Uint8Array.from(atob(salt.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-salt.length%4)%4)),c=>c.charCodeAt(0)),iterations:it},key,256));};
const cookie=t=>"gke_session="+t+"; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=604800";
const clear="gke_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0";
const getCookie=r=>(r.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("gke_session="))?.slice(12)||"";
const id=()=>crypto.randomUUID();
const originOK=r=>!r.headers.get("Origin")||r.headers.get("Origin")===new URL(r.url).origin;
async function session(ctx){const token=getCookie(ctx.request);if(!token)return null;const row=await ctx.env.GKE_DB.prepare("SELECT a.id,a.email,a.display_name,a.account_status,s.expires_at FROM auth_sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(await digest(token)).first();if(!row)return null;const roles=await ctx.env.GKE_DB.prepare("SELECT role FROM account_roles WHERE account_id=?").bind(row.id).all();return {...row,roles:(roles.results||[]).map(x=>x.role)};}
async function createSession(ctx,accountId){const token=random(32),hash=await digest(token);await ctx.env.GKE_DB.prepare("INSERT INTO auth_sessions(token_hash,account_id,expires_at) VALUES(?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now','+7 days'))").bind(hash,accountId).run();return token;}
async function body(r){try{return await r.json()}catch{return null}}
export async function onRequest(ctx){const {request,env}=ctx;if(!env.GKE_DB)return json({error:"Account database is unavailable."},503);const u=new URL(request.url),action=u.searchParams.get("action")||"me";
if(request.method==="GET"&&action==="me"){const a=await session(ctx);return json({authenticated:!!a,account:a?{id:a.id,email:a.email,name:a.display_name,status:a.account_status,roles:a.roles}:null});}
if(request.method!=="POST")return json({error:"Method not allowed."},405);
if(!originOK(request))return json({error:"Request origin rejected."},403);
const b=await body(request);if(!b)return json({error:"Send valid JSON."},400);
if(action==="register"){
 const email=String(b.email||"").trim().toLowerCase(),name=String(b.name||"").trim(),password=String(b.password||""),role=String(b.role||""),about=String(b.aboutYourself||"").trim();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||name.length<2||name.length>100||password.length<12||password.length>200||!["publisher","affiliate"].includes(role)||about.length<30||about.length>2000)return json({error:"Enter a valid name and email, choose publisher or affiliate, use a password of at least 12 characters, and write 30–2,000 characters about yourself."},400);
 const exists=await env.GKE_DB.prepare("SELECT id FROM accounts WHERE email=?").bind(email).first();if(exists)return json({error:"An account with this email already exists."},409);
 const accountId=id(),salt=random(16),hash=await passwordHash(password,salt);
 try{await env.GKE_DB.batch([
  env.GKE_DB.prepare("INSERT INTO accounts(id,auth_subject,email,display_name,account_status,about_yourself) VALUES(?,?,?,?, 'pending',?)").bind(accountId,"local:"+accountId,email,name,about),
  env.GKE_DB.prepare("INSERT INTO password_credentials(account_id,password_salt,password_hash,iterations) VALUES(?,?,?,310000)").bind(accountId,salt,hash),
  env.GKE_DB.prepare("INSERT INTO account_roles(account_id,role) VALUES(?,?)").bind(accountId,role)
 ]);}catch{return json({error:"Registration could not be completed. The email may already be registered."},409);}
 return json({ok:true,status:"pending",message:"Your application has been received. GKE administration must approve the account before publishing or using affiliate tools."},201);
}
if(action==="login"){
 const email=String(b.email||"").trim().toLowerCase(),password=String(b.password||"");const row=await env.GKE_DB.prepare("SELECT a.id,a.account_status,c.password_salt,c.password_hash,c.iterations FROM accounts a JOIN password_credentials c ON c.account_id=a.id WHERE a.email=?").bind(email).first();
 if(!row||await passwordHash(password,row.password_salt,row.iterations)!==row.password_hash)return json({error:"Email or password is incorrect."},401);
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
 if(password.length<12||password.length>200)return json({error:"Use a password between 12 and 200 characters."},400);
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
if(action==="request-founder-code"){
 const email=String(b.email||"").trim().toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return json({error:"Enter a valid email address."},400);
 const from=String(env.GKE_EMAIL_FROM||"").trim(),hasEmailBinding=!!env.EMAIL&&typeof env.EMAIL.send==="function",hasResend=!!env.RESEND_API_KEY;
 if(!from||(!hasEmailBinding&&!hasResend))return json({error:"Founder verification email is not configured. GKE needs its private email sender configured before setup can continue."},503);
 const founderEmail="okekwusunday@gmail.com";
 const ip=String(request.headers.get("CF-Connecting-IP")||"unknown");
 const requesterHash=await digest(ip);
 if(email!==founderEmail)return json({ok:true,message:"If this is the registered founder email, a verification code will be sent shortly."});
 try{
  const recent=await env.GKE_DB.prepare("SELECT COUNT(*) AS n FROM founder_email_codes WHERE (email=? OR requester_hash=?) AND created_at>strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 hour')").bind(founderEmail,requesterHash).first();
  if(Number(recent?.n)>=3)return json({error:"Too many verification requests. Wait before requesting another code."},429);
  const bytes=new Uint32Array(1);crypto.getRandomValues(bytes);const code=String(bytes[0]%1000000).padStart(6,"0");
  const challengeId=id(),codeHash=await digest(challengeId+":"+code);
  await env.GKE_DB.prepare("INSERT INTO founder_email_codes(id,email,code_hash,requester_hash,expires_at) VALUES(?,?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now','+10 minutes'))").bind(challengeId,founderEmail,codeHash,requesterHash).run();
  const subject="Your GKE founder verification code";
  const textBody="Your Global Knowledge Exchange founder verification code is "+code+". It expires in 10 minutes and can be used once. If you did not request this, ignore this email.";
  const htmlBody="<p>Your Global Knowledge Exchange founder verification code is:</p><p style=\"font-size:28px;font-weight:bold;letter-spacing:6px\">"+code+"</p><p>It expires in 10 minutes and can be used once. If you did not request this, ignore this email.</p>";
  try{
   if(hasEmailBinding)await env.EMAIL.send({from,to:founderEmail,subject,text:textBody,html:htmlBody});
   else {const sent=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"authorization":"Bearer "+env.RESEND_API_KEY,"content-type":"application/json"},body:JSON.stringify({from,to:[founderEmail],subject,text:textBody,html:htmlBody})});if(!sent.ok)throw new Error("Email provider rejected the message.");}
  }catch{
   await env.GKE_DB.prepare("UPDATE founder_email_codes SET consumed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(challengeId).run();
   return json({error:"GKE could not deliver the verification email. Check the configured sender and email-provider credentials."},503);
  }
  return json({ok:true,challengeId,message:"A six-digit verification code has been sent to the registered founder email. It expires in 10 minutes."});
 }catch{return json({error:"Founder verification is temporarily unavailable. The database may need the founder email-code migration applied."},503);}
}
if(action==="verify-founder-code"){
 const challengeId=String(b.challengeId||""),code=String(b.code||"").trim();
 if(!/^[0-9]{6}$/.test(code)||challengeId.length<20||challengeId.length>80)return json({error:"Enter the six-digit code from your email."},400);
 try{
  const row=await env.GKE_DB.prepare("SELECT id,email,code_hash,attempt_count,verified_at FROM founder_email_codes WHERE id=? AND email='okekwusunday@gmail.com' AND consumed_at IS NULL AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(challengeId).first();
  if(!row||row.verified_at||Number(row.attempt_count)>=5)return json({error:"This verification code is invalid, expired or already used. Request a new code."},400);
  const attempt=await env.GKE_DB.prepare("UPDATE founder_email_codes SET attempt_count=attempt_count+1 WHERE id=? AND consumed_at IS NULL AND verified_at IS NULL AND attempt_count<5").bind(challengeId).run();
  if(Number(attempt.meta?.changes)!==1)return json({error:"This verification code has expired or reached its attempt limit. Request a new code."},400);
  if(await digest(challengeId+":"+code)!==row.code_hash)return json({error:"The verification code is incorrect. Check the email and try again."},400);
  const grant=random(32),grantHash=await digest(grant);
  const verified=await env.GKE_DB.prepare("UPDATE founder_email_codes SET verified_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),grant_hash=?,grant_expires_at=strftime('%Y-%m-%dT%H:%M:%fZ','now','+10 minutes') WHERE id=? AND verified_at IS NULL AND consumed_at IS NULL AND attempt_count<=5").bind(grantHash,challengeId).run();
  if(Number(verified.meta?.changes)!==1)return json({error:"This verification code has already been used. Request a new code."},400);
  return json({ok:true,verificationGrant:grant,message:"Email verified. Complete the founder account setup."});
 }catch{return json({error:"Founder verification is temporarily unavailable. Please retry after the database migration is applied."},503);}
}
if(action==="bootstrap"){
 const email=String(b.email||"").trim().toLowerCase(),recoveryEmail=String(b.recoveryEmail||"").trim().toLowerCase(),name=String(b.name||"").trim(),password=String(b.password||""),grant=String(b.verificationGrant||"");
 if(email!=="okekwusunday@gmail.com"||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recoveryEmail)||name.length<2||name.length>100||password.length<12||password.length>200||grant.length<30||grant.length>100)return json({error:"Complete all founder details and verify the registered founder email first."},400);
 let count,grantRow;
 try{
  count=await env.GKE_DB.prepare("SELECT COUNT(*) AS n FROM account_roles WHERE role IN ('owner','administrator')").first();
  if(Number(count?.n)>0)return json({error:"Founder setup has already been completed. Use the normal administrator sign-in page."},409);
  grantRow=await env.GKE_DB.prepare("SELECT id FROM founder_email_codes WHERE email=? AND grant_hash=? AND verified_at IS NOT NULL AND consumed_at IS NULL AND grant_expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now') ORDER BY verified_at DESC LIMIT 1").bind(email,await digest(grant)).first();
 }catch{return json({error:"Founder setup could not verify the email code or administrator record. Apply the founder email-code database migration and retry."},503);}
 if(!grantRow)return json({error:"Your email verification has expired or was already used. Request and verify a new code."},403);
 let consumed;
 try{consumed=await env.GKE_DB.prepare("UPDATE founder_email_codes SET consumed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND consumed_at IS NULL AND grant_expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(grantRow.id).run();}catch{return json({error:"Founder verification could not be completed. No account changes were made."},503);}
 if(Number(consumed.meta?.changes)!==1)return json({error:"Your email verification has expired or was already used. Request a new code."},403);
 const accountId=id();let salt,hash;
 try{salt=random(16);hash=await passwordHash(password,salt);}catch{return json({error:"Secure password preparation failed. Request a new verification code and retry."},503);}
 try{
  await env.GKE_DB.batch([
   env.GKE_DB.prepare("INSERT INTO founder_setup_lock(lock_id,account_id) VALUES('founder',?)").bind(accountId),
   env.GKE_DB.prepare("INSERT INTO accounts(id,auth_subject,email,display_name,account_status,recovery_email) VALUES(?,?,?,?, 'active',?)").bind(accountId,"local:"+accountId,email,name,recoveryEmail),
   env.GKE_DB.prepare("INSERT INTO password_credentials(account_id,password_salt,password_hash,iterations) VALUES(?,?,?,310000)").bind(accountId,salt,hash),
   env.GKE_DB.prepare("INSERT INTO account_roles(account_id,role) VALUES(?, 'owner')").bind(accountId),
   env.GKE_DB.prepare("INSERT INTO account_roles(account_id,role) VALUES(?, 'administrator')").bind(accountId),
   env.GKE_DB.prepare("INSERT INTO audit_events(id,actor_account_id,event_type,entity_type,entity_id,event_metadata) VALUES(?,?,'founder_bootstrap_email_verified','account',?,'{}')").bind(id(),accountId,accountId)
  ]);
 }catch{return json({error:"Founder account could not be created. The verification has been consumed; if the account was not created, request a new code and retry. No existing accounts were changed."},409);}
 let token;try{token=await createSession(ctx,accountId);}catch{return json({ok:true,sessionCreated:false,message:"Founder account created. Automatic sign-in could not start; use the normal administrator sign-in page with your founder email and password. Founder setup is now locked."},201);}
 return json({ok:true,sessionCreated:true,message:"Founder account created and email verified. Founder setup is now locked."},201,{"set-cookie":cookie(token)});
}
return json({error:"Unknown account action."},404);
}