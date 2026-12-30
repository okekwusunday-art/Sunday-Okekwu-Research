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

export async function onRequestGet(context) {
  const env = context.env || {};
  return json({
    turnstileSiteKey: env.TURNSTILE_SITE_KEY || "",
    aiConfigured: Boolean(env.OPENAI_API_KEY),
    securityConfigured: Boolean(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY)
  }, 200);
}

export async function onRequestPost(context) {
  const request = context.request;
  const env = context.env || {};
  if (!env.OPENAI_API_KEY) {
    return json({ error: "The in-platform AI service is not configured yet. The platform administrator must connect the AI provider secret." }, 503);
  }

  const origin = request.headers.get("Origin");
  const requestUrl = new URL(request.url);
  if (!isSameOriginRequest(request)) {
    return json({ error: "This request origin is not permitted." }, 403);
  }

  let body;
  try { body = await request.json(); } catch { return json({ error: "Please send a valid question." }, 400); }
  if (!env.TURNSTILE_SECRET_KEY) return json({ error: "AI abuse protection is not configured yet. The platform administrator must configure Turnstile." }, 503);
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

  const systemInstructions = [
    "You are the Global Knowledge Exchange Research Assistant.",
    "Help readers investigate any legitimate subject, not only material published on this website.",
    "Use web search for current facts, recent developments, statistics, laws, policies, prices, and claims that require up-to-date evidence.",
    "Distinguish verified facts, interpretation, hypotheses, and uncertainty. Never invent citations, studies, authors, institutions, statistics, legal rules, or DOIs.",
    "When discussing law, identify the jurisdiction and date; do not generalise one country's law to another.",
    "When discussing finance or investment, explain assumptions, risks, time horizon, liquidity, inflation, fees, and uncertainty. Do not promise returns.",
    "Write in clear, precise language. Explain technical terms. Use headings when they improve comprehension.",
    "Cite web sources in the answer when search results are used. Prefer primary research, official institutions, legislation, statistical agencies, and reputable publishers.",
    "The platform is an independent publishing marketplace, not a university or automatically peer-reviewed journal. Do not imply institutional accreditation."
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
        input: question,
        tools: [{ type: "web_search" }],
        max_output_tokens: 1600
      })
    });

    const payload = await upstream.json();
    if (!upstream.ok) {
      const message = payload && payload.error && payload.error.message ? payload.error.message : "The AI provider could not complete the request.";
      return json({ error: "AI provider error: " + message }, upstream.status === 429 ? 429 : 502);
    }
    const result = extractResponse(payload);
    if (!result.answer) return json({ error: "The AI service returned no readable answer. Please try again." }, 502);
    return json(result, 200);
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