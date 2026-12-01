# MarketLink Frontend Upgrade — Phase 1 (2026-12-01)

## Scope
Phase 1 concentrates on onboarding clarity, social-profile completeness, affiliate access, marketplace category presentation, and Admin CRM visibility. It reuses the existing MarketLink app and API rather than replacing the frontend.

## Changes
- Affiliate application form: enforced one-column, full-width legal-name and residential-address fields; clearer typography, labels, placeholders, upload controls, social-profile cards and responsive spacing in both daylight and dark appearance.
- Vendor and rider applications: added an official WhatsApp SVG-marked social-profile URL field alongside Facebook, Instagram, TikTok, YouTube and Website. WhatsApp social URLs are collected into the existing socialLinks payload.
- Backend vendor and rider profiles: added whatsapp to the JSON social-links allowlist and validate that it uses HTTPS and an official wa.me / whatsapp.com host. Existing WhatsApp contact-number fields remain unchanged. No schema migration is required because social links are stored in the existing JSON field.
- Affiliate Marketer access: added a returning-marketer phone + 4-digit PIN sign-in entry on the customer authentication and profile surfaces. The account must already carry the approved affiliate_marketer role; after authentication the existing Affiliate Marketer workspace is opened.
- Customer profile CTA: approved marketers see an Affiliate Marketer Dashboard action rather than only the application CTA.
- Category imagery: added a 3×3 purpose-built SVG illustration atlas for clothing, beauty/personal care, electronics, groceries, prepared food, home/kitchen, construction/hardware, vehicles/mobility and health/pharmacy. Category matching now selects the corresponding tile; the existing fresh-produce photography tiles remain in place. This removes the known clothing-to-generic-salon image mismatch.
- Footer: grouped MarketLink Gambia and Powered by Royal FinTech Company branding; added clear Home, Categories, Orders, Cart, Profile, DAHA Wallet, Terms of Use, Terms of Service, Privacy Policy and Delivery & Returns links with responsive layout.
- Admin CRM: added Affiliate Marketer role filtering and application/profile information (excluding private KYC document references); filters retain their selected values. CRM profiles now expose suspend/reinstate controls for non-admin accounts, with a required reason and confirmation before suspension. Server-side authorization remains authoritative.
- Admin CRM profile photos: cache-bust the displayed image URL when the profile is opened.

## Profile-photo persistence audit
The current upload flow calls the authenticated profile-photo upload endpoint, which stores the file and links the returned URL to customers.profile_photo_url in the backend. The frontend then fetches the customer profile and checks that the server-returned URL exactly matches the uploaded URL before showing a success message. The Admin CRM list/profile queries read the persisted customer/rider/vendor image URL. This code path supports cross-device display; a real laptop-to-phone session test still needs to be performed with the same account and production image URL. No user image or production profile record was changed as part of this phase.

## Safety and deployment
- No Modem Pay credentials or real-money operations were touched.
- No production financial records were changed.
- No database migration is required for WhatsApp social links or CRM visibility.
- Changes remain on the feature branch until backend and frontend CI checks pass.
- The 3×3 category atlas is a vector illustration asset, not a set of AI-generated photographic product images. A later imagery pass can replace or augment it with individual photographic category assets after the image asset pipeline is agreed.

## Remaining phases
1. Complete CI and production verification for this phase.
2. Build the Affiliate Marketer product browser and product-specific share links, including verified referral capture on product deep links and reporting.
3. Test profile-photo upload from laptop and retrieval on phone using the same account; inspect the actual returned URL if the device-to-device test still fails.
4. Review the full Admin CRM layout and all Admin navigation pages on desktop/mobile, then refine any remaining layout and action gaps.
5. Review Terms of Use, Terms of Service, Privacy Policy and Delivery/Returns copy for the final operating model and obtain local legal review before treating them as legal advice.