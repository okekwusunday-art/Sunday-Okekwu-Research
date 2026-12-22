const headers={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
const owner=({request,env})=>Boolean(env.GKE_OWNER_TOKEN)&&request.headers.get("x-owner-token")===env.GKE_OWNER_TOKEN;
function unpack(r){let categories=[],tags=[],metadata={};try{categories=JSON.parse(r.categories_json||"[]")}catch{}try{tags=JSON.parse(r.tags_json||"[]")}catch{}try{metadata=JSON.parse(r.metadata_json||"{}")}catch{}return{id:r.id,title:r.title,content:r.content_html,excerpt:r.excerpt,originalDate:r.original_date,modifiedDate:r.modified_date,author:r.original_author,type:r.content_type,status:r.publication_status,source:r.source_name,sourcePlatform:r.source_platform,slug:r.slug,url:r.original_url,guid:r.guid,categories,tags,metadata,importedAt:r.imported_at,publishedAt:r.published_at};}
export async function onRequestGet(ctx){
 const {env}=ctx;if(!env.GKE_DB)return reply({error:"Database is not configured."},503);
 const isOwner=owner(ctx);const status=isOwner?(new URL(ctx.request.url).searchParams.get("status")||"all"):"published";
 let query="SELECT * FROM imported_articles";let binds=[];
 if(status!=="all"){query+=" WHERE publication_status = ?";binds.push(status==="published"?"published":"draft");}
 query+=" ORDER BY COALESCE(original_date, imported_at) DESC LIMIT 500";
 try{const result=await env.GKE_DB.prepare(query).bind(...binds).all();return reply({articles:(result.results||[]).map(unpack),count:result.results?.length||0,scope:isOwner?"owner":"public"});}catch(e){return reply({error:"Unable to read the article archive.",detail:String(e.message||e)},500);}
}
