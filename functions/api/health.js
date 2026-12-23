const HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff"
};

export async function onRequestGet({ env }) {
  const configured = Boolean(env && env.GKE_DB);
  return new Response(JSON.stringify({
    service: "Global Knowledge Exchange API",
    status: configured ? "database_binding_detected" : "backend_not_configured",
    database: configured ? "binding_detected" : "not_connected",
    note: "This endpoint checks configuration only; it does not certify authentication, payments, or publishing workflows."
  }), { status: configured ? 200 : 503, headers: HEADERS });
}
