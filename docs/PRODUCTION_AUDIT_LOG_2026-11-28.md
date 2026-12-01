# MarketLink Production Audit & Release Log — 2026-11-28

## Release status

- Repository: `RoyalFinTech/MarketLink-`, branch: `main`.
- Main financial/security release commit: `955e0b04b1786fcdbbaae42543afe7423a0e4d69`.
- Latest wallet privacy UI follow-up: `aad4823ec5ced710ee0a44868ce582beae6b9de0`.
- Pull request #77 (Admin TOTP + COD remittance safeguards): merged as `4330b5e6622b75e2473e331614a806c57611bc79`.
- Pull request #79 (integrated settled-order refund reversals): merged as `955e0b04b1786fcdbbaae42543afe7423a0e4d69`.
- Superseded original PR #78 was closed after its safe changes were integrated into PR #79.
- CI for PR #79 passed: backend tests, frontend checks, and frontend JavaScript syntax.
- Render backend, customer frontend, and separate Admin static site all report `live` on commit `955e0b0`.
- Vercel production deployment reports `READY` on the same commit.

## Changes committed to main

1. **Admin security and COD remittance**
   - Added the Two-Factor Authenticator page to the Admin navigation and hamburger drawer.
   - Added RFC 6238 TOTP enrollment, QR/manual setup, first-code verification, protected login challenges, replay protection, rate limiting, and PIN + TOTP protection for sensitive Admin financial actions.
   - Authenticator remains opt-in; it is not automatically enabled for Admin accounts.
   - Added a trusted Wave/AfriMoney deposit-event ledger foundation. This does not enable automatic provider matching or claim a provider adapter is live.
   - A stable random `ADMIN_TOTP_ENCRYPTION_KEY` is configured in the Render backend environment. Its value is intentionally not recorded in source control or this log.

2. **Affiliate onboarding presentation**
   - Reduced social-platform logo/emoji sizes, tile heights, card padding, and heading sizes.
   - Kept a two-column mobile layout for platform selection and compact social-handle cards.
   - CSS is committed in `bbc9629ba189974a78c834c5c8a401b2de4044ae`.

3. **DAHA Wallet balance privacy**
   - Added a visible eye control to hide/show the available balance.
   - Hidden mode replaces the amount with asterisks; the control updates its accessible label and pressed state.
   - Committed in `eca7f0dc0c8a285e8b6e8849eac3cc709197c5b2`.

4. **Vendor, rider, affiliate and platform settlement audit**
   - Verified `settleOrderFinancials` only settles delivered, payment-confirmed orders with a matching pending commission record and validated order/commission snapshots.
   - The transaction writes vendor wallet credit + `order_vendor_payout`, rider wallet credit + `order_rider_payout` + `rider_earnings`, affiliate wallet credit + `order_affiliate_payout`, platform earnings, and marks the commission record paid.
   - Missing settlement records block wallet credits; mismatched snapshots block settlement.
   - Added Admin reconciliation checks for missing credits, wrong beneficiary/amount, rider earning records, platform earning snapshots, wallet-vs-transaction differences, and refund recovery cases.
   - Corrected rider earnings summaries so `deduction` entries subtract from total, paid, and pending earnings.
   - Pending withdrawal states `initiating`, `processing`, and `payout_pending` are treated as reserved funds.

5. **Settled-order refund reversals**
   - Added a unique financial reversal record and immutable beneficiary lines.
   - The workflow verifies original vendor/rider/affiliate credit owner and amount, rider earnings record, platform earnings, wallet currency, and pending withdrawal reservations before reversing.
   - Original credit transactions are not deleted or edited. Reversals append compensating debit transactions.
   - The customer DAHA Wallet is credited only after the required beneficiary reversals can complete in the same database transaction.
   - Insufficient funds or mismatched evidence creates a `recovery_required` case; balances remain unchanged and the same refund can be retried after reconciliation.
   - Full refunds only. Partial refunds remain blocked.

## Production database migrations applied

- `046_trusted_cod_deposit_events`
- `047_admin_totp_authenticator`
- `048_financial_refund_reversal_ledger`

All three are present in Supabase migration history. The new event/authenticator/reversal tables have RLS enabled and direct privileges revoked from `PUBLIC`, `anon`, and `authenticated`; backend service-role access is granted. Migration 048 also permits `commission_records.status='reversed'`.

## Production deployment verification

