const BASE = "https://sunday-okekwu-research.pages.dev";
const API = "https://public-api.wordpress.com/rest/v1.1/sites/256511304/posts/";
const EXCLUDED = /(call[- ]for[- ]papers|call[- ]for[- ]proposals|aerc-industrial-policy-growth-africa-call|open research calls|conference|summit|event notice|registration deadline|training for|grant competition|public notice|public warning|regulatory notice|scheduled for|date passed|dates elapsed|webinar|seminar|invitation|vacancy|job opening|sanctions circular|podcast episode)/i;
const textOf = value => typeof value === "string" ? value : value && typeof value.rendered === "string" ? value.rendered : "";
const stripHtml = value => String(value || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/&#8217;|&#8216;/g, "'").replace(/&amp;/gi, "&").replace(/&hellip;/gi, "…").replace(/\s+/g, " ").trim();
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, ch => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[ch]));
const eligible = post => post && post.status === "publish" && post.slug && !EXCLUDED.test([post.slug, textOf(post.title), textOf(post.excerpt)].join(" "));
const cleanContent = value => String(value || "")
  .replace(/<!--[\s\S]*?-->/g, "")
  .replace(/<(script|iframe|object|embed|form|input|button|meta|base)[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
  .replace(/<(script|iframe|object|embed|form|input|button|meta|base)\b[^>]*\/?\s*>/gi, "")
  .replace(/\s(on[a-z]+)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
  .replace(/\s(href|src)\s*=\s*(["'])\s*(javascript:|data:text\/html)[\s\S]*?\2/gi, ' $1="#"');
const page = (body, status=200) => new Response(body, {
  status,
  headers: { "content-type":"text/html; charset=utf-8", "x-content-type-options":"nosniff", "referrer-policy":"strict-origin-when-cross-origin", "cache-control":status===200?"public, max-age=300, s-maxage=900":"public, max-age=60" }
});
export async function onRequestGet({ params, env }) {
  const slug = String(params.slug || "");
  if (!/^[a-z0-9-]{1,190}$/.test(slug)) return page('<!doctype html><html lang="en"><meta charset="utf-8"><title>Article not found</title><h1>Article not found</h1></html>',404);
  try {
    let post = null;
    let permanentlyStored = false;
    let readingSequence = [];
    if (env.GKE_DB) {
      try {
        const row = await env.GKE_DB.prepare("SELECT title,content_html,excerpt,original_date,modified_date,original_author,original_url,metadata_json FROM imported_articles WHERE slug = ? AND source_platform IN ('wordpress','wordpress.com') AND publication_status = 'published' LIMIT 1").bind(slug).first();
        if (row) {
          const sequence = await env.GKE_DB.prepare("SELECT slug,title FROM imported_articles WHERE source_platform IN ('wordpress','wordpress.com') AND publication_status = 'published' AND slug IS NOT NULL AND slug != '' ORDER BY COALESCE(original_date, imported_at) DESC, id DESC").all();
          readingSequence = sequence.results || [];
          let metadata = {};
          try { metadata = JSON.parse(row.metadata_json || "{}"); } catch {}
          post = {status:"publish",slug,title:{rendered:row.title},content:{rendered:row.content_html},excerpt:{rendered:row.excerpt},date:row.original_date,modified:row.modified_date,URL:row.original_url,author:{name:row.original_author},featured_image:metadata.featured_image || ""};
          permanentlyStored = true;
        }
      } catch {
        // Fall back to the read-only WordPress source if the permanent archive is unavailable.
      }
    }
    if (!post) {
      const response = await fetch(API + "slug:" + slug + "?fields=ID,slug,title,content,excerpt,date,modified,URL,status,author,featured_image", { headers:{accept:"application/json"} });
      if (!response.ok) throw new Error("source_unavailable");
      post = await response.json();
    }
    if (!eligible(post) || post.has_password || post.password) return page('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><title>Article not found</title><h1>Article not found</h1><p>This research item is not available in the public archive.</p><a href="/research">Return to Research Library</a></html>',404);
    const title = textOf(post.title) || "Independent Research Article";
    const excerpt = stripHtml(textOf(post.excerpt)).slice(0, 420) || "Independent research publication by Sunday Okekwu.";
    const canonical = BASE + "/research-archive/" + encodeURIComponent(slug);
    const content = cleanContent(textOf(post.content));
    const author = textOf(post.author?.name) || "Sunday Okekwu";
    const datePublished = post.date || "";
    const dateModified = post.modified || datePublished;
    const originalUrl = /^https?:\/\//i.test(post.URL || "") ? post.URL : "";
    const currentIndex = readingSequence.findIndex(item => item.slug === slug);
    const newerArticle = currentIndex > 0 ? readingSequence[currentIndex - 1] : null;
    const nextArticle = currentIndex >= 0 && currentIndex < readingSequence.length - 1 ? readingSequence[currentIndex + 1] : null;
    const readingNavigation = readingSequence.length ? '<section class="reading-sequence" aria-label="Continue reading"><p class="sequence-label">CONTINUE READING</p><div class="sequence-grid">' +
      (newerArticle ? '<a class="sequence-card sequence-previous" href="/research-archive/' + encodeURIComponent(newerArticle.slug) + '"><span>← PREVIOUS ARTICLE</span><strong>' + escapeHtml(newerArticle.title) + '</strong></a>' : '<div class="sequence-card sequence-empty"><span>PREVIOUS ARTICLE</span><strong>You are at the beginning of the archive.</strong></div>') +
      (nextArticle ? '<a class="sequence-card sequence-next" href="/research-archive/' + encodeURIComponent(nextArticle.slug) + '"><span>NEXT ARTICLE →</span><strong>' + escapeHtml(nextArticle.title) + '</strong><em>Continue to the next research article</em></a>' : '<div class="sequence-card sequence-empty"><span>NEXT ARTICLE</span><strong>You have reached the end of the current archive.</strong></div>') +
      '</div><a class="sequence-library" href="/research.html#published-archive">View the complete Research Library</a></section>' : '<section class="reading-sequence"><a class="sequence-library" href="/research.html#published-archive">Return to the Research Library</a></section>';
    const image = /^https:\/\//i.test(post.featured_image || "") ? post.featured_image : "";
    const schema = {
      "@context":"https://schema.org", "@type":"BlogPosting", "headline":title,
      "description":excerpt, "url":canonical, "mainEntityOfPage":canonical,
      "author":{"@type":"Person","name":author,"url":"https://orcid.org/0009-0008-1211-1177"},
      "publisher":{"@type":"Organization","name":"Sunday Okekwu Independent Research Centre","url":BASE},
      "datePublished":datePublished || undefined, "dateModified":dateModified || undefined,
      "image":image || undefined, "isBasedOn":originalUrl || undefined, "inLanguage":"en"
    };
    const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>' + escapeHtml(title) + ' | Sunday Okekwu Independent Research Centre</title>' +
      '<meta name="description" content="' + escapeHtml(excerpt) + '">' +
      '<meta name="robots" content="index, follow, max-image-preview:large">' +
      '<link rel="canonical" href="' + escapeHtml(canonical) + '">' +
      '<meta property="og:type" content="article"><meta property="og:title" content="' + escapeHtml(title) + '">' +
      '<meta property="og:description" content="' + escapeHtml(excerpt) + '"><meta property="og:url" content="' + escapeHtml(canonical) + '">' +
      '<meta name="twitter:card" content="summary_large_image">' +
      (image ? '<meta property="og:image" content="' + escapeHtml(image) + '">' : '') +
      '<script type="application/ld+json">' + JSON.stringify(schema).replace(/</g,"\\u003c") + '</script>' +
      '<style>:root{color-scheme:light;--navy:#14243a;--gold:#b99a58;--ink:#243247;--muted:#64748b;--line:#e5e7eb}*{box-sizing:border-box}body{margin:0;background:#f5f6f8;color:var(--ink);font:17px/1.75 Georgia,"Times New Roman",serif}header{background:var(--navy);color:#fff;padding:17px max(22px,calc((100% - 1040px)/2));font:600 13px/1.5 Arial,sans-serif;letter-spacing:.07em}header a{color:#fff;text-decoration:none}main{max-width:900px;margin:34px auto;padding:0 22px}nav{font:14px Arial,sans-serif;margin:0 0 24px}nav a{color:#31577f;text-decoration:none}article{background:#fff;border:1px solid var(--line);padding:clamp(24px,5vw,58px);box-shadow:0 8px 30px #14243a0d}.eyebrow{font:700 12px Arial,sans-serif;letter-spacing:.13em;color:#8a6d35;text-transform:uppercase}h1{font:700 clamp(30px,5vw,43px)/1.2 Georgia,serif;color:var(--navy);margin:12px 0 18px}.byline{font:14px Arial,sans-serif;color:var(--muted);border-bottom:2px solid #d9c28e;padding-bottom:20px;margin-bottom:30px}.content{overflow-wrap:anywhere}.content h2,.content h3,.content h4{font-family:Arial,sans-serif;color:var(--navy);line-height:1.35;margin-top:2em}.content p{margin:0 0 1.15em}.content img{max-width:100%;height:auto}.content blockquote{border-left:4px solid var(--gold);margin:1.5em 0;padding:.5em 1.2em;background:#f8f7f3}.content table{display:block;max-width:100%;overflow-x:auto;border-collapse:collapse}.content th,.content td{border:1px solid var(--line);padding:8px;text-align:left}.content a{color:#31577f}.share-tools{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-top:28px;padding-top:20px;border-top:1px solid var(--line);font:14px Arial,sans-serif}.share-tools button{border:0;border-radius:4px;background:var(--navy);color:#fff;padding:11px 16px;font-weight:700;cursor:pointer}.share-url{color:#31577f;overflow-wrap:anywhere;font:13px/1.5 Arial,sans-serif}.share-tools span{color:var(--muted)}.source{font:14px Arial,sans-serif;border-top:1px solid var(--line);margin-top:22px;padding-top:20px}.reading-sequence{border-top:2px solid var(--gold);margin-top:34px;padding-top:24px;font-family:Arial,sans-serif}.sequence-label{font-size:11px;font-weight:700;letter-spacing:.14em;color:#8a6d35}.sequence-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}.sequence-card{display:flex;flex-direction:column;gap:10px;padding:18px;border:1px solid var(--line);border-radius:5px;text-decoration:none;color:var(--navy);background:#fafafa}.sequence-card span{font-size:11px;font-weight:700;letter-spacing:.08em;color:#8a6d35}.sequence-card strong{font:700 17px/1.4 Georgia,serif}.sequence-card em{font:12px Arial,sans-serif;color:var(--muted);font-style:normal}.sequence-next{border-color:#d9c28e;background:#fbfaf6}.sequence-empty{opacity:.7}.sequence-library{display:inline-block;margin-top:18px;color:#31577f;font-size:13px}@media(max-width:600px){.sequence-grid{grid-template-columns:1fr}}footer{max-width:900px;margin:0 auto 45px;padding:0 22px;color:var(--muted);font:13px Arial,sans-serif}@media(max-width:600px){main{margin:18px auto}.content{font-size:16px}}</style></head><body>' +
      '<header><a href="/">GLOBAL KNOWLEDGE EXCHANGE</a> · SUNDAY OKEKWU INDEPENDENT RESEARCH CENTRE</header>' +
      '<main><nav><a href="/research">← Return to Research Library</a></nav><article>' +
      '<p class="eyebrow">Independent Research · Research Archive</p><h1>' + escapeHtml(title) + '</h1>' +
      '<div class="byline">By ' + escapeHtml(author) + ' · ' + escapeHtml(datePublished ? new Date(datePublished).toLocaleDateString("en-GB",{day:"numeric",month:"long",year:"numeric"}) : "Publication date not supplied") + '</div>' +
      '<div class="content">' + content + '</div>' +
      '<div class="share-tools"><a class="share-url" href="' + escapeHtml(canonical) + '">' + escapeHtml(canonical) + '</a><button type="button" data-copy-link>Copy article link</button><span data-copy-status aria-live="polite">Copy or share this permanent GKE URL.</span></div>' +
      '<div class="source">' + (originalUrl ? 'Original WordPress publication: <a href="' + escapeHtml(originalUrl) + '" rel="noopener noreferrer">View source article</a>. ' : '') +
      (permanentlyStored ? 'A permanent copy is stored in the GKE research archive. ' : 'The original WordPress archive remains the current source. ') + 'The original WordPress archive remains unchanged.</div>' +
      ' + readingNavigation + '</article></main><footer>Independent Research · Lagos, Nigeria · International Perspective</footer>' +
      '<script>(()=>{const b=document.querySelector("[data-copy-link]");const s=document.querySelector("[data-copy-status]");if(!b)return;b.addEventListener("click",async()=>{const url=window.location.href;try{if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(url);}else{const t=document.createElement("textarea");t.value=url;t.style.position="fixed";t.style.opacity="0";document.body.appendChild(t);t.select();const ok=document.execCommand("copy");t.remove();if(!ok)throw new Error("copy_failed");}s.textContent="Article link copied. You can now share it.";}catch{s.textContent="Copy was blocked. Please copy the page address from your browser bar.";}});})();</script></body></html>';
    return page(html);
  } catch {
    return page('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><title>Research article temporarily unavailable</title><h1>Research article temporarily unavailable</h1><p>The original publishing source could not be reached. Please try again later.</p><a href="/research">Return to Research Library</a></html>',503);
  }
}