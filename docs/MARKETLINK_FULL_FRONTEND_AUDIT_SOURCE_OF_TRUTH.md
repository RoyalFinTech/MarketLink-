# MarketLink Gambia — Full Frontend Audit & Upgrade Source of Truth

**Owner:** Royal FinTech Company  
**Repository:** `RoyalFinTech/MarketLink-`  
**Baseline branch:** `main`  
**Baseline commit:** `03e68482405305d45f9f6b65244bc8414cf2f9a8`  
**Started:** 2026-12-03  
**Purpose:** One persistent checklist for the complete customer-facing and role-based frontend. This plan supersedes narrow onboarding-only checklists. Update this document at every phase checkpoint and every merged release.

## Non-negotiable product rules

1. Continue from the existing MarketLink source. Do not rebuild or replace working flows.
2. Preserve all current APIs, database ownership rules, role permissions, order/payment/dispatch logic and navigation unless a verified defect requires a scoped fix.
3. Keep the existing 22 category images and their mappings. New artwork is supplemental decoration for appropriate heroes, empty states, onboarding, dashboards, promotional sections and profile surfaces; it must not replace or remap the category images.
4. Use MarketLink's navy/gold identity, Gambian context, official logo, daylight default and working dark mode. Keep text and controls readable in both themes.
5. Keep customer, vendor, rider, affiliate marketer and admin/staff experiences coherent and premium on desktop and mobile.
6. Product price, availability, vendor identity, rating and review count must come from trusted backend/API data. Never fabricate ratings, prices, reviews, earnings or dashboard statistics.
7. Vendor/rider uploaded logos or profile imagery must persist in the existing storage path and appear in the appropriate own profile and public-facing profile surfaces, subject to privacy/approval rules.
8. Product image uploads and rendered product images must be clear, correctly cropped, responsive, and have useful loading/error fallbacks. Do not silently replace real uploads with stock placeholders.
9. Unique product sharing links must be attributable to the correct owner and product. Vendor sharing is allowed but vendors do not receive affiliate commissions. Only approved affiliate marketers may earn eligible commissions through their own attributed links. Backend attribution and commission ledger rules are authoritative; frontend must never calculate or grant earnings on its own.
10. Do not test real-money payment, payout, or financial settlement using production funds. Use safe fixtures or read-only inspection.
11. Do not mark a phase complete merely because a commit or deployment succeeded. Record code checks, runtime checks and any blocked acceptance tests separately.
12. Every code change must be reviewed, tested, committed, deployed where authorized, and verified against the actual deployment. Report Live / Building / Failed / Blocked / Not deployed accurately.

## Earlier work already recorded (not a claim that the whole frontend is complete)

- PR #92 — form/CRM improvements, commit `58b48f6`.
- PR #93 — admin overview, commit `d31c2ac`.
- PR #94 — vendor/rider dashboards, commit `4a98f5b`.
- PR #95 — customer marketplace refresh, commit `4c11d53`.
- PR #96 — Royal FinTech attributions linked to the official website, commit `c926aaaf0cfa8f9aea40908f3df2e8d9c6a4e304`.
- PR #97 — vendor/rider/affiliate onboarding and dashboard SVG illustration/presentation pass, commit `03e68482405305d45f9f6b65244bc8414cf2f9a8`.
- Existing 22-category artwork atlas/mapping was integrated earlier (asset `frontend/assets/marketlink-category-atlas-22.webp`, commit `7fea36bc21c4d498c523ef877237eb700c998084`). Preserve it.
- Existing image queue: `docs/MARKETLINK_IMAGE_ASSET_QUEUE.md`.

## Phase plan and acceptance criteria

### Phase 1 — Repository inventory, current-state audit and traceability
**Status: IN PROGRESS**

- [ ] Inventory all frontend entry points, pages, dashboards, profiles, modals, forms, menus, shared components and CSS/theme systems.
- [ ] Map customer, vendor, rider, affiliate marketer, admin and staff routes to the source files and APIs they consume.
- [ ] Inspect existing uploads/storage, vendor/rider profile/logo rendering, product card/detail image handling, price/rating/review API fields and affiliate link attribution.
- [ ] Compare existing work from PRs #92–#97 against the requested end state; classify each item as Implemented, Partial, Missing, Defect, or Blocked.
- [ ] Record exact source files, endpoint/service dependencies, tests and acceptance steps for each remaining item.
- [ ] Keep a dated progress log below. No speculative backend changes.