- Render backend service `srv-d9utunmgekts73dakq40`: deploy `dep-dc5fgg8ae00c73eogq60`, status `live`, application commit `955e0b0`.
- Render customer frontend `srv-db3rtgijnfac738i81mg`: deploy `dep-dc5fho0ae00c73eoi7m0`, status `live`, UI commit `aad4823`.
- Render Admin site `srv-dbunj95g1s2s73cdi7m0`: deploy `dep-dc5fho0ae00c73eoi7o0`, status `live`, UI commit `aad4823`.
- Vercel production deployment: `READY`, UI commit `aad4823`.
- The backend remains live on application commit `955e0b0`; the later commits are frontend UI/documentation-only.
- At the end of this audit, there are zero open pull requests in the repository; PR #77 and #79 are merged and the superseded PR #78 is closed.

## Production data reality — no fabricated settlement records

A read-only production count returned:

| Table | Rows |
|---|---:|
| orders | 0 |
| payments | 0 |
| wallets | 1 |
| transactions | 0 |
| commission_records | 0 |
| platform_earnings | 0 |
| withdrawals | 0 |
| rider_earnings | 0 |
| cod_cash_remittances | 0 |
| affiliate_marketer_applications | 0 |

Therefore, the settlement code and reconciliation controls are deployed, but there are no real production orders or settlement transactions to certify as paid. No sample/fake transactions were inserted and no live wallet balances were changed during this work.

## Explicit remaining boundaries

- **External provider refunds:** deliberately blocked before any external call or local balance change. Modem Pay/Wave/AfriMoney refund execution requires a verified provider refund API, signed webhook/status contract, and idempotency handling. Do not enable it before that work is complete.
- **Provider COD auto-matching:** migration foundation is present; no provider adapters are enabled. APS remains pending verified provider documentation.
- **DAHA wallet-to-wallet transfer:** not implemented. Await the original DAHA wallet integration/API details and credentials before designing or enabling transfers.
- **Live financial acceptance test:** still requires a controlled test order with verified payment, vendor/rider/affiliate settlement, withdrawal reservation, COD remittance review, and Admin reconciliation. Do not use real customer funds as a test.
- **Authenticator acceptance test:** the Admin menu is present in the deployed Admin source and the backend encryption key is configured. An authorized Admin still needs to enroll an authenticator on the live Admin portal and verify a fresh login before treating the operational flow as user-tested.

## Audit notes

- Supabase health advisor returned no health lints at the time of review.
- Security advisor reports informational RLS-enabled/no-policy findings on existing tables; the new tables added in this release explicitly deny direct anonymous/authenticated access and are accessed through the backend service role.
- No user/provider secrets are included in this document.


## Application form redesign and social-profile capture — 2026-11-28

- Reworked Affiliate Marketer legal-name and residential-address fields with explicit labels, consistent input sizing, readable placeholders, accessible focus states, and theme-aware colours. Corrected the pale section headings and supporting text that were difficult to read in daylight mode.
- Standardized vendor and rider onboarding field typography, contrast, borders, input height, and focus treatment for both daylight (`.lm`) and dark mode.
- Added optional Facebook, Instagram, TikTok, YouTube and website fields to vendor and rider onboarding. Vendor WhatsApp contact remains a required contact field; rider WhatsApp contact remains part of rider onboarding.
- Added `social_links JSONB NOT NULL DEFAULT '{}'` to both `vendors` and `riders` in migration `049_vendor_rider_social_profiles`. The migration is applied in production and verified in `information_schema`.
- API routes validate social profile URLs; services retain only the five supported URL keys and require HTTP(S). The application payloads send the links to the backend.
- Vendor social links are included in approved public vendor profile/list responses. Rider social links are included in Admin review data only; they are not exposed in public rider profiles.
- Admin vendor/rider application cards now display submitted social profiles.
- Production database currently has zero vendor rows and zero rider rows, so no historical application records required backfill.

### Deployment verification for form update

- Render backend: deploy `dep-dc5gfu7dtqpc73d4r0tg`, `live`, commit `a732a45`.
- Render customer frontend: deploy `dep-dc5gfu6jts4c73dl10tg`, `live`, commit `a732a45`.
- Render Admin frontend: deploy `dep-dc5gfu4o3iic73dbgbtg`, `live`, commit `a732a45`.
- Vercel production: `READY`, commit `a732a45`; Vercel status check passed.
- Supabase migration history includes `049_vendor_rider_social_profiles`; both `vendors.social_links` and `riders.social_links` exist as non-null JSONB columns.
- No real applications or sample applicant data were created during verification.


