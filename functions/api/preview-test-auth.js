const HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer"
};

const PREVIEW_BRANCH = "schoolpay-automated-settlement";
const PRODUCTION_HOST = "sunday-okekwu-research.pages.dev";
const COOKIE_NAME = "gke_session";
const COOKIE_TTL_SECONDS = 4 * 60 * 60;
const enc = new TextEncoder();

const TEST_IDENTITIES = Object.freeze({
  school_owner_a: {
    accountId: "test-gke-owner-001",
    schoolId: "test-gke-school-001",
    role: "owner",
    label: "School A · Owner"
  },
  school_bursar_a: {
    accountId: "test-gke-bursar-001",
    schoolId: "test-gke-school-001",
    role: "bursar",
    label: "School A · Bursar"
  },
  school_registrar_a: {
    accountId: "test-gke-registrar-001",
    schoolId: "test-gke-school-001",
    role: "registrar",
    label: "School A · Registrar"
  },
  school_viewer_a: {
    accountId: "test-gke-viewer-001",
    schoolId: "test-gke-school-001",
    role: "viewer",
    label: "School A · Read-only Viewer"
  },
  school_owner_b: {
    accountId: "test-gke-owner-002",
    schoolId: "test-gke-school-002",
    role: "owner",
    label: "School B · Owner (isolation test)"
  }
});

function json(data, status = 200, extra = {}) {
  const headers = new Headers(HEADERS);
  for (const [key, value] of Object.entries(extra)) headers.set(key, value);
  return new Response(JSON.stringify(data), { status, headers });
}

function base64url(bytes) {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64url(value) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

async function digest(value) {
  return base64url(await crypto.subtle.digest("SHA-256", enc.encode(value)));
}

async function sign(value, secret) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return base64url(await crypto.subtle.sign("HMAC", key, enc.encode(value)));
}

async function verify(value, signature, secret) {
  try {
    const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    return await crypto.subtle.verify("HMAC", key, fromBase64url(signature), enc.encode(value));
  } catch {
    return false;
  }
}

function constantTimeEqual(left, right) {
  const a = enc.encode(String(left));
  const b = enc.encode(String(right));
  let difference = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) difference |= (a[index] || 0) ^ (b[index] || 0);
  return difference === 0;
}

function cookieValue(request) {
  const item = (request.headers.get("Cookie") || "").split(";").map(part => part.trim())
    .find(part => part.startsWith(COOKIE_NAME + "="));
  return item ? item.slice(COOKIE_NAME.length + 1) : "";
}

function sessionCookie(value) {
  return COOKIE_NAME + "=" + value + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" + COOKIE_TTL_SECONDS;
}

const clearCookie = COOKIE_NAME + "=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0";

function previewGate(request, env) {
  const hostname = new URL(request.url).hostname.toLowerCase();
  const configuredHost = String(env.GKE_PREVIEW_TEST_AUTH_HOST || "").trim().toLowerCase();
  const secret = String(env.GKE_PREVIEW_TEST_AUTH_SECRET || "");
  return Boolean(
    env.CF_PAGES_BRANCH === PREVIEW_BRANCH &&
    configuredHost &&
    hostname === configuredHost &&
    hostname.endsWith(".pages.dev") &&
    hostname !== PRODUCTION_HOST &&
    secret.length >= 43
  );
}

function sameOriginPost(request) {
  const url = new URL(request.url);
  return request.headers.get("Origin") === url.origin &&
    (!request.headers.get("Sec-Fetch-Site") || request.headers.get("Sec-Fetch-Site") === "same-origin") &&
    (request.headers.get("Content-Type") || "").toLowerCase().startsWith("application/json");
}

function randomId() {
  return crypto.randomUUID();
}

async function identityRecord(env, identity) {
  const row = await env.GKE_DB.prepare(
    "SELECT a.id,a.email,a.display_name,a.account_status,a.auth_subject,m.school_id,m.school_role,m.membership_status,s.display_name AS school_name " +
    "FROM accounts a JOIN gke_school_users m ON m.account_id=a.id JOIN gke_schools s ON s.id=m.school_id " +
    "WHERE a.id=? AND m.school_id=? LIMIT 1"
  ).bind(identity.accountId, identity.schoolId).first();

  if (!row ||
      row.account_status !== "active" ||
      row.membership_status !== "active" ||
      row.school_role !== identity.role ||
      row.auth_subject !== "test-harness:" + identity.accountId) return null;

  return row;
}

async function readTestSession(request, env, secret) {
  const token = cookieValue(request);
  if (!token || token.length > 4096) return null;
  const parts = token.split(".");
  if (parts.length !== 2 || !(await verify(parts[0], parts[1], secret))) return null;

  let claims;
  try {
    claims = JSON.parse(new TextDecoder().decode(fromBase64url(parts[0])));
  } catch {
    return null;
  }

  const hostname = new URL(request.url).hostname.toLowerCase();
  const identity = Object.values(TEST_IDENTITIES).find(item => item.accountId === claims.sub);
  if (!identity ||
      claims.iss !== "gke-preview-test-access" ||
      claims.aud !== hostname ||
      claims.school !== identity.schoolId ||
      claims.role !== identity.role ||
      !Number.isInteger(claims.exp) ||
      claims.exp <= Math.floor(Date.now() / 1000) ||
      claims.exp - claims.iat > COOKIE_TTL_SECONDS ||
      claims.iat > Math.floor(Date.now() / 1000) + 60) return null;

  const account = await identityRecord(env, identity);
  if (!account) return null;

  const session = await env.GKE_DB.prepare(
    "SELECT 1 AS active FROM auth_sessions WHERE token_hash=? AND account_id=? AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')"
  ).bind(await digest(token), identity.accountId).first();

  return session ? { identity, account, token } : null;
}

