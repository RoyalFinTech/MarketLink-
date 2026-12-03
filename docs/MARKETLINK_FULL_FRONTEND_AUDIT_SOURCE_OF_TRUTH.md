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
- [x] Inspect existing uploads/storage, vendor/rider profile/logo rendering, product card/detail image handling, price/rating/review API fields and affiliate link attribution (source-level inspection complete; runtime image/profile verification remains open).
- [ ] Compare existing work from PRs #92–#97 against the requested end state; classify each item as Implemented, Partial, Missing, Defect, or Blocked.
- [ ] Record exact source files, endpoint/service dependencies, tests and acceptance steps for each remaining item.
- [ ] Keep a dated progress log below. No speculative backend changes.

**Exit gate:** every requested area has an owner/source file, current-state status, dependencies and an observable acceptance check.

### Phase 2 — Shared design system and frontend consistency
**Status: IN PROGRESS**

- [ ] Audit typography, spacing, field heights, labels, placeholders, focus states, buttons, cards, tables, badges, alerts, modals, empty/loading/error states.
- [ ] Make daylight and dark themes consistent and legible across every role, including profile pages and upload previews.
- [ ] Normalize responsive behavior, navigation, page headers, breadcrumbs/back actions and mobile touch targets.
- [ ] Preserve existing functional controls and avoid decorative controls that do nothing.

**Exit gate:** shared components pass visual and interaction checks in desktop/mobile and both themes.

### Phase 3 — Customer marketplace and account
**Status: IN PROGRESS**

- [ ] Marketplace home, search, filters, categories and browse screens.
- [x] Product cards/details show clear image, real price, availability, vendor identity and backend rating/review summary where available (source/API wiring implemented; production visual/data smoke test pending).
- [x] Vendor public profile/store page shows approved vendor logo, store details, products and trusted ratings (source/API wiring implemented; production visual/data smoke test pending).
- [ ] Customer profile, avatar/photo preview, addresses, preferences, orders and support surfaces.
- [ ] Cart, checkout, payment choice, order confirmation and order tracking presentation.
- [ ] Ensure existing category atlas/mapping is unchanged.

**Exit gate:** customer can browse a product to its vendor profile and through the existing checkout/tracking flow without frontend data fabrication or regressions.

### Phase 4 — Vendor application, profile and business dashboard
**Status: IN PROGRESS**

- [ ] Application form and upload field usability.
- [x] Vendor logo/business image persistence and display in vendor dashboard and customer-visible vendor store/product detail (own-profile placement and production smoke test still need confirmation).
- [x] Product creation image validation and preview: frontend checks JPG/PNG/WebP, 5 MB, 600×600 minimum, brightness and blur; backend validates file signature, dimensions and durable storage reference. Runtime camera/upload/preview quality and edit-image replacement still need smoke testing.
- [ ] Inventory, price, availability, order management, promotions and analytics views.
- [x] Vendor product sharing links carry product + vendor identity, validate the owner on product open, and do not add an affiliate referral parameter; production share/open smoke test remains pending.
- [ ] Real vendor ratings/reviews shown only where backend supports them.

**Exit gate:** a vendor's approved logo and product catalogue render correctly to the vendor and customer, with verified ownership and accurate backend data.

### Phase 5 — Rider application, profile and rider dashboard
**Status: IN PROGRESS**

- [ ] Rider application and document/photo upload flow; [x] source-level profile photo presentation in the customer's Profile role-access card, rider dashboard header and customer order-tracking card (runtime upload/display test pending).
- [ ] Rider logo/avatar or approved profile image visible on rider profile surfaces where appropriate.
- [x] Rider ratings/reviews sourced from backend and displayed in rider dashboard/customer order tracking (production assignment/profile smoke test pending).
- [ ] Availability, dispatch offers, accepted jobs, pickup/drop-off workflow, delivery history and status states.
- [ ] GPS/live tracking, contact actions, arrival notifications, late-job reminders/rematching and earnings presentation.
- [ ] Responsive dashboard, daylight/dark theme and accessible status/route cues.

**Exit gate:** rider/customer rating and delivery states are correctly attributed and visible without changing dispatch rules.

### Phase 6 — Affiliate marketer application and workspace
**Status: IN PROGRESS**

