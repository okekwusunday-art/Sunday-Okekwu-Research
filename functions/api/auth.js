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
const founderEmail=String(env.GKE_FOUNDER_EMAIL||"okekwusunday@gmail.com").trim().toLowerCase();
const ownerCount=async()=>{const row=await env.GKE_DB.prepare("SELECT COUNT(*) AS n FROM account_roles WHERE role IN ('owner','administrator')").first();return Number(row?.n||0);};
const sendTransactionalEmail=async({to,subject,text:plain,html})=>{
 const from=String(env.GKE_EMAIL_FROM||"").trim(),hasBinding=!!env.EMAIL&&typeof env.EMAIL.send==="function";
 if(!from||(!hasBinding&&!env.RESEND_API_KEY))throw new Error("Email delivery is not configured.");
 if(hasBinding){await env.EMAIL.send({from,to,subject,text:plain,html});return;}
 const sent=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"authorization":"Bearer "+env.RESEND_API_KEY,"content-type":"application/json"},body:JSON.stringify({from,to:[to],subject,text:plain,html})});
 if(!sent.ok)throw new Error("Email provider rejected the message.");
};
if(action==="request-founder-code"){
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(founderEmail))return json({error:"The configured founder email address is invalid."},503);
 let count;try{count=await ownerCount();}catch{return json({error:"Founder setup is temporarily unavailable. No changes were made."},503);}
 if(count>0)return json({error:"Founder registration has already been completed. Use administrator sign-in."},409);
 const from=String(env.GKE_EMAIL_FROM||"").trim(),hasBinding=!!env.EMAIL&&typeof env.EMAIL.send==="function";
 if(!from||(!hasBinding&&!env.RESEND_API_KEY))return json({error:"Founder verification email is not configured. Configure GKE_EMAIL_FROM and a working email provider first."},503);
 const recent=await env.GKE_DB.prepare("SELECT COUNT(*) AS n FROM founder_email_codes WHERE email=? AND created_at>strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 hour')").bind(founderEmail).first();
 if(Number(recent?.n||0)>=5)return json({error:"Too many verification requests. Try again in one hour."},429);
 const latest=await env.GKE_DB.prepare("SELECT created_at FROM founder_email_codes WHERE email=? ORDER BY created_at DESC LIMIT 1").bind(founderEmail).first();
 if(latest&&Date.now()-Date.parse(latest.created_at)<60000)return json({error:"A verification code was sent recently. Wait one minute before requesting another."},429);
 const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,"0"),codeHash=await digest(founderEmail+":"+code),codeId=id();
 await env.GKE_DB.prepare("UPDATE founder_email_codes SET used_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE email=? AND used_at IS NULL").bind(founderEmail).run();
 await env.GKE_DB.prepare("INSERT INTO founder_email_codes(id,email,code_hash,expires_at) VALUES(?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now','+10 minutes'))").bind(codeId,founderEmail,codeHash).run();
 const subject="Your GKE founder verification code";
 const plain="Your Global Knowledge Exchange founder registration code is "+code+". It expires in 10 minutes. If you did not request this, ignore this email.";
 const html="<p>Your Global Knowledge Exchange founder registration code is:</p><p style=\"font-size:28px;font-weight:bold;letter-spacing:6px\">"+code+"</p><p>This code expires in 10 minutes. If you did not request it, ignore this email.</p>";
 try{await sendTransactionalEmail({to:founderEmail,subject,text:plain,html});}
 catch{await env.GKE_DB.prepare("UPDATE founder_email_codes SET used_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(codeId).run();return json({error:"GKE could not deliver the verification email. Check the email-provider configuration and try again."},503);}
 return json({ok:true,message:"A six-digit verification code has been sent to the designated founder email. It expires in 10 minutes."});
}
if(action==="verify-founder-code"){
 const email=founderEmail,code=String(b.code||"").trim(),name=String(b.name||"").trim(),password=String(b.password||""),recoveryEmail=String(b.recoveryEmail||"").trim().toLowerCase();
 if(!/^\d{6}$/.test(code)||name.length<2||name.length>100||password.length<12||password.length>200)return json({error:"Enter the six-digit code, your name and a password of at least 12 characters."},400);
 if(recoveryEmail&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recoveryEmail))return json({error:"Enter a valid recovery email address or leave it blank."},400);
 let count;try{count=await ownerCount();}catch{return json({error:"Founder setup is temporarily unavailable. No changes were made."},503);}
 if(count>0)return json({error:"Founder registration has already been completed. Use administrator sign-in."},409);
 const existing=await env.GKE_DB.prepare("SELECT id FROM accounts WHERE email=?").bind(email).first();
 if(existing)return json({error:"The designated founder email is already registered. Contact GKE support before changing account ownership."},409);
 const challenge=await env.GKE_DB.prepare("SELECT id,code_hash,attempts FROM founder_email_codes WHERE email=? AND used_at IS NULL AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now') ORDER BY created_at DESC LIMIT 1").bind(email).first();
 if(!challenge||Number(challenge.attempts)>=5)return json({error:"The verification code is invalid or expired. Request a new code."},400);
 if(await digest(email+":"+code)!==challenge.code_hash){await env.GKE_DB.prepare("UPDATE founder_email_codes SET attempts=attempts+1 WHERE id=?").bind(challenge.id).run();return json({error:"The verification code is incorrect. Check the email and try again."},400);}
 const consumed=await env.GKE_DB.prepare("UPDATE founder_email_codes SET used_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND used_at IS NULL AND attempts<5 AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(challenge.id).run();
 if(Number(consumed.meta?.changes)!==1)return json({error:"The verification code has expired or has already been used. Request a new code."},400);
 const accountId=id(),salt=random(16),hash=await passwordHash(password,salt);
 try{await env.GKE_DB.batch([
  env.GKE_DB.prepare("INSERT INTO accounts(id,auth_subject,email,display_name,account_status,recovery_email,email_verified_at) VALUES(?,?,?,?, 'active',?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now'))").bind(accountId,"local:"+accountId,email,name,recoveryEmail||null),
  env.GKE_DB.prepare("INSERT INTO password_credentials(account_id,password_salt,password_hash,iterations) VALUES(?,?,?,310000)").bind(accountId,salt,hash),
  env.GKE_DB.prepare("INSERT INTO account_roles(account_id,role) VALUES(?, 'owner')").bind(accountId),
  env.GKE_DB.prepare("INSERT INTO account_roles(account_id,role) VALUES(?, 'administrator')").bind(accountId),
  env.GKE_DB.prepare("INSERT INTO audit_events(id,actor_account_id,event_type,entity_type,entity_id,event_metadata) VALUES(?,?,'founder_email_verified_registration','account',?,'{}')").bind(id(),accountId,accountId)
 ]);}catch{return json({error:"Founder account creation failed. The verification code has been consumed; request a new code before trying again."},409);}
 let token;try{token=await createSession(ctx,accountId);}catch{return json({ok:true,sessionCreated:false,message:"Founder account created and email verified. Sign in using the founder email and password."},201);}
 return json({ok:true,sessionCreated:true,message:"Founder email verified and administrator account created. You are now signed in."},201,{"set-cookie":cookie(token)});
}
return json({error:"Unknown account action."},404);
}