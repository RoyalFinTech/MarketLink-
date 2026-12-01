# Affiliate Marketer Product Promotion — Phase 2 (2026-12-01)

## Delivered in this phase
- The approved Affiliate Marketer workspace loads up to 60 active marketplace products from the existing products API.
- Product cards show the vendor and product details already returned by the public marketplace API.
- Marketers can search product/vendor names and filter by category.
- Each product card provides a Copy product link action. The copied URL carries both the approved marketer referral code (ref) and the product identifier (product).
- The customer frontend reads the product identifier from the URL and opens that product after the app loads. It also resolves the referral code through the existing affiliate API.
- The existing order-placement payload already includes the resolved affiliate code, so qualifying paid and delivered orders retain the current backend attribution flow.
- The generic official marketer link removes any stale product query parameter.
- Added a separate Terms of Use page; the existing Terms of Service and Privacy Policy remain separate links.

## Attribution boundaries
- The existing affiliate click endpoint increments the marketer's overall click counter once per affiliate code per browser session. It does not currently store a per-product click breakdown. Product links are product-specific and carry the referral code, but per-product analytics require a later backend event ledger.
- Orders still qualify only under the existing settlement rules: delivered status and confirmed payment. No client-side link click can create a commission or wallet credit.
- Product pages and orders remain subject to existing authentication, checkout, vendor approval, payment confirmation and settlement rules.

## Verification
- CI will validate frontend syntax, frontend checks and backend tests before merge.
- No database migration or production financial data change is required for product deep links; the existing referral-code capture and order attribution are reused.
- The Terms of Use copy is operational product copy and should receive local legal review before being treated as legal advice.

## Remaining work
- Perform a real click-through from a copied product link in a clean browser/session, verify the correct product opens, and place a controlled test order in a non-production environment to confirm the marketer code is attached.
- Add per-product click/conversion reporting only after an explicit backend event schema and retention policy are agreed.