## Follow-up settlement hardening — 2026-11-28 18:41 UTC

- Merged PR #80 as `879205683310adc02abbe88c49e1e66f8b8ed586`.
- Added required `UPDATE ... RETURNING user_id` checks for vendor, rider, and affiliate ledger profiles during delivered-order settlement. A missing participant profile throws a specific 409 error inside the settlement transaction, rolling back all wallet and ledger mutations.
- Added regression coverage for missing vendor, rider, and affiliate profiles.
- CI passed: 44 test suites, 371 tests; backend syntax checks passed.
- Vercel preview check passed.
- Render backend deployment for commit `8792056` was still `update_in_progress` at the time of this log entry; production activation is not claimed until a subsequent live status check.
- Rechecked production financial rows: orders 0, payments 0, wallets 1, transactions 0, commission records 0, platform earnings 0, withdrawals 0, rider earnings 0, COD remittances 0. No production balances or financial rows were changed.
- COD remittance review audit: Admin review verifies the configured PIN or enrolled TOTP, exact payment/remittance amount, delivered order and delivery, assigned rider, and one-time review state. Verified remittances whose payment or commission settlement remains incomplete are included in the Admin reconciliation queue. Unconfigured collection destinations reject submissions rather than accepting cash deposits to unverified accounts.


## Database performance and access-control follow-up — 2026-11-28 19:03 UTC

- Applied Supabase migration `050_financial_onboarding_fk_indexes`.
- Added 12 targeted foreign-key indexes for withdrawal ownership/processing, COD remittance order/reviewer lookups, delivery quote references, affiliate KYC file/reviewer references, and vendor/rider KYC/pricing reviewer references.
- Verified all 12 indexes exist in production after migration.
- Supabase performance advisor's unindexed-FK findings decreased from 61 to 49. The remaining findings include other marketplace tables and are queued for targeted review rather than creating dozens of indexes without checking query patterns.
- Security advisor reports 72 tables with RLS enabled but no policies. Checked the affected tables: anon and authenticated roles have no direct SELECT or INSERT grants on those tables. Do not add broad policies; API access remains through the backend authorization layer.
- Supabase health advisor returned no findings.
- Latest deployment listing confirms backend commit `8792056`, customer frontend and Admin frontend are all Live. No new code release was needed for migration 050.
- Production financial row counts remain: orders 0, payments 0, wallets 1, transactions 0, commission records 0, platform earnings 0, withdrawals 0, rider earnings 0, COD remittances 0, COD provider deposit events 0, affiliate marketer applications 0. No financial records or balances were inserted or altered.


## Affiliate onboarding visual quality and DAHA balance privacy — 2026-12-01 10:14 UTC

- Reviewed the live-source Affiliate Marketer application markup and CSS against the supplied screenshot.
- Found the legal-name and residential-address labels had no dedicated stacked-field layout, causing labels and controls to crowd together; daylight mode also inherited light text on a white surface in the channel/social section headings.
- Merged PR #81: `8f24cfac9cc3f57f4ba042087194a43e206b9d9a`.
- Added theme-aware field layout, readable labels and placeholders, stronger font weights, focus states, compact social marks, and matching channel/social cards for daylight and dark mode.
- Preserved all existing form names, socialLinks payload keys, KYC upload handling and backend API contracts.
- CI: frontend-checks passed; GitHub Pages build and deploy workflow passed.
- Render customer frontend deploy `dep-dc79qtpsrm7s73cn9ujg` is Live for the merge commit.
- Verified DAHA Wallet balance privacy control already exists in main: one toggle masks/unmasks available, total and reserved balances and updates aria-label/title. No duplicate implementation or additional change was needed.
- Production financial record counts rechecked: orders 0, payments 0, wallets 1, transactions 0, commission records 0, platform earnings 0, withdrawals 0, rider earnings 0, COD remittances 0. No financial data or balances changed.


## Financial settlement and refund-reversal production verification — 2026-12-01 13:58 UTC

