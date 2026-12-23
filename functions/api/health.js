const HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff"
};

const REQUIRED_TABLES = [
  "accounts", "account_roles", "author_profiles", "books", "articles",
  "article_books", "seller_profiles", "products", "orders",
  "affiliate_referrals", "financial_ledger", "audit_events",
  "imported_articles", "site_publications"
];

const reply = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: HEADERS });

export async function onRequestGet({ env }) {
  const ownerConfigured = Boolean(env && env.GKE_OWNER_TOKEN);
  if (!env || !env.GKE_DB) {
    return reply({
      service: "Global Knowledge Exchange API",
      status: "backend_not_configured",
      database: "not_connected",
      ownerAuthentication: ownerConfigured ? "configured" : "not_configured",
      note: "The production Pages environment needs the GKE_DB D1 binding."
    }, 503);
  }

  try {
    const probe = await env.GKE_DB.prepare("SELECT 1 AS ok").first();
    const result = await env.GKE_DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN (" +
      REQUIRED_TABLES.map(() => "?").join(",") + ")"
    ).bind(...REQUIRED_TABLES).all();
    const present = new Set((result.results || []).map(row => row.name));
    const missing = REQUIRED_TABLES.filter(name => !present.has(name));
    const ready = probe && probe.ok === 1 && missing.length === 0;

    return reply({
      service: "Global Knowledge Exchange API",
      status: ready ? "database_ready" : "database_schema_incomplete",
      database: ready ? "queryable" : "schema_incomplete",
      databaseProbe: probe && probe.ok === 1 ? "passed" : "failed",
      requiredTables: {
        expected: REQUIRED_TABLES.length,
        present: REQUIRED_TABLES.length - missing.length,
        missing
      },
      ownerAuthentication: ownerConfigured ? "secret_configured_not_tested" : "secret_not_configured",
      note: "This diagnostic verifies D1 query access and required table presence. It does not test owner-token validity, archive import, publication writes, payments or payouts."
    }, ready ? 200 : 503);
  } catch {
    return reply({
      service: "Global Knowledge Exchange API",
      status: "database_query_failed",
      database: "unavailable",
      ownerAuthentication: ownerConfigured ? "secret_configured_not_tested" : "secret_not_configured",
      note: "The D1 binding exists, but a database query failed. Check the production binding and database availability."
    }, 503);
  }
}
