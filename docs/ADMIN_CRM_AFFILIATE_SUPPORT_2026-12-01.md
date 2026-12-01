# Admin CRM Affiliate Marketer Support — 2026-12-01

- Admin CRM profile action bar now exposes the existing audited direct-chat workflow for accounts whose role is `affiliate_marketer`, in addition to customer, vendor and rider accounts.
- Backend Admin conversation creation now allows active Affiliate Marketer accounts and continues to reject staff/admin targets, self-chat, inactive accounts and unknown users.
- Existing authorization remains Admin-only; conversation creation and messages retain their admin audit events and participant notifications.
- Added a service regression test for creating a direct Admin ↔ Affiliate Marketer conversation.
- No schema migration or financial data changes.
- Pending CI and production deployment verification.