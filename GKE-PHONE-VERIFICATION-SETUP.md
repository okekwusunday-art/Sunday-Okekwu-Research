# GKE telephone verification setup

## Registration policy

Every author/publisher and affiliate applicant must provide a mobile telephone number they personally control. The number is submitted in E.164 international format, including the country calling code (for example, `+234...` for Nigeria). GKE sends a one-time code by SMS. The application cannot be submitted until the code is verified.

A verified telephone number is a contact-control check. It is not proof of legal identity, business identity, bank-account ownership or eligibility for payouts. Those checks remain separate.

## Initial SMS provider: Termii

GKE uses Termii as its first SMS provider. The integration is server-side and does not expose provider credentials or OTPs to the browser. It sends OTP messages through Termii's transactional DND route, with a ten-minute expiry, a five-attempt limit, a 60-second resend wait and a maximum of five sends per number per hour.

Before live use:

1. Create or sign in to the GKE business account at Termii.
2. Complete any business verification and funding steps Termii requires.
3. Obtain the account-specific API base URL from the Termii dashboard.
4. Obtain the API key from Termii dashboard settings.
5. Register and obtain approval for a GKE sender ID (3–11 characters).
6. Ask Termii to activate the transactional DND route for OTP/security messages.
7. Test delivery on Nigerian networks and on each additional country GKE intends to open. Do not infer global availability from a country list or marketing coverage statement.
8. Add these values as Cloudflare Pages production secrets/environment variables. Never commit them to GitHub or paste them into a public issue:
   - `TERMII_API_KEY`
   - `TERMII_BASE_URL`
   - `TERMII_SENDER_ID`

The production health endpoint reports only whether these settings are present; it does not send a test SMS or expose their values.

## Security controls

- Phone numbers are validated as E.164 on the server.
- A unique database index prevents one telephone number from being used for multiple accounts.
- OTP values are generated on the server and stored only as a keyed digest using the Termii API key as the digest key.
- OTPs expire after ten minutes and are limited to five attempts.
- Resends are rate-limited by telephone number.
- A verified challenge is single-use and is consumed when the account application is created.
- Provider credentials remain server-side.
- GKE does not automatically grant publishing, affiliate, merchant or payout permissions after phone verification. Existing account review and separate financial verification remain in force.

## Future provider routing

Keep the application-facing verification interface provider-neutral. Termii is the initial provider, not a permanent lock-in. A second provider such as Africa's Talking or Twilio Verify may be added after country-specific delivery tests, price comparison, privacy/security review and a service agreement. A route must not be enabled in a country until SMS delivery and applicable telecom requirements have been checked.
