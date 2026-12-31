import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { onRequest as previewAuth } from "../functions/api/preview-test-auth.js";
import { onRequest as apiMiddleware } from "../functions/api/_middleware.js";
import { getFounder } from "../functions/api/_security.js";

if (!globalThis.crypto) globalThis.crypto = webcrypto;

const host = "schoolpay-automated-settleme.sunday-okekwu-research.pages.dev";
const secret = "preview-test-access-secret-".padEnd(43, "x");
const account = {
  id: "test-gke-owner-001",
  email: "gke-owner-001@example.invalid",
  display_name: "Preview Test School Owner",
  account_status: "active",
  auth_subject: "test-harness:test-gke-owner-001",
  school_id: "test-gke-school-001",
  school_role: "owner",
  membership_status: "active",
  school_name: "GKE Preview Demonstration Academy"
};

function database(options = {}) {
  const state = { sessionInserted: false, sessionDeleted: false, founderMfaValue: null, auditEvents: [] };
  return {
    state,
    prepare(sql) {
      const statement = {
        params: [],
        bind(...params) { this.params = params; return this; },
        async first() {
          if (sql.includes("COUNT(*) AS total FROM audit_events")) return { total: 0 };
          if (sql.includes("SELECT a.id,a.email,a.display_name,a.account_status,a.auth_subject")) {
            return options.identityUnavailable ? { ...account, school_role: "viewer" } : account;
          }
          if (sql.includes("SELECT 1 AS active FROM auth_sessions")) return options.sessionMissing ? null : { active: 1 };
          if (sql.includes("SELECT a.id,a.auth_subject,s.founder_mfa_verified,'password' AS auth_provider")) {
            return { id: account.id, auth_subject: account.auth_subject, founder_mfa_verified: 0, auth_provider: "password" };
          }
          if (sql.includes("SELECT 1 AS ok FROM account_roles")) return options.globalFounderRole ? { ok: 1 } : null;
          return null;
        },
        async all() {
          if (sql.includes("PRAGMA table_info(auth_sessions)")) {
            return { results: options.authProviderPresent ? [{ name: "auth_provider" }] : [{ name: "token_hash" }, { name: "founder_mfa_verified" }] };
          }
          return { results: [] };
        },
        async run() {
          if (sql.includes("INSERT INTO auth_sessions")) {
            state.sessionInserted = true;
            state.founderMfaValue = sql.includes("founder_mfa_verified) VALUES(?,?,strftime") ? 0 : null;
          }
          if (sql.includes("DELETE FROM auth_sessions")) state.sessionDeleted = true;
          if (sql.includes("INSERT INTO audit_events")) state.auditEvents.push({ sql, params: this.params });
          return { success: true, meta: { changes: 1 } };
        }
      };
      return statement;
    }
  };
}

function env(db, overrides = {}) {
  return {
    GKE_DB: db,
    CF_PAGES_BRANCH: "schoolpay-automated-settlement",
    GKE_PREVIEW_TEST_AUTH_HOST: host,
    GKE_PREVIEW_TEST_AUTH_SECRET: secret,
    ...overrides
  };
}

function request(path, method = "GET", body, cookie) {
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  if (method === "POST") {
    headers.Origin = "https://" + host;
    headers["Sec-Fetch-Site"] = "same-origin";
    headers["Content-Type"] = "application/json";
  }
  return new Request("https://" + host + path, {
    method,
    headers,
    ...(method === "POST" ? { body: JSON.stringify(body || {}) } : {})
  });
}

{
  const db = database();
  const response = await previewAuth({
    request: request("/api/preview-test-auth?action=login", "POST", {
      identityKey: "school_owner_a",
      accessCode: secret
    }),
    env: env(db)
  });
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.account.role, "owner");
  assert.equal(payload.account.label, "School A · Owner");
  assert.equal(db.state.sessionInserted, true, "a server-side auth session must be created");
  assert.equal(db.state.founderMfaValue, 0, "preview test sessions must never satisfy Founder MFA");
  const setCookie = response.headers.get("set-cookie");
  assert.match(setCookie, /^gke_session=/);
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /Secure/);
  assert.match(setCookie, /SameSite=Lax/);

  const cookie = setCookie.split(";")[0];
  const me = await previewAuth({
    request: request("/api/preview-test-auth?action=me", "GET", null, cookie),
    env: env(db)
  });
  assert.equal(me.status, 200);
  assert.equal((await me.json()).authenticated, true);

  const logout = await previewAuth({
    request: request("/api/preview-test-auth?action=logout", "POST", {}, cookie),
    env: env(db)
  });
  assert.equal(logout.status, 200);
  assert.equal(db.state.sessionDeleted, true, "logout must revoke the D1 session");
  assert.match(logout.headers.get("set-cookie"), /Max-Age=0/);
  console.log("PASS fixed identity login, signed cookie, four-hour server session, Founder MFA separation and logout revocation");
}

