const enc=new TextEncoder();
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\\+/g,"-").replace(/\\//g,"_").replace(/=+$/,"");
async function digest(value){return b64(await crypto.subtle.digest("SHA-256",enc.encode(value)));}
async function validSignature(body,signature,secret){
 const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-512"},false,["sign"]);
 const raw=new Uint8Array(await crypto.subtle.sign("HMAC",key,body)),hex=Array.from(raw,x=>x.toString(16).padStart(2,"0")).join("");
 if(hex.length!==signature.length)return false;let diff=0;for(let i=0;i<hex.length;i++)diff|=hex.charCodeAt(i)^signature.charCodeAt(i);return diff===0;
}
async function encrypt(value,secret,schoolId){
 const raw=Uint8Array.from(atob(secret.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-secret.length%4)%4)),x=>x.charCodeAt(0));
 if(raw.length!==32)throw new Error("Invalid SchoolPay encryption key.");
 const key=await crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["encrypt"]),iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode(schoolId)},key,enc.encode(value));
 return b64(new Uint8Array([...iv,...new Uint8Array(cipher)]));
}
async function handleChargeEvent(env,event,data,eventKey){
 const reference=String(data.reference||"");if(!reference)return json({received:true,ignored:true,reason:"Missing transaction reference."});
 const attempt=await env.GKE_DB.prepare("SELECT a.id,a.school_id,a.plan_id,a.instalment_id,a.requested_amount_minor,a.provider_reference,i.amount_minor,i.provider_reference AS instalment_reference,p.affiliate_account_id,p.affiliate_rate_basis_points,s.paystack_subaccount_code FROM gke_school_debit_attempts a JOIN gke_school_service_charge_instalments i ON i.id=a.instalment_id JOIN gke_school_service_charge_plans p ON p.id=a.plan_id LEFT JOIN gke_schoolpay_affiliate_subaccounts s ON s.affiliate_account_id=p.affiliate_account_id AND s.verification_status='active' WHERE a.provider_reference=? OR i.provider_reference=? ORDER BY a.created_at DESC LIMIT 1").bind(reference,reference).first();
 if(!attempt)return json({received:true,ignored:true,reason:"No GKE SchoolPay debit matches this reference."});
 const stored=await env.GKE_DB.prepare("INSERT OR IGNORE INTO gke_school_payment_events(id,provider,event_key,provider_reference,event_type,payload_json) VALUES(?,'paystack',?,?,?,?)").bind(crypto.randomUUID(),eventKey,reference,event,JSON.stringify({event,reference,transactionId:String(data.id||""),status:String(data.status||""),amount:Number(data.amount||0),currency:String(data.currency||"")})).run();
 if(Number(stored.meta?.changes||0)===0)return json({received:true,duplicate:true});
 const amount=Number(data.amount),valid=amount===Number(attempt.requested_amount_minor)&&amount===Number(attempt.amount_minor)&&String(data.currency)==="NGN";
 if(event==="charge.success"&&valid&&data.status==="success"){
  await env.GKE_DB.batch([
   env.GKE_DB.prepare("UPDATE gke_school_debit_attempts SET attempt_status='successful',provider_transaction_id=?,response_message='Paystack charge.success webhook verified against exact GKE instalment.',completed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND attempt_status IN ('prepared','submitted')").bind(String(data.id||""),attempt.id),
   env.GKE_DB.prepare("UPDATE gke_school_service_charge_instalments SET instalment_status='paid',provider_transaction_id=?,paid_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND instalment_status='processing'").bind(String(data.id||""),attempt.instalment_id)
  ]);
  if(attempt.affiliate_account_id&&attempt.paystack_subaccount_code&&Number(attempt.affiliate_rate_basis_points)===500){
   const share=Math.round(amount*500/10000),splitReported=Boolean(data.split_code||data.split?.id||data.split?.split_code||data.fees_split?.subaccount);
   await env.GKE_DB.prepare("INSERT OR IGNORE INTO gke_schoolpay_affiliate_split_records(id,school_id,plan_id,instalment_id,affiliate_account_id,paystack_subaccount_code,service_charge_collected_minor,affiliate_share_basis_points,affiliate_share_minor,currency,paystack_transaction_id,split_status) VALUES(?,?,?,?,?,?,?,500,?,'NGN',?,?)").bind(crypto.randomUUID(),attempt.school_id,attempt.plan_id,attempt.instalment_id,attempt.affiliate_account_id,attempt.paystack_subaccount_code,amount,share,String(data.id||""),splitReported?"provider_confirmed":"reconciliation_required").run();
  }
  const open=await env.GKE_DB.prepare("SELECT COUNT(*) count FROM gke_school_service_charge_instalments WHERE plan_id=? AND instalment_status NOT IN ('paid','cancelled')").bind(attempt.plan_id).first();
  if(Number(open?.count||0)===0)await env.GKE_DB.prepare("UPDATE gke_school_service_charge_plans SET plan_status='completed',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(attempt.plan_id).run();
  return json({received:true,instalmentStatus:"paid"});
 }
 if(event==="charge.failed"||!valid){
  await env.GKE_DB.batch([
   env.GKE_DB.prepare("UPDATE gke_school_debit_attempts SET attempt_status='failed',response_message=?,completed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND attempt_status IN ('prepared','submitted')").bind(valid?"Paystack reported charge.failed.":"Provider amount or currency did not match approved instalment.",attempt.id),
   env.GKE_DB.prepare("UPDATE gke_school_service_charge_instalments SET instalment_status='failed' WHERE id=? AND instalment_status='processing'").bind(attempt.instalment_id),
   env.GKE_DB.prepare("UPDATE gke_school_service_charge_plans SET plan_status='paused',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(attempt.plan_id)
  ]);
  return json({received:true,instalmentStatus:"failed_and_plan_paused"});
 }
 return json({received:true,ignored:true,status:String(data.status||"unknown")});
}
export async function onRequestPost({request,env}){
 if(!env.GKE_DB||!env.PAYSTACK_SECRET_KEY||!env.GKE_SCHOOLPAY_ENCRYPTION_KEY)return json({error:"SchoolPay webhook is not configured."},503);
 const body=new Uint8Array(await request.arrayBuffer()),signature=request.headers.get("paystack-signature")||request.headers.get("x-paystack-signature")||"";
 if(!signature||!await validSignature(body,signature,String(env.PAYSTACK_SECRET_KEY).trim()))return json({error:"Invalid Paystack signature."},401);
 let event;try{event=JSON.parse(new TextDecoder().decode(body));}catch{return json({error:"Invalid webhook payload."},400);}
 const data=event.data||{};
 if(["charge.success","charge.failed"].includes(event.event))return handleChargeEvent(env,event.event,data,await digest(event.event+"|"+String(data.id||"")+"|"+String(data.reference||"")));
 if(!["direct_debit.authorization.created","direct_debit.authorization.active"].includes(event.event))return json({received:true,ignored:true});
 const email=String(data.customer?.email||"").toLowerCase(),customerId=String(data.customer?.code||data.customer?.id||"")||null,code=String(data.authorization_code||"");
 if(!email||!code)return json({received:true,ignored:true,reason:"Mandate event did not include customer email and authorisation code."});
 const candidates=await env.GKE_DB.prepare("SELECT id,school_id,customer_email FROM gke_school_debit_mandates WHERE lower(customer_email)=? AND mandate_status IN ('pending','active') ORDER BY created_at DESC LIMIT 3").bind(email).all();
 const matches=candidates.results||[];if(matches.length!==1)return json({received:true,requires_reference_verification:true,matchedMandates:matches.length});
 const mandate=matches[0],active=event.event==="direct_debit.authorization.active"&&data.active===true;
 const encrypted=await encrypt(code,String(env.GKE_SCHOOLPAY_ENCRYPTION_KEY),mandate.school_id);
 const eventKey=await digest(event.event+"|"+code+"|"+String(data.active)+"|"+email);
 const redacted={event:event.event,active,customerEmail:email,customerId,bank:String(data.bank||"").slice(0,100),last4:String(data.last4||"").slice(-4)};
 const stored=await env.GKE_DB.prepare("INSERT OR IGNORE INTO gke_school_payment_events(id,provider,event_key,provider_reference,event_type,payload_json) VALUES(?,'paystack',?,?,?,?)").bind(crypto.randomUUID(),eventKey,null,event.event,JSON.stringify(redacted)).run();
 if(Number(stored.meta?.changes||0)===0)return json({received:true,duplicate:true});
 await env.GKE_DB.prepare("UPDATE gke_school_debit_mandates SET authorization_code_encrypted=?,provider_customer_id=?,bank_name=?,account_last_four=?,mandate_status=?,authorised_at=CASE WHEN ?=1 THEN COALESCE(authorised_at,strftime('%Y-%m-%dT%H:%M:%fZ','now')) ELSE authorised_at END,last_verified_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(encrypted,customerId,String(data.bank||"").slice(0,100)||null,String(data.last4||"").slice(-4)||null,active?"active":"pending",active?1:0,mandate.id).run();
 if(active)await env.GKE_DB.prepare("UPDATE gke_school_service_charge_plans SET plan_status='awaiting_provider',mandate_id=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE school_id=? AND plan_status='awaiting_mandate'").bind(mandate.id,mandate.school_id).run();
 return json({received:true,mandateStatus:active?"active":"pending"});
}