- Confirmed PR #79 (integrated settled-order financial reversals) is merged. Its merge commit is `955e0b04b1786fcdbbaae42543afe7423a0e4d69`.
- Confirmed Render backend production commit `879205683310adc02abbe88c49e1e66f8b8ed586` is a descendant of the PR #79 merge commit (21 commits ahead, 0 behind at audit time); the backend source changes after PR #79 include vendor/rider profile settlement guards and test coverage. The latest backend Render deploy remains Live.
- Confirmed PR #79's CI check runs completed successfully (including deploy/build status checks); PR #79 release notes record successful validation of the integrated branch. 
- Confirmed production migration history includes migrations 046 through 050, including `048_financial_refund_reversal_ledger`, `047_admin_totp_authenticator`, `046_trusted_cod_deposit_events`, `049_vendor_rider_social_profiles`, and `050_financial_onboarding_fk_indexes`.
- Inspected production-main refund route: Admin refund action is protected by `requireAdminFactor`; settlement retry route is also protected by `requireAdminFactor`.
- Inspected refund implementation and tests: full COD/DAHA Wallet refunds are ledger-backed; settled vendor/rider/affiliate/platform amounts are reversed with appended compensating debits; original credits are retained; withdrawal reservations are included; recovery-required retries retain original refund amount; duplicate refund requests are rejected. External Modem Pay refunds remain deliberately blocked with `REFUND_PROVIDER_UNAVAILABLE` until a durable provider idempotency/webhook contract is implemented.
- Inspected delivered-order settlement: order is locked in a database transaction; payment must be confirmed; commission snapshot, recipients, amount, payout-cost recovery snapshot, rider/delivery assignment and participant profile updates are checked; vendor, rider and affiliate wallet credits and ledger rows are written atomically with commission/platform records. Missing participant profiles throw errors and roll back the transaction.
- Admin settlement retry records an audit action before invoking the existing idempotent settlement routine; only delivered, payment-confirmed eligible orders can settle. Route requires explicit `RETRY_SETTLEMENT` confirmation, a reason, Admin authorization and Admin second factor.
- Production financial record counts remain orders 0, payments 0, wallets 1, transactions 0, commission_records 0, rider_earnings 0, withdrawals 0, COD remittances 0, affiliate marketer applications 0. No production balance, payment, payout, refund or settlement record was created or modified during this audit.
- No additional backend migration was necessary in this pass. Do not enable external provider refunds or conduct live-money tests until Modem Pay refund API credentials, signed event payloads, idempotency behavior and reconciliation contract are supplied and validated.


## 2026-12-01 follow-up — affiliate refund-net earnings reconciliation
- Identified that the Affiliate Marketer dashboard lifetime earnings query summed only original commission credits. Settled-order refunds append compensating debit transactions using category `refund_reversal` and reference type `order_affiliate_reversal`; without subtracting those debits, lifetime earnings could be overstated after a refund.
- PR #83 updates the Affiliate Marketer dashboard to calculate net settled commission (original affiliate credits less affiliate refund-reversal debits) and adds regression assertions. Backend test workflow run #688 completed successfully; Vercel status passed. Merged as `33d156903e74ea198a2688f93064957f4fbbc47c`; Render backend deployment `dep-dc7gikuk1f9s73a3ragg` confirmed Live.
- Applied the same net calculation to the Admin Affiliate Marketer directory in PR #84, with regression assertions for the `refund_reversal` debit and `order_affiliate_reversal` reference. Backend test workflow run #690 completed successfully; Vercel status passed. Merged as `9a9862dee0a1862376b81d520b8f40f5c34e00e7`.
- Render backend deployment for PR #84: `dep-dc7gj7mk1f9s73a3sl7g` confirmed Live for commit `9a9862dee0a1862376b81d520b8f40f5c34e00e7` at 2026-12-01 17:54 UTC.
- Confirmed refund reversal code appends affiliate debit entries with `category='refund_reversal'` and `reference_type='order_affiliate_reversal'`, and reduces the affiliate cached `total_earnings` and `total_orders` within the same refund transaction.
- These are reporting-query corrections only. No wallet balances, financial ledger rows, withdrawals, provider transfers, or database schema were changed. Production still has no real order/commission/refund rows to validate net earnings against actual customer activity.


