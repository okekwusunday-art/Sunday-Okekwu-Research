const headers = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "mcp-protocol-version": "2025-03-26"
};
const response = (body, status = 200) =>
  new Response(body === null ? null : JSON.stringify(body), { status, headers });
const rpc = (id, result) => ({ jsonrpc: "2.0", id, result });
const rpcError = (id, code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });
const textResult = (value, isError = false) => ({
  content: [{ type: "text", text: JSON.stringify(value) }],
  isError
});
const clean = (value, max) => String(value ?? "").trim().slice(0, max);
const slugify = value => clean(value, 180).normalize("NFKD")
  .replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 90) || "research-article";
const digest = async value => {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
};
async function authenticate(request, env, permission) {
  if (!env.GKE_DB) return { status: 503, message: "GKE research database unavailable." };
  const match = (request.headers.get("Authorization") || "").match(/^Bearer\s+(gke_ai_[A-Za-z0-9_-]{32,100})$/);
  if (!match) return { status: 401, message: "A valid GKE AI Operator bearer credential is required." };
  const tokenHash = await digest(match[1]);
  const token = await env.GKE_DB.prepare(
    "SELECT id,permissions_json FROM ai_operator_tokens WHERE token_hash=? AND active=1 AND revoked_at IS NULL AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now') LIMIT 1"
  ).bind(tokenHash).first();
  if (!token) return { status: 401, message: "The GKE AI Operator credential is invalid, expired or revoked." };
  let permissions = [];
  try { permissions = JSON.parse(token.permissions_json || "[]"); } catch {}
  if (!permissions.includes(permission)) return { status: 403, message: "The credential lacks " + permission + " permission." };
  return { token, permissions };
}
async function touch(env, tokenId) {
  await env.GKE_DB.prepare("UPDATE ai_operator_tokens SET last_used_at=? WHERE id=?")
    .bind(new Date().toISOString(), tokenId).run();
}
async function audit(env, tokenId, event, entityId, metadata = {}) {
  await env.GKE_DB.prepare(
    "INSERT INTO audit_events(id,actor_account_id,event_type,entity_type,entity_id,event_metadata) VALUES(?,NULL,?,'publication',?,?)"
  ).bind(crypto.randomUUID(), event, entityId, JSON.stringify({
    ...metadata, credential_id: tokenId, actor_type: "gke_ai_operator_mcp"
  })).run();
}
const toolDefinitions = [
  {
    name: "gke_research_list",
    description: "List recent GKE research publications and their publication status. Read-only.",
    inputSchema: { type: "object", properties: { limit: { type: "integer", minimum: 1, maximum: 100 } }, additionalProperties: false }
  },
  {
    name: "gke_research_get",
    description: "Retrieve one complete GKE research publication by its publication ID or slug. Read-only.",
    inputSchema: { type: "object", properties: { id_or_slug: { type: "string", minLength: 1, maxLength: 100 } }, required: ["id_or_slug"], additionalProperties: false }
  },
  {
    name: "gke_research_create_draft",
    description: "Create a new GKE research draft. It is always saved as draft; this tool cannot publish.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", minLength: 1, maxLength: 180 },
        author: { type: "string", minLength: 1, maxLength: 120 },
        summary: { type: "string", maxLength: 3000 },
        body: { type: "string", minLength: 1, maxLength: 1000000 }
      },
      required: ["title", "author", "body"],
      additionalProperties: false
    }
  },
  {
    name: "gke_research_append_to_draft",
    description: "Append new material to an existing draft only. Existing manuscript text is preserved; live publications cannot be changed through this tool.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", minLength: 1, maxLength: 100 },
        appendix: { type: "string", minLength: 1, maxLength: 1000000 }
      },
      required: ["id", "appendix"],
      additionalProperties: false
    }
  }
];
async function callTool(name, args, env, token) {
  if (name === "gke_research_list") {
    const auth = await authenticateFromToken(token, "research:read");
    if (auth) return auth;
    const limit = Math.max(1, Math.min(100, Number(args.limit || 50)));
    const rows = await env.GKE_DB.prepare(
      "SELECT id,slug,content_type,title,author,summary,publication_status,created_at,updated_at,published_at FROM site_publications ORDER BY updated_at DESC LIMIT ?"
    ).bind(limit).all();
    await touch(env, token.id);
    return { publications: rows.results || [], count: (rows.results || []).length };
  }
  if (name === "gke_research_get") {
    const auth = await authenticateFromToken(token, "research:read");
    if (auth) return auth;
    const key = clean(args.id_or_slug, 100);
    const row = await env.GKE_DB.prepare(
      "SELECT id,slug,content_type,title,author,summary,body,publication_status,created_at,updated_at,published_at FROM site_publications WHERE id=? OR slug=? LIMIT 1"
    ).bind(key, key).first();
    if (!row) return { toolError: "Publication not found." };
    await touch(env, token.id);
    return { publication: row };
  }
  if (name === "gke_research_create_draft") {
    const auth = await authenticateFromToken(token, "research:write");
    if (auth) return auth;
    const title = clean(args.title, 180), author = clean(args.author, 120);
    const summary = clean(args.summary, 3000), body = String(args.body || "").trim();
    if (!title || !author || !body) return { toolError: "Title, author and body are required." };
    if (body.length > 1000000) return { toolError: "Draft exceeds the 1 MB limit." };
    const id = crypto.randomUUID(), slug = slugify(title) + "-" + id.slice(0, 8);
    const now = new Date().toISOString();
    await env.GKE_DB.prepare(
      "INSERT INTO site_publications(id,slug,content_type,title,author,summary,body,publication_status,published_at) VALUES(?,?,'article',?,?,?,?, 'draft',NULL)"
    ).bind(id, slug, title, author, summary, body).run();
    await audit(env, token.id, "gke_ai_mcp_draft_created", id, { title, status: "draft" });
    await touch(env, token.id);
    return { ok: true, id, slug, status: "draft", url: "https://sunday-okekwu-research.pages.dev/publication.html?id=" + encodeURIComponent(id) };
  }
  if (name === "gke_research_append_to_draft") {
    const auth = await authenticateFromToken(token, "research:write");
    if (auth) return auth;
    const id = clean(args.id, 100), appendix = String(args.appendix || "").trim();
    if (!id || !appendix) return { toolError: "Publication ID and appendix are required." };
    if (appendix.length > 1000000) return { toolError: "New material exceeds the 1 MB limit." };
    const current = await env.GKE_DB.prepare(
      "SELECT id,title,author,summary,body,publication_status,published_at FROM site_publications WHERE id=? LIMIT 1"
    ).bind(id).first();
    if (!current) return { toolError: "Publication not found." };
    if (current.publication_status !== "draft") return { toolError: "Only drafts can be revised through the AI Operator. A live or unpublished article requires Founder review." };
    const combined = String(current.body || "") + "\n\n" + appendix;
    if (combined.length > 1000000) return { toolError: "The revised draft would exceed the 1 MB limit." };
    const now = new Date().toISOString(), snapshotId = crypto.randomUUID();
    const snapshot = JSON.stringify({
      source_table: "site_publications",
      snapshot_captured_at: now,
      snapshot_note: "Complete pre-edit snapshot before AI Operator append.",
      snapshot: current
    });
    await env.GKE_DB.batch([
      env.GKE_DB.prepare(
        "INSERT INTO research_infrastructure_records(id,record_type,title,description,related_publication_id,status,metadata_json,created_at,updated_at) VALUES(?,'version',?,?,?,'recorded',?,?,?)"
      ).bind(snapshotId, "Pre-edit snapshot: " + current.title, "Complete snapshot before AI Operator append.", id, snapshot, now, now),
      env.GKE_DB.prepare(
        "UPDATE site_publications SET body=?,updated_at=? WHERE id=? AND publication_status='draft'"
      ).bind(combined, now, id),
      env.GKE_DB.prepare(
        "INSERT INTO audit_events(id,actor_account_id,event_type,entity_type,entity_id,event_metadata) VALUES(?,NULL,'gke_ai_mcp_draft_appended','publication',?,?)"
      ).bind(crypto.randomUUID(), id, JSON.stringify({ snapshot_id: snapshotId, credential_id: token.id, actor_type: "gke_ai_operator_mcp" }))
    ]);
    await touch(env, token.id);
    return { ok: true, id, status: "draft", snapshot_id: snapshotId, snapshot_captured: true };
  }
  return { toolError: "Unknown GKE research tool." };
}
async function authenticateFromToken(token, permission) {
  let permissions = [];
  try { permissions = JSON.parse(token.permissions_json || "[]"); } catch {}
  return permissions.includes(permission) ? null : { toolError: "Credential lacks " + permission + " permission." };
}
export async function onRequestPost({ request, env }) {
  let message;
  try { message = await request.json(); } catch { return response({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error." } }, 400); }
  if (!message || message.jsonrpc !== "2.0" || typeof message.method !== "string") {
    return response(rpcError(message?.id ?? null, -32600, "Invalid JSON-RPC request."), 400);
  }
  if (message.method === "notifications/initialized" || message.method === "notifications/cancelled") return response(null, 202);
  if (message.method === "initialize") {
    return response(rpc(message.id ?? null, {
      protocolVersion: "2025-03-26",
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: "gke-research-operator", version: "1.0.0" },
      instructions: "GKE AI Operator access is limited by the permissions of the bearer credential. Create drafts by default. Never publish or modify live research through this server."
    }));
  }
  if (message.method === "ping") return response(rpc(message.id ?? null, {}));
  if (message.method !== "tools/list" && message.method !== "tools/call") {
    return response(rpcError(message.id ?? null, -32601, "Method not found."));
  }
  const requestedTool = message.method === "tools/call" ? String(message.params?.name || "") : "";
  const requiredPermission = requestedTool === "gke_research_create_draft" || requestedTool === "gke_research_append_to_draft" ? "research:write" : "research:read";
  const auth = await authenticate(request, env, requiredPermission);
  if (auth.status) return response(rpcError(message.id ?? null, auth.status === 401 ? -32001 : auth.status === 403 ? -32003 : -32000, auth.message), auth.status);
  try {
    if (message.method === "tools/list") {
      await touch(env, auth.token.id);
      return response(rpc(message.id ?? null, { tools: toolDefinitions }));
    }
    const name = String(message.params?.name || "");
    const args = message.params?.arguments || {};
    if (!toolDefinitions.some(tool => tool.name === name)) {
      return response(rpc(message.id ?? null, { content: [{ type: "text", text: "Unknown GKE research tool." }], isError: true }));
    }
    const result = await callTool(name, args, env, auth.token);
    const failed = Boolean(result?.toolError);
    return response(rpc(message.id ?? null, textResult(result, failed)));
  } catch {
    return response(rpc(message.id ?? null, textResult({ error: "GKE research operation failed. No unrestricted database operation is available." }, true)), 500);
  }
}

export async function onRequestGet() {
  return new Response(JSON.stringify({
    error: "The GKE MCP endpoint accepts authenticated JSON-RPC POST requests only."
  }), {
    status: 405,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "allow": "POST",
      "x-content-type-options": "nosniff"
    }
  });
}
