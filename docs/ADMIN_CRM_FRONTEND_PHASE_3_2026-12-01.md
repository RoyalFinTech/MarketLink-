# Admin CRM Frontend Review — Phase 3 (2026-12-01)

- Corrected the Affiliate Marketer CRM section to display the actual safe fields returned by the Admin CRM endpoint: application status, legal name, address, marketing channels, social links, marketing plan, review dates/reason, affiliate code and marketer status.
- Kept private identity/selfie/address-proof file references out of the general CRM panel; private KYC evidence remains in the protected Affiliate Marketer review workflow.
- Updated CRM descriptions to include Affiliate Marketers, not only customers, vendors and riders.
- Added cache-busting to profile photos in the CRM directory list as well as the profile detail view.
- The Admin navigation already contains dedicated entries for CRM directory, Affiliate partners, Affiliate Marketer KYC, customer chat, finance/reconciliation, Two-Factor Authenticator and staff access; this phase fixes the CRM data presentation rather than duplicating those routes.
- No database schema or production financial records changed.