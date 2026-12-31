import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { onRequest } from "../functions/api/schoolpay.js";

if (!globalThis.crypto) globalThis.crypto = webcrypto;

const token = "gke-preview-rbac-test-session-token-2026";
const accountRecord = {
  id: "test-account-1",
  email: "schoolpay-rbac-test@example.invalid",
  display_name: "SchoolPay RBAC Test"
};
const schoolRecord = {
  id: "test-school-1",
  school_code: "GKS-TEST0001",
  display_name: "RBAC Test School",
  legal_name: "RBAC Test School Ltd",
  country_code: "NG",
  state_region: "Lagos",
  address: "",
  contact_email: accountRecord.email,
  contact_phone: "+2348000000000",
  verification_status: "pending",
  operating_status: "setup",
  school_role: "owner"
};

function mockEnv(role, options = {}) {
  const staffRows = [{ account_id: "test-account-2", school_role: "registrar", membership_status: "active", display_name: "Test Registrar", email: "registrar@example.invalid" }];
  const activityRows = [{ id: "event-1", event_type: "school_created", entity_type: "school", entity_id: "test-school-1", metadata_json: "{}", created_at: "2026-01-01T00:00:00Z", actor_name: "Test Owner", actor_email: accountRecord.email }];
  return {
    GKE_DB: {
      prepare(sql) {
        const statement = {
          params: [],
          bind(...params) { this.params = params; return this; },
          async first() {
            if (sql.includes("FROM auth_sessions s JOIN accounts a")) return accountRecord;
            if (sql.includes("SELECT school_role FROM gke_school_users")) {
              return options.noMembership ? null : (role ? { school_role: role } : null);
            }
            return null;
          },
          async all() {
            if (sql.includes("FROM gke_school_users m JOIN gke_schools s")) {
              return { results: options.noSchool ? [] : [schoolRecord] };
            }
            if (sql.includes("SELECT m.account_id,m.school_role")) return { results: staffRows };
            if (sql.includes("SELECT e.id,e.event_type")) return { results: activityRows };
            return { results: [] };
          },
          async run() { return { success: true, meta: { changes: 1 } }; }
        };
        return statement;
      },
      async batch() { return []; }
    }
  };
}

async function request({ role, method = "POST", body = {}, options = {}, url = "https://preview.example.invalid/api/schoolpay" }) {
  const headers = {
    Cookie: "gke_session=" + token,
    Origin: "https://preview.example.invalid",
    "Sec-Fetch-Site": "same-origin",
    "Content-Type": "application/json"
  };
  const init = { method, headers };
  if (method !== "GET") init.body = JSON.stringify(body);
  const req = new Request(url, init);
  const response = await onRequest({ request: req, env: mockEnv(role, options) });
  return { response, payload: await response.json() };
}

const denied = [
  ["administrator", "create-gke-settlement-plan"],
  ["administrator", "initiate-school-bank-mandate"],
  ["registrar", "submit-gke-remittance"],
  ["bursar", "submit-collection-account"],
  ["bursar", "verify-guardian"],
  ["registrar", "update-dispute"],
  ["registrar", "record-offline-payment"],
  ["registrar", "assess-fees"],
  ["registrar", "create-fee"],
  ["bursar", "create-fee"],
  ["bursar", "create-class"],
  ["bursar", "create-term"],
  ["bursar", "add-student"],
  ["bursar", "edit-school-record"]
];

for (const [role, action] of denied) {
  const body = { action, schoolId: "test-school-1", recordType: "student", recordId: "student-1" };
  const { response } = await request({ role, body });
  assert.equal(response.status, 403, role + " must be denied for " + action);
}

for (const role of ["registrar","bursar"]) {
  const { response } = await request({ role, body: { action: "edit-school-record", schoolId: "test-school-1", recordType: "fee", recordId: "fee-1" } });
  assert.equal(response.status, 403, role + " must not edit school fee configuration");
}

for (const role of ["viewer", null]) {
  const { response } = await request({ role, body: { action: "create-class", schoolId: "test-school-1" } });
  assert.equal(response.status, 403, "viewer or missing membership must be denied");
}

{
  const { response } = await request({ role: "owner", options: { noMembership: true }, body: { action: "create-class", schoolId: "other-school" } });
  assert.equal(response.status, 403, "cross-school membership must be denied");
}

{
  const { response, payload } = await request({ role: "owner", method: "GET", url: "https://preview.example.invalid/api/schoolpay?schoolId=test-school-1" });
  assert.equal(response.status, 200);
  assert.equal(payload.schoolUsers.length, 1, "owner should receive staff register data");
  assert.equal(payload.activityEvents.length, 1, "owner should receive activity register data");
}

{
  const { response, payload } = await request({ role: "bursar", method: "GET", url: "https://preview.example.invalid/api/schoolpay?schoolId=test-school-1" });
  assert.equal(response.status, 200);
  assert.equal(payload.schoolUsers.length, 0, "bursar must not receive staff register data");
  assert.equal(payload.activityEvents.length, 0, "bursar must not receive owner activity register data");
}

console.log("PASS SchoolPay RBAC regression tests: privileged actions, fee-configuration restrictions, viewer denial, tenant boundary, owner-only registers");
