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
  "founder_passkeys",
  "founder_auth_flows"
];

const OPTIONAL_MODULE_TABLES = ["gke_schools","gke_school_users","gke_school_terms","gke_school_classes","gke_school_fee_items","gke_students","gke_student_access_codes","gke_student_guardians","gke_student_fee_assessments","gke_school_payment_orders","gke_school_payment_events","gke_student_ledger_entries","gke_school_audit_events","gke_school_bank_accounts","gke_school_settlements","gke_school_disputes","gke_school_fee_adjustments","gke_schoolpay_parent_access_limits","gke_school_service_charge_obligations","gke_school_service_charge_receipts","gke_affiliate_commissions","gke_school_service_charge_schedules","gke_school_debit_mandates","gke_school_service_charge_plans","gke_school_service_charge_instalments","gke_school_debit_attempts","gke_schoolpay_affiliate_subaccounts","gke_schoolpay_affiliate_split_records"];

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
    const sessionColumnResult = await env.GKE_DB.prepare("PRAGMA table_info(auth_sessions)").all();
    const founderMfaColumnPresent = (sessionColumnResult.results || []).some(column => column.name === "founder_mfa_verified");
    const moduleResult = await env.GKE_DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN (" + OPTIONAL_MODULE_TABLES.map(() => "?").join(",") + ")").bind(...OPTIONAL_MODULE_TABLES).all();
    const modulePresent = new Set((moduleResult.results || []).map(row => row.name));
    const missingSchoolPay = OPTIONAL_MODULE_TABLES.filter(name => !modulePresent.has(name));
    const authProviderColumnPresent = (sessionColumnResult.results || []).some(column => column.name === "auth_provider");
    const paymentEventColumnResult = await env.GKE_DB.prepare("PRAGMA table_info(gke_school_payment_events)").all();
    const paymentEventColumns = new Set((paymentEventColumnResult.results || []).map(column => column.name));
    const requiredWebhookRetryColumns = ["processing_status", "processed_at", "last_error"];
    const missingWebhookRetryColumns = requiredWebhookRetryColumns.filter(name => !paymentEventColumns.has(name));
    const schoolPayReady = missingSchoolPay.length === 0 && missingWebhookRetryColumns.length === 0;
    const paystackProvider = await env.GKE_DB.prepare("SELECT provider_status,secrets_configured FROM gke_payment_providers WHERE lower(provider_name)='paystack' LIMIT 1").first();
    const nigeriaCheckout = await env.GKE_DB.prepare("SELECT checkout_enabled FROM gke_country_profiles WHERE country_code='NG'").first();
    const ready = probe && probe.ok === 1 && missing.length === 0 && founderMfaColumnPresent;

    let emailProviderStatus = "missing";
    if (cloudflareEmailBindingConfigured) emailProviderStatus = "cloudflare_binding_available_not_delivery_tested";
    else if (resendConfigured) emailProviderStatus = "resend_key_available_not_delivery_tested";

    return reply({
      service: "Global Knowledge Exchange API",
      status: ready ? "database_ready" : "database_schema_incomplete",
      database: ready ? "queryable" : "schema_incomplete",
      databaseProbe: probe && probe.ok === 1 ? "passed" : "failed",
      requiredTables: {
        expected: REQUIRED_TABLES.length,
        present: REQUIRED_TABLES.length - missing.length,
        missing,
        founderMfaColumnPresent
      },
      modules: { schoolPay: { status: schoolPayReady ? "ready" : "migration_required", expectedTables: OPTIONAL_MODULE_TABLES.length, presentTables: OPTIONAL_MODULE_TABLES.length - missingSchoolPay.length, missingTables: missingSchoolPay, webhookRetryColumnsPresent: missingWebhookRetryColumns.length === 0, missingWebhookRetryColumns }, authentication: { status: authProviderColumnPresent ? "schema_ready" : "migration_required", authProviderColumnPresent } },
      founderEmailAuthentication: founderEmailConfigured ? "designated_email_configured" : "not_configured",
      runtimeConfiguration: {
        founderEmail: founderEmailConfigured ? "available" : "missing",
        googleOAuth: env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? "configured" : "missing",
        openAiApiKey: env.OPENAI_API_KEY ? "available" : "missing",
        workersAiBinding: env.AI && typeof env.AI.run === "function" ? "available" : "missing",
        aiProvider: env.OPENAI_API_KEY ? "openai" : env.AI && typeof env.AI.run === "function" ? "cloudflare_workers_ai" : "missing",
        turnstileSiteKey: env.TURNSTILE_SITE_KEY ? "available" : "missing",
        turnstileSecretKey: env.TURNSTILE_SECRET_KEY ? "available" : "missing",
        transactionalEmailProvider: emailProviderStatus,
        transactionalEmailSender: emailSenderConfigured ? "sender_address_present_domain_not_verified" : "missing",
        phoneVerificationProvider: env.TERMII_API_KEY && env.TERMII_BASE_URL && env.TERMII_SENDER_ID ? "termii_configured_not_delivery_tested" : "termii_missing",
        paystackSecretKey: env.PAYSTACK_SECRET_KEY ? "configured" : "missing",
        paystackWebhookSigningSecret: env.PAYSTACK_WEBHOOK_SECRET ? "configured" : "missing",
        paystackDirectDebit: String(env.GKE_SCHOOLPAY_DIRECT_DEBIT_ENABLED||"").toLowerCase()==="true" ? "enabled" : "disabled_pending_provider_approval",
        paystackSchoolpayAutoDebit: String(env.GKE_SCHOOLPAY_AUTODEBIT_ENABLED||"").toLowerCase()==="true" ? "enabled" : "disabled_pending_provider_approval",
        paystackSchoolpayAffiliateSplit: String(env.GKE_SCHOOLPAY_AFFILIATE_SPLIT_ENABLED||"").toLowerCase()==="true" ? "enabled" : "disabled_pending_provider_approval",
        paystackProviderStatus: paystackProvider ? paystackProvider.provider_status : "not_registered",
        paystackProviderSecretsFlag: paystackProvider && Number(paystackProvider.secrets_configured) === 1 ? "configured" : "not_configured",
        nigeriaOnlineCheckout: nigeriaCheckout && Number(nigeriaCheckout.checkout_enabled) === 1 ? "enabled" : "disabled"
      },
      deployment: {
        branch: env.CF_PAGES_BRANCH || "unknown",
        commit: env.CF_PAGES_COMMIT_SHA || "unknown"
      },
      note: "database_ready confirms the core platform schema only. SchoolPay module and authentication schema readiness are reported separately. Runtime configuration presence does not prove provider approval, email delivery or successful payment settlement. No secret values are returned and no email or SMS is sent by this diagnostic."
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
