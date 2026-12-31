const headers={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
import { getFounder } from "./_security.js";
function unpack(r){let categories=[],tags=[],metadata={};try{categories=JSON.parse(r.categories_json||"[]")}catch{}try{tags=JSON.parse(r.tags_json||"[]")}catch{}try{metadata=JSON.parse(r.metadata_json||"{}")}catch{}return{id:r.id,title:r.title,content:r.content_html,excerpt:r.excerpt,originalDate:r.original_date,modifiedDate:r.modified_date,author:r.original_author,type:r.content_type,status:r.publication_status,source:r.source_name,sourcePlatform:r.source_platform,slug:r.slug,url:r.original_url,guid:r.guid,categories,tags,metadata,importedAt:r.imported_at,publishedAt:r.published_at};}
function fromWordPress(post){
 const rendered=value=>typeof value==="string"?value:(value&&typeof value.rendered==="string"?value.rendered:"");
 const taxonomy=value=>value&&typeof value==="object"?Object.values(value).map(item=>item?.name).filter(Boolean):[];
 return{id:"wp-"+String(post.ID),title:post.title||"Untitled",content:rendered(post.content),excerpt:rendered(post.excerpt),originalDate:post.date||"",modifiedDate:post.modified||"",author:post.author?.name||"Sunday Okekwu",type:"post",status:"published",source:"wordpress",sourcePlatform:"wordpress.com",slug:post.slug||"",url:post.URL||"",guid:String(post.ID||""),categories:taxonomy(post.categories),tags:taxonomy(post.tags),metadata:{source:"public WordPress.com REST API"},publishedAt:post.date||""};
}
async function publicWordPressArchive(page=1, perPage=20){
 const safePage=Math.max(1,Math.min(1000,Number.parseInt(page,10)||1));
 const safePerPage=Math.max(1,Math.min(100,Number.parseInt(perPage,10)||20));
 const url="https://public-api.wordpress.com/rest/v1.1/sites/sundayokekwuinsurance.wordpress.com/posts/?number="+safePerPage+"&page="+safePage;
 const response=await fetch(url,{headers:{accept:"application/json"}});
 if(!response.ok)throw new Error("WordPress archive request failed: "+response.status);
 const data=await response.json();
 if(!Array.isArray(data.posts))throw new Error("WordPress archive returned an unexpected response.");
 const total=Number(data.found||data.posts.length);
 return {articles:data.posts.map(fromWordPress),total,page:safePage,perPage:safePerPage,totalPages:Math.max(1,Math.ceil(total/safePerPage))};
}
export async function onRequestGet(ctx){
 const {env}=ctx;if(!env.GKE_DB)return reply({error:"Database is not configured."},503);
 const requestUrl=new URL(ctx.request.url);
 const founder=await getFounder(ctx);const isOwner=!!founder;const status=isOwner?(requestUrl.searchParams.get("status")||"all"):"published";
 const archivePage=Math.max(1,Math.min(1000,Number.parseInt(requestUrl.searchParams.get("page")||"1",10)||1));
 const archivePerPage=Math.max(1,Math.min(100,Number.parseInt(requestUrl.searchParams.get("per_page")||"20",10)||20));
 const perPage=Math.max(1,Math.min(100,Number.parseInt(requestUrl.searchParams.get("per_page")||"50",10)||50));
 const offset=(archivePage-1)*perPage;
 let where="";let binds=[];
 if(status!=="all"){where=" WHERE publication_status = ?";binds.push(status==="published"?"published":"draft");}
 try{
  const countRow=await env.GKE_DB.prepare("SELECT COUNT(*) AS total FROM imported_articles"+where).bind(...binds).first();
  const total=Number(countRow&&countRow.total||0);
  const result=await env.GKE_DB.prepare("SELECT * FROM imported_articles"+where+" ORDER BY COALESCE(original_date, imported_at) DESC LIMIT ? OFFSET ?").bind(...binds,perPage,offset).all();
  let articles=(result.results||[]).map(unpack);
  const scope=isOwner?"owner":"public";
  if(!isOwner){
   const importedCount=await env.GKE_DB.prepare(
    "SELECT COUNT(*) AS total FROM imported_articles WHERE source_platform = ? AND publication_status = ?"
   ).bind("wordpress.com","published").first();
   const savedCount=Number(importedCount&&importedCount.total||0);
   try{
    const legacy=await publicWordPressArchive(archivePage,archivePerPage);
    if(savedCount<legacy.total){
     return reply({
      articles:legacy.articles,count:legacy.articles.length,scope:"wordpress-public-fallback",
      archiveTotal:legacy.total,page:legacy.page,perPage:legacy.perPage,totalPages:legacy.totalPages,
      databaseImport:{status:savedCount===0?"not_started":"in_progress",recordsImported:savedCount,recordsExpected:legacy.total}
     });
    }
   }catch(error){
    if(articles.length===0)return reply({articles:[],count:0,scope:"public",fallbackError:"The legacy WordPress archive could not be reached."});
    return reply({articles,count:articles.length,scope:"database-partial",archiveWarning:"The WordPress source could not be reached; showing the records currently available in D1.",databaseImport:{status:"in_progress",recordsImported:savedCount}});
   }
  }
  return reply({articles,count:articles.length,total,page:archivePage,perPage,totalPages:Math.max(1,Math.ceil(total/perPage)),scope});
 }catch(e){return reply({error:"Unable to read the article archive."},500);}
}
