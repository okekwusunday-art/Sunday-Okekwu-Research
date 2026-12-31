import { listProviderCapabilities } from "../_shared/payment-providers.js";

const headers = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff"
};
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers });

export async function onRequestGet({ env }) {
  if (!env?.GKE_DB) return json({ error: "GKE database is unavailable." }, 503);
  try {
    const capabilities = await listProviderCapabilities(env);
    return json({ ok: true, ...capabilities });
  } catch (error) {
    return json({ error: "Payment provider configuration could not be read.", detail: String(error?.message || "Database query failed.") }, 503);
  }
}
