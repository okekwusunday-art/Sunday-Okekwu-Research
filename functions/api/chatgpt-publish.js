const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:H});
const clean=(v,max)=>String(v??"").trim().slice(0,max);
const slugify=v=>clean(v,180).normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,90)||"research-article";
async function digest(v){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v));return Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,"0")).join("");}
async function authenticate(request,env,permission){
 if(!env.GKE_DB)return {error:reply({error:"Publishing database unavailable."},503)};
 const auth=request.headers.get("Authorization")||"",match=auth.match(/^Bearer\s+([A-Za-z0-9_-]{32,180})$/);
 if(!match)return {error:reply({error:"Valid bearer credential required."},401)};
 const hash=await digest(match[1]);
 const operator=await env.GKE_DB.prepare("SELECT id,permissions_json FROM ai_operator_tokens WHERE token_hash=? AND active=1 AND revoked_at IS NULL AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now') LIMIT 1").bind(hash).first();
 if(operator){let permissions=[];try{permissions=JSON.parse(operator.permissions_json||"[]");}catch{}if(!permissions.includes(permission))return {error:reply({error:"This AI Operator credential does not have the required permission.",required_permission:permission},403)};return {credential:{id:operator.id,kind:"ai_operator"},permissions};}
 const legacy=await env.GKE_DB.prepare("SELECT id FROM integration_tokens WHERE token_hash=? AND scope='publications:write' AND active=1 AND revoked_at IS NULL LIMIT 1").bind(hash).first();
 if(legacy&&["research:read","research:write"].includes(permission))return {credential:{id:legacy.id,kind:"legacy"}};
 return {error:reply({error:"Publishing credential is invalid, expired, revoked or lacks permission."},401)};
}
async function touch(env,credential){const table=credential.kind==="ai_operator"?"ai_operator_tokens":"integration_tokens";await env.GKE_DB.prepare("UPDATE "+table+" SET last_used_at=? WHERE id=?").bind(new Date().toISOString(),credential.id).run();}
async function audit(env,credential,event,id,metadata){await env.GKE_DB.prepare("INSERT INTO audit_events(id,actor_account_id,event_type,entity_type,entity_id,event_metadata) VALUES(?,NULL,?,'publication',?,?)").bind(crypto.randomUUID(),event,id,JSON.stringify({...metadata,credential_id:credential.id,actor_type:"gke_ai_operator"})).run();}
export async function onRequestGet(ctx){
 const {request,env}=ctx,auth=await authenticate(request,env,"research:read");if(auth.error)return auth.error;
 const url=new URL(request.url),id=clean(url.searchParams.get("id"),100);
 try{
  const row=id?await env.GKE_DB.prepare("SELECT id,slug,content_type,title,author,summary,body,publication_status,created_at,updated_at,published_at FROM site_publications WHERE id=? OR slug=? LIMIT 1").bind(id,id).first():null;
  if(id&&!row)return reply({error:"Publication not found."},404);
  const result=id?{publication:row}:await env.GKE_DB.prepare("SELECT id,slug,content_type,title,author,summary,publication_status,created_at,updated_at,published_at FROM site_publications ORDER BY updated_at DESC LIMIT 200").all();
  await touch(env,auth.credential);return reply(id?result:{publications:result.results||[],count:(result.results||[]).length});
 }catch{return reply({error:"Unable to retrieve publications."},500);}
}
export async function onRequestPost(ctx){
 const {request,env}=ctx,auth=await authenticate(request,env,"research:write");if(auth.error)return auth.error;
 let body;try{body=await request.json();}catch{return reply({error:"Request must contain valid JSON."},400);}
 const title=clean(body.title,180),author=clean(body.author,120),summary=clean(body.summary,3000),content=String(body.body??"").trim();
 if(!title||!author||!content)return reply({error:"Title, author and article body are required."},400);
 if(content.length>1000000)return reply({error:"Article body exceeds the 1 MB limit."},413);
 const status=body.status==="published"?"published":"draft";
 if(status==="published"&&!auth.permissions?.includes("publication:publish"))return reply({error:"Publication must remain a draft. Explicit publication permission is required.",required_permission:"publication:publish"},403);
 const id=crypto.randomUUID(),slug=slugify(title)+"-"+id.slice(0,8),now=new Date().toISOString();
 try{
  await env.GKE_DB.batch([
   env.GKE_DB.prepare("INSERT INTO site_publications (id,slug,content_type,title,author,summary,body,publication_status,published_at) VALUES (?,?, 'article',?,?,?,?,?,?)").bind(id,slug,title,author,summary,content,status,status==="published"?now:null),
   env.GKE_DB.prepare("UPDATE "+(auth.credential.kind==="ai_operator"?"ai_operator_tokens":"integration_tokens")+" SET last_used_at=? WHERE id=?").bind(now,auth.credential.id),
   env.GKE_DB.prepare("INSERT INTO audit_events(id,actor_account_id,event_type,entity_type,entity_id,event_metadata) VALUES(?,NULL,'gke_ai_publication_created','publication',?,?)").bind(crypto.randomUUID(),id,JSON.stringify({status,title,credential_id:auth.credential.id,actor_type:"gke_ai_operator"}))
  ]);
  return reply({ok:true,id,slug,status,url:"https://sunday-okekwu-research.pages.dev/publication.html?id="+encodeURIComponent(id)},201);
 }catch{return reply({error:"Publication could not be saved."},500);}
}
export async function onRequestPatch(ctx){
 const {request,env}=ctx,auth=await authenticate(request,env,"research:write");if(auth.error)return auth.error;
 let body;try{body=await request.json();}catch{return reply({error:"Request must contain valid JSON."},400);}
 const id=clean(body.id,100);if(!id)return reply({error:"Publication id is required."},400);
 const allowed=["title","author","summary","body","appendix","status"],supplied=allowed.filter(k=>Object.prototype.hasOwnProperty.call(body,k));
 if(!supplied.length)return reply({error:"Supply at least one editable field: title, author, summary, appendix or status."},400);
 const current=await env.GKE_DB.prepare("SELECT id,title,author,summary,body,publication_status,published_at FROM site_publications WHERE id=? LIMIT 1").bind(id).first();
 if(!current)return reply({error:"Publication not found."},404);
 const appendix=Object.prototype.hasOwnProperty.call(body,"appendix")?String(body.appendix??"").trim():"";
 if(Object.prototype.hasOwnProperty.call(body,"body")&&String(body.body??"").trim()!==current.body)return reply({error:"GKE preservation policy: full manuscript replacement is disabled for the AI Operator. Keep the original manuscript unchanged and submit new material in the appendix field."},409);
 const next={title:Object.prototype.hasOwnProperty.call(body,"title")?clean(body.title,180):current.title,author:Object.prototype.hasOwnProperty.call(body,"author")?clean(body.author,120):current.author,summary:Object.prototype.hasOwnProperty.call(body,"summary")?clean(body.summary,3000):current.summary,body:appendix?current.body+"\n\n"+appendix:current.body,status:Object.prototype.hasOwnProperty.call(body,"status")?body.status:current.publication_status};
 if(!next.title||!next.author)return reply({error:"Title and author cannot be empty."},400);
 if(!["draft","published","unpublished"].includes(next.status))return reply({error:"Status must be draft, published or unpublished."},400);
 if((current.publication_status==="published"||next.status!==current.publication_status)&&!auth.permissions?.includes("publication:publish"))return reply({error:"Changing a live publication or its visibility requires explicit publication permission.",required_permission:"publication:publish"},403);
 if(next.body.length>1000000)return reply({error:"Article body exceeds the 1 MB limit."},413);
 const now=new Date().toISOString(),publishedAt=next.status==="published"?(current.publication_status==="published"&&current.published_at?current.published_at:now):null;
 try{
  const snapshotId=crypto.randomUUID(),capturedAt=now;
  const snapshot=JSON.stringify({source_table:"site_publications",snapshot_captured_at:capturedAt,snapshot_note:"Automatic complete pre-edit snapshot captured before AI Operator revision.",snapshot:current});
  if(snapshot.length>1900000)return reply({error:"The publication is too large for a safe automatic version snapshot. No changes were made."},413);
  const preserve=env.GKE_DB.prepare("INSERT INTO research_infrastructure_records(id,record_type,title,description,related_publication_id,status,metadata_json,created_at,updated_at) VALUES(?,'version',?,?,?,'recorded',?,?,?)")
   .bind(snapshotId,"Pre-edit snapshot: "+current.title,"Automatic complete snapshot before AI Operator revision.",id,snapshot,capturedAt,capturedAt);
  const preserveAudit=env.GKE_DB.prepare("INSERT INTO audit_events(id,actor_account_id,event_type,entity_type,entity_id,event_metadata) VALUES(?,NULL,'gke_ai_pre_edit_snapshot_created','publication',?,?)")
   .bind(crypto.randomUUID(),id,JSON.stringify({snapshot_id:snapshotId,credential_id:auth.credential.id,captured_at:capturedAt,actor_type:"gke_ai_operator"}));
  const update=env.GKE_DB.prepare("UPDATE site_publications SET title=?,slug=?,author=?,summary=?,body=?,publication_status=?,published_at=?,updated_at=? WHERE id=?").bind(next.title,slugify(next.title)+"-"+id.slice(0,8),next.author,next.summary,next.body,next.status,publishedAt,now,id);
  await env.GKE_DB.batch([preserve,preserveAudit,update]);
  await audit(env,auth.credential,"gke_ai_publication_updated",id,{fields:supplied,status:next.status,snapshot_id:snapshotId});await touch(env,auth.credential);
  return reply({ok:true,id,status:next.status,snapshotId,snapshotCaptured:true,url:"https://sunday-okekwu-research.pages.dev/publication.html?id="+encodeURIComponent(id)});
 }catch{return reply({error:"The edit was stopped because the original publication could not be safely preserved. No publication update was applied."},503);}
}