- [ ] Application, identity/KYC upload and approval state.
- [ ] Affiliate profile and dashboard visual consistency.
- [x] Product catalogue and unique affiliate link generation/copy/share are implemented for approved marketer accounts; end-to-end referral attribution and commission ledger acceptance remains pending.
- [ ] Clicks, conversions, eligible commissions, earnings and payout history are sourced from backend.
- [ ] **Confirmed partial gap:** affiliate product URLs contain marketer code + product ID, but the current public click endpoint records only the marketer code, and checkout stores only `affiliate_user_id` on the order. The order-level commission is calculated from the full discounted order subtotal, not just the product that was shared. Implement product-specific click and order attribution (affiliate + product + order) after reconciling production migration history; do not deploy a schema migration before that gate is cleared.
- [ ] Only approved affiliate marketers can access commission-earning functionality.

**Exit gate:** a test affiliate link resolves to the correct product and attribution; commission eligibility is verified against backend rules and ledger, not frontend assumptions.

### Phase 7 — Admin and staff frontend
**Status: IN PROGRESS**

- [ ] Admin sign-in, 2FA visibility and staff role/permission states.
- [ ] Dashboard overview, navigation and all admin pages.
- [x] CRM vendor/rider profile media previews and customer Profile role-card vendor logo/rider portrait placement are implemented; remaining CRM role details and runtime image verification are still open.
- [x] Admin review/rating moderation UI and backend authorization are implemented; full application approval and product moderation surfaces still need audit/runtime checks.
- [ ] Finance, commission controls, wallet, withdrawals, COD remittance and reconciliation presentation.
- [ ] Dispatch/operations, communications/campaigns, support inbox and AI operations.
- [ ] Every action has permission checks, confirmation/error/success feedback and an audit trail where supported.

**Exit gate:** admin pages display backend truth, role permissions are enforced, and privileged actions are safely testable.

### Phase 8 — Shared media, imagery and content pass
**Status: IN PROGRESS**

- [ ] Inspect every image slot for clarity, dimensions, cropping, loading and fallback.
- [x] Add original, crisp SVG illustrations for local market, fresh vegetables, red palm oil and grocery delivery; integrated into customer cart, vendor product workspace and rider waiting states. Additional illustrations remain planned only where a real UI need exists.
- [ ] Keep generated art free of fake brand marks, embedded words, watermarks and misleading product imagery.
- [ ] Retain the 22 existing category images unchanged and verify their rendering.
- [ ] Ensure product photos always take precedence over decorative artwork.

**Exit gate:** all visual assets are mapped to appropriate non-category surfaces or explicitly approved slots; existing category images remain intact.

### Phase 9 — Product data, ratings, profiles and unique links (cross-role integrity)
**Status: IN PROGRESS**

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

