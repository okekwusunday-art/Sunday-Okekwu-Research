const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" };
function json(data, status = 200) { return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS }); }
function clean(value) {
  return String(value || "").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'").replace(/\s+/g, " ").trim();
}
export async function onRequestGet({ request, env }) {
  if (!env.GKE_DB) return json({ error: "The research archive search database is not connected yet." }, 503);
  const url = new URL(request.url);
  const query = (url.searchParams.get("q") || "").trim().slice(0, 240);
  if (query.length < 2) return json({ error: "Enter at least two characters to search the research archive." }, 400);
  const stop = new Set(["about","after","also","been","being","could","does","from","have","into","more","most","other","should","some","than","that","their","them","there","these","they","this","those","through","under","using","what","when","where","which","while","with","would","your","explain","please","research","article","articles"]);
  const terms = [...new Set((query.toLowerCase().match(/[a-z0-9]{3,}/g) || []).filter(t => !stop.has(t)))].slice(0, 8);
  if (!terms.length) return json({ error: "Please use a more specific subject or phrase." }, 400);
  const clauses = terms.map(() => "(lower(title) LIKE ? OR lower(coalesce(excerpt,'')) LIKE ? OR lower(coalesce(content_html,'')) LIKE ?)");
  const bindings = [];
  for (const term of terms) bindings.push("%" + term + "%", "%" + term + "%", "%" + term + "%");
  try {
    const result = await env.GKE_DB.prepare(
      "SELECT title, excerpt, content_html, slug, original_date FROM imported_articles WHERE publication_status = 'published' AND (" +
      clauses.join(" OR ") + ") ORDER BY CASE WHEN " + terms.map(() => "lower(title) LIKE ?").join(" OR ") +
      " THEN 0 ELSE 1 END, COALESCE(original_date, published_at) DESC LIMIT 8"
    ).bind(...bindings, ...terms.map(t => "%" + t + "%")).all();
    const items = (result.results || []).map(row => ({
      title: String(row.title || "Untitled publication"),
      date: String(row.original_date || ""),
      excerpt: clean(row.excerpt || row.content_html || "").slice(0, 700),
      url: row.slug ? url.origin + "/research-archive/" + encodeURIComponent(String(row.slug)) : url.origin + "/research.html"
    }));
    return json({ query, count: items.length, items, mode: "archive_search" });
  } catch {
    return json({ error: "The research archive search could not be completed. Please try again later." }, 500);
  }
}