async function recordAudit(env, actorId, eventType, metadata) {
  await env.GKE_DB.prepare(
    "INSERT INTO audit_events(id,actor_account_id,event_type,entity_type,entity_id,event_metadata) VALUES(?,?,?,'preview_test_access',NULL,?)"
  ).bind(randomId(), actorId || null, eventType, JSON.stringify(metadata)).run();
}

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  const action = url.searchParams.get("action") || "me";

  if (!env.GKE_DB) return json({ error: "Preview test database is unavailable." }, 503);
  if (!previewGate(request, env)) return json({ error: "Preview test access is not enabled on this deployment." }, 404);

  const secret = String(env.GKE_PREVIEW_TEST_AUTH_SECRET || "");
  if (request.method === "GET" && action === "me") {
    const current = await readTestSession(request, env, secret);
    if (!current) return json({ authenticated: false });
    return json({
      authenticated: true,
      account: {
        id: current.account.id,
        name: current.account.display_name,
        email: current.account.email,
        schoolId: current.identity.schoolId,
        schoolName: current.account.school_name,
        role: current.identity.role,
        label: current.identity.label
      },
      expiresInSeconds: COOKIE_TTL_SECONDS
    });
  }

  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
  if (!sameOriginPost(request)) return json({ error: "Same-origin JSON request required." }, 403);

  if (action === "logout") {
    const current = await readTestSession(request, env, secret);
    if (current) {
      await env.GKE_DB.prepare("DELETE FROM auth_sessions WHERE token_hash=? AND account_id=?")
        .bind(await digest(current.token), current.identity.accountId).run();
      await recordAudit(env, current.identity.accountId, "preview_test_logout", {
        school_id: current.identity.schoolId,
        school_role: current.identity.role
      });
    }
    return json({ ok: true }, 200, { "set-cookie": clearCookie });
  }

  if (action !== "login") return json({ error: "Unknown preview test access action." }, 404);

  const body = await request.json().catch(() => null);
  const accessCode = String(body?.accessCode || "");
  const identityKey = String(body?.identityKey || "");
  const identity = TEST_IDENTITIES[identityKey];

  const ip = String(request.headers.get("CF-Connecting-IP") || "unknown");
  const ipHash = await digest(secret + ":ip:" + ip);
  const recentFailures = await env.GKE_DB.prepare(
    "SELECT COUNT(*) AS total FROM audit_events WHERE event_type='preview_test_auth_failed' " +
    "AND created_at>strftime('%Y-%m-%dT%H:%M:%fZ','now','-15 minutes') " +
    "AND json_extract(event_metadata,'$.ip_hash')=?"
  ).bind(ipHash).first();

  if (Number(recentFailures?.total || 0) >= 10) {
    return json({ error: "Too many unsuccessful preview access attempts. Wait 15 minutes before trying again." }, 429);
  }

  if (!identity || !constantTimeEqual(accessCode, secret)) {
    await recordAudit(env, null, "preview_test_auth_failed", { ip_hash: ipHash });
    return json({ error: "The preview access code or test identity is not valid." }, 403);
  }

  const account = await identityRecord(env, identity);
  if (!account) {
    await recordAudit(env, null, "preview_test_identity_unavailable", {
      identity_key: identityKey,
      account_id: identity.accountId
    });
    return json({ error: "This fixed synthetic identity is missing, inactive or has an unexpected school role. No session was created." }, 409);
  }

  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: "gke-preview-test-access",
    aud: url.hostname.toLowerCase(),
    sub: identity.accountId,
    school: identity.schoolId,
    role: identity.role,
    iat: now,
    exp: now + COOKIE_TTL_SECONDS,
    nonce: base64url(crypto.getRandomValues(new Uint8Array(24)))
  };
  const payload = base64url(enc.encode(JSON.stringify(claims)));
  const token = payload + "." + await sign(payload, secret);
  const tokenHash = await digest(token);

  await env.GKE_DB.prepare(
    "INSERT INTO auth_sessions(token_hash,account_id,expires_at,founder_mfa_verified) " +
    "VALUES(?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now','+4 hours'),0)"
  ).bind(tokenHash, identity.accountId).run();

  await recordAudit(env, identity.accountId, "preview_test_login", {
    school_id: identity.schoolId,
    school_role: identity.role,
    authentication: "preview_only_test_gateway"
  });

  return json({
    ok: true,
    message: "Preview test session created. This is not a Google or passkey sign-in.",
    account: {
      name: account.display_name,
      schoolName: account.school_name,
      role: identity.role,
      label: identity.label
    }
  }, 200, { "set-cookie": sessionCookie(token) });
}
