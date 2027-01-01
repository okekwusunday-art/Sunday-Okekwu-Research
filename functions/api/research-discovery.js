const H={"content-type":"application/json; charset=utf-8","cache-control":"public, max-age=300","x-content-type-options":"nosniff"};
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:H});
const clean=(v,n)=>String(v??"").trim().slice(0,n);
export async function onRequestGet(ctx){
 const {request,env}=ctx;if(!env.GKE_DB)return reply({error:"Research discovery is temporarily unavailable."},503);
 const u=new URL(request.url),limit=Math.min(100,Math.max(1,Number.parseInt(u.searchParams.get("limit")||"50",10)||50)),offset=Math.max(0,Number.parseInt(u.searchParams.get("offset")||"0",10)||0),q=clean(u.searchParams.get("q"),120).toLowerCase();
 try{
  const where=q?"AND (lower(title) LIKE ? OR lower(summary) LIKE ? OR lower(author) LIKE ?)":"";
  const args=q?["%"+q+"%","%"+q+"%","%"+q+"%"]:[];
  const rows=await env.GKE_DB.prepare("SELECT id,slug,content_type,title,author,summary,publication_status,created_at,updated_at,published_at FROM site_publications WHERE publication_status='published' "+where+" ORDER BY published_at DESC LIMIT ? OFFSET ?").bind(...args,limit,offset).all();
  const total=await env.GKE_DB.prepare("SELECT COUNT(*) AS total FROM site_publications WHERE publication_status='published' "+where).bind(...args).first();
  const items=(rows.results||[]).map(r=>{const url="https://sunday-okekwu-research.pages.dev/publication.html?id="+encodeURIComponent(r.id);return {id:r.id,slug:r.slug,type:r.content_type,title:r.title,author:r.author,description:r.summary,datePublished:r.published_at,dateModified:r.updated_at,url,citation:{author:r.author,title:r.title,publisher:"Sunday Okekwu Independent Research Centre",date:r.published_at,url},schema:{"@type":r.content_type==="book"?"Book":"ScholarlyArticle",name:r.title,author:{"@type":"Person",name:r.author},description:r.summary,datePublished:r.published_at,url,publisher:{"@type":"Organization",name:"Sunday Okekwu Independent Research Centre"}}};});
  return reply({"@context":"https://schema.org","@type":"DataCatalog",name:"GKE Research Discovery Catalogue",description:"Public catalogue of published research and books from Sunday Okekwu Independent Research Centre. Publication status is not a claim of peer review.",publisher:{"@type":"Organization",name:"Sunday Okekwu Independent Research Centre"},totalResults:Number(total?.total||0),limit,offset,nextOffset:offset+items.length<Number(total?.total||0)?offset+items.length:null,items});
 }catch{return reply({error:"The research discovery catalogue could not be generated."},503);}
}