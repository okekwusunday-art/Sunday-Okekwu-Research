from pathlib import Path

API = Path("functions/api")
security = (API / "_security.js").read_text(encoding="utf-8")
middleware = (API / "_middleware.js").read_text(encoding="utf-8")
auth = (API / "auth.js").read_text(encoding="utf-8")

# Shared founder authorization must bind the session to the active, exact
# founder Google account and an administrative role.
for required in (
    "s.founder_mfa_verified = 1",
    "a.account_status = 'active'",
    "lower(a.email) = ?",
    "a.auth_subject LIKE 'google:%'",
    "role IN ('owner','administrator')",
):
    assert required in security, f"Founder authorization is missing: {required}"

# Every legacy token-based administrative route must now use the shared
# verified Google session guard.
for name in ("articles.js", "import.js", "import-xml.js", "publications.js", "articles/import.js", "articles/publish.js"):
    source = (API / name).read_text(encoding="utf-8")
    expected_import = 'from "../_security.js"' if name.startswith("articles/") else 'from "./_security.js"'
    assert expected_import in source, f"{name} does not use shared security"
    assert "getFounder" in source, f"{name} does not verify a founder session"
    assert "GKE_OWNER_TOKEN" not in source and "x-owner-token" not in source, (
        f"{name} still accepts the legacy owner token"
    )

# Mutating endpoints must reject missing, cross-origin and cross-site requests.
assert 'if (!origin || origin !== expected) return false;' in security
assert 'fetchSite !== "same-origin"' in security
for name in ("import.js", "import-xml.js", "publications.js", "articles/import.js", "articles/publish.js"):
    source = (API / name).read_text(encoding="utf-8")
    assert "isSameOriginRequest(request)" in source, f"{name} lacks strict origin validation"

# The public AI endpoint imports and applies the shared origin guard.
ai = (API / "ai.js").read_text(encoding="utf-8")
assert 'import { isSameOriginRequest } from "./_security.js";' in ai, "AI endpoint is missing the origin-guard import"
assert "if (!isSameOriginRequest(request))" in ai, "AI endpoint does not enforce same-origin requests"

# Public payment confirmation must not disclose buyer email or internal payout splits.
paystack = (API / "paystack.js").read_text(encoding="utf-8")
assert "email:order.buyer_email" not in paystack, "Public payment verification exposes buyer email"
assert "publisherAmountMinor:order.publisher_amount_minor" not in paystack, "Public payment verification exposes publisher payout"
assert "platformFeeMinor:order.platform_fee_minor" not in paystack, "Public payment verification exposes internal platform fee"
assert 'data.status==="failed"||data.status==="abandoned"' in paystack, "Provider-confirmed failed payments are not reconciled"
assert 'event.event==="charge.failed"' in paystack, "Failed Paystack webhook events are not processed"
assert 'provider.provider_status!=="approved"' in paystack and 'Number(provider.secrets_configured)!==1' in paystack and 'checkout_enabled' in paystack, "Paystack checkout is not gated on provider approval and readiness"
health = (API / "health.js").read_text(encoding="utf-8")
assert "paystackSecretKey" in health and "paystackWebhookSigningSecret" in health and "nigeriaOnlineCheckout" in health, "Health diagnostic omits non-secret payment readiness"

# Browser mutation endpoints use a strict same-origin check; provider webhooks remain server-to-server.
for name in ("auth.js", "admin.js", "support-ai.js", "schoolpay.js", "schoolpay-parent.js", "support.js", "paystack.js", "ai.js"):
    source = (API / name).read_text(encoding="utf-8")
    assert "isSameOriginRequest" in source, f"{name} lacks same-origin request protection"

# No API route may accept the retired shared owner-token credential.
for path in API.rglob("*.js"):
    source = path.read_text(encoding="utf-8")
    assert "GKE_OWNER_TOKEN" not in source and "x-owner-token" not in source, (
        f"{path} still contains the retired owner-token credential"
    )

# Migration interfaces must not ask users to maintain a second administrator credential.
for path in (Path("migration.html"), Path("assets/js/migration.js"), Path("assets/js/wordpress-xml-import.js")):
    source = path.read_text(encoding="utf-8")
    assert "x-owner-token" not in source and "GKE_OWNER_TOKEN" not in source and "ownerToken" not in source, (
        f"{path} still exposes the legacy owner key"
    )

# Existing founder admin APIs must require a verified session and role.
for name in ("admin.js", "admin-sales.js", "admin-schoolpay.js", "admin-payments.js", "support-ai.js", "submissions.js"):
    source = (API / name).read_text(encoding="utf-8")
    if name in ("admin.js", "admin-sales.js", "admin-schoolpay.js", "admin-payments.js", "support-ai.js"): 
        assert "getFounder(ctx)" in source, f"{name} does not use the shared exact Founder identity guard"
    elif name == "submissions.js":
        assert "getFounder(ctx)" in source, "submissions.js does not use the shared exact Founder identity guard"
        assert '["owner","administrator"]' in source, "submissions.js does not enforce an administrator role"
    else:
        assert "founder_mfa_verified=1" in source or "founder_mfa_verified = 1" in source, f"{name} does not require founder-verified session state"
        assert "role IN" in source, f"{name} does not enforce an administrator role"

# Harden API responses against MIME sniffing, framing, referrer leakage and caching.
for header in ("Cache-Control", "X-Content-Type-Options", "X-Frame-Options", "Referrer-Policy", "Permissions-Policy", "Content-Security-Policy"):
    assert header in middleware, f"API middleware omits {header}"

# Static pages receive anti-framing, MIME, referrer and transport security headers.
page_headers = Path("_headers").read_text(encoding="utf-8")
for header in ("X-Content-Type-Options", "X-Frame-Options", "Referrer-Policy", "Permissions-Policy", "Cross-Origin-Opener-Policy", "Strict-Transport-Security"):
    assert header in page_headers, f"Static page security headers omit {header}"

# Founder sessions are HttpOnly, Secure, SameSite and expire after 24 hours.
assert "HttpOnly" in auth and "Secure" in auth and "SameSite=Lax" in auth
assert "Max-Age=86400" in auth and "+1 day" in auth, "New session lifetime is not 24 hours"

print("PASS founder Google identity, role, session and legacy-token security gates")
print("PASS same-origin mutation controls and API response security headers")
print("PASS 24-hour HttpOnly Secure founder session policy")