**Exit gate:** every requested area has an owner/source file, current-state status, dependencies and an observable acceptance check.

### Phase 2 — Shared design system and frontend consistency
**Status: NOT STARTED**

- [ ] Audit typography, spacing, field heights, labels, placeholders, focus states, buttons, cards, tables, badges, alerts, modals, empty/loading/error states.
- [ ] Make daylight and dark themes consistent and legible across every role, including profile pages and upload previews.
- [ ] Normalize responsive behavior, navigation, page headers, breadcrumbs/back actions and mobile touch targets.
- [ ] Preserve existing functional controls and avoid decorative controls that do nothing.

**Exit gate:** shared components pass visual and interaction checks in desktop/mobile and both themes.

### Phase 3 — Customer marketplace and account
**Status: NOT STARTED**

- [ ] Marketplace home, search, filters, categories and browse screens.
- [ ] Product cards/details show clear image, real price, availability, vendor identity and backend rating/review summary where available.
- [ ] Vendor public profile/store page shows approved vendor logo, store details, products and trusted ratings.
- [ ] Customer profile, avatar/photo preview, addresses, preferences, orders and support surfaces.
- [ ] Cart, checkout, payment choice, order confirmation and order tracking presentation.
- [ ] Ensure existing category atlas/mapping is unchanged.

**Exit gate:** customer can browse a product to its vendor profile and through the existing checkout/tracking flow without frontend data fabrication or regressions.

### Phase 4 — Vendor application, profile and business dashboard
**Status: NOT STARTED**

- [ ] Application form and upload field usability.
- [ ] Vendor logo/business image persistence and display in vendor dashboard, own profile and customer-visible vendor profile.
- [ ] Product creation/editing: image clarity, preview, crop/aspect behavior, upload progress, errors and durable URL.
- [ ] Inventory, price, availability, order management, promotions and analytics views.
- [ ] Vendor product sharing links are unique and resolve to the correct product/vendor; sharing creates no affiliate commission for the vendor.
- [ ] Real vendor ratings/reviews shown only where backend supports them.

**Exit gate:** a vendor's approved logo and product catalogue render correctly to the vendor and customer, with verified ownership and accurate backend data.

### Phase 5 — Rider application, profile and rider dashboard
**Status: NOT STARTED**

- [ ] Rider application, document/photo upload and profile presentation.
- [ ] Rider logo/avatar or approved profile image visible on rider profile surfaces where appropriate.
- [ ] Rider ratings/reviews sourced from backend and displayed to customers; no placeholder scores.
- [ ] Availability, dispatch offers, accepted jobs, pickup/drop-off workflow, delivery history and status states.
- [ ] GPS/live tracking, contact actions, arrival notifications, late-job reminders/rematching and earnings presentation.
- [ ] Responsive dashboard, daylight/dark theme and accessible status/route cues.

**Exit gate:** rider/customer rating and delivery states are correctly attributed and visible without changing dispatch rules.

### Phase 6 — Affiliate marketer application and workspace
**Status: NOT STARTED**

- [ ] Application, identity/KYC upload and approval state.
- [ ] Affiliate profile and dashboard visual consistency.
- [ ] Product catalogue and unique affiliate link generation/copy/share.
- [ ] Clicks, conversions, eligible commissions, earnings and payout history are sourced from backend.
- [ ] Link attribution is tied to affiliate + product + order; no duplicate or cross-owner attribution.
- [ ] Only approved affiliate marketers can access commission-earning functionality.

**Exit gate:** a test affiliate link resolves to the correct product and attribution; commission eligibility is verified against backend rules and ledger, not frontend assumptions.

### Phase 7 — Admin and staff frontend
**Status: NOT STARTED**

