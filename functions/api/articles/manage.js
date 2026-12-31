const headers={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
import {getFounder,isSameOriginRequest} from "../_security.js";
const clean=(v,max)=>String(v??"").trim().slice(0,max);
export async function onRequestPut(ctx){
 const {request,env}=ctx;
 if(!await getFounder(ctx))return reply({error:"Verified Founder Google sign-in is required."},401);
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
 try{const result=await env.GKE_DB.prepare("UPDATE imported_articles SET "+fields.join(", ")+" WHERE id=?").bind(...values).run();if(!(result.meta?.changes||0))return reply({error:"Article record not found."},404);return reply({ok:true,id,updated:result.meta.changes});}
 catch{return reply({error:"Unable to update this article record."},500);}
}
