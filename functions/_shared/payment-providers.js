/**
 * GKE payment-provider abstraction.
 * Business modules depend on this contract, never on a provider SDK/API directly.
 * Only approved, configured providers can be selected for live collection.
 */
const clean = (value, max = 80) => String(value ?? "").trim().slice(0, max);

export async function listProviderCapabilities(env) {
  const db = env?.GKE_DB;
  if (!db) throw new Error("GKE database is unavailable.");

  const [providers, routes, nigeria] = await Promise.all([
    db.prepare("SELECT id,provider_name,provider_type,provider_status,secrets_configured,supported_countries_json,supported_collection_currencies_json,updated_at FROM gke_payment_providers ORDER BY provider_name").all(),
    db.prepare("SELECT id,route_name,service_type,origin_country,destination_country,collection_currency,settlement_currency,route_status,collection_provider_id,updated_at FROM gke_payment_routes ORDER BY route_name").all(),
    db.prepare("SELECT regulatory_status,checkout_enabled FROM gke_country_profiles WHERE country_code='NG'").first()
  ]);

  const safeProviders = (providers.results || []).map(row => {
    const name = clean(row.provider_name).toLowerCase();
    const secret = name === "paystack" ? clean(env.PAYSTACK_SECRET_KEY, 200) : "";
    const webhook = name === "paystack" ? clean(env.PAYSTACK_WEBHOOK_SECRET, 200) : "";
    const testConfigured = name === "paystack" && secret.startsWith("sk_test_") && Boolean(webhook);
    const liveConfigured = name === "paystack" && secret.startsWith("sk_live_") &&
      Boolean(webhook) && row.provider_status === "approved" &&
      Number(row.secrets_configured) === 1 && Number(nigeria?.checkout_enabled) === 1 &&
      nigeria?.regulatory_status === "approved";
    return {
      id: row.id,
      name: row.provider_name,
      type: row.provider_type,
      approvalStatus: row.provider_status,
      testModeReady: testConfigured,
      liveModeReady: liveConfigured,
      supportedCountries: parseArray(row.supported_countries_json),
      supportedCurrencies: parseArray(row.supported_collection_currencies_json),
      updatedAt: row.updated_at
    };
  });

  return {
    engine: "GKE Payment Engine",
    architecture: "provider-independent",
    liveCollectionEnabled: safeProviders.some(p => p.liveModeReady) &&
      (routes.results || []).some(r => r.route_status === "active"),
    testCollectionAvailable: safeProviders.some(p => p.testModeReady),
    country: {
      code: "NG",
      regulatoryStatus: nigeria?.regulatory_status || "not_configured",
      checkoutEnabled: Number(nigeria?.checkout_enabled) === 1
    },
    providers: safeProviders,
    routes: (routes.results || []).map(r => ({
      id: r.id,
      name: r.route_name,
      serviceType: r.service_type,
      originCountry: r.origin_country,
      destinationCountry: r.destination_country,
      collectionCurrency: r.collection_currency,
      settlementCurrency: r.settlement_currency,
      status: r.route_status,
      providerId: r.collection_provider_id,
      updatedAt: r.updated_at
    })),
    safeguards: {
      providerSecretsRemainServerSide: true,
      livePaymentsRequireProviderApproval: true,
      livePaymentsRequireCountryApproval: true,
      livePaymentsRequireActiveRoute: true,
      providerCanBeReplacedWithoutChangingBusinessModules: true
    }
  };
}

function parseArray(value) {
  try {
    const parsed = JSON.parse(String(value || "[]"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function resolveProviderAdapter(providerName) {
  const name = clean(providerName).toLowerCase();
  if (name === "paystack") return paystackAdapter;
  return null;
}

/**
 * Common provider adapter contract:
 * initialize({ env, amountMinor, currency, email, reference, callbackUrl, metadata })
 * verify({ env, reference })
 * verifyWebhook({ env, request, rawBody })
 */
const paystackAdapter = {
  name: "paystack",
  async initialize({ env, amountMinor, currency, email, reference, callbackUrl, metadata = {} }) {
    const secret = clean(env?.PAYSTACK_SECRET_KEY, 200);
    if (!secret) throw new Error("Paystack server credentials are not configured.");
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) throw new Error("Invalid payment amount.");
    const response = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: { authorization: "Bearer " + secret, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ amount: amountMinor, currency, email, reference, callback_url: callbackUrl, metadata })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.status !== true || !result.data?.authorization_url) {
      throw new Error(result.message || "Payment provider could not initialize checkout.");
    }
    return {
      provider: "paystack",
      providerReference: result.data.reference,
      authorizationUrl: result.data.authorization_url,
      accessCode: result.data.access_code || null
    };
  },
  async verify({ env, reference }) {
    const secret = clean(env?.PAYSTACK_SECRET_KEY, 200);
    if (!secret) throw new Error("Paystack server credentials are not configured.");
    const response = await fetch("https://api.paystack.co/transaction/verify/" + encodeURIComponent(reference), {
      headers: { authorization: "Bearer " + secret, accept: "application/json" }
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.status !== true || !result.data) {
      throw new Error(result.message || "Payment verification failed.");
    }
    return result.data;
  }
};
