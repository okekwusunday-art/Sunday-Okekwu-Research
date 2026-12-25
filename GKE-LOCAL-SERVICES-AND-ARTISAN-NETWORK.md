# GKE Local — Local Services and Artisan Network
**Product design specification | 25 December 2026**

## 1. Purpose and positioning

GKE Local is a location-aware service-discovery and business-opportunity network connecting people who need practical work done with artisans, technicians, independent professionals, mobile service operators and small local businesses.

It is a distinct GKE division. It is not merely a classified-advertising page and it is not the same transaction model as the books and products marketplace.

The core proposition is: **find a capable service provider near the place where the work is needed, understand what they do, and contact them directly.**

It serves both customers who need a service, including people stranded in unfamiliar towns or travelling between states, and artisans and small enterprises that need visibility, customers and a credible digital record of their work.

## 2. Core use case: roadside breakdown

A driver travelling from Lagos towards Kogi experiences a vehicle breakdown in an unfamiliar town.

1. The driver opens GKE Local.
2. The driver allows device location access, or enters the current state, LGA, town or community manually.
3. The driver selects Mechanic → Roadside vehicle repair.
4. GKE searches active provider listings around that location.
5. The driver sees the closest relevant providers, distance, service coverage, mobile/roadside capability, working status, indicative call-out fee and verified contact methods.
6. The driver calls, opens WhatsApp or emails the provider.
7. The driver and provider agree the call-out fee, inspection, parts and labour before work begins.
8. After the service, the customer may submit feedback linked to the service interaction.

A mechanic who only works from a fixed workshop must not be presented as a roadside-response provider. Listings must distinguish workshop-only, mobile/home-visit and roadside assistance.

## 3. Service categories

Start with broad categories and searchable specialisations. The taxonomy must be editable by GKE administrators so it can expand without a code rewrite.

### Vehicle and transport
- Motor mechanics: engine, transmission, diagnostics, electrical faults.
- Auto electricians, battery technicians and vehicle AC technicians.
- Tyre repair, vulcanising, wheel alignment and roadside tyre assistance.
- Panel beaters, spray painters, towing and recovery.
- Motorcycle and tricycle mechanics.
- Dispatch riders, courier operators and local delivery businesses.

### Construction, installation and repairs
- Electricians, plumbers, welders, fabricators.
- Carpenters, furniture makers, roofers, tilers and masons.
- Painters, POP/ceiling installers, aluminium and glass workers.
- Solar, inverter, generator and appliance technicians.
- CCTV, networking and other approved installation services.

### Clothing and personal services
- Tailors, fashion designers, garment repair and alterations.
- Shoemakers, leather workers, laundry and dry cleaning.
- Barbers, hairdressers, makeup artists and event service providers.

### Home, office and business services
- Cleaners, fumigators/pest-control operators, movers and relocation providers.
- Phone and computer repairers, IT support and business equipment repair.
- Caterers, cooks, decorators, photographers and event suppliers.
- Other lawful trades and independent professional services.

Some categories may require specific licences, permits or professional credentials. GKE must not represent an unverified provider as licensed.

## 4. Provider registration and professional profile

A provider profile should be a practical business asset and work portfolio, not a minimal classified advert.

Required profile data:
- Full legal/contact name and verified mobile telephone number.
- Public display name or business/trading name.
- Primary occupation, specialisations and additional skills.
- State, LGA, town/community and operating base.
- Service mode: fixed workshop/premises, mobile/home visit, roadside response, delivery/collection or remote service.
- Service areas and maximum travel radius.
- Working days, opening hours and current availability.
- Telephone contact; optional WhatsApp and email contacts.
- Short professional/business description and experience.
- Indicative price, call-out fee or quotation-on-request setting.
- Portfolio photographs, captions and examples of completed work.
- Optional business registration, trade certificate, professional licence, references and other evidence where relevant.
- Consent to publish chosen contact and business information.

The provider should be able to edit skills, portfolio, availability, service area, fees and contact methods. Material changes to identity or verification evidence should trigger review.

