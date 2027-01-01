const HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff"
};
const reply = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: HEADERS });
import { getFounder, isSameOriginRequest } from "./_security.js";
import { notifyIndexNow } from "../_indexnow.js";
const clean = (value, max = 30000) => String(value ?? "").trim().slice(0, max);
const validUrl = value => {
  const input = clean(value, 2000);
  if (!input) return "";
  try {
    const url = new URL(input);
    return ["https:", "http:"].includes(url.protocol) ? url.href : null;
  } catch { return null; }
};
const slugify = value => clean(value, 160).toLowerCase().normalize("NFKD")
  .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 90) || "publication";
const publicRecord = row => ({
  id: row.id, slug: row.slug, type: row.content_type, title: row.title, author: row.author,
  summary: row.summary, body: row.body, coverUrl: row.cover_url, price: row.price,
  currency: row.currency, purchaseUrl: row.purchase_url, format: row.format,
  relatedBook: row.related_book_title ? {
    title: row.related_book_title, author: row.related_book_author, note: row.related_book_note,
    coverUrl: row.related_book_cover_url, price: row.related_book_price,
    currency: row.related_book_currency, purchaseUrl: row.related_book_purchase_url
  } : null,
  status: row.publication_status, createdAt: row.created_at, publishedAt: row.published_at
});

export async function onRequestGet(ctx) {
  const { request, env } = ctx;
  if (!env.GKE_DB) return reply({ error: "Database binding GKE_DB is not connected." }, 503);
  const url = new URL(request.url);
  const founder = await getFounder(ctx);
  const owner = !!founder;
  const id = url.searchParams.get("id");
  try {
    if (id) {
      const row = await env.GKE_DB.prepare("SELECT * FROM site_publications WHERE id = ? OR slug = ? LIMIT 1").bind(id, id).first();
      if (!row || (row.publication_status !== "published" && !owner)) return reply({ error: "Publication not found." }, 404);
      return reply({ publication: publicRecord(row) });
    }
    if (!owner) {
      const rows = await env.GKE_DB.prepare("SELECT * FROM site_publications WHERE publication_status = 'published' ORDER BY published_at DESC LIMIT 100").all();
      return reply({ publications: (rows.results || []).map(publicRecord), scope: "public" });
    }
    const rows = await env.GKE_DB.prepare("SELECT * FROM site_publications ORDER BY updated_at DESC LIMIT 200").all();
    return reply({ publications: (rows.results || []).map(publicRecord), scope: "owner" });
  } catch (error) {
    return reply({ error: "Unable to read publications." }, 500);
  }
}

export async function onRequestPost(ctx) {
  const { request, env } = ctx;
  const founder = await getFounder(ctx);
  if (!founder) return reply({ error: "Verified Founder Google sign-in is required." }, 401);
  if (!isSameOriginRequest(request)) return reply({ error: "This request origin is not permitted." }, 403);
  if (!env.GKE_DB) return reply({ error: "Database binding GKE_DB is not connected." }, 503);
  let body;
  try { body = await request.json(); } catch { return reply({ error: "Request must contain valid JSON." }, 400); }
  const type = body.type === "book" ? "book" : body.type === "article" ? "article" : "";
  const title = clean(body.title, 180);
  const author = clean(body.author, 120);
  if (!type || !title || !author) return reply({ error: "Publication type, title and author are required." }, 400);
  const status = body.status === "published" ? "published" : "draft";
  const purchaseUrl = validUrl(body.purchaseUrl);
  const coverUrl = validUrl(body.coverUrl);
  const relatedCoverUrl = validUrl(body.relatedBookCoverUrl);
  const relatedPurchaseUrl = validUrl(body.relatedBookPurchaseUrl);
  if ([purchaseUrl, coverUrl, relatedCoverUrl, relatedPurchaseUrl].includes(null)) return reply({ error: "Cover and purchase links must be valid HTTP or HTTPS URLs." }, 400);
  const priceText = clean(body.price, 40);
  const currency = clean(body.currency, 8).toUpperCase() || "NGN";
  const numericPrice = Number(priceText);
  const hasGkeCheckoutPrice = currency === "NGN" && Number.isFinite(numericPrice) && numericPrice > 0 && Math.round(numericPrice * 100) > 0;
  if (type === "book" && !purchaseUrl && !hasGkeCheckoutPrice) return reply({ error: "Add a verified external purchase link, or set a positive NGN price to enable GKE Paystack checkout." }, 400);
  if (type === "book" && priceText && (!Number.isFinite(numericPrice) || numericPrice < 0)) return reply({ error: "Enter a valid non-negative book price." }, 400);
  const relatedTitle = clean(body.relatedBookTitle, 180);
  if (type === "article" && relatedTitle && (!clean(body.relatedBookNote, 1000) || !relatedPurchaseUrl)) {
    return reply({ error: "A related book requires its relevance note and a valid purchase link." }, 400);
  }
  const id = crypto.randomUUID();
  const slug = slugify(title) + "-" + id.slice(0, 8);
  const values = [
    id, slug, type, title, author, clean(body.summary, 3000), clean(body.body, 1000000),
    coverUrl || "", priceText, currency,
    purchaseUrl || "", clean(body.format, 80), relatedTitle, clean(body.relatedBookAuthor, 120),
    clean(body.relatedBookNote, 1000), relatedCoverUrl || "", clean(body.relatedBookPrice, 40),
    clean(body.relatedBookCurrency, 8) || "NGN", relatedPurchaseUrl || "", status,
    status === "published" ? new Date().toISOString() : null
  ];
  try {
    const owner = await env.GKE_DB.prepare("SELECT account_id FROM account_roles WHERE role='owner' ORDER BY granted_at LIMIT 1").first();
    await env.GKE_DB.prepare(`INSERT INTO site_publications
      (id,slug,content_type,title,author,summary,body,cover_url,price,currency,purchase_url,format,
       related_book_title,related_book_author,related_book_note,related_book_cover_url,related_book_price,
       related_book_currency,related_book_purchase_url,publication_status,published_at,owner_account_id)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(...values, owner?.account_id || null).run();
    if (status === "published") {
      try { await notifyIndexNow(["https://sunday-okekwu-research.pages.dev/publication.html?id=" + encodeURIComponent(id)]); } catch {}
    }
    return reply({ ok: true, id, slug, status, url: "/publication.html?id=" + encodeURIComponent(id) }, 201);
  } catch (error) {
    return reply({ error: "Unable to save publication.", detail: String(error.message || error) }, 500);
  }
}
