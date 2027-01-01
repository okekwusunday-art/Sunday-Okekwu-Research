const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:H});
const clean=(v,max)=>String(v??"").trim().slice(0,max);
const slugify=v=>clean(v,180).toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,90)||"research-article";
async function digest(v){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v));return Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,"0")).join("");}
export async function onRequestPost(ctx){
 const {request,env}=ctx;
 if(!env.GKE_DB)return reply({error:"Publishing database unavailable."},503);
 const auth=request.headers.get("Authorization")||"";
 const match=auth.match(/^Bearer\s+([A-Za-z0-9_-]{32,160})$/);
 if(!match)return reply({error:"Valid bearer credential required."},401);
 const tokenHash=await digest(match[1]);
 const credential=await env.GKE_DB.prepare("SELECT id FROM integration_tokens WHERE token_hash=? AND scope='publications:write' AND active=1 AND revoked_at IS NULL LIMIT 1").bind(tokenHash).first();
 if(!credential)return reply({error:"Publishing credential is invalid or revoked."},401);
 let body;try{body=await request.json();}catch{return reply({error:"Request must contain valid JSON."},400);}
 const title=clean(body.title,180),author=clean(body.author,120),summary=clean(body.summary,3000),content=String(body.body??"").trim();
 if(!title||!author||!content)return reply({error:"Title, author and article body are required."},400);
 if(content.length>1000000)return reply({error:"Article body exceeds the 1 MB limit."},413);
 const status=body.status==="published"?"published":"draft";
 const id=crypto.randomUUID(),slug=slugify(title)+"-"+id.slice(0,8),now=new Date().toISOString();
 try{
  await env.GKE_DB.batch([
   env.GKE_DB.prepare("INSERT INTO site_publications (id,slug,content_type,title,author,summary,body,publication_status,published_at) VALUES (?,?, 'article',?,?,?,?,?,?)").bind(id,slug,title,author,summary,content,status,status==="published"?now:null),
   env.GKE_DB.prepare("UPDATE integration_tokens SET last_used_at=? WHERE id=?").bind(now,credential.id),
   env.GKE_DB.prepare("INSERT INTO audit_events(id,actor_account_id,event_type,entity_type,entity_id,event_metadata) VALUES(?,NULL,'chatgpt_publication_created','publication',?,?)").bind(crypto.randomUUID(),id,JSON.stringify({status,title,credential_id:credential.id}))
  ]);
  return reply({ok:true,id,slug,status,url:"https://sunday-okekwu-research.pages.dev/publication.html?id="+encodeURIComponent(id)},201);
 }catch(error){return reply({error:"Publication could not be saved."},500);}
}
export async function onRequestGet(){return reply({service:"GKE ChatGPT Publishing API",status:"available",scope:"publications:write",endpoint:"POST /api/chatgpt-publish"});}
