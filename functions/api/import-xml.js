const HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff"
};
const reply = (data, status = 200) => new Response(JSON.stringify(data), {status, headers:HEADERS});
const isOwner = ({request,env}) => Boolean(env && env.GKE_OWNER_TOKEN) && request.headers.get("x-owner-token") === env.GKE_OWNER_TOKEN;

export async function onRequestPost(ctx) {
  const {request,env} = ctx;
  if (!isOwner(ctx)) return reply({error:"Owner authentication failed. The private GKE_OWNER_TOKEN was not accepted."},401);
  if (!env.GKE_DB) return reply({error:"Database binding GKE_DB is not connected."},503);
  const origin = request.headers.get("Origin");
  const requestUrl = new URL(request.url);
  if (origin && origin !== requestUrl.origin) return reply({error:"This request origin is not permitted."},403);

  try {
    const raw = await request.text();
    if (raw.length > 1800000) return reply({error:"This import batch is too large. Reduce the batch size and try again."},413);
    const body = JSON.parse(raw);
    if (!Array.isArray(body.posts) || body.posts.length < 1 || body.posts.length > 10) {
      return reply({error:"Send between 1 and 10 article records per batch."},400);
    }
    const sourceFile = String(body.sourceFile || "WordPress WXR archive").slice(0,180);
    const insertSql = `INSERT OR IGNORE INTO imported_articles
      (id,source_fingerprint,source_name,source_platform,original_id,title,content_html,excerpt,
       original_date,modified_date,original_author,content_type,original_status,slug,original_url,
       guid,categories_json,tags_json,comments_json,metadata_json,publication_status,published_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;
    const rows = body.posts.map(post => {
      const originalId = String(post.originalId || "").trim();
      if (!originalId || !/^[0-9]+$/.test(originalId)) throw new Error("An article is missing a valid WordPress post ID.");
      if (String(post.type || "post") !== "post" || String(post.status || "") !== "publish") {
        throw new Error("Only published WordPress articles can be imported through this archive route.");
      }
      const title = String(post.title || "Untitled").slice(0,1000);
      const content = String(post.contentHtml || "");
      if (content.length > 1000000) throw new Error("An article exceeds the safe 1 MB content limit: " + title);
      const originalDate = String(post.date || "");
      const fingerprint = "wordpress.com:" + originalId;
      const safeList = value => Array.isArray(value) ? value.map(x=>String(x).slice(0,200)).slice(0,100) : [];
      return {
        id:"wp-" + originalId,
        fingerprint,
        originalId,
        title,
        content,
        excerpt:String(post.excerpt || "").slice(0,10000),
        originalDate,
        modifiedDate:String(post.modified || ""),
        author:String(post.author || "Sunday Okekwu").slice(0,200),
        slug:String(post.slug || "").slice(0,300),
        url:String(post.url || "").slice(0,2000),
        guid:String(post.guid || post.url || originalId).slice(0,2000),
        categories:JSON.stringify(safeList(post.categories)),
        tags:JSON.stringify(safeList(post.tags)),
        metadata:JSON.stringify({source:"WordPress WXR XML archive",sourceFile,site:"sundayokekwuinsurance.wordpress.com",importedBy:"GKE owner XML archive import"}),
        publishedAt:originalDate || new Date().toISOString()
      };
    });
    const statements = rows.map(row => env.GKE_DB.prepare(insertSql).bind(
      row.id,row.fingerprint,"sundayokekwuinsurance.wordpress.com","wordpress.com",row.originalId,
      row.title,row.content,row.excerpt,row.originalDate,row.modifiedDate,row.author,"post","publish",
      row.slug,row.url,row.guid,row.categories,row.tags,"[]",row.metadata,"published",row.publishedAt
    ));
    const results = await env.GKE_DB.batch(statements);
    let imported = 0;
    let skipped = 0;
    for (const result of results) {
      const changes = Number(result && result.meta && result.meta.changes || 0);
      if (changes > 0) imported += changes;
      else skipped++;
    }
    const total = await env.GKE_DB.prepare(
      "SELECT COUNT(*) AS total FROM imported_articles WHERE source_platform = ?"
    ).bind("wordpress.com").first();
    return reply({ok:true,processed:rows.length,imported,skipped,wordpressRecordsInDatabase:Number(total && total.total || 0),sourceFile});
  } catch (error) {
    return reply({error:"The WordPress XML batch was not imported.",detail:String(error && error.message || error).slice(0,240)},400);
  }
}
