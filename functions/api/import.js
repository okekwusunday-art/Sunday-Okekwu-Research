const HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff"
};
const reply = (data, status = 200) => new Response(JSON.stringify(data), {status, headers:HEADERS});
const isOwner = ({request,env}) => Boolean(env && env.GKE_OWNER_TOKEN) && request.headers.get("x-owner-token") === env.GKE_OWNER_TOKEN;
const API = "https://public-api.wordpress.com/rest/v1.1/sites/sundayokekwuinsurance.wordpress.com/posts/";

function rendered(value) {
  return typeof value === "string" ? value : (value && typeof value.rendered === "string" ? value.rendered : "");
}
function taxonomy(value) {
  return value && typeof value === "object"
    ? Object.values(value).map(item => item && item.name).filter(Boolean)
    : [];
}
function mapPost(post) {
  const originalId = String(post.ID || "");
  const url = String(post.URL || "");
  const guid = String(post.ID || post.guid || url);
  const status = post.status === "publish" ? "published" : "draft";
  const fingerprint = "wordpress.com:" + (originalId || url || guid);
  return {
    id: "wp-" + (originalId || crypto.randomUUID()),
    source_fingerprint: fingerprint,
    source_name: "sundayokekwuinsurance.wordpress.com",
    source_platform: "wordpress.com",
    original_id: originalId,
    title: String(post.title || "Untitled"),
    content_html: rendered(post.content),
    excerpt: rendered(post.excerpt),
    original_date: String(post.date || ""),
    modified_date: String(post.modified || ""),
    original_author: String(post.author && post.author.name || "Sunday Okekwu"),
    content_type: post.type === "page" ? "page" : "post",
    original_status: String(post.status || "publish"),
    slug: String(post.slug || ""),
    original_url: url,
    guid,
    categories_json: JSON.stringify(taxonomy(post.categories)),
    tags_json: JSON.stringify(taxonomy(post.tags)),
    comments_json: "[]",
    metadata_json: JSON.stringify({
      source: "WordPress.com REST API",
      siteId: post.site_ID || 256511304,
      importedBy: "GKE owner archive import"
    }),
    publication_status: status,
    published_at: status === "published" ? String(post.date || new Date().toISOString()) : null
  };
}

async function fetchPage(page, perPage) {
  const url = API + "?number=" + perPage + "&page=" + page;
  const response = await fetch(url, {headers:{accept:"application/json"}});
  if (!response.ok) throw new Error("WordPress returned HTTP " + response.status + " for archive page " + page + ".");
  const data = await response.json();
  if (!Array.isArray(data.posts)) throw new Error("WordPress returned an invalid archive page " + page + ".");
  return {posts:data.posts, found:Number(data.found || data.posts.length)};
}

export async function onRequestPost(ctx) {
  const {request,env} = ctx;
  if (!isOwner(ctx)) return reply({error:"Owner authentication failed. The private GKE_OWNER_TOKEN was not accepted."},401);
  if (!env.GKE_DB) return reply({error:"Database binding GKE_DB is not connected."},503);
  const origin = request.headers.get("Origin");
  const requestUrl = new URL(request.url);
  if (origin && origin !== requestUrl.origin) return reply({error:"This request origin is not permitted."},403);

  try {
    const first = await fetchPage(1,50);
    const totalPages = Math.max(1,Math.ceil(first.found/50));
    if (totalPages > 20) return reply({error:"The archive is larger than the safe import limit. Import in smaller batches."},413);
    const pages = [first];
    for (let page=2; page<=totalPages; page++) pages.push(await fetchPage(page,50));

    const insertSql = `INSERT OR IGNORE INTO imported_articles
      (id,source_fingerprint,source_name,source_platform,original_id,title,content_html,excerpt,
       original_date,modified_date,original_author,content_type,original_status,slug,original_url,
       guid,categories_json,tags_json,comments_json,metadata_json,publication_status,published_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;
    let imported = 0;
    let skipped = 0;
    let processed = 0;
    for (const page of pages) {
      const rows = page.posts.map(mapPost);
      for (let start=0; start<rows.length; start+=20) {
        const chunk = rows.slice(start,start+20);
        const statements = chunk.map(row => env.GKE_DB.prepare(insertSql).bind(
          row.id,row.source_fingerprint,row.source_name,row.source_platform,row.original_id,row.title,
          row.content_html,row.excerpt,row.original_date,row.modified_date,row.original_author,
          row.content_type,row.original_status,row.slug,row.original_url,row.guid,row.categories_json,
          row.tags_json,row.comments_json,row.metadata_json,row.publication_status,row.published_at
        ));
        const results = await env.GKE_DB.batch(statements);
        for (let i=0;i<results.length;i++) {
          const changes = Number(results[i] && results[i].meta && results[i].meta.changes || 0);
          if (changes > 0) imported += changes;
          else skipped++;
        }
        processed += chunk.length;
      }
    }
    const check = await env.GKE_DB.prepare(
      "SELECT COUNT(*) AS total FROM imported_articles WHERE source_platform = ?"
    ).bind("wordpress.com").first();
    return reply({
      ok:true,
      source:"sundayokekwuinsurance.wordpress.com",
      sourcePosts:first.found,
      pagesFetched:pages.length,
      processed,
      imported,
      alreadyPresentOrSkipped:skipped,
      wordpressRecordsInDatabase:Number(check && check.total || 0),
      note:"Import is idempotent: existing WordPress records are skipped using their stable source fingerprint. Original article HTML and source metadata are retained."
    },200);
  } catch (error) {
    return reply({error:"The WordPress archive import did not complete.",detail:String(error && error.message || error).slice(0,240)},502);
  }
}
