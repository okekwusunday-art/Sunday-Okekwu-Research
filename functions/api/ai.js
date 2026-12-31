import { isSameOriginRequest } from "./_security.js";

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff"
};

function json(data, status) {
  return new Response(JSON.stringify(data), { status: status || 200, headers: JSON_HEADERS });
}

function extractResponse(result) {
  let answer = "";
  const citations = [];
  for (const item of (result.output || [])) {
    if (item.type !== "message" || item.role !== "assistant") continue;
    for (const part of (item.content || [])) {
      if (part.type === "output_text") {
        answer += part.text || "";
        for (const annotation of (part.annotations || [])) {
          if (annotation.type === "url_citation" && typeof annotation.url === "string" && annotation.url.startsWith("https://")) {
            citations.push({ title: annotation.title || annotation.url, url: annotation.url });
          }
        }
      }
    }
  }
  const unique = [];
  const seen = new Set();
  for (const citation of citations) {
    if (!seen.has(citation.url)) { seen.add(citation.url); unique.push(citation); }
  }
  return { answer: answer.trim(), citations: unique };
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
      content: cleanText(row.content_html || "").slice(0, 2600),
      sourcePlatform: String(row.source_platform || "")
    })).filter(row => row.title && (row.excerpt || row.content));
  } catch {
    // A missing or older archive schema must not prevent general AI research.
    return [];
  }
}

export async function onRequestGet(context) {
  const env = context.env || {};
  return json({
    turnstileSiteKey: env.TURNSTILE_SITE_KEY || "",
    aiConfigured: Boolean(env.OPENAI_API_KEY),
    securityConfigured: Boolean(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY),
    archiveRetrievalAvailable: Boolean(env.GKE_DB)
  }, 200);
}

export async function onRequestPost(context) {
  const request = context.request;
  const env = context.env || {};
  if (!env.OPENAI_API_KEY) {
    return json({ error: "The in-platform AI service is not configured. The platform administrator must configure the encrypted OPENAI_API_KEY secret in Cloudflare Pages." }, 503);
  }

  const requestUrl = new URL(request.url);
  if (!isSameOriginRequest(request)) {
    return json({ error: "This request origin is not permitted." }, 403);
  }

  let body;
  try { body = await request.json(); } catch { return json({ error: "Please send a valid question." }, 400); }
  if (!env.TURNSTILE_SECRET_KEY) return json({ error: "AI security verification is not configured. The platform administrator must configure TURNSTILE_SECRET_KEY." }, 503);
  const token = typeof body.turnstileToken === "string" ? body.turnstileToken : "";
  if (!token) return json({ error: "Complete the security check before asking AI." }, 400);
  let verification;
  try {
    const verifyResponse = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ secret: env.TURNSTILE_SECRET_KEY, response: token, remoteip: request.headers.get("CF-Connecting-IP") || undefined })
    });
    verification = await verifyResponse.json();
  } catch { return json({ error: "Security verification is temporarily unavailable. Please try again." }, 503); }
  if (!verification.success || (verification.hostname && verification.hostname !== requestUrl.hostname)) {
    return json({ error: "Security verification failed. Please refresh the check and try again." }, 403);
  }

  const question = typeof body.question === "string" ? body.question.trim() : "";
  if (!question) return json({ error: "Enter a question before submitting." }, 400);
  if (question.length > 3000) return json({ error: "Please keep each question under 3,000 characters." }, 413);

  const localResearch = await retrieveGkeResearch(env, question);
  const researchContext = localResearch.length
    ? "\n\nRELEVANT GKE PUBLICATIONS RETRIEVED FROM THE PLATFORM'S PUBLISHED RESEARCH ARCHIVE:\n" +
      localResearch.map((item, index) =>
        "[" + (index + 1) + "] " + item.title + (item.date ? " (" + item.date + ")" : "") +
        "\nSummary: " + (item.excerpt || "No separate summary.") +
        "\nRelevant publication text: " + item.content
      ).join("\n\n")
    : "\n\nNo matching GKE archive publication was retrieved for this question. Do not imply that you searched or found a relevant GKE publication.";

  const systemInstructions = [
    "You are the Global Knowledge Exchange (GKE) Research Assistant, operating inside an independent research and publishing platform.",
    "Your job is to help readers understand questions, investigate evidence, develop research arguments and examine the Centre's own published work.",
    "When GKE publication extracts are supplied, read them and use them where relevant. Clearly distinguish what a GKE author argues from independently established evidence. Do not claim a publication says something that its supplied extract does not support.",
    "For questions about a specific GKE publication, explain its actual argument from the supplied text and state when the retrieved extract is insufficient. Never invent the contents of a book or article.",
    "For questions requiring current facts, recent developments, statistics, laws, policies or market information, use web search and cite the sources returned by the tool. Prefer primary sources, official institutions, legislation, statistical agencies and original research.",
    "Do not invent citations, studies, authors, institutions, statistics, legal rules, publication titles or DOIs. If evidence is unavailable or conflicting, say so.",
    "Distinguish verified facts, interpretation, hypotheses, recommendations and uncertainty. State dates and jurisdictions where relevant.",
    "For research questions, give a direct answer, explain the underlying mechanism, identify assumptions and limitations, and propose testable implications where useful. Avoid generic filler and unsupported certainty.",
    "For finance and investment topics, explain risk, time horizon, liquidity, inflation, fees and uncertainty. Do not promise returns and do not present yourself as a licensed adviser.",
    "Use clear, precise language, meaningful headings and structured reasoning. Define technical terms without diluting their meaning.",
    "GKE is an independent research initiative and publishing platform, not a university or automatically peer-reviewed journal. Never imply accreditation or peer review unless specifically documented.",
    "If the question is ambiguous, state the interpretation used or ask one focused clarification rather than answering a different question."
  ].join(" ");

  try {
    const upstream = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "authorization": "Bearer " + env.OPENAI_API_KEY,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        model: env.GKE_AI_MODEL || "gpt-5-mini",
        instructions: systemInstructions,
        input: "VISITOR'S QUESTION:\n" + question + researchContext,
        tools: [{ type: "web_search" }],
        max_output_tokens: 2200
      })
    });

    let payload;
    try { payload = await upstream.json(); } catch { return json({ error: "The AI provider returned an unreadable response. Please try again." }, 502); }
    if (!upstream.ok) {
      const message = payload && payload.error && payload.error.message ? payload.error.message : "The AI provider could not complete the request.";
      const safeMessage = String(message).slice(0, 500);
      return json({ error: "AI provider error: " + safeMessage }, upstream.status === 429 ? 429 : 502);
    }
    const result = extractResponse(payload);
    if (!result.answer) return json({ error: "The AI service returned no readable answer. Please try again." }, 502);
    const localCitations = localResearch.filter(item => item.slug).map(item => ({
      title: item.title + " · GKE Research Library",
      url: requestUrl.origin + "/research-archive/" + encodeURIComponent(item.slug)
    }));
    const citations = [...result.citations];
    const seen = new Set(citations.map(item => item.url));
    for (const citation of localCitations) if (!seen.has(citation.url)) { citations.push(citation); seen.add(citation.url); }
    return json({ answer: result.answer, citations, archiveSourcesUsed: localResearch.length }, 200);
  } catch {
    return json({ error: "The AI service is temporarily unreachable. Please try again shortly." }, 502);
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
