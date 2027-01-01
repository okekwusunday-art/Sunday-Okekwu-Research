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
  const openaiConfigured = Boolean(env.OPENAI_API_KEY);
  const turnstileRequired = Boolean(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY);
  return json({
    turnstileSiteKey: turnstileRequired ? env.TURNSTILE_SITE_KEY : "",
    aiConfigured: openaiConfigured,
    securityConfigured: true,
    turnstileRequired,
    archiveRetrievalAvailable: Boolean(env.GKE_DB),
    scholarlySearchAvailable: true,
    liveGeneralWebSearchAvailable: openaiConfigured,
    provider: openaiConfigured ? "OpenAI Responses API" : "GKE archive search"
  });
}

function collectResponseText(payload) {
  if (typeof payload.output_text === "string" && payload.output_text.trim()) return payload.output_text.trim();
  const parts = [];
  for (const item of payload.output || []) {
    if (item.type !== "message") continue;
    for (const content of item.content || []) {
      if (content.type === "output_text" && content.text) parts.push(content.text);
    }
  }
  return parts.join("\n\n").trim();
}

function collectWebCitations(payload) {
  const found = new Map();
  for (const item of payload.output || []) {
    for (const content of item.content || []) {
      for (const annotation of content.annotations || []) {
        const citation = annotation.url_citation || annotation;
        const url = citation.url;
        if (typeof url === "string" && /^https:\/\//i.test(url)) {
          found.set(url, { title: cleanText(citation.title || url), url });
        }
      }
    }
    if (item.type === "web_search_call") {
      for (const source of item.action?.sources || []) {
        if (typeof source.url === "string" && /^https:\/\//i.test(source.url)) {
          found.set(source.url, { title: cleanText(source.title || source.url), url: source.url });
        }
      }
    }
  }
  return [...found.values()];
}

function selectModel(question) {
  const q = question.toLowerCase();
  const demanding = /monograph|dissertation|thesis|systematic review|literature review|historical analysis|comparative analysis|develop (a |an )?(new )?theory|test (the )?(hypothesis|framework)|research paper|policy analysis|chapter by chapter|40,?000|empirical research|causal mechanism/.test(q);
  return demanding
    ? { model: "gpt-6.3-astra", effort: "high" }
    : { model: "gpt-6.2-sol", effort: "medium" };
}

