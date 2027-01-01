import { getFounder, isSameOriginRequest } from "./_security.js";
const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:H});
const allowed=new Set(["site:read","site:write","research:read","research:write","development:read","development:write","deployment:request","audit:read","publication:publish"]);
const id=()=>crypto.randomUUID();
const randomToken=()=>{const b=new Uint8Array(32);crypto.getRandomValues(b);return "gke_ai_"+btoa(String.fromCharCode(...b)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");};
const digest=async value=>{const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));return Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,"0")).join("");};
async function audit(env,founder,event,tokenId,metadata={}){await env.GKE_DB.prepare("INSERT INTO audit_events(id,actor_account_id,event_type,entity_type,entity_id,event_metadata) VALUES(?,?,?,'ai_operator_token',?,?)").bind(id(),founder.id,event,tokenId,JSON.stringify(metadata)).run();}
export async function onRequestGet(ctx){
 const founder=await getFounder(ctx);if(!founder)return reply({error:"Verified Founder access is required."},401);
 try{const rows=await ctx.env.GKE_DB.prepare("SELECT id,label,permissions_json,active,created_at,expires_at,last_used_at,revoked_at FROM ai_operator_tokens ORDER BY created_at DESC LIMIT 20").all();return reply({tokens:(rows.results||[]).map(r=>({...r,permissions:JSON.parse(r.permissions_json||"[]")}))});}
 catch{return reply({error:"AI Operator credentials could not be loaded. Apply database migration 0029 first."},503);}
}
export async function onRequestPost(ctx){
 const {request,env}=ctx,founder=await getFounder(ctx);
 if(!founder)return reply({error:"Verified Founder access is required."},401);
 if(!isSameOriginRequest(request))return reply({error:"Request origin rejected."},403);
 let body;try{body=await request.json();}catch{return reply({error:"Valid JSON is required."},400);}
 try{
  if(body.action==="revoke"){
   const tokenId=String(body.id||"").slice(0,80);if(!tokenId)return reply({error:"Credential ID is required."},400);
   const result=await env.GKE_DB.prepare("UPDATE ai_operator_tokens SET active=0,revoked_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND active=1").bind(tokenId).run();
   if(!result.meta?.changes)return reply({error:"Active credential not found."},404);
   await audit(env,founder,"ai_operator_credential_revoked",tokenId);
   return reply({ok:true,revoked:true});
  }
  if(body.action!=="issue")return reply({error:"Action must be issue or revoke."},400);
  const permissions=[...new Set(Array.isArray(body.permissions)?body.permissions:[])];
  if(!permissions.length||permissions.some(p=>!allowed.has(p)))return reply({error:"Select only recognised GKE AI Operator permissions."},400);
  const count=await env.GKE_DB.prepare("SELECT COUNT(*) AS n FROM ai_operator_tokens WHERE active=1 AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')").first();
  if(Number(count?.n||0)>=5)return reply({error:"The active AI Operator credential limit has been reached. Revoke an unused credential first."},409);
  const token=randomToken(),tokenId=id(),label=String(body.label||"GKE AI Operator").trim().slice(0,80)||"GKE AI Operator";
  const expires=new Date(Date.now()+90*86400000).toISOString();
  await env.GKE_DB.prepare("INSERT INTO ai_operator_tokens(id,token_hash,label,permissions_json,created_by_account_id,expires_at) VALUES(?,?,?,?,?,?)").bind(tokenId,await digest(token),label,JSON.stringify(permissions),founder.id,expires).run();
  await audit(env,founder,"ai_operator_credential_issued",tokenId,{label,permissions,expires_at:expires});
  return reply({ok:true,id:tokenId,label,permissions,expires_at:expires,token,warning:"This credential is displayed once. Copy it into an approved secret manager; it cannot be retrieved again."},201);
 }catch{return reply({error:"AI Operator credential action failed. Confirm database migration 0029 is deployed."},503);}
}
