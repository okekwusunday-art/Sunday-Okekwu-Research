const headers={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
export async function onRequestPost({request,env}){
 if(!env.GKE_OWNER_TOKEN||request.headers.get("x-owner-token")!==env.GKE_OWNER_TOKEN)return reply({error:"Owner authentication failed."},401);
 if(!env.GKE_DB)return reply({error:"Database is not configured."},503);
 let body;try{body=await request.json()}catch{return reply({error:"Invalid JSON."},400)}
 const ids=Array.isArray(body.ids)?[...new Set(body.ids.map(String))]:[];
 const status=body.status==="published"?"published":"draft";
 if(!ids.length||ids.length>100)return reply({error:"Select between 1 and 100 records."},400);
 let changed=0;
 for(const id of ids){const r=await env.GKE_DB.prepare("UPDATE imported_articles SET publication_status=?, published_at=CASE WHEN ?='published' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NULL END WHERE id=?").bind(status,status,id).run();changed+=r.meta?.changes||0;}
 return reply({ok:true,changed,status});
}
