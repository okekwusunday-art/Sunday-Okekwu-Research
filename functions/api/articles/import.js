const headers={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
import { getFounder, isSameOriginRequest } from "../_security.js";
const text=(v,max=200000)=>String(v??"").slice(0,max);
const arr=v=>JSON.stringify(Array.isArray(v)?v:[]);
export async function onRequestPost(ctx){
 const {request,env}=ctx;
 const founder=await getFounder(ctx);\n if(!founder)return reply({error:"Verified Founder Google sign-in is required."},401);\n if(!isSameOriginRequest(request))return reply({error:"Request origin rejected."},403);
 if(!env.GKE_DB)return reply({error:"Database binding GKE_DB is not connected."},503);
 let body;try{body=await request.json()}catch{return reply({error:"Request must contain valid JSON."},400)}
 const records=body.records;
 if(!Array.isArray(records)||!records.length)return reply({error:"No article records were supplied."},400);
 if(records.length>100)return reply({error:"Import in batches of 100 records or fewer."},413);
 const platform=text(body.sourcePlatform||"unknown",40),source=text(body.sourceName||"archive",500);
 let inserted=0,duplicates=0,failed=0;const errors=[],insertedIds=[],insertedRecords=[];
 for(let i=0;i<records.length;i++){
  const r=records[i]||{};
  const title=text(r.title||"Untitled",2000).trim()||"Untitled";
  const originalId=text(r.guid||r.originalId||r.slug||r.url||String(i),2000);
  const canonical=[platform,originalId,title,text(r.date,100),text(r.url,4000),text(r.content,200000)].join("\u001f");
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(canonical));
  const fingerprint=[...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,"0")).join("");
  const id=crypto.randomUUID();
  try{
   const result=await env.GKE_DB.prepare(`INSERT OR IGNORE INTO imported_articles
   (id,source_fingerprint,source_name,source_platform,original_id,title,content_html,excerpt,original_date,modified_date,original_author,content_type,original_status,slug,original_url,guid,categories_json,tags_json,comments_json,metadata_json)
   VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(id,fingerprint,source,platform,originalId,title,text(r.content,1000000),text(r.excerpt,50000),text(r.date,100),text(r.modified,100),text(r.author,500),text(r.type||"post",100),text(r.status||"unknown",100),text(r.slug,1000),text(r.url,4000),text(r.guid,2000),arr(r.categories),arr(r.tags),JSON.stringify(Array.isArray(r.comments)?r.comments:[]),JSON.stringify(r.metadata&&typeof r.metadata==="object"?r.metadata:{})).run();
   if(result.meta?.changes){inserted++;insertedIds.push(id);insertedRecords.push({index:i,id});}else duplicates++;
  }catch(e){failed++;if(errors.length<5)errors.push({record:i+1,message:String(e.message||e)});}
 }
 return reply({ok:failed===0,received:records.length,inserted,insertedIds,insertedRecords,duplicates,failed,errors,source,platform},failed?207:200);
}
