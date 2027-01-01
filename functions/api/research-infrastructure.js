import { getFounder, isSameOriginRequest } from "./_security.js";
const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:H});
const TYPES=new Set(["source","dataset","identifier","review","method","version","discovery"]);
const STATUSES=new Set(["recorded","verified","pending","completed","superseded"]);
const clean=(v,n)=>String(v??"").trim().slice(0,n);
const validUrl=v=>{const s=clean(v,2000);if(!s)return "";try{const u=new URL(s);return u.protocol==="https:"?u.href:null;}catch{return null;}};
async function audit(env,founder,event,id,meta){await env.GKE_DB.prepare("INSERT INTO audit_events(id,actor_account_id,event_type,entity_type,entity_id,event_metadata) VALUES(?,?,?,'research_infrastructure',?,?)").bind(crypto.randomUUID(),founder.id,event,id,JSON.stringify(meta||{})).run();}
export async function onRequestGet(ctx){
 const founder=await getFounder(ctx);if(!founder)return reply({error:"Verified Founder access is required."},401);
 const {env}=ctx;if(!env.GKE_DB)return reply({error:"Research database unavailable."},503);
 try{
  const requestedId=clean(new URL(ctx.request.url).searchParams.get("id"),100);
  if(requestedId){
   const record=await env.GKE_DB.prepare("SELECT id,record_type,title,description,reference_url,citation,related_publication_id,status,metadata_json,created_at,updated_at FROM research_infrastructure_records WHERE id=? LIMIT 1").bind(requestedId).first();
   if(!record)return reply({error:"Research record not found."},404);
   let metadata={};try{metadata=JSON.parse(record.metadata_json||"{}")}catch{}
   return reply({record:{...record,metadata},snapshot:metadata.snapshot||null});
  }
  const rows=await env.GKE_DB.prepare("SELECT id,record_type,title,description,reference_url,citation,related_publication_id,status,CASE WHEN record_type='version' THEN json_extract(metadata_json,'$.snapshot_captured_at') ELSE NULL END AS snapshot_captured_at,created_at,updated_at FROM research_infrastructure_records ORDER BY created_at DESC LIMIT 250").all();
  const counts=await env.GKE_DB.prepare("SELECT record_type,COUNT(*) AS total FROM research_infrastructure_records GROUP BY record_type").all();
  const pubs=await env.GKE_DB.prepare("SELECT COUNT(*) AS total FROM site_publications WHERE publication_status='published'").first();
  return reply({records:rows.results||[],counts:Object.fromEntries((counts.results||[]).map(x=>[x.record_type,Number(x.total)])),published_publications:Number(pubs?.total||0),limit:250});
 }catch{return reply({error:"Research infrastructure records could not be loaded."},503);}
}
export async function onRequestPost(ctx){
 const {request,env}=ctx;const founder=await getFounder(ctx);
 if(!founder)return reply({error:"Verified Founder access is required."},401);
 if(!isSameOriginRequest(request))return reply({error:"Request origin rejected."},403);
 if(!env.GKE_DB)return reply({error:"Research database unavailable."},503);
 let body;try{body=await request.json();}catch{return reply({error:"Valid JSON is required."},400);}
 const type=clean(body.type,30),title=clean(body.title,220),description=clean(body.description,6000),url=validUrl(body.url),citation=clean(body.citation,2500),status=STATUSES.has(body.status)?body.status:"recorded";
 if(!TYPES.has(type)||!title)return reply({error:"Choose a valid research service and provide a title."},400);
 if(url===null)return reply({error:"Reference URLs must use HTTPS."},400);
 let related=clean(body.related_publication_id,100)||null,metadata={};
 try{metadata=body.metadata&&typeof body.metadata==="object"&&!Array.isArray(body.metadata)?body.metadata:{};}catch{}
 if(JSON.stringify(metadata).length>20000)return reply({error:"Metadata exceeds the 20 KB limit."},413);
 if(type==="version"){
  if(!related)return reply({error:"Select the GKE publication whose complete current text must be preserved."},400);
  let publication=await env.GKE_DB.prepare("SELECT id,slug,content_type,title,author,summary,body,publication_status,created_at,updated_at,published_at FROM site_publications WHERE id=? LIMIT 1").bind(related).first();
  let sourceTable="site_publications";
  if(!publication){
   const imported=await env.GKE_DB.prepare("SELECT id,slug,title,original_author,excerpt,content_html,publication_status,original_date,modified_date,source_name,source_platform,original_url,guid,categories_json,tags_json,metadata_json,imported_at,published_at FROM imported_articles WHERE id=? LIMIT 1").bind(related).first();
   if(imported){sourceTable="imported_articles";publication={...imported,author:imported.original_author,summary:imported.excerpt,body:imported.content_html,content_type:"article",created_at:imported.imported_at,updated_at:imported.modified_date};}
  }
  if(!publication)return reply({error:"The selected GKE or imported publication does not exist."},404);
  metadata={...metadata,snapshot:{...publication},source_table:sourceTable,snapshot_captured_at:new Date().toISOString(),snapshot_note:"Complete publication snapshot captured before subsequent editing. This record does not modify the source publication."};
 }
 if(related&&type!=="version"){
  const exists=await env.GKE_DB.prepare("SELECT id FROM site_publications WHERE id=? LIMIT 1").bind(related).first();
  if(!exists)return reply({error:"Related publication was not found."},404);
 }
 const id=crypto.randomUUID(),now=new Date().toISOString();
 try{
  await env.GKE_DB.prepare("INSERT INTO research_infrastructure_records(id,record_type,title,description,reference_url,citation,related_publication_id,status,metadata_json,created_by_account_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)")
   .bind(id,type,title,description,url||"",citation,related,status,JSON.stringify(metadata),founder.id,now,now).run();
  await audit(env,founder,"research_infrastructure_record_created",id,{record_type:type,title,related_publication_id:related,status});
  return reply({ok:true,id,type,title,status,created_at:now},201);
 }catch{return reply({error:"Record could not be saved."},500);}
}
