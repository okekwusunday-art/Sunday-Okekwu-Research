import { getFounder, isSameOriginRequest } from "./_security.js";

const H = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" };
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: H });

function extractWorkersAIText(result) {
  if (typeof result === "string") return result;
  if (typeof result?.response === "string") return result.response;
  if (typeof result?.choices?.[0]?.message?.content === "string") return result.choices[0].message.content;
  return "";
}

export async function onRequest(ctx) {
  const { request, env } = ctx;
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
  const workersAiConfigured = Boolean(env.AI && typeof env.AI.run === "function");
  if (!env.GKE_DB || (!env.OPENAI_API_KEY && !workersAiConfigured)) return json({ error: "The AI support service is not configured." }, 503);
  if (!isSameOriginRequest(request)) return json({ error: "Request origin rejected." }, 403);
  if (!await getFounder(ctx)) return json({ error: "Verified Founder access required." }, 401);

  let body;
  try { body = await request.json(); } catch { return json({ error: "Invalid request." }, 400); }
  const ticketId = String(body.ticketId || "");
  const ticket = await env.GKE_DB.prepare("SELECT category,subject,message,status FROM support_tickets WHERE id=?").bind(ticketId).first();
  if (!ticket) return json({ error: "Support case not found." }, 404);

  const instructions = "You are GKE's internal customer-support triage assistant. Analyse the case and return: (1) issue classification and urgency, (2) a concise factual summary, (3) the next steps the support team should take, (4) a polite draft reply to the customer. Do not claim an action has been completed, do not promise refunds, payment, approval, publication or timelines, and do not make decisions. If information is missing, ask for it. Flag security, account takeover, payment disputes, privacy, threats, and legal complaints for direct human review. The platform owner makes all decisions. Do not repeat personal data unnecessarily.";
  const input = "Case category: " + ticket.category + "\nSubject: " + ticket.subject + "\nCustomer message:\n" + ticket.message;

  try {
    if (!env.OPENAI_API_KEY) {
      const result = await env.AI.run(env.GKE_AI_MODEL || "@cf/zai-org/glm-4.7-flash", {
        messages: [
          { role: "system", content: instructions },
          { role: "user", content: input }
        ],
        max_tokens: 900,
        temperature: 0.2
      });
      const suggestion = extractWorkersAIText(result).trim();
      if (!suggestion) return json({ error: "Cloudflare Workers AI returned no readable triage." }, 502);
      return json({ ok: true, suggestion, provider: "cloudflare_workers_ai", human_review_required: true });
    }

    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { "authorization": "Bearer " + env.OPENAI_API_KEY, "content-type": "application/json" },
      body: JSON.stringify({ model: env.GKE_AI_MODEL || "gpt-5-mini", instructions, input, max_output_tokens: 900 })
    });
    const data = await response.json();
    if (!response.ok) return json({ error: data.error?.message || "AI triage request failed." }, 502);
    let suggestion = "";
    for (const item of data.output || []) if (item.type === "message") for (const part of item.content || []) if (part.type === "output_text") suggestion += part.text || "";
    if (!suggestion.trim()) return json({ error: "The AI returned no readable triage." }, 502);
    return json({ ok: true, suggestion: suggestion.trim(), provider: "openai", human_review_required: true });
  } catch {
    return json({ error: "AI support is temporarily unavailable." }, 502);
  }
}
