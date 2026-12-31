const encoder = new TextEncoder();

function base64url(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function sha256(value) {
  return base64url(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
}

function sessionToken(request) {
  const cookie = (request.headers.get("Cookie") || "")
    .split(";").map(part => part.trim())
    .find(part => part.startsWith("gke_session="));
  return cookie ? cookie.slice("gke_session=".length) : "";
}

/**
 * Server-side founder authorisation shared by every privileged API.
 * A browser-visible admin page is never treated as proof of authorisation.
 */
export async function getFounder(ctx) {
  const { request, env } = ctx;
  if (!env?.GKE_DB) return null;

  const token = sessionToken(request);
  if (!token || token.length < 32 || token.length > 256) return null;

  const founderEmail = String(env.GKE_FOUNDER_EMAIL || "okekwusunday@gmail.com")
    .trim().toLowerCase();

  const sessionColumns = await env.GKE_DB.prepare("PRAGMA table_info(auth_sessions)").all();
  if (!(sessionColumns.results || []).some(column => column.name === "auth_provider")) return null;

  const account = await env.GKE_DB.prepare(
    `SELECT a.id, a.email, a.display_name, a.auth_subject
       FROM auth_sessions s
       JOIN accounts a ON a.id = s.account_id
      WHERE s.token_hash = ?
        AND s.expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now')
        AND s.founder_mfa_verified = 1
        AND s.auth_provider = 'google'
        AND a.account_status = 'active'
        AND lower(a.email) = ?
        AND a.auth_subject LIKE 'google:%'
      LIMIT 1`
  ).bind(await sha256(token), founderEmail).first();

  if (!account || !String(account.auth_subject || "").startsWith("google:")) return null;

  const role = await env.GKE_DB.prepare(
    "SELECT 1 AS ok FROM account_roles WHERE account_id = ? AND role IN ('owner','administrator') LIMIT 1"
  ).bind(account.id).first();

  return role ? account : null;
}

/** Mutating browser requests must originate from this exact site. */
export function isSameOriginRequest(request) {
  const expected = new URL(request.url).origin;
  const origin = request.headers.get("Origin");
  if (!origin || origin !== expected) return false;

  const fetchSite = request.headers.get("Sec-Fetch-Site");
  if (fetchSite && fetchSite !== "same-origin") return false;

  return true;
}
