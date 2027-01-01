const BASE = "https://sunday-okekwu-research.pages.dev";
const STATIC_PATHS = [
  "/", "/research", "/research-standards", "/publications",
  "/national-wealth-architecture", "/marketplace", "/platform",
  "/about", "/contact", "/schoolpay-promotion", "/affiliate-promotion",
  "/business-intelligence", "/affiliate", "/gke-local", "/international-business"
];
const EXCLUDED = /(call[- ]for[- ]papers|call[- ]for[- ]proposals|aerc-industrial-policy-growth-africa-call|open research calls|conference|summit|event notice|registration deadline|training for|grant competition|public notice|public warning|regulatory notice|scheduled for|date passed|dates elapsed|webinar|seminar|invitation|vacancy|job opening|sanctions circular|podcast episode)/i;
const xmlEscape = value => String(value ?? "").replace(/[<>&"']/g, ch => ({
  "<":"&lt;", ">":"&gt;", "&":"&amp;", '"':"&quot;", "'":"&apos;"
}[ch]));
const isResearchPost = post => post && post.status === "publish" && post.slug &&
  !EXCLUDED.test([post.slug, post.title, post.excerpt].join(" "));
async function getLegacyResearchPosts() {
  const fields = "ID,slug,title,excerpt,date,modified,status";
  const getPage = async page => {
    const url = "https://public-api.wordpress.com/rest/v1.1/sites/256511304/posts/?number=100&page=" + page + "&status=publish&fields=" + encodeURIComponent(fields);
    const response = await fetch(url, { headers: { accept: "application/json" } });
    if (!response.ok) throw new Error("WordPress archive unavailable");
    const data = await response.json();
    return { posts: Array.isArray(data.posts) ? data.posts : [], found: Number(data.found || 0) };
  };
  const first = await getPage(1);
  const pageCount = Math.max(1, Math.min(100, Math.ceil(Math.max(first.found, first.posts.length) / 100)));
  const remaining = pageCount > 1
    ? await Promise.all(Array.from({ length: pageCount - 1 }, (_, index) => getPage(index + 2)))
    : [];
  return [first, ...remaining].flatMap(page => page.posts).filter(isResearchPost);
}
export async function onRequestGet({ env }) {
  const urls = new Map(STATIC_PATHS.map(path => [BASE + path, null]));
  if (env.GKE_DB) {
    try {
      const imported = await env.GKE_DB.prepare("SELECT slug,title,excerpt,original_date,modified_date FROM imported_articles WHERE source_platform IN ('wordpress','wordpress.com') AND publication_status = 'published' AND slug IS NOT NULL AND slug != '' ORDER BY COALESCE(original_date, imported_at) DESC LIMIT 1000").all();
      for (const row of imported.results || []) {
        if (isResearchPost({ status: "publish", slug: row.slug, title: row.title, excerpt: row.excerpt })) {
          urls.set(BASE + "/research-archive/" + encodeURIComponent(row.slug), row.modified_date || row.original_date || null);
        }
      }
      const result = await env.GKE_DB.prepare(
        "SELECT id, slug, published_at FROM site_publications WHERE publication_status = 'published' ORDER BY published_at DESC LIMIT 500"
      ).all();
      for (const row of result.results || []) {
        if (!row.id) continue;
        urls.set(BASE + "/publication.html?id=" + encodeURIComponent(row.id), row.published_at || null);
      }
    } catch {
      // Retain static and WordPress archive entries if the publication catalogue is unavailable.
    }
  }
  try {
    const posts = await getLegacyResearchPosts();
    for (const post of posts) {
      const loc = BASE + "/research-archive/" + encodeURIComponent(post.slug);
      urls.set(loc, post.modified || post.date || null);
    }
  } catch {
    // A temporary WordPress API outage must not prevent the core GKE sitemap from being served.
  }
  const entries = [...urls.entries()].map(([loc, lastmod]) =>
    "  <url><loc>" + xmlEscape(loc) + "</loc>" +
    (lastmod && !Number.isNaN(Date.parse(lastmod)) ? "<lastmod>" + new Date(lastmod).toISOString().slice(0, 10) + "</lastmod>" : "") +
    "</url>"
  ).join("\n");
  return new Response('<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + entries +
    '\n</urlset>', {
      headers: {
        "content-type": "application/xml; charset=utf-8",
        "cache-control": "public, max-age=300, s-maxage=900",
        "x-content-type-options": "nosniff"
      }
    });
}