export async function onRequestPost(context) {
  const request = context.request;
  const env = context.env || {};
  if (!isSameOriginRequest(request)) return json({ error: "This request origin is not permitted." }, 403);
  if (!env.OPENAI_API_KEY) {
    return json({ error: "The advanced research service is not configured. The administrator must add the OPENAI_API_KEY secret in Cloudflare Pages Production." }, 503);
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
      id: "G" + (index + 1), kind: "GKE publication", title: item.title, year: item.date || "",
      url: item.slug ? new URL("/research-archive/" + encodeURIComponent(item.slug), request.url).toString() : "",
      text: (item.excerpt ? "Summary: " + item.excerpt + "\n" : "") + "Publication extract: " + item.content
    });
  });
  scholarlyResearch.forEach((item, index) => {
    sources.push({
      id: "S" + (index + 1), kind: "Scholarly work", title: item.title, year: item.year || "",
      url: item.url,
      text: "Authors: " + (item.authors.join(", ") || "Not supplied") +
        "; publication year: " + (item.year || "not supplied") +
        "; OpenAlex cited-by count: " + item.citedBy +
        (item.abstract ? "\nAbstract: " + item.abstract : "\nNo abstract was available in the search record.")
    });
  });

  const sourceContext = sources.length
    ? sources.map(source => "[" + source.id + "] " + source.kind + ": " + source.title +
      (source.year ? " (" + source.year + ")" : "") + "\nURL: " + source.url + "\n" + source.text).join("\n\n")
    : "No matching GKE publications or OpenAlex scholarly records were retrieved.";

  const instructions = [
    "You are the Global Knowledge Exchange (GKE) Advanced Research Intelligence assistant, serving an independent research and publishing platform.",
    "Produce rigorous, original, clearly structured analysis. Answer the exact question; avoid generic filler, repetitive summaries and unsupported certainty.",
    "Use live web search for current, historical, factual and research questions. Prioritise primary sources, official statistics, legislation, central banks, regulators, multilateral institutions, peer-reviewed research and original datasets. Use credible secondary sources when primary evidence is unavailable.",
    "Cite factual claims using the supplied GKE/OpenAlex identifiers [G1], [S1] and the web-search citations generated by the platform. Never invent a citation, DOI, author, publication, statistic, quotation or URL.",
    "Distinguish GKE author arguments from independent external evidence. GKE publications are not automatically peer reviewed. Never imply GKE is a university or accredited journal.",
    "Separate established evidence, interpretation, original hypotheses, proposed theories, empirical findings and policy recommendations. Clearly label a newly developed framework as a proposal until independently tested.",
    "For historical questions, give a dated chronology and explain institutional, legal, economic and technological turning points. If the evidence is incomplete, state exactly what is missing.",
    "For quantitative claims, give the period, geography, unit, denominator and source where available. Do not combine incompatible datasets or infer causation from correlation.",
    "For theory development, define constructs, causal mechanisms, boundary conditions, propositions, rival explanations, operational indicators and a feasible validation strategy.",
    "For research papers and monographs, use a defensible research question, literature positioning, methodology, analytical sections, limitations and complete references. Never pad length with repetition.",
    "For finance and insurance, explain risk transfer, affordability, liquidity, inflation, exclusions, solvency, claims recovery and household outcomes where relevant. Do not promise returns or present personal recommendations as certainty.",
    "Use professional plain language with discipline-specific terminology. Prefer substantial detail over shallow generalities. Explain technical concepts when needed.",
    "End with an Evidence and Limitations section identifying what is verified, what remains uncertain and what further data would be required."
  ].join(" ");

  const selected = selectModel(question);
  // Normalise a pasted Cloudflare secret without changing the underlying credential.
  // This handles accidental surrounding whitespace or a duplicated "Bearer " prefix.
  const apiKey = String(env.OPENAI_API_KEY || "").trim().replace(/^Bearer\\s+/i, "");
  const input = "VISITOR QUESTION:\n" + question +
    "\n\nGKE AND SCHOLARLY RETRIEVAL RECORDS (use only where relevant):\n" + sourceContext +
    "\n\nDeliver a substantive research-grade answer with clear headings, evidence-led reasoning and explicit limitations.";

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 65000);
    let response;
    try {
      response = await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: {
          "authorization": "Bearer " + apiKey,
          "content-type": "application/json",
          "accept": "application/json"
        },
        body: JSON.stringify({
          model: selected.model,
          reasoning: { effort: selected.effort },
          tools: [{ type: "web_search", search_context_size: "medium" }],
          tool_choice: "auto",
          include: ["web_search_call.action.sources"],
          store: false,
          max_output_tokens: 6000,
          instructions,
          input
        }),
        signal: controller.signal
      });
    } finally {
      clearTimeout(timer);
    }

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const detail = String(payload.error?.message || "The OpenAI research service returned an error.").slice(0, 350);
      const providerCode = payload.error?.code || payload.error?.type || "unknown";
      console.error("GKE OpenAI request failed", {
        status: response.status,
        code: providerCode,
        message: detail,
        requestId: response.headers.get("x-request-id") || ""
      });
      return json({
        error: response.status === 429
          ? "The OpenAI API quota or rate limit has been reached. Check API billing and limits."
          : "OpenAI request failed (" + response.status + ", " + providerCode + "): " + detail
      }, 502);
    }

    const answer = collectResponseText(payload);
    if (!answer) return json({ error: "The research model returned no readable answer. Please try again." }, 502);

    const webCitations = collectWebCitations(payload);
    const archiveCitations = sources.filter(source => source.url).map(source => ({
      title: source.id + " · " + source.title + (source.year ? " (" + source.year + ")" : ""),
      url: source.url
    }));
    const citations = [...archiveCitations, ...webCitations];
    const unique = [...new Map(citations.map(item => [item.url, item])).values()];

    return json({
      answer,
      citations: unique,
      model: selected.model,
      archiveSourcesUsed: localResearch.length,
      scholarlySourcesUsed: scholarlyResearch.length,
      webSourcesUsed: webCitations.length,
      researchCoverage: "GKE published archive + OpenAlex scholarly works + live web search via OpenAI Responses API."
    });
  } catch (error) {
    return json({
      error: error?.name === "AbortError"
        ? "The research request exceeded the time limit. Try a narrower question or submit it as a staged research project."
        : "The advanced research service is temporarily unavailable. Please try again."
    }, 503);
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