### Portfolio rules
- Providers upload only work they own or have permission to display.
- Images must not expose customers' private information, vehicle registration details, home addresses or faces without permission.
- GKE may remove misleading, stolen, unlawful or unsafe content.
- A photograph is evidence of displayed work, not automatic proof of competence.

## 5. Customer discovery and search

Search must support multiple location methods because GPS can be unavailable, inaccurate or denied.

### Location modes
1. Current device location, only after clear user permission.
2. Manual state, LGA, town, community or landmark selection.
3. Search around a named business/workshop location.
4. Later phase: route-aware discovery along an inter-state journey.

### Search filters
- Service category and exact skill.
- Distance radius, for example 5, 10, 25, 50 or 100 km, subject to available data.
- Mobile/roadside versus fixed-premises service.
- Open now / accepting jobs.
- Price or call-out fee range, when supplied.
- Verified contact and verification level.
- Customer rating and review count, once genuine reviews exist.

### Ranking
Rank relevance before distance alone:
1. Exact skill/category match.
2. Whether the provider actually serves the requested location.
3. Mobile/roadside capability when the job requires it.
4. Availability.
5. Distance.
6. Trust and review signals.

Paid promotion must never secretly override safety or relevance. Sponsored placement, if later introduced, must be clearly labelled and must not make an unqualified provider appear verified.

### Result card
Display provider/business name and occupation; main skills and short work description; approximate distance and service area; fixed workshop, mobile, home visit or roadside capability; open/availability status and last updated time; indicative call-out fee or quotation-on-request; verification labels with exact meaning; portfolio preview and genuine review information; and call, WhatsApp and email actions where each contact method is supplied and verified as appropriate.

Do not publish a provider's private home address by default. Show a workshop/business address only when the provider explicitly chooses to publish it. Public discovery should use an approximate location or service-area centroid; exact coordinates are used internally for proximity calculations and protected from public scraping.

## 6. Contact and service workflow

GKE Local should not require a customer to pay online merely to obtain a provider's telephone number.

Initial contact options:
- Tap-to-call using the provider's published telephone number.
- WhatsApp link, if the provider has supplied and confirmed that number.
- Email link, if supplied.
- Optional in-platform service request form in a later release.

A service request, when enabled, should record the customer's requested service and description; requested location and preferred time; optional customer photographs; provider selected and contact channel; and status: sent, accepted, declined, customer contacted, completed, cancelled or disputed.

The parties agree the scope, parts, labour, travel fee, timing and payment method. GKE must clearly distinguish an indicative price from a binding quote.

## 7. Trust, safety and verification

Verification must be tiered and accurately described. Phone verification alone is not proof of skill, identity or professional licensing.

Suggested labels:
- **Phone verified:** control of the mobile number has been confirmed by OTP.
- **Identity checked:** identity documents or an approved identity-check result have been reviewed.
- **Business details checked:** submitted business details have been reviewed.
- **Credential checked:** a specified trade/professional certificate or licence has been checked, including issuer and expiry where applicable.
- **Customer feedback:** rating/review evidence from recorded service interactions.

GKE must not display a generic fully verified badge unless the exact checks are defined and completed.

Safety controls:
- Provider reporting and customer reporting.
- Block and moderation process for impersonation, fraud, harassment, threats and unsafe work.
- Evidence retention and an auditable complaint case.
- Rate limits against fake accounts, spam and contact scraping.
- Clear warnings to agree fees and scope before work starts.
- No public display of identity documents, private home coordinates or bank details.
- Category-specific licence/permit checks where Nigerian or destination-country law requires them.
- Emergency disclaimer: GKE Local is a discovery/contact platform, not an emergency-response service and does not guarantee provider availability, arrival time, safety or quality.

Reviews:
- Reviews should be linked to a recorded service request or a verified interaction.
- No purchased reviews, self-reviews or review manipulation.
- Providers may respond to reviews and request moderation of abusive or demonstrably false content.
- Ratings must be shown with review counts and should not be treated as proof of competence.

## 8. Business model and fairness

GKE Local uses a registration-and-advertising model for its initial Nigeria launch.