## 2026-12-01 follow-up — wallet, earnings and withdrawal reconciliation
- Reviewed the vendor analytics queries: confirmed revenue, vendor earnings and daily/product revenue require delivered orders with `payment_status='confirmed'`. Settled vendor earnings additionally require a paid commission record; refund processing changes payment status to refunded and changes the paid commission record to reversed, excluding refunded sales from these confirmed/settled analytics.
- Reviewed rider earnings summaries: the 7/30/90-day period totals calculate deductions as negative amounts; paid and pending totals are separated using `paid_at`. Rider profile lifetime paid total also nets deduction rows.
- Reviewed Affiliate Marketer dashboard after PR #83: lifetime earned commission nets original affiliate payout credits against compensating `order_affiliate_reversal` debits. Admin directory uses the same calculation after PR #84.
- Reviewed DAHA wallet balance and shared withdrawal service: reserved funds include `initiating`, `processing`, and `payout_pending` withdrawals using `wallet_debit_amount` (fallback to `amount`); request creation locks the wallet row and checks available funds before creating a reservation. Wallet debit and ledger entries occur only after a matching successful provider confirmation.
- Reviewed withdrawal completion and webhook guards: completion checks withdrawal metadata, saved provider reference, amount, GMD currency and successful status; failure/cancellation callbacks validate reference, amount and currency before releasing a reservation. Duplicate success is idempotently ignored after completion.
- Read-only production reconciliation on 2026-12-01 returned: 1 wallet, 0 transactions, 0 withdrawals, 0 commission records, 0 rider earnings, 0 financial reversals and 0 COD remittances. Wallet-versus-latest-ledger mismatch query returned no rows; duplicate transaction reference query returned no rows; nonzero wallets without ledger entries returned 0; withdrawal reservation aggregation returned no rows.
- No production wallet, transaction, withdrawal, commission, COD, refund or payout data was modified. No migration was required. Because transaction-bearing production examples do not yet exist, live payout and refund reconciliation remains unproven and must be exercised in a controlled non-production test environment before real-money activation.


## 2026-12-01 frontend upgrade — onboarding, Admin CRM and Affiliate Marketer workspace
- PR #86 merged as `f6634755df1428a7c647008fb23856ce59194f22`: refined Affiliate Marketer application form fields and daylight/dark contrast; added WhatsApp social-profile fields for vendor/rider applications and persisted/validated the links in the existing JSON social profile; added returning Affiliate Marketer phone + 4-digit PIN sign-in through the existing role-auth flow; added approved-marketer dashboard entry; refreshed footer hierarchy and Terms of Use navigation; added a category-specific 3×3 artwork atlas; expanded Admin CRM with Affiliate Marketer role visibility, profile/application details, suspend/reinstate controls for non-admin accounts, and photo refresh behavior.
- PR #88 merged as `d4384691df5a7ec15f488309ce654ea7c4f06a7f`: follow-up Admin CRM presentation and Affiliate Marketer directory/profile photo refinements. Render frontend deploy for this commit was Live before the next frontend release.
- PR #89 merged as `785e3e12d5a6cca7d1a32f8fadc2b4fcf1389f50`: added the responsive Affiliate Marketer product promotion catalogue (up to 60 newest public products), product/vendor search, category filter and copy-product-link action. Links carry the marketer code and product ID; the app preserves referral attribution and opens the selected product deep link. Existing checkout passes the marketer code to backend order creation, where the approved marketer is validated and the commission snapshot is recorded on the order. Current attribution/commission is order-level; a separate product-click analytics ledger is not implemented.
- PR #89 also added a dedicated Terms of Use page while keeping Terms of Service, Privacy Policy and Delivery & Returns separate. Added frontend CI assertions for the product link, deep-link handling, catalogue, login entry, policy route and CRM action hook. Frontend checks and syntax checks completed successfully; Vercel preview status succeeded.
- Render frontend deployment `dep-dc7h932jnfac73993g30` confirmed Live for commit `785e3e12d5a6cca7d1a32f8fadc2b4fcf1389f50` on 2026-12-01. Backend/admin services were not changed by PR #89.
- Read-only production profile-photo audit: one customer profile currently has a non-empty profile photo URL; it uses the public database-backed `/profile-content` route. The profile-photo upload table contains one current `database`-stored image and one older row with a null storage_backend. Backend route serves `profile-content` without a browser bearer header and restricts content to image uploads with approved public-profile purposes. Customer profile refresh reads `customers.profile_photo_url` from the server on each device. This supports cross-device retrieval in source and DB, but the requested real laptop-upload → phone-login test has not yet been performed; do not claim that exact device test passed.
- No financial records or credentials were changed. No database migration was required. The photographic category collage was subsequently committed as `frontend/assets/marketlink-category-photo-atlas.webp` and released to the Render frontend; the older SVG atlas remains in the repository but is no longer the primary artwork for the nine main marketplace categories.
- Modem Pay provider credentials remain outstanding; no real-money operations were performed.