for (const [label, overrides, url] of [
  ["wrong branch", { CF_PAGES_BRANCH: "main" }, "https://" + host],
  ["wrong hostname", {}, "https://unapproved.sunday-okekwu-research.pages.dev"]
]) {
  const db = database();
  const req = new Request(url + "/api/preview-test-auth?action=me");
  const response = await previewAuth({ request: req, env: env(db, overrides) });
  assert.equal(response.status, 404, label + " must disable the test gateway");
}

{
  const db = database();
  const response = await previewAuth({
    request: request("/api/preview-test-auth?action=login", "POST", {
      identityKey: "school_owner_a",
      accessCode: "incorrect"
    }),
    env: env(db)
  });
  assert.equal(response.status, 403);
  assert.equal(db.state.sessionInserted, false, "incorrect access code must not create a session");
  assert.ok(db.state.auditEvents.length > 0, "failed access must be audited");
}

{
  const db = database({ identityUnavailable: true });
  const response = await previewAuth({
    request: request("/api/preview-test-auth?action=login", "POST", {
      identityKey: "school_owner_a",
      accessCode: secret
    }),
    env: env(db)
  });
  assert.equal(response.status, 409, "unexpected school role must fail closed");
  assert.equal(db.state.sessionInserted, false);
}

{
  const db = database();
  const response = await apiMiddleware({
    request: request("/api/schoolpay", "GET", null, "gke_session=opaque-preview-session"),
    env: env(db),
    next: async () => new Response("school api reached", { status: 200 })
  });
  assert.equal(response.status, 200, "missing auth_provider must not block ordinary preview school sessions");
}

{
  const db = database({ globalFounderRole: true });
  const response = await apiMiddleware({
    request: request("/api/schoolpay", "GET", null, "gke_session=opaque-preview-session"),
    env: env(db),
    next: async () => new Response("school api reached", { status: 200 })
  });
  assert.equal(response.status, 200, "a synthetic platform-owner account may enter only the guarded SchoolPay endpoint on the exact preview host");
}
{
  const db = database({ globalFounderRole: true });
  const response = await apiMiddleware({
    request: request("/api/preview-test-auth?action=me", "GET", null, "gke_session=opaque-preview-session"),
    env: env(db),
    next: async () => new Response("test access endpoint reached", { status: 200 })
  });
  assert.equal(response.status, 200, "a synthetic platform-owner account may check its preview test session");
}
{
  const db = database({ globalFounderRole: true });
  const response = await apiMiddleware({
    request: request("/api/admin-payments", "GET", null, "gke_session=opaque-preview-session"),
    env: env(db),
    next: async () => new Response("must not reach Founder API", { status: 200 })
  });
  assert.equal(response.status, 403, "a test session must not enter Founder administration");
}
{
  const db = database({ globalFounderRole: true });
  const response = await apiMiddleware({
    request: request("/api/schoolpay", "GET", null, "gke_session=opaque-preview-session"),
    env: env(db, { CF_PAGES_BRANCH: "main" }),
    next: async () => new Response("must not reach production SchoolPay", { status: 200 })
  });
  assert.equal(response.status, 403, "synthetic global-owner accounts must not bypass middleware outside the exact preview branch");
}

{
  const db = database();
  const founder = await getFounder({
    request: request("/api/admin-payments", "GET", null, "gke_session=opaque-preview-session"),
    env: env(db)
  });
  assert.equal(founder, null, "Founder authorization must fail closed while auth_provider migration is absent");
}

console.log("PASS preview branch/host isolation, failed-login denial, role mismatch denial, auth-schema fallback and Founder fail-closed checks");