- [ ] Admin sign-in, 2FA visibility and staff role/permission states.
- [ ] Dashboard overview, navigation and all admin pages.
- [ ] CRM/customer/vendor/rider/affiliate profiles, uploaded images and role details.
- [ ] Application review/approval, product moderation and ratings/review management.
- [ ] Finance, commission controls, wallet, withdrawals, COD remittance and reconciliation presentation.
- [ ] Dispatch/operations, communications/campaigns, support inbox and AI operations.
- [ ] Every action has permission checks, confirmation/error/success feedback and an audit trail where supported.

**Exit gate:** admin pages display backend truth, role permissions are enforced, and privileged actions are safely testable.

### Phase 8 — Shared media, imagery and content pass
**Status: NOT STARTED**

- [ ] Inspect every image slot for clarity, dimensions, cropping, loading and fallback.
- [ ] Add original, crisp SVG illustrations only where they improve comprehension or empty-state quality: local market, groceries, vegetables, tomatoes/onions, cooking/red palm oil, pantry goods, shopping bags, vendors, delivery and partner workspaces.
- [ ] Keep generated art free of fake brand marks, embedded words, watermarks and misleading product imagery.
- [ ] Retain the 22 existing category images unchanged and verify their rendering.
- [ ] Ensure product photos always take precedence over decorative artwork.

**Exit gate:** all visual assets are mapped to appropriate non-category surfaces or explicitly approved slots; existing category images remain intact.

### Phase 9 — Product data, ratings, profiles and unique links (cross-role integrity)
**Status: NOT STARTED**

- [ ] Trace product images, prices, stock, vendor identity, ratings and review counts from database/API to customer/vendor/admin UI.
- [ ] Trace vendor and rider identity/profile/logo uploads from upload endpoint/storage through profile APIs to public display.
- [ ] Trace customer and rider rating submission, moderation/eligibility and read APIs.
- [ ] Trace vendor share links versus affiliate tracking links and ensure unique IDs/tokens.
- [ ] Verify affiliate-only commission eligibility and ledger attribution; vendors receive no affiliate commission for sharing.
- [ ] Fix backend only where an evidenced gap prevents the requested frontend behavior; add tests and migration only when required.

**Exit gate:** ownership, media, prices, ratings, unique link attribution and commission rules are consistent end to end.

### Phase 10 — Regression, accessibility and release verification
**Status: NOT STARTED**

- [ ] Desktop and mobile checks for every role.
- [ ] Daylight and dark mode checks for every role.
- [ ] Keyboard/focus/labels/contrast/touch target checks.
- [ ] Form validation, upload, profile, product, ratings, link sharing, checkout and tracking checks.
- [ ] Existing authentication, navigation, category browsing, payment selection, wallet, payouts, dispatch and support regression.
- [ ] Automated checks, PR review, deployment status and post-deploy runtime verification.
- [ ] Record blocked tests separately; never substitute a successful build for runtime acceptance.

**Exit gate:** all acceptance tests have recorded outcomes and all release-blocking issues are resolved or explicitly approved as deferred.

## Progress log

### 2026-12-03 — Baseline established
- Confirmed main baseline at `03e68482405305d45f9f6b65244bc8414cf2f9a8`.
- Confirmed frontend source currently includes `frontend/index.html`, `frontend/premium-marketlink.js`, `frontend/premium-marketlink.css`, `frontend/admin-entry.js`, i18n, PWA/service-worker and asset directories.
- Confirmed backend migrations include product/catalog, reviews, vendor/rider profile extensions, affiliate commission/approval, rider tracking, admin CRM/operations and TOTP-related schema history. Schema history is evidence of implemented backend work, not proof that the corresponding UI/API runtime path works.
- Confirmed the 22-category asset queue and separate atlas asset are present; category imagery is explicitly protected from replacement.
- PR #97 is a role-illustration/onboarding presentation milestone only; it does not close the full frontend redesign.
- Next: complete route/source/API inventory and record exact gaps before selecting the first implementation slice.

## Change log
Append a dated entry after every audit checkpoint, code PR, deployment, test result or scope adjustment. Update phase checkboxes and statuses only when evidence supports the change.