- PR #90 extends the Admin CRM direct-chat workflow to active `affiliate_marketer` accounts. The backend still rejects inactive accounts, staff/admin targets, self-chat and unknown users; Admin authorization, audit logging and participant notifications are preserved. Added backend regression coverage for the Affiliate Marketer chat case. Frontend syntax checks, frontend checks and backend test workflow run #46718029732 all passed. Merged as `0cf89548f57ec9a69df6b18c01a3ea20747bf21b`; Render frontend `dep-dc7haoqjnfac73e8d870`, backend `dep-dc7haoqjnfac73e8d8b0` and Admin `dep-dc7haoqjnfac73e8d890` all confirmed Live.


## 2026-12-01 follow-up — category photo release, profile photo cache and CRM safeguards
- Committed the uploaded nine-category photographic reference as an optimized 3×3 atlas at `frontend/assets/marketlink-category-photo-atlas.webp`. Updated the customer category renderer to use the photo atlas for Clothing, Beauty, Electronics, Groceries, Food, Home, Hardware, Mobility and Health, while retaining the existing six-tile produce atlas for its specific subcategories. Frontend regression checks assert the photo asset and all nine mappings. Commit `68ad382774b064a6a5c4e8a3b73bb1699e790252`; frontend checks and JavaScript syntax checks passed; Render frontend deploy `dep-dc7ieuijnfac73eaip90` confirmed Live.
- Fixed the Admin CRM profile-detail image cache key: it now derives from the saved profile-photo URL rather than the user's last-login timestamp, so a newly uploaded photo does not remain hidden behind a stale browser cache. Frontend checks passed; this change is included in the later Live frontend deployment for main commit `2a93c812f94040bc8c3f452fd8d84e2b0a84ee86`.
- Added a customer profile service regression test proving the authenticated profile read returns the persisted `customers.profile_photo_url`. Backend workflow run #46733097315 passed.
- Added Admin CRM suspension/reinstatement regression tests: an Admin may suspend an Affiliate Marketer with a reason and audit record; an Admin cannot suspend or reinstate another Admin; and the last active super administrator is protected from suspension. Backend workflow run #46733265654 passed.
- Vendor and rider WhatsApp URL allowlists now include WhatsApp on both registration and profile-update paths. The existing service-level host validation remains in force. Backend Render deploy `dep-dc7i53ikp53s73e9png0` confirmed Live; the latest backend Render deploy for main commit `2a93c812f94040bc8c3f452fd8d84e2b0a84ee86` also confirmed Live.
- Latest main commit at this audit update: `2a93c812f94040bc8c3f452fd8d84e2b0a84ee86`. Render frontend and backend both report Live for that commit.
- The real laptop-upload → phone-login profile-photo test is still outstanding. Source and automated checks support cross-device retrieval, but no live two-device test has been performed in this round. Modem Pay credentials remain outstanding; no real-money operation or production financial record was changed.


## 2026-12-01 follow-up — vendor/rider approval enforcement and application-state UX
- Audited vendor and rider self-service routes. The shared `authorize` middleware performs a live database KYC check before vendor/rider operational endpoints; the application role alone does not grant product/order/payout/availability access. Added regression tests for pending vendor/rider denial, approved vendor/rider access, missing KYC rows, staff authorization and mixed staff/vendor accounts.
- Corrected the staff-role exception in the shared guard: explicitly authorized Admin/Super Admin/Moderator access is not accidentally blocked because the staff member also holds a vendor/rider role; vendor-only or rider-only routes still require that profile's own approved KYC state.
- Backend CI run #46739053983 passed, including the full Jest suite. Render backend deploy `dep-dc7iu6jqp92c73ahn3n0` confirmed Live for backend commit `edf6e4c5af0477a31f5e18b49a614034584cad1f`.
- Updated customer Profile role cards to show Pending Admin review, Rejected, Suspended or Approved state. Pending/rejected/suspended applications are shown as application status, not as a dashboard invitation. Home role links now explain that workspace access opens only after Admin approval; the click handler continues to verify the persisted server-side KYC status before changing workspaces.
- Added frontend regression assertions for KYC-state cards, the dashboard-entry server check and approval-gate copy. Frontend CI run #46739885905 passed. Render frontend deploy `dep-dc7j0abtqb8s739vpfkg` confirmed Live for commit `bc0817b0f863d33b5ba1ab7746deba6280b2515b`.
- No database schema, customer financial records, payout balances or provider credentials were changed. The laptop-to-phone profile-photo test and Modem Pay credentials remain outstanding.
- Latest source revision before this audit-log entry: `bc0817b0f863d33b5ba1ab7746deba6280b2515b`.
