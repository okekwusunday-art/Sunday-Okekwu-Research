const HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff"
};

const REQUIRED_TABLES = [
  "accounts",
  "account_roles",
  "author_profiles",
  "books",
  "articles",
  "article_books",
  "seller_profiles",
  "products",
  "orders",
  "affiliate_referrals",
  "financial_ledger",
  "audit_events",
  "imported_articles",
  "site_publications",
  "password_credentials",
  "auth_sessions",
  "support_tickets",
  "account_reviews",
  "affiliate_codes",
  "affiliate_clicks",
  "password_reset_tokens",
  "founder_email_codes",
  "platform_settings",
  "publication_orders",
  "payment_webhook_events",
  "gke_country_profiles",
  "gke_payment_providers",
  "gke_payment_routes",
  "gke_commission_policies",
  "gke_beneficiaries",
  "gke_verification_cases",
  "gke_settlement_requests",
  "gke_personal_transfers",
  "gke_ledger_transactions",
  "gke_ledger_entries",
  "gke_digital_asset_controls",
  "gke_compliance_events",
  "phone_verification_challenges",
  "gke_marketplace_commission_tiers",
  "gke_marketplace_wallet_entries",
  "gke_marketplace_withdrawals",
  "gke_identity_verifications",
  "gke_local_providers",
  "gke_marketplace_product_reviews",
  "gke_marketplace_media_assets"
];

const CORE_TABLES = [
  "accounts",
  "account_roles",
  "password_credentials",
  "auth_sessions",
  "founder_email_codes",
  "audit_events",
  "support_tickets",
  "articles",
  "books",
  "site_publications",
  "imported_articles",
  "products",
  "seller_profiles",
  "orders",
  "financial_ledger",
  "account_reviews",
  "affiliate_codes",
  "affiliate_clicks",
  "password_reset_tokens",
  "platform_settings"
];

const reply = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: HEADERS });

export async function onRequestGet({ env }) {
  const founderEmailConfigured = Boolean(env && (env.GKE_FOUNDER_EMAIL || "okekwusunday@gmail.com"));
  const cloudflareEmailBindingConfigured = Boolean(
    env && env.EMAIL && typeof env.EMAIL.send === "function"
  );
  const resendConfigured = Boolean(
    env && typeof env.RESEND_API_KEY === "string" && env.RESEND_API_KEY.trim()
  );
  const emailProviderConfigured = cloudflareEmailBindingConfigured || resendConfigured;
  const emailSender = String(env && env.GKE_EMAIL_FROM || "").trim();
  const emailSenderConfigured = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailSender);

  if (!env || !env.GKE_DB) {
    return reply({
      service: "Global Knowledge Exchange API",
      status: "backend_not_configured",
      database: "not_connected",
      founderEmailAuthentication: founderEmailConfigured ? "designated_email_configured" : "not_configured",
      runtimeConfiguration: { d1Binding: "missing" },
      deployment: {
        branch: env && env.CF_PAGES_BRANCH || "unknown",
        commit: env && env.CF_PAGES_COMMIT_SHA || "unknown"
      },
      diagnosticCode: "D1_BINDING_MISSING",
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
    const missingCore = CORE_TABLES.filter(name => !present.has(name));
    // Core authentication and administration can be healthy while optional marketplace,
    // settlement, verification and media modules are still awaiting their migrations.
    const ready = probe && probe.ok === 1 && missingCore.length === 0;

    let emailProviderStatus = "missing";
    if (cloudflareEmailBindingConfigured) emailProviderStatus = "cloudflare_binding_available_not_delivery_tested";
    else if (resendConfigured) emailProviderStatus = "resend_key_available_not_delivery_tested";

    return reply({
      service: "Global Knowledge Exchange API",
      status: ready ? (missing.length ? "database_core_ready_modules_incomplete" : "database_ready") : "database_core_schema_incomplete",
      database: ready ? "core_queryable" : "core_schema_incomplete",
      databaseProbe: probe && probe.ok === 1 ? "passed" : "failed",
      coreRequiredTables: {
        expected: CORE_TABLES.length,
        present: CORE_TABLES.length - missingCore.length,
        missing: missingCore
      },
      requiredTables: {
        expected: REQUIRED_TABLES.length,
        present: REQUIRED_TABLES.length - missing.length,
        missing,
        note: "The full list includes optional modules that may be unavailable until their migrations are applied."
      },
      founderEmailAuthentication: founderEmailConfigured ? "designated_email_configured" : "not_configured",
      runtimeConfiguration: {
        founderEmail: founderEmailConfigured ? "available" : "missing",
        googleOAuth: env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? "configured" : "missing",
        openAiApiKey: env.OPENAI_API_KEY ? "available" : "missing",
        turnstileSiteKey: env.TURNSTILE_SITE_KEY ? "available" : "missing",
        turnstileSecretKey: env.TURNSTILE_SECRET_KEY ? "available" : "missing",
        transactionalEmailProvider: emailProviderStatus,
        transactionalEmailSender: emailSenderConfigured ? "sender_address_present_domain_not_verified" : "missing",
        phoneVerificationProvider: env.TERMII_API_KEY && env.TERMII_BASE_URL && env.TERMII_SENDER_ID ? "termii_configured_not_delivery_tested" : "termii_missing",
        paystackMode: String(env.PAYSTACK_SECRET_KEY || "").startsWith("sk_test_") ? "test" : String(env.PAYSTACK_SECRET_KEY || "").startsWith("sk_live_") ? "live" : "missing_or_unrecognised",
        marketplaceMediaStorage: env.GKE_MEDIA ? "configured" : "missing"
      },
      deployment: {
        branch: env.CF_PAGES_BRANCH || "unknown",
        commit: env.CF_PAGES_COMMIT_SHA || "unknown"
      },
      note: "HTTP 200 means core authentication and administration tables are queryable. Optional modules are reported separately and may still require migrations. Email provider presence does not prove sender-domain authorisation or successful delivery. No secret values are returned and no email or SMS is sent by this diagnostic."
    }, ready ? 200 : 503);
  } catch (error) {
    const errorName = error && typeof error.name === "string"
      ? error.name.replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 60)
      : "UnknownError";
    const rawCode = error && (error.code || error.cause && error.cause.code);
    const errorCode = typeof rawCode === "string"
      ? rawCode.replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 60)
      : null;
    return reply({
      service: "Global Knowledge Exchange API",
      status: "database_query_failed",
      database: "unavailable",
      founderEmailAuthentication: founderEmailConfigured ? "designated_email_configured" : "not_configured",
      runtimeConfiguration: { d1Binding: "present_but_query_failed" },
      deployment: {
        branch: env.CF_PAGES_BRANCH || "unknown",
        commit: env.CF_PAGES_COMMIT_SHA || "unknown"
      },
      diagnosticCode: "D1_QUERY_FAILED",
      databaseError: { name: errorName, code: errorCode },
      note: "The D1 binding exists, but a database query failed. The error name and code are provided for diagnosis; secret values and raw database messages are withheld."
    }, 503);
  }
}
