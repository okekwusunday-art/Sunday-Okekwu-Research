const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const json=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:H});
const enc=new TextEncoder();
const digest=async s=>{const b=await crypto.subtle.digest("SHA-256",enc.encode(s));return btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");};
const uuid=()=>crypto.randomUUID();
const getCookie=r=>(r.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("gke_session="))?.slice(12)||"";
async function founder(ctx){
 const token=getCookie(ctx.request);if(!token)return null;
 const hash=await digest(token);
 const row=await ctx.env.GKE_DB.prepare("SELECT a.id,a.email,s.expires_at FROM auth_sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(hash).first();
 if(!row)return null;
 const roles=await ctx.env.GKE_DB.prepare("SELECT role FROM account_roles WHERE account_id=?").bind(row.id).all();
 const list=(roles.results||[]).map(x=>x.role);
 return list.includes("owner")?row:null;
}
const spouseVariants=["Ede Blessing Egbunu","Blessing Ede Egbunu","Ede Blessing Okpanachi","Blessing Ede Okpanachi","Blessing Okpanachi"];
const family=[
 {name:"Ede Blessing Egbunu",relationship:"spouse",role:"primary_successor",variants:spouseVariants},
 {name:"Prince Great Okpanachi",relationship:"child",role:"beneficiary",variants:["Prince Great Okpanachi"]},
 {name:"Princess Marywealth Okpanachi",relationship:"child",role:"beneficiary",variants:["Princess Marywealth Okpanachi"]}
];
export async function onRequest(ctx){
 const {request,env}=ctx;if(!env.GKE_DB)return json({error:"GKE database is unavailable."},503);
 const u=new URL(request.url),method=request.method;
 if(method==="OPTIONS")return new Response(null,{status:204,headers:{"access-control-allow-origin":u.origin,"access-control-allow-methods":"GET,POST","access-control-allow-headers":"content-type"}});
 const actor=await founder(ctx);if(!actor)return json({error:"Founder owner sign-in is required. This page does not grant family members founder access."},403);
 if(method==="GET"){
  try{
   const rows=await env.GKE_DB.prepare("SELECT id,legal_name,relationship,succession_role,verification_status,created_at FROM founder_family_successors WHERE founder_account_id=? ORDER BY CASE succession_role WHEN 'primary_successor' THEN 0 ELSE 1 END,created_at").bind(actor.id).all();
   const records=[];
   for(const row of rows.results||[]){
    const v=await env.GKE_DB.prepare("SELECT name_variant FROM founder_successor_name_variants WHERE successor_id=? ORDER BY name_variant").bind(row.id).all();
    records.push({...row,name_variants:(v.results||[]).map(x=>x.name_variant)});
   }
   return json({successors:records,documentsConfigured:!!env.GKE_DOCUMENTS});
  }catch{return json({error:"Family succession tables are not ready. Apply database migrations 0021 and 0022 before using this register."},503);}
 }
 if(method!=="POST")return json({error:"Method not allowed."},405);
 if(request.headers.get("Origin")&&request.headers.get("Origin")!==u.origin)return json({error:"Request origin rejected."},403);
 let body;try{body=await request.json();}catch{return json({error:"Send valid JSON."},400);}
 if(body.action==="register_family"){
  try{
   const existing=await env.GKE_DB.prepare("SELECT id FROM founder_family_successors WHERE founder_account_id=? AND legal_name=? LIMIT 1").bind(actor.id,"Ede Blessing Egbunu").first();
   const spouseId=existing?.id||uuid();
   if(!existing)await env.GKE_DB.prepare("INSERT INTO founder_family_successors(id,founder_account_id,legal_name,relationship,succession_role,verification_status,notes) VALUES(?,?,?,'spouse','primary_successor','unverified',?)").bind(spouseId,actor.id,"Ede Blessing Egbunu","Married in 2015. Name has not been changed after marriage. Marriage certificate is not required for GKE designation.").run();
   for(const name of spouseVariants)await env.GKE_DB.prepare("INSERT OR IGNORE INTO founder_successor_name_variants(id,successor_id,name_variant) VALUES(?,?,?)").bind(uuid(),spouseId,name).run();
   for(const child of family.slice(1)){
    const found=await env.GKE_DB.prepare("SELECT id FROM founder_family_successors WHERE founder_account_id=? AND legal_name=? LIMIT 1").bind(actor.id,child.name).first();
    const childId=found?.id||uuid();
    if(!found)await env.GKE_DB.prepare("INSERT INTO founder_family_successors(id,founder_account_id,legal_name,relationship,succession_role,verification_status,notes) VALUES(?,?,?,'child','beneficiary','unverified',?)").bind(childId,actor.id,child.name,"Named by founder as a family beneficiary. No NIN required for beneficiary listing.").run();
    for(const name of child.variants)await env.GKE_DB.prepare("INSERT OR IGNORE INTO founder_successor_name_variants(id,successor_id,name_variant) VALUES(?,?,?)").bind(uuid(),childId,name).run();
   }
   await env.GKE_DB.prepare("INSERT INTO founder_succession_events(id,founder_account_id,event_type,event_metadata) VALUES(?,?,'notice_received',?)").bind(uuid(),actor.id,JSON.stringify({action:"family_register_created",spouse:"Ede Blessing Egbunu",marriage_year:2015,marriage_certificate_required:false,children:["Prince Great Okpanachi","Princess Marywealth Okpanachi"],nin_required:false})).run();
   return json({ok:true,message:"Family successor and beneficiary records saved. No family member has been given founder login access."});
  }catch{return json({error:"The family register could not be saved. Confirm migrations 0021 and 0022 are applied; no founder credentials were changed."},503);}
 }
 if(body.action==="submit_document"){
  const type=String(body.documentType||"");
  return json({error:type==="death_certificate"?"Secure death-certificate upload is not enabled until a private document-storage binding is configured. No file has been uploaded or stored.":"Secure document upload is not enabled yet."},503);
 }
 return json({error:"Unknown family succession action."},400);
}
