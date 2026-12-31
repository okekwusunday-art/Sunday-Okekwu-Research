import { isSameOriginRequest } from "./_security.js";

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff"
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

function cleanText(value) {
  return String(value || "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function reconstructAbstract(index) {
  if (!index || typeof index !== "object") return "";
  const words = [];
  for (const [word, positions] of Object.entries(index)) {
    for (const position of positions || []) words[position] = word;
  }
  return words.filter(Boolean).join(" ");
}

async function retrieveGkeResearch(env, question) {
  if (!env.GKE_DB) return [];
  const stop = new Set(["about","after","also","among","been","being","between","could","does","from","have","into","more","most","other","should","some","than","that","their","them","there","these","they","this","those","through","under","using","what","when","where","which","while","with","would","your","explain","please","research","article","articles"]);
  const terms = [...new Set((question.toLowerCase().match(/[a-z0-9]{4,}/g) || []).filter(term => !stop.has(term)))].slice(0, 8);
  if (!terms.length) return [];
  const clauses = terms.map(() => "(lower(title) LIKE ? OR lower(coalesce(excerpt,'')) LIKE ? OR lower(coalesce(content_html,'')) LIKE ?)");
  const bindings = [];
  for (const term of terms) bindings.push("%" + term + "%", "%" + term + "%", "%" + term + "%");
  try {
    const result = await env.GKE_DB.prepare(
      "SELECT title, excerpt, content_html, slug, original_date, source_platform FROM imported_articles WHERE publication_status = 'published' AND (" +
      clauses.join(" OR ") +
      ") ORDER BY CASE WHEN " + terms.map(() => "lower(title) LIKE ?").join(" OR ") +
      " THEN 0 ELSE 1 END, COALESCE(original_date, published_at) DESC LIMIT 5"
    ).bind(...bindings, ...terms.map(term => "%" + term + "%")).all();
    return (result.results || []).map(row => ({
      title: String(row.title || "Untitled GKE publication"),
      date: String(row.original_date || ""),
      slug: String(row.slug || ""),
      excerpt: cleanText(row.excerpt || ""),
      content: cleanText(row.content_html || "").slice(0, 2200)
    })).filter(row => row.title && (row.excerpt || row.content));
  } catch {
    return [];
  }
}

// OpenAlex provides a public scholarly-works search endpoint. It is not a general
// web search engine; results are academic metadata and abstracts where available.
async function retrieveScholarlyResearch(question) {
  const url = new URL("https://api.openalex.org/works");
  url.searchParams.set("search", question.slice(0, 500));
  url.searchParams.set("per-page", "5");
  url.searchParams.set("sort", "relevance_score:desc");
  url.searchParams.set("select", "id,doi,title,publication_year,authorships,abstract_inverted_index,cited_by_count,type");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const response = await fetch(url, {
      headers: { "accept": "application/json", "user-agent": "GKE-Research-Assistant/1.0" },
      signal: controller.signal
    });
    if (!response.ok) return [];
    const payload = await response.json();
    return (payload.results || []).map(item => {
      const authors = (item.authorships || []).slice(0, 3)
        .map(entry => entry.author && entry.author.display_name).filter(Boolean);
      const doi = typeof item.doi === "string" ? item.doi : "";
      const link = doi.startsWith("https://doi.org/") ? doi : (item.id || "");
      return {
        title: cleanText(item.title || "Untitled scholarly work"),
        year: item.publication_year || null,
        authors,
        doi: doi || null,
        url: link,
        citedBy: Number(item.cited_by_count || 0),
        abstract: cleanText(reconstructAbstract(item.abstract_inverted_index)).slice(0, 1600)
      };
    }).filter(item => item.title && item.url);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function onRequestGet(context) {
  const env = context.env || {};
  const aiAvailable = Boolean(env.AI && typeof env.AI.run === "function");
  const turnstileRequired = Boolean(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY);
  return json({
    turnstileSiteKey: turnstileRequired ? env.TURNSTILE_SITE_KEY : "",
    aiConfigured: aiAvailable,
    securityConfigured: true,
    turnstileRequired,
    archiveRetrievalAvailable: Boolean(env.GKE_DB),
    scholarlySearchAvailable: true,
    liveGeneralWebSearchAvailable: false
  });
}

export async function onRequestPost(context) {
  const request = context.request;
  const env = context.env || {};
  if (!isSameOriginRequest(request)) return json({ error: "This request origin is not permitted." }, 403);
  if (!env.AI || typeof env.AI.run !== "function") {
    return json({ error: "The Cloudflare Workers AI binding is not active in this deployment." }, 503);
  }

  let body;
  try { body = await request.json(); } catch { return json({ error: "Please send a valid question." }, 400); }
  const question = typeof body.question === "string" ? body.question.trim() : "";
  if (!question) return json({ error: "Enter a question before submitting." }, 400);
  if (question.length > 3000) return json({ error: "Please keep each question under 3,000 characters." }, 413);

  if (env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY) {
    const token = typeof body.turnstileToken === "string" ? body.turnstileToken : "";
    if (!token) return json({ error: "Complete the security check before asking AI." }, 400);
    let verification;
    try {
      const verifyResponse = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          secret: env.TURNSTILE_SECRET_KEY,
          response: token,
          remoteip: request.headers.get("CF-Connecting-IP") || undefined
        })
      });
      verification = await verifyResponse.json();
    } catch {
      return json({ error: "Security verification is temporarily unavailable. Please try again." }, 503);
    }
    const hostname = new URL(request.url).hostname;
    if (!verification.success || (verification.hostname && verification.hostname !== hostname)) {
      return json({ error: "Security verification failed. Please refresh the check and try again." }, 403);
    }
  }

  const [localResearch, scholarlyResearch] = await Promise.all([
    retrieveGkeResearch(env, question),
    retrieveScholarlyResearch(question)
  ]);

  const sources = [];
  localResearch.forEach((item, index) => {
    sources.push({
      id: "G" + (index + 1),
      kind: "GKE publication",
      title: item.title,
      year: item.date || "",
      url: item.slug ? new URL("/research-archive/" + encodeURIComponent(item.slug), request.url).toString() : "",
      text: (item.excerpt ? "Summary: " + item.excerpt + "\n" : "") + "Publication extract: " + item.content
    });
  });
  scholarlyResearch.forEach((item, index) => {
    sources.push({
      id: "S" + (index + 1),
      kind: "Scholarly work",
      title: item.title,
      year: item.year || "",
      url: item.url,
      text: "Authors: " + (item.authors.join(", ") || "Not supplied") +
        "; publication year: " + (item.year || "not supplied") +
        "; cited-by count reported by OpenAlex: " + item.citedBy +
        (item.abstract ? "\nAbstract: " + item.abstract : "\nNo abstract was available in the search record.")
    });
  });

  const sourceContext = sources.length
    ? sources.map(source => "[" + source.id + "] " + source.kind + ": " + source.title +
      (source.year ? " (" + source.year + ")" : "") + "\nURL: " + source.url + "\n" + source.text).join("\n\n")
    : "No matching GKE publications or scholarly records were retrieved.";

  const instructions = [
    "You are the Global Knowledge Exchange (GKE) Research Assistant, an analytical research assistant inside an independent research and publishing platform.",
    "Answer the visitor's actual question directly, with careful reasoning, concrete mechanisms, and useful detail. Avoid generic filler.",
    "Use the supplied source records as evidence. Cite factual claims from those records with their exact bracket identifiers, such as [S1] or [G2]. Do not invent or alter source identifiers, titles, authors, years, DOIs, statistics, or findings.",
    "A GKE publication is the argument of its author, not automatically independent verification. Distinguish GKE analysis from external scholarly evidence.",
    "If a source record has no abstract, do not infer its findings from its title. If evidence is insufficient, say so and identify what evidence is missing.",
    "Do not treat OpenAlex cited-by counts as a measure of research quality. Do not present them unless relevant and explain what they measure.",
    "Distinguish established findings, interpretation, hypotheses, policy options and uncertainty. State jurisdiction and dates where relevant.",
    "For financial topics, explain risk, time horizon, liquidity, inflation, fees and uncertainty. Do not promise investment returns.",
    "GKE is an independent research initiative and publishing platform, not a university or automatically peer-reviewed journal. Never imply accreditation or peer review.",
    "This system searched GKE's published archive and OpenAlex scholarly metadata only. It did not search the general live web. Do not claim otherwise.",
    "Use plain, precise professional language and structured headings where they improve comprehension."
  ].join(" ");

  const prompt = instructions + "\n\nVISITOR QUESTION:\n" + question +
    "\n\nRETRIEVED RESEARCH SOURCES:\n" + sourceContext +
    "\n\nWrite a substantive answer. Use inline source identifiers [G1], [S1] where supported. End with a short section stating the evidence limitations.";

  try {
    const result = await env.AI.run("@cf/google/gemma-4-26b-a4b-it", {
      messages: [
        { role: "system", content: instructions },
        { role: "user", content: "VISITOR QUESTION:\\n" + question + "\\n\\nRETRIEVED RESEARCH SOURCES:\\n" + sourceContext + "\\n\\nWrite a substantive answer. Use inline source identifiers [G1], [S1] where supported. End with a short section stating the evidence limitations." }
      ],
      max_tokens: 2400,
      temperature: 0.2,
      chat_template_kwargs: { enable_thinking: false }
    });
    const answer = typeof result === "string"
      ? result
      : (result && (
          result.response ||
          result.output_text ||
          result.text ||
          result.choices?.[0]?.message?.content ||
          result.choices?.[0]?.text
        )) || "";
    if (!String(answer).trim()) return json({ error: "The AI model returned no readable answer. Please try again." }, 502);
    const citations = sources.filter(source => source.url).map(source => ({
      title: source.id + " · " + source.title + (source.year ? " (" + source.year + ")" : ""),
      url: source.url
    }));
    return json({
      answer: String(answer).trim(),
      citations,
      archiveSourcesUsed: localResearch.length,
      scholarlySourcesUsed: scholarlyResearch.length,
      researchCoverage: "GKE published archive + OpenAlex scholarly works. General live-web search is not connected."
    });
  } catch {
    return json({ error: "The AI model could not complete this request. The free daily inference allocation may be exhausted, or the model may be temporarily unavailable." }, 503);
  }
}

export async function onRequest(context) {
  if (context.request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: {
      "access-control-allow-methods": "POST, OPTIONS",
      "access-control-allow-headers": "content-type",
      "cache-control": "no-store"
    }});
  }
  return json({ error: "Method not allowed." }, 405);
}