### 2026-12-03 — Phase 1 source/API findings (partial audit)
- **Frontend architecture:** the active customer marketplace is layered over the existing large `frontend/index.html` shell by `frontend/premium-marketlink.js` and `frontend/premium-marketlink.css`; admin has a separate `frontend/admin-entry.js`. PWA manifest, service worker and i18n files are also present. This is an extension/audit of the existing app, not a rebuild.
- **Customer product cards:** `frontend/premium-marketlink.js` renders live product name, vendor, customer price, stock, primary image, backend-sourced `rating_avg` and `rating_count`. Product detail also shows published customer review snippets and the vendor identity/rating. Production review write-path verification remains pending a safe delivered-order fixture.
- **Product API:** `backend/src/modules/products/service.js` already returns `rating_avg` and `rating_count` for listings and product details, and returns the effective customer price, vendor name, stock and primary image. This means the first rating-summary presentation can use existing backend fields without inventing scores or requiring a schema change.
- **Vendor logo:** backend vendor registration/update validates owned `vendor-logo` uploads; the public vendor service returns `logo_url`, `rating_avg` and `rating_count`. PRs #99, #108 and #109 now show the uploaded logo in product details, a dedicated customer-facing vendor storefront and the account profile role card. Vendor product sharing is separate from affiliate attribution.
- **Rider profile/rating:** backend rider public profile returns `profile_photo_url`, `rating_avg` and `rating_count`; rider dashboard displays its aggregate rating, and PR #100 exposes the assigned rider's profile photo and rating in customer order tracking. Public rider profile pages beyond an assigned order remain a possible later enhancement.
- **Uploads:** backend upload service supports `vendor-logo`, `rider-photo` and `product-image`, enforces owned-upload references, and retains the 5 MB limit. PR #107 now enforces server-side minimum dimensions (product 600×600, rider 512×512, vendor logo 256 px shorter side) and JPG/PNG/WebP parsing. Frontend preview behavior, actual image quality after upload, responsive crop and stored-file display still require runtime QA.
- **Reviews were a confirmed backend gap at baseline:** the routes returned HTTP 501 despite the reviews table and aggregate columns existing. This gap is now addressed in PR #100: customer-authorised review creation for delivered orders, target ownership validation, idempotent retries, public product/vendor/rider review listing, customer history, Admin/Moderator moderation, and transactional aggregate refresh. Backend automated tests passed. Production review submission remains unverified because the production reviews table had zero rows and no safe delivered-order fixture was available.
- **Vendor/Admin review UI:** PR #100 adds a vendor Reviews tab and product detail review snippets; PR #103 adds the Admin Reviews & ratings moderation screen. PR #112 fixes all-status counts and distinguishes empty reviews from API outages.
- **Affiliate links:** `docs/AFFILIATE_PRODUCT_PROMOTION_PHASE_2_2026-12-01.md` confirms affiliate product links include the approved marketer referral code and product ID; paid/delivered settlement remains backend-authoritative. PR #99 adds vendor-owned product+vendor share links; PR #106 ensures these clear stale affiliate attribution and validate product ownership. Per-product click breakdown remains not implemented.
- **Affiliate commission boundary:** backend marketer service requires approved marketer status for the dashboard and computes earnings from commission ledger transactions; application setup initializes commission to zero until admin approval. Migration `044_referrers_zero_commission.sql` and existing terms reinforce that ordinary referrers do not earn. Preserve this distinction.
- **Current implementation classification (after PRs #99–#112):** vendor logo upload/storage/API = Implemented; vendor logo in vendor dashboard, account role card, product detail, public vendor storefront and Admin CRM = Implemented; rider photo in rider dashboard, customer order tracking, account role card and Admin CRM = Implemented; product price and primary image = Implemented; product rating summary in customer and vendor cards/details = Implemented; review API/submission/listing/moderation = Implemented in code and automated tests, production write-path smoke test pending; rider rating in customer order tracking = Implemented in code, runtime smoke pending; affiliate product deep link = Implemented; vendor product share link = Implemented as a product+vendor URL, clears stale affiliate attribution and verifies product ownership; per-product affiliate click analytics = Not implemented.
- **Scope reminder:** PRs #92–#97 and successful deployment statuses do not close the full frontend scope. Phase acceptance requires actual UI and API checks, not deployment alone.

## Change log
Append a dated entry after every audit checkpoint, code PR, deployment, test result or scope adjustment. Update phase checkboxes and statuses only when evidence supports the change.

### 2026-12-03 — PR #99 and PR #100 delivery checkpoint
- PR #99 merged at commit `9afea1e87d7898991c8c8c59d90f840e17e4d3a6`: customer product cards/details now show backend-sourced product ratings and review counts; product details show the vendor's uploaded logo, identity and rating; vendor product rows have a product+vendor share link with no affiliate referral token. Vendor sharing therefore does not create affiliate commission attribution. Frontend CI passed and Render frontend services were Live at the checkpoint.
- PR #100 merged at commit `90afea5dcbe62959356291e5cb574355fd05aca5`: review API, delivered-order/customer ownership checks, per-target reviews, idempotent retries, aggregate refresh, product review snippets, vendor Reviews tab, post-delivery rating sheet wired to the backend, rider profile photo and rating in customer order tracking, and rider photo in rider dashboard. Backend tests and both frontend workflows passed. Render backend deploy was still `update_in_progress` at the last status check; Vercel production reported `READY`; Render customer and admin frontends reported `LIVE` on the same commit.
- Production review table read-only check returned zero existing rows. No fake production order or review was inserted. Runtime write-path verification is therefore blocked pending a safe delivered-order test fixture or staging environment.
- **Database migration runner reconciliation warning:** a fresh dual-ledger audit shows the custom public application runner ledger ends at `035_persist_marketplace_commission_settings.sql`, while the Supabase-managed migration ledger records through 051. The Render backend starts with `npm start`, not `npm run migrate`, so this mismatch has not replayed migrations at startup. See the dated dual-ledger audit below; do not run the custom runner until the ledgers and source files are reconciled.
- Next implementation focus: continue the full role-by-role visual inventory, then shared design consistency and supporting original SVG artwork. Do not stop at onboarding or ratings.

### 2026-12-03 — Supporting artwork, Admin moderation and shared design system
- PR #102 merged at `4db414e2d31844df6a98c6875384cf852b54f745`: added four original scalable SVG illustrations — local market stall, fresh vegetables, red palm oil, and grocery delivery rider. Integrated them into customer empty cart, affiliate empty product catalogue, vendor product workspace inspiration and rider waiting-for-requests surfaces. The vendor product list now also shows backend-sourced rating averages/counts. Existing 22 category images and mappings remain unchanged.
- PR #103 merged at `54579da2e00851be060f4de38e45b2242c569d97`: added Admin Reviews & ratings navigation, published/flagged/removed filters, customer feedback cards, and protected moderation actions. The backend remains the source of truth for moderation and aggregate recalculation.
- PR #104 merged at `1b308daae97b5cfa225ca559290de0d53e3458fc`: introduced shared theme-aware surface tokens, unified profile/product/dashboard surfaces, and improved modal, vendor, rider and affiliate form contrast, field sizing, focus states and upload controls in daylight and dark mode.
- Automated frontend release checks passed for PRs #102, #103 and #104. Vercel production had reported READY on PR #102's main commit; Render customer/admin frontends were building that commit at the last check. The later PR #104 main commit will trigger fresh Render frontend deploys. Verify current Render status before calling the latest frontend Live.
- Phase 2, 7, 8 and 9 remain IN PROGRESS: code milestones are merged, but the entire frontend inventory, all page surfaces, visual runtime checks, admin UI smoke test, image-upload clarity tests and production review write-path checks are not yet complete.
- **Media audit note:** the vendor product form already enforces JPG/PNG/WebP, up to 5 MB and a stated minimum 600×600 px in the UI, with a preview element. Server-side dimension validation, actual upload/preview behavior and customer-side image quality still need runtime verification.
- Next: continue customer/vendor/rider/affiliate/admin profile and dashboard inventory; finish full-profile logo/avatar placement; audit the product upload and display pipeline; then complete unique vendor/affiliate link attribution tests and responsive/theme checks.

### 2026-12-03 — PR #111 customer/vendor/rider empty-state pass
- PR #111 merged at commit `e89674a24b0757bb40993e0d28c4646ee7cb2d43`. Added contextual local-market artwork and navigation actions to customer order history and vendor no-orders state; added delivery artwork and a request-navigation action to rider no-active-delivery; added fresh-produce artwork to empty category results and local-market artwork to empty search results.
- Frontend syntax workflow and frontend release-check workflow both passed before merge. No backend, database, category atlas, product image, order, payment, dispatch, rating or affiliate attribution logic changed.
- Source-level media inspection confirms backend product image uploads enforce actual file signature, max 5 MB, and 600×600 minimum; vendor logos require at least 256 px on the shorter side; rider/profile images require 512×512. Product form additionally checks browser-decodable dimensions, brightness and blur, shows a preview, and warns/blocks soft photos. This is code evidence only; production upload/preview/crop and customer image rendering still require a real role-owned test upload.
- Existing category atlas remains intact. New SVG art is supplementary and only appears in appropriate empty or helper surfaces; live product photos are still used when available.
- Next: continue the full customer/vendor/rider/affiliate/admin profile and dashboard inventory; audit affiliate workspace and per-product click attribution; finish mobile/daylight/dark visual checks. Production review submission and real upload flows remain blocked pending safe test fixtures/accounts.

### 2026-12-03 — Vendor storefront, image quality and profile-media checkpoint
- PR #106 merged: vendor product links are explicitly separated from affiliate links. Opening a vendor share clears stale browser referral attribution and the product detail validates that the product belongs to the vendor ID in the URL.
- PR #107 merged: server-side image resolution checks are now in place for product photos, rider photos and vendor logos. Backend Jest tests passed; Render backend deploy `dep-dc8lo049v7es73e2bdag` is **LIVE** on commit `f100d5497c4b5b96cb4008e5af00d2ed8ba1b1db`.
- PR #108 merged: customer can open a vendor's public storefront from the vendor name on product cards or from product details. The store page uses the vendor's real logo/banner, public rating, description, address, hours, services, social links and active products.
- PR #109 merged: approved vendor logos and rider portraits now appear in the customer's account role cards, with backend rating summaries.
- PR #110 merged: Admin CRM profiles now show vendor logo/banner and rider profile/vehicle photos as media previews, while retaining the existing identity-document privacy exclusions.
- PR #112 merged: Admin review counts are computed across the full loaded review set, and customer product details distinguish review API failure from a genuinely empty review list.
- Read-only SQL checks against the live database confirmed the public product review list, customer review history and Admin review list queries execute against the current schema. They returned empty sets because the production reviews table currently has zero rows. No production reviews or orders were inserted.
- **Deployment checkpoint:** Vercel production is **READY** on main commit `1308d72e3ca15d8eec1686d3963bbabe431dd2e0`. Render customer frontend and admin frontend are **LIVE** on the subsequent docs-only main commit `a324f6889d6daa188f34ab0b0421f18ad72c8917`, which includes all code through `1308d72`. Render backend is **LIVE** on `f100d54`.
- Remaining acceptance work: inspect the new storefront and every profile role card in actual daylight/dark sessions; verify product image uploads through storage and customer rendering; verify review submission/moderation using a safe delivered-order fixture; finish the whole customer/vendor/rider/affiliate/admin dashboard and profile inventory. Do not mark these runtime checks complete based on CI or deploy status alone.

### 2026-12-03 — PR #115 approved Affiliate Marketer dashboard presentation
- PR #115 merged at commit `84ed876957d675c4d12380d8ee1c02b9a3426ff3`. Added a responsive laptop-worker illustration and partner-workspace summary hero to the approved Affiliate Marketer dashboard. It explains product-specific marketer links, backend-tracked activity and DAHA Wallet without changing eligibility, attribution, commission or payout logic.
- Frontend syntax and frontend release-check workflows passed. Vercel production reported `READY` on commit `84ed876`. Render customer and admin frontend deployments were still `build_in_progress` at the latest check; their previous deployments on `205fa16` were `LIVE`. Do not call this commit Render Live until a fresh check confirms it.
- Phase 3–6 statuses have been corrected to IN PROGRESS (not Not Started), reflecting merged code while preserving the outstanding full-page/runtime acceptance work.
- Next: continue customer and vendor profile/dashboard presentation audit, ensure vendor logo and rider image placement across own/public profile contexts, verify affiliate product links vs vendor product links with safe accounts, and run responsive/daylight/dark visual checks. No production user submission or financial transaction should be fabricated for testing.

### 2026-12-03 — Affiliate product attribution integrity finding
- Code review of `frontend/premium-marketlink.js`, `frontend/index.html`, `backend/src/modules/affiliates/controller.js`, `backend/src/modules/affiliates/routes.js` and `backend/src/modules/orders/service.js` confirms that approved marketer product URLs are unique by marketer code + product ID, and the product deep-link opens the selected product. Vendor-owned product links carry product + vendor IDs; the customer referral capture deliberately clears any stored affiliate code when a vendor share link is opened. This prevents a vendor-owned share from receiving affiliate credit.
- **Important partial gap:** the current click endpoint increments only `affiliates.total_clicks` and receives only the marketer code, not the product ID. Checkout validates an approved affiliate code but stores only `orders.affiliate_user_id`; the current commission is calculated from the full discounted order subtotal. There is no product-level click/conversion attribution record or `affiliate_product_id` on the order. Therefore, product links are URL-specific but per-product performance and commission attribution are not yet product-specific.
- Next backend phase must introduce a product-specific attribution record, validate the product/vendor against the order items, preserve attribution through quote fingerprint and order retry/recovery, and calculate eligible commission only on the attributed product's qualifying subtotal (unless the business explicitly chooses order-wide commission). Add idempotency and cross-owner tests. This requires a schema migration.
- **Release gate (refined after a fresh dual-ledger audit):** the public application runner table `public.schema_migrations` records only 16 filenames and ends at `035_persist_marketplace_commission_settings.sql`, while the Supabase-managed `supabase_migrations.schema_migrations` ledger records migrations through `051_seed_remaining_marketplace_categories`. The repository currently contains 55 SQL migration files; 39 are absent from the public application runner ledger, and repository file `050_financial_onboarding_fk_indexes.sql` is absent even though the Supabase-managed ledger has a `050_financial_onboarding_fk_indexes` record. The Render start command is `npm start`, not `npm run migrate`, so this mismatch has not automatically replayed those SQL files at startup. **Do not run the custom migration runner or deploy another schema migration until these two ledgers, the actual live schema and the missing 050 source are reconciled.** This is a runner-history reconciliation gate, not evidence that the Supabase-managed migration ledger stopped at 035. Frontend-only link separation remains safe and deployed.

### 2026-12-03 — Dual migration-ledger reconciliation audit
- Fresh read-only Supabase inspection confirms `supabase_migrations.schema_migrations` contains migration records through `051_seed_remaining_marketplace_categories`. This corrects the earlier broad wording that could be read as saying the Supabase migration ledger itself stopped at 035.
- The custom application runner in `backend/src/db/migrate.js` instead creates/reads `public.schema_migrations(filename, applied_at)`. The live public table contains only 16 filenames and ends at `035_persist_marketplace_commission_settings.sql`. Comparing the repository migration directory (55 SQL files) against that table shows 39 repository files absent from the custom runner ledger. The Supabase-managed ledger has a `050_financial_onboarding_fk_indexes` record, but the repository directory currently has no matching `050_financial_onboarding_fk_indexes.sql` source file.
- Render backend start script is `npm start`; `backend/package.json` exposes migration execution separately as `npm run migrate`. No migration command was run and no database rows/schema were modified during this audit.
- **Safety decision:** do not run `npm run migrate` and do not add/release migration 052 until the public runner ledger, Supabase CLI ledger, exact SQL sources and live schema are reconciled. The custom runner would currently consider many already-applied files pending and may attempt to reapply them.
- This is now a precise, evidenced migration-runner reconciliation gate. It does not invalidate the fact that the Supabase-managed migration ledger is through 051.

### 2026-12-03 — Deployment and profile identity checkpoint
- Source inspection confirms the customer Profile role-access cards use the persisted vendor `logo_url` and rider `profile_photo_url`, not a generic emoji when a saved image exists. The vendor dashboard has its own business identity card; customer-facing vendor storefront/product detail uses the saved vendor logo; customer order tracking shows the assigned rider photo and backend rating summary.
- PR #115 and all previous frontend work through main commit `8fed206bf02ed78f8e9f6ce691223ca51409cb99` are deployed: Vercel production **READY**, Render customer frontend **LIVE**, Render admin frontend **LIVE**. Render backend remains **LIVE** on `f100d5497c4b5b96cb4008e5af00d2ed8ba1b1db`; no backend code changed in this presentation pass.
- Runtime upload and visual checks are still pending: a source-level profile image reference does not prove a real vendor/rider upload is successfully persisted and rendered for another customer account. Do not mark the five role experiences accepted until those checks are run with safe accounts.
- Next implementation: continue the complete profile/account surface audit and role dashboard inventory, then prepare product-specific affiliate attribution only after the dual migration-ledger reconciliation gate is resolved. No schema changes or financial operations were performed.


### 2026-12-03 — Vendor application form presentation pass (PR #125)
- Opened PR #125: https://github.com/RoyalFinTech/MarketLink-/pull/125 (branch `fix/vendor-application-form-polish`, head `2c8ab4b5d0afe5298dd2715cde17d373daf9a675`).
- Added visible, programmatically associated labels for optional business email, business registration/permit number and business description. Updated the description prompt and capped it at 1,200 characters.
- Added a focused vendor-form CSS layer for consistent field sizing, stronger labels, visible placeholders, keyboard focus states, mobile spacing and separate daylight/dark field treatments.
- Added frontend regression assertions for the new labels, description bound and dark-mode styling.
- No API request payloads, category lists, upload types/size limits, storage paths, permissions, approval flow, payment/financial logic, database or migrations changed. Existing 22 category images and mappings remain untouched.
- **Status:** PR open and mergeable. GitHub Actions workflow runs were not returned for the head commit at the time of this checkpoint. Vercel reports the known build-rate-limit failure, so no Vercel preview is available. Not merged and not production-live. Render remains on the prior main commit until an approved merge/deploy.
- **Acceptance still pending:** inspect the actual vendor form in browser at desktop/mobile sizes in daylight and dark mode; test file selection and camera launch without submitting a real application; run with a safe vendor test account before claiming end-to-end acceptance.

- Follow-up within the same PR: shop logo/photo selection now renders a local in-form preview after the selected image has been read; it does not upload or persist the preview separately. The shared upload card helper was refreshed, and matching styling was added for rider onboarding too, so rider document/photo upload controls retain their previous visible layout.
- Latest PR head after these additions: `6f1947b93858b117606be3699b909c3c8573da44`. Still pending automated workflow results and browser/runtime acceptance; Vercel remains blocked by the free build-rate limit.