### Approved starting commercial policy
- One-time artisan registration fee: **₦5,000**. This is paid once for the artisan's GKE Local registration, not for every job, enquiry or customer.
- Basic profile and ordinary directory visibility are covered by the one-time registration.
- No mandatory commission on jobs arranged and paid directly between customer and provider.
- Customers and artisans may agree to settle directly through POS, bank transfer or cash. GKE Local does not claim a commission on private transactions it does not process.
- Optional recurring Premium Advertising Mode is separate from registration. Initial Nigeria launch prices:
  - Premium Visibility: ₦3,000 per month.
  - Featured Artisan: ₦5,000 per month.
  - Business Promotion: ₦10,000 per month.
- Premium placements must be visibly labelled as sponsored/featured and must not override relevance, service capability, verification status or customer safety.
- Prices are initial commercial settings for testing and may be revised by the platform owner. Country-specific prices and tax treatment require separate configuration.
- Registration payment and premium subscriptions must be processed through an approved payment provider. Do not mark a provider as paid or activate premium benefits from a browser-only confirmation; verify provider webhooks server-to-server and reconcile every payment.
- Refund, cancellation, renewal, tax and consumer disclosures must be shown before payment. No recurring charge without explicit opt-in and clear renewal terms.
- The existing 10% book marketplace commission does not apply to GKE Local.
- Any future GKE-mediated service booking fee requires a separate commercial decision, provider agreement, payment integration and legal review.

The one-time fee and optional advertising model lets GKE earn without trying to collect money from every artisan's private POS or cash transaction. The platform must deliver real profile, discovery and promotion value for the fees charged.

## 9. Proposed platform data model

Build the service network as separate modules, with foreign keys to the existing GKE account system where practical.

Proposed records:
- gke_service_categories: hierarchical category and skill taxonomy, active/inactive status.
- gke_service_providers: provider profile, account ownership, display name, description, verification state, publication status.
- gke_provider_skills: provider-to-category/specialisation mapping.
- gke_provider_locations: workshop/service base coordinates, address visibility, location precision and public-display settings.
- gke_provider_service_areas: states, LGAs, towns and radius/coverage settings.
- gke_provider_contacts: phone, WhatsApp, email and verification/visibility status.
- gke_provider_hours: working hours and availability settings.
- gke_provider_portfolio: image/file reference, caption, ownership/permission declaration, moderation state.
- gke_service_requests: customer request, provider, service location, schedule and status.
- gke_service_reviews: rating, review, linked request and moderation status.
- gke_service_reports: abuse, fraud, safety and dispute reports.
- gke_provider_verification: evidence type, reviewer, result, expiry and audit trail.

The data model is a proposal. Before creating migrations, inspect the latest production schema and authentication/ownership rules. Do not store identity documents or sensitive location data in publicly readable tables.

## 10. Geospatial design

For the initial Nigerian release, store latitude and longitude for a provider's business/service base and use a server-side distance calculation (Haversine) with a bounding-box pre-filter to reduce candidates. Filter by service area and service mode before ranking.

Location safeguards:
- Ask for location permission only when the customer chooses nearby search.
- Provide manual location entry as an equal alternative.
- Do not retain a customer's live location longer than needed for the search/request.
- Never expose raw provider coordinates in public API responses.
- Do not treat GPS accuracy as guaranteed; show approximate distance.
- Add route-aware search as a later feature after ordinary nearby discovery works reliably.

## 11. Initial rollout

### Phase 1 — Local discovery foundation
- Service categories and specialisations.
- Provider registration using existing verified account/phone controls.
- Provider profile and portfolio.
- State/LGA/town search plus optional nearby GPS search.
- Results with call, WhatsApp and email contact.
- Basic admin moderation and provider status.
- Free basic listing.

### Phase 2 — Trust and work records
- Tiered identity/business/credential checks.
- Service request records.
- Completed-service confirmation.
- Genuine reviews, provider responses and complaints.
- Provider dashboard for enquiries and profile performance.

