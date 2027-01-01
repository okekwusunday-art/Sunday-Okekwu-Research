const headers={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
import {getFounder,isSameOriginRequest} from "../_security.js";
const clean=(v,max)=>String(v??"").trim().slice(0,max);
export async function onRequestPut(ctx){
 const {request,env}=ctx;
 const founder=await getFounder(ctx);
 if(!founder)return reply({error:"Verified Founder Google sign-in is required."},401);
 if(!isSameOriginRequest(request))return reply({error:"Request origin rejected."},403);
 if(!env.GKE_DB)return reply({error:"Database is not configured."},503);
 let body;try{body=await request.json()}catch{return reply({error:"Invalid JSON."},400)}
 const id=clean(body.id,180);if(!id)return reply({error:"Article ID is required."},400);
 const fields=[],values=[];
 if(Object.hasOwn(body,"title")){const v=clean(body.title,500);if(!v)return reply({error:"Article title cannot be empty."},400);fields.push("title=?");values.push(v);}
 if(Object.hasOwn(body,"content")){if(typeof body.content!=="string"||body.content.length>2000000)return reply({error:"Article content is invalid or exceeds the 2 MB limit."},400);fields.push("content_html=?");values.push(body.content);}
 if(Object.hasOwn(body,"excerpt")){fields.push("excerpt=?");values.push(clean(body.excerpt,10000));}
 if(Object.hasOwn(body,"status")){if(!["published","draft"].includes(body.status))return reply({error:"Status must be published or draft."},400);fields.push("publication_status=?");values.push(body.status);fields.push("published_at=?");values.push(body.status==="published"?new Date().toISOString():null);}
 if(!fields.length)return reply({error:"No editable fields were supplied."},400);
 fields.push("modified_date=?");values.push(new Date().toISOString());values.push(id);
 try{
  const original=await env.GKE_DB.prepare("SELECT * FROM imported_articles WHERE id=? LIMIT 1").bind(id).first();
  if(!original)return reply({error:"Article record not found."},404);
  if(Object.hasOwn(body,"content")){const originalContent=String(original.content_html||"");if(body.content.length<originalContent.length||!body.content.includes(originalContent))return reply({error:"GKE preservation policy: the complete original article text must remain intact. This editor accepts additive material only; it cannot replace, rewrite or shorten the existing manuscript. No changes were made."},409);}
  const capturedAt=new Date().toISOString(),versionId=crypto.randomUUID();
  const snapshot={...original};
  const metadata=JSON.stringify({source_table:"imported_articles",snapshot_captured_at:capturedAt,snapshot_note:"Automatic complete pre-edit snapshot. The original imported article is preserved before this edit.",snapshot});
  if(metadata.length>1900000)return reply({error:"The article is too large for a safe automatic version snapshot. No changes were made."},413);
  const snapshotInsert=env.GKE_DB.prepare("INSERT INTO research_infrastructure_records(id,record_type,title,description,related_publication_id,status,metadata_json,created_by_account_id,created_at,updated_at) VALUES(?,'version',?,?,?,'recorded',?,?,?,?)")
   .bind(versionId,"Pre-edit snapshot: "+clean(original.title,180),"Automatic complete snapshot of imported archive article before Founder revision.",id,metadata,founder.id,capturedAt,capturedAt);
  const audit=env.GKE_DB.prepare("INSERT INTO audit_events(id,actor_account_id,event_type,entity_type,entity_id,event_metadata) VALUES(?,?,?,'imported_article',?,?)")
   .bind(crypto.randomUUID(),founder.id,"imported_article_pre_edit_snapshot_created",id,JSON.stringify({version_id:versionId,title:original.title,captured_at:capturedAt}));
  const update=env.GKE_DB.prepare("UPDATE imported_articles SET "+fields.join(", ")+" WHERE id=?").bind(...values);
  const results=await env.GKE_DB.batch([snapshotInsert,audit,update]);
  const changed=results[2]?.meta?.changes||0;
  if(!changed)return reply({error:"No article update was applied. The pre-edit version record remains preserved."},409);
  return reply({ok:true,id,updated:changed,versionId,snapshotCaptured:true,message:"A complete pre-edit snapshot was preserved before the article update."});
 }catch{return reply({error:"The edit was stopped because the original article could not be safely preserved. No article update was applied."},503);}
}
