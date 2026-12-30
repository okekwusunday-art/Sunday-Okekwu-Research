const enc=new TextEncoder();
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
async function digest(value){return b64(await crypto.subtle.digest("SHA-256",enc.encode(value)));}
async function encrypt(value,secret,schoolId){
 const raw=Uint8Array.from(atob(secret.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-secret.length%4)%4)),x=>x.charCodeAt(0));
 if(raw.length!==32)throw new Error("Invalid SchoolPay encryption key.");
 const key=await crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["encrypt"]),iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode(schoolId)},key,enc.encode(value));
 return b64(new Uint8Array([...iv,...new Uint8Array(cipher)]));
}
async function validSignature(body,signature,secret){
 const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-512"},false,["sign"]);
 const raw=new Uint8Array(await crypto.subtle.sign("HMAC",key,body));
 const hex=Array.from(raw,x=>x.toString(16).padStart(2,"0")).join("");
 if(hex.length!==signature.length)return false;
 let diff=0;for(let i=0;i<hex.length;i++)diff|=hex.charCodeAt(i)^signature.charCodeAt(i);return diff===0;
}
export async function onRequestPost({request,env}){
 if(!env.GKE_DB||!env.PAYSTACK_SECRET_KEY||!env.GKE_SCHOOLPAY_ENCRYPTION_KEY)return json({error:"SchoolPay webhook is not configured."},503);
 const body=new Uint8Array(await request.arrayBuffer()),signature=request.headers.get("x-paystack-signature")||"";
 if(!signature||!await validSignature(body,signature,String(env.PAYSTACK_SECRET_KEY).trim()))return json({error:"Invalid Paystack signature."},401);
 let event;try{event=JSON.parse(new TextDecoder().decode(body));}catch{return json({error:"Invalid webhook payload."},400);}
 if(!["direct_debit.authorization.created","direct_debit.authorization.active"].includes(event.event))return json({received:true,ignored:true});
 const data=event.data||{},email=String(data.customer?.email||"").toLowerCase(),customerId=data.customer?.id?String(data.customer.id):null,code=String(data.authorization_code||"");
 if(!email||!code)return json({received:true,ignored:true,reason:"Mandate payload did not include a customer email and authorization code."});
 const candidates=await env.GKE_DB.prepare("SELECT id,school_id,customer_email FROM gke_school_debit_mandates WHERE lower(customer_email)=? AND mandate_status IN ('pending','active') ORDER BY created_at DESC LIMIT 3").bind(email).all();
 const matches=candidates.results||[];
 if(matches.length!==1)return json({received:true,requires_reference_verification:true,matchedMandates:matches.length});
 const mandate=matches[0],active=event.event==="direct_debit.authorization.active"&&data.active!==false;
 const encrypted=await encrypt(code,String(env.GKE_SCHOOLPAY_ENCRYPTION_KEY),mandate.school_id);
 const eventKey=await digest(event.event+"|"+code+"|"+String(data.active)+"|"+email);
 const redacted={event:event.event,active,customerEmail:email,customerId,bank:String(data.bank||"").slice(0,100),last4:String(data.last4||"").slice(-4)};
 const insert=await env.GKE_DB.prepare("INSERT OR IGNORE INTO gke_school_payment_events(id,provider,event_key,provider_reference,event_type,payload_json) VALUES(?,'paystack',?,?,?,?)").bind(crypto.randomUUID(),eventKey,null,event.event,JSON.stringify(redacted)).run();
 if(Number(insert.meta?.changes||0)===0)return json({received:true,duplicate:true});
 await env.GKE_DB.prepare("UPDATE gke_school_debit_mandates SET authorization_code_encrypted=?,provider_customer_id=?,bank_name=?,account_last_four=?,mandate_status=?,authorised_at=CASE WHEN ?=1 THEN COALESCE(authorised_at,strftime('%Y-%m-%dT%H:%M:%fZ','now')) ELSE authorised_at END,last_verified_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(encrypted,customerId,String(data.bank||"").slice(0,100)||null,String(data.last4||"").slice(-4)||null,active?"active":"pending",active?1:0,mandate.id).run();
 if(active)await env.GKE_DB.prepare("UPDATE gke_school_service_charge_plans SET plan_status='awaiting_provider',mandate_id=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE school_id=? AND plan_status='awaiting_mandate'").bind(mandate.id,mandate.school_id).run();
 return json({received:true,mandateStatus:active?"active":"pending"});
}