### Phase 3 — Advanced commerce
- Route-aware discovery for travellers.
- Appointment scheduling and dispatch coordination.
- Optional in-platform deposits/payments through approved payment partners.
- Transparent booking fees/commission only where GKE actually facilitates the transaction.
- Business analytics and optional promoted listings.

Do not build a nationwide directory with fake seed providers. Launch with real provider registrations, clear coverage and honest availability.

## 12. Launch acceptance criteria

GKE Local is not ready to launch until:
1. A provider can register, verify a mobile number, create a profile and submit it for review.
2. An administrator can approve, reject, suspend or request corrections with an audit record.
3. A customer can search by service and manual location without enabling GPS.
4. A customer can optionally search near their current location after granting permission.
5. Results show relevant providers and approximate distance without exposing private coordinates.
6. Call, WhatsApp and email actions work only for contact methods the provider has chosen to publish.
7. A provider can accurately state whether they are workshop-only, mobile or roadside.
8. Reporting, moderation, privacy controls and abuse rate limits work.
9. No false claims are made about provider certification, guaranteed arrival, job quality or payment protection.
10. Service listings and fees are kept separate from the existing book/product commission rules.

## 13. Operating principle

GKE Local should make local skill economically visible. A skilled person in a small town should have a fair opportunity to be found by a customer who needs that skill. The platform should reward accurate information, real work, safe conduct and reliable contact—not merely the ability to pay for advertising.


## 14. Interactive map interface

The customer-facing GKE Local search experience must include both a list view and an interactive map view. The map is a core discovery interface, not a decorative image.

### Map technology for the first release

- Use Leaflet for the browser map interface and OpenStreetMap-compatible map tiles for the initial release.
- This avoids making the first release dependent on a paid Google Maps API key.
- The tile provider's attribution, usage policy, caching rules and capacity limits must be respected. Public OpenStreetMap tile servers must not be treated as an unlimited production tile service; select an appropriate production tile provider before scale.
- Keep the map adapter replaceable so GKE can move to another compliant provider without rewriting service-search logic.
- Do not expose private provider coordinates, customer coordinates or internal location records in client-side page source or public API responses.

### Map layout and controls

The search page should provide:
- A map/list switch that preserves the current service, location, radius and filters.
- A search field for skill/category and a location field for state, LGA, town, community or landmark.
- A **Use my location** control that requests browser geolocation only after the customer taps it.
- A radius selector (5, 10, 25, 50 or 100 km where data coverage supports it).
- Filters for roadside/mobile, workshop-only, home visit, open/accepting jobs and verification level.
- A **Search this area** action after the user pans or zooms the map; do not continuously transmit the user's live position.
- A results list that remains usable on small mobile screens and when map tiles fail to load.

### Provider markers and information

- Place a marker only for an approved, published provider who has consented to location-based discovery.
- Use an approximate public marker derived from a privacy-safe display coordinate or service-area centroid. Do not place a marker on a private residence unless the provider has explicitly chosen to publish that business location.
- Cluster nearby markers at low zoom levels to prevent clutter and reduce unnecessary requests.
- Marker selection opens a compact provider preview: display name, main skill, approximate distance, service mode, availability, verification labels and permitted contact actions.
- Selecting **View profile** opens the full provider profile and portfolio.
- Distinguish roadside/mobile providers visually from fixed-workshop providers; the legend must explain the symbols.
- Never use a marker colour or icon as a substitute for a defined verification label.

### Geospatial search and privacy

- Geospatial filtering and distance calculation must happen server-side. The browser receives only the public display coordinate needed to render an approved approximate marker, not the protected source coordinate.
- Use a bounding-box pre-filter and Haversine distance calculation for the first release; apply service-area, category, status and service-mode filters before ranking.
- Return an approximate distance band or rounded distance, not a precision coordinate or exact distance that could reveal a home location.
- Apply request limits, input validation and abuse controls to map viewport searches. Do not allow unrestricted bulk harvesting of provider locations.
- Store customer GPS only as long as required to complete the requested search or service request. Do not create a continuous tracking feature.
- Manual location search must remain fully functional if the customer denies geolocation permission.
- Do not display fabricated provider markers, sample artisans or synthetic availability in production.

### Map failure and accessibility behaviour

