const BASE = "https://sunday-okekwu-research.pages.dev";
const STATIC_PATHS = [
  "/", "/research", "/research-standards", "/publications",
  "/national-wealth-architecture", "/marketplace", "/platform",
  "/about", "/contact", "/schoolpay-promotion", "/affiliate-promotion"
];
const xmlEscape = value => String(value ?? "").replace(/[<>&"']/g, ch => ({
  "<":"&lt;", ">":"&gt;", "&":"&amp;", '"':"&quot;", "'":"&apos;"
}[ch]));
export async function onRequestGet({ env }) {
  const urls = new Map(STATIC_PATHS.map(path => [BASE + path, null]));
  if (env.GKE_DB) {
    try {
      const result = await env.GKE_DB.prepare(
        "SELECT id, published_at FROM site_publications WHERE publication_status = 'published' ORDER BY published_at DESC LIMIT 500"
      ).all();
      for (const row of result.results || []) {
        if (!row.id) continue;
        const loc = BASE + "/publication?id=" + encodeURIComponent(row.id);
        urls.set(loc, row.published_at || null);
      }
    } catch {
      // Keep the stable public sitemap available if the publication catalogue is temporarily unavailable.
    }
  }
  const entries = [...urls.entries()].map(([loc, lastmod]) =>
    "  <url><loc>" + xmlEscape(loc) + "</loc>" +
    (lastmod && !Number.isNaN(Date.parse(lastmod)) ? "<lastmod>" + new Date(lastmod).toISOString().slice(0,10) + "</lastmod>" : "") +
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