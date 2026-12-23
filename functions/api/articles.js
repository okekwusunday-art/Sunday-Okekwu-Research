const headers={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
const owner=({request,env})=>Boolean(env.GKE_OWNER_TOKEN)&&request.headers.get("x-owner-token")===env.GKE_OWNER_TOKEN;
function unpack(r){let categories=[],tags=[],metadata={};try{categories=JSON.parse(r.categories_json||"[]")}catch{}try{tags=JSON.parse(r.tags_json||"[]")}catch{}try{metadata=JSON.parse(r.metadata_json||"{}")}catch{}return{id:r.id,title:r.title,content:r.content_html,excerpt:r.excerpt,originalDate:r.original_date,modifiedDate:r.modified_date,author:r.original_author,type:r.content_type,status:r.publication_status,source:r.source_name,sourcePlatform:r.source_platform,slug:r.slug,url:r.original_url,guid:r.guid,categories,tags,metadata,importedAt:r.imported_at,publishedAt:r.published_at};}
function fromWordPress(post){
 const rendered=value=>typeof value==="string"?value:(value&&typeof value.rendered==="string"?value.rendered:"");
 const taxonomy=value=>value&&typeof value==="object"?Object.values(value).map(item=>item?.name).filter(Boolean):[];
 return{id:"wp-"+String(post.ID),title:post.title||"Untitled",content:rendered(post.content),excerpt:rendered(post.excerpt),originalDate:post.date||"",modifiedDate:post.modified||"",author:post.author?.name||"Sunday Okekwu",type:"post",status:"published",source:"wordpress",sourcePlatform:"wordpress.com",slug:post.slug||"",url:post.URL||"",guid:String(post.ID||""),categories:taxonomy(post.categories),tags:taxonomy(post.tags),metadata:{source:"public WordPress.com REST API"},publishedAt:post.date||""};
}
async function publicWordPressArchive(){
 const url="https://public-api.wordpress.com/rest/v1.1/sites/sundayokekwuinsurance.wordpress.com/posts/?number=20&page=1";
 const response=await fetch(url,{headers:{accept:"application/json"}});
 if(!response.ok)throw new Error("WordPress archive request failed: "+response.status);
 const data=await response.json();
 if(!Array.isArray(data.posts))throw new Error("WordPress archive returned an unexpected response.");
 return {articles:data.posts.map(fromWordPress),total:Number(data.found||data.posts.length)};
}
/* async function publicWordPressArchiveLegacy(){
 const pages=[1,2];const collected=[];
 for(const page of pages){
  const url="https://public-api.wordpress.com/rest/v1.1/sites/sundayokekwuinsurance.wordpress.com/posts/?number=100&page="+page;
  const response=await fetch(url,{headers:{accept:"application/json"}});
  if(!response.ok)throw new Error("WordPress archive request failed: "+response.status);
  const data=await response.json();
  if(!Array.isArray(data.posts))throw new Error("WordPress archive returned an unexpected response.");
  collected.push(...data.posts);
  if(collected.length>=Number(data.found||0))break;
 }
 return collected.map(fromWordPress);
} */
export async function onRequestGet(ctx){
 const {env}=ctx;if(!env.GKE_DB)return reply({error:"Database is not configured."},503);
 const isOwner=owner(ctx);const status=isOwner?(new URL(ctx.request.url).searchParams.get("status")||"all"):"published";
 let query="SELECT * FROM imported_articles";let binds=[];
 if(status!=="all"){query+=" WHERE publication_status = ?";binds.push(status==="published"?"published":"draft");}
 query+=" ORDER BY COALESCE(original_date, imported_at) DESC LIMIT 500";
 try{
  const result=await env.GKE_DB.prepare(query).bind(...binds).all();
  let articles=(result.results||[]).map(unpack);
  let scope=isOwner?"owner":"public";
  if(!isOwner&&articles.length===0){
   try{const legacy=await publicWordPressArchive();articles=legacy.articles;scope="wordpress-public-fallback";return reply({articles,count:articles.length,scope,archiveTotal:legacy.total});}
   catch(error){return reply({articles:[],count:0,scope:"public",fallbackError:"The legacy WordPress archive could not be reached."});}
  }
  return reply({articles,count:articles.length,scope});
 }catch(e){return reply({error:"Unable to read the article archive."},500);}
}