- If geolocation is denied or unavailable, retain manual location search and explain that the customer can enter a town or landmark.
- If map tiles fail, show the provider results in list view with the same filters and contact actions.
- Provide keyboard-accessible controls, text labels for map markers, sufficient contrast and a list alternative for users who cannot use a visual map.
- Show a clear notice that distance is approximate and does not guarantee travel time, provider availability or arrival.

### Map launch acceptance tests

1. A customer can search by skill and manually entered location without GPS.
2. A customer can grant location permission and search around their current position.
3. The map displays only approved providers who opted into location discovery.
4. A marker never exposes the provider's protected exact coordinates.
5. Map and list views return the same filtered provider set.
6. Panning the map does not trigger repeated searches until the customer selects **Search this area**.
7. Marker previews expose only approved public profile and contact fields.
8. Map tile failure leaves the list search usable.
9. Search endpoints resist excessive viewport queries and bulk location harvesting.
10. The interface clearly distinguishes mobile/roadside capability from workshop-only listings.


## 15. Africa-wide and international operating model

GKE Local is designed as an Africa-wide and internationally accessible network. Nigeria is an initial launch market, not the platform's geographical limit. The product architecture, country records, provider onboarding and search must support additional African countries and, where legally and operationally supported, countries outside Africa.

### Geographic coverage
- Providers register the country where their business operates, then select the state/province/region, city, district/local government area and service communities relevant to their work.
- Use country-aware address fields rather than assuming Nigerian states and LGAs exist everywhere. Support equivalent administrative levels in each country.
- Search is country-scoped by default, with cross-border discovery only where a provider explicitly serves customers across a border and local rules permit it.
- Customers can search by GPS or manually enter a country, region, city, town or landmark. They must not be forced to share GPS.
- Distances, map units, telephone numbers, working hours and displayed prices must be localised. Store phone numbers in international E.164 format and store each price with its ISO currency code.

### Country activation and compliance
- Separate global platform access from operational activation. A person may view GKE Local internationally, while provider registration, verification, advertising, contact features and any payment functions are enabled country by country.
- Maintain a country capability profile covering provider onboarding, identity/business checks, permitted service categories, consumer-protection requirements, data/privacy rules, tax obligations and any local licence or credential checks.
- Require providers to accept the applicable country terms and submit locally appropriate business or professional evidence where required. Do not imply that a GKE phone check is a professional licence or identity verification.
- Restrict or suspend categories and functions where local law requires a licence, registration, insurance or other authorisation that has not been verified.
- GKE Local's basic directory and direct-contact model must remain distinct from GKE payment, remittance and digital-asset services. Any payment or cross-border settlement feature requires its own country/provider approval and must not be assumed available because a listing is visible.

### International user experience
- Present the provider's country and locality clearly on every listing.
- Offer country selector, local calling code, local currency and relevant language support; begin with English and add languages according to actual launch demand and operational capacity.
- WhatsApp, telephone and email contact buttons appear only when the provider has supplied and verified the relevant contact channel and chosen to publish it.
- Rank providers by skill match, declared service coverage, service mode, availability, trust checks and distance within the selected service area—not by country of origin.
- Make clear that listings are independently operated providers; GKE does not guarantee workmanship, safety, arrival time or regulatory status beyond the specific checks displayed.

### Rollout principle
Build the data model and interfaces for multiple countries from the outset, but activate markets in controlled stages. Nigeria may be the first pilot; subsequent African markets and international markets are added only after country-specific provider verification, legal review, support readiness and mapping/search coverage are confirmed.

### Acceptance tests for international readiness
1. A provider can register in a supported African or non-African country without entering Nigerian-only state/LGA fields.
2. Search results are correctly scoped to the selected country and locality.
3. Telephone numbers, currency codes, distances and time zones are displayed correctly for the provider's country.
4. A country can be marked view-only, onboarding-enabled or fully operational without changing application code.
5. Country-specific restrictions prevent unsupported provider categories and regulated functions from being activated.
6. Nigerian providers remain discoverable while providers in other activated countries can be added without redesigning the database.
