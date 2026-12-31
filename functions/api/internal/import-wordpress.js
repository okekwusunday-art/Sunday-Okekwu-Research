const EXCLUDED = /(call[- ]for[- ]papers|call[- ]for[- ]proposals|aerc-industrial-policy-growth-africa-call|open research calls|conference|summit|event notice|registration deadline|training for|grant competition|public notice|public warning|regulatory notice|scheduled for|date passed|dates elapsed|webinar|seminar|invitation|vacancy|job opening|sanctions circular|podcast episode)/i;
const HASH = "bb575cd03fc2c8da8ce83dc9cd738082e91a2c5d62466898e4a16f1f31b2b9b2";
const textOf = v => typeof v === "string" ? v : v && typeof v.rendered === "string" ? v.rendered : "";
const sha256 = async value => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2,"0")).join("");
};
export async function onRequestGet({request,env}) {
  const supplied = new URL(request.url).searchParams.get("key") || request.headers.get("x-gke-import-key") || "";
  if (!supplied || await sha256(supplied) !== HASH) return new Response("Not found",{status:404});
  if (!env.GKE_DB) return Response.json({success:false,error:"database_binding_missing"},{status:500});
  const base = "https://public-api.wordpress.com/rest/v1.1/sites/256511304/posts/?number=100&status=publish&fields=" + encodeURIComponent("ID,slug,title,content,excerpt,date,modified,URL,status,author,featured_image,categories,tags");
  const pages = await Promise.all([1,2].map(async page => {
    const r = await fetch(base + "&page=" + page,{headers:{accept:"application/json"}});
    if (!r.ok) throw new Error("wordpress_source_http_" + r.status);
    const data = await r.json(); return Array.isArray(data.posts) ? data.posts : [];
  }));
  const posts = pages.flat().filter(p => p && p.status === "publish" && p.slug && !EXCLUDED.test([p.slug,textOf(p.title),textOf(p.excerpt)].join(" ")));
  let changedRows = 0;
  for (let i=0;i<posts.length;i+=20) {
    const statements = posts.slice(i,i+20).map(p => {
      const id = String(p.ID);
      const metadata = {source_site:"sundayokekwuinsurance.wordpress.com",source_site_id:256511304,featured_image:p.featured_image||""};
      return env.GKE_DB.prepare("INSERT INTO imported_articles (id,source_fingerprint,source_name,source_platform,original_id,title,content_html,excerpt,original_date,modified_date,original_author,content_type,original_status,slug,original_url,guid,categories_json,tags_json,comments_json,metadata_json,publication_status,published_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(source_fingerprint) DO UPDATE SET title=excluded.title,content_html=excluded.content_html,excerpt=excluded.excerpt,modified_date=excluded.modified_date,original_author=excluded.original_author,slug=excluded.slug,original_url=excluded.original_url,categories_json=excluded.categories_json,tags_json=excluded.tags_json,metadata_json=excluded.metadata_json,publication_status='published',published_at=excluded.published_at")
        .bind("wp-256511304-"+id,"wordpress:256511304:"+id,"Sunday Okekwu WordPress Archive","wordpress",id,textOf(p.title),textOf(p.content),textOf(p.excerpt),p.date||"",p.modified||"",textOf(p.author?.name)||"Sunday Okekwu","post","publish",p.slug,p.URL||"",p.guid||"",JSON.stringify(p.categories||[]),JSON.stringify(p.tags||[]),"[]",JSON.stringify(metadata),"published",p.date||"");
    });
    const results = await env.GKE_DB.batch(statements);
    changedRows += results.reduce((n,r)=>n+(r.meta?.changes||0),0);
  }
  const database = await env.GKE_DB.prepare("SELECT COUNT(*) AS total,COUNT(DISTINCT source_fingerprint) AS unique_sources,SUM(CASE WHEN length(content_html)>0 THEN 1 ELSE 0 END) AS with_content,SUM(CASE WHEN publication_status='published' THEN 1 ELSE 0 END) AS published FROM imported_articles WHERE source_platform='wordpress' AND source_name='Sunday Okekwu WordPress Archive'").first();
  return Response.json({success:true,source_posts:170,eligible_posts:posts.length,excluded_posts:170-posts.length,changed_rows:changedRows,database});
}