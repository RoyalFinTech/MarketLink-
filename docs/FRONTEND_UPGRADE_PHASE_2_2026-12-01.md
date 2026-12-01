# MarketLink Frontend Upgrade — Phase 2 (2026-12-01)

## Affiliate Marketer product promotion
- Added a branded product promotion area to the approved Affiliate Marketer dashboard.
- Loads the public catalogue of active products from approved vendors (up to 60 newest items in this view).
- Includes product/vendor search and category filtering, responsive cards, and a copy-link action on each product.
- Copied links preserve the marketer's approved affiliate code (`ref`) and selected product ID (`product`).
- Product deep links are captured on app entry, retain the affiliate code in local attribution state, and open the selected product after the homepage finishes loading.
- Checkout already submits the saved affiliate code to the backend; the backend validates that the marketer is approved and not the customer, then snapshots the eligible affiliate commission on the order. This is order-level affiliate attribution, not a separately reported per-product click ledger.

## Terms and navigation
- Added a dedicated Terms of Use policy page and routed the footer link to it.
- Existing Terms of Service, Privacy Policy, and Delivery & Returns pages remain distinct.
- Legal copy is a product draft and should receive local legal review before being treated as final legal advice.

## Verification and boundaries
- Added frontend CI assertions for the product-specific link format, catalogue loading, deep-link opening, affiliate login entry, Terms of Use routing, branded product grid, and CRM account action hook.
- Product-specific link click counts are currently part of the existing marketer aggregate click counter; the system does not yet expose a separate per-product click analytics ledger.
- No financial schema or production data changes; no migration required.
- No Modem Pay credentials or real-money provider calls used.
- The newly generated photographic category sheet was not committed in this phase. The existing 3×3 category-specific SVG atlas remains the active category artwork until the image asset can be added through a binary-capable repository upload path.

## Remaining production checks
1. Run frontend and backend CI for this branch and inspect any failures.
2. After merge, confirm Render frontend deployment and verify the affiliate catalogue, copy link, and product deep link in production using an approved test marketer account.
3. Test laptop profile-photo upload and phone retrieval on the same account; verify the stored URL and storage backend without exposing private profile data.
4. Inspect Admin CRM pages on mobile and desktop and confirm the account action audit trail.
5. Continue full admin navigation and policy review.