# Delivery partner settlement — staging release checklist

Do not merge/deploy until the database migration and tests pass in staging. The SQL file is deliberately a draft, not an applied migration.

## Access
- /admin/now/delivery-partners: existing active Now admins explicitly listed in dp_staff, or platform super_admin. No executive finance permission needed.
- /admin/now/finance/delivery-partners: finance-layout shortcut for eligible admins.
- /admin/delivery-partner/login and /admin/delivery-partner: Supabase Auth users with explicit dp_members row, not platform admins. Do not create an admin_users row for a partner merely to enable login.
- Provision real company and account IDs only after confirming identities. Tables and RPCs deny direct anon/authenticated access; server actions validate identities before accessing the service-role client.

## Acceptance tests (not yet executed)
1. Apply schema-draft.sql in staging with now.orders and auth.users present. Check RLS enabled and function EXECUTE revoked from anon/authenticated.
2. Create two test companies and one member each, one active Now staff grant, one ungranted Now admin and a super_admin. Test direct routes, login/logout, tampered partner IDs, revoked memberships and unauthorized writes. Verify partner report never returns customer addresses, phones or order totals.
3. Record trip with invoices 250, 180, 320 and manually entered bus 30, delivery 41.25. Verify 750 + 30 + 41.25 = 821.25. Repeat same order or trip ID; expect full rollback. Test zero explicit fees, negative/missing/over-precision amounts and cross-company rider references.
4. Record a second rider and verify sum of rider totals equals partner daily total. Test day filters around Cairo midnight. Test closed day rejecting new trip, concurrent close versus insert, partial payments, duplicate references and overpayment rejection.
5. Verify both dashboards render, totals match, no regression in executive finance or existing middleware routes, print/PDF contains complete trip details. Run npm ci, npx tsc --noEmit, npm run lint and npm run build.
6. Set up actual partner membership and staff grants in staging; confirm production Supabase project matches website configuration before deployment.

## Limitations
- No production schema change or deployment; no build or runtime test completed.
- First release uses one invoice amount per order and limits the order selector to 200 recent eligible orders. No refund/reversal workflow, receipt attachment upload, disputes, automated missing-order coverage check, realtime subscription, Excel or historical outstanding balance rollup yet. Manual reconciliation is required before closing. Report refresh is manual, with revalidation after writes.
- Existing executive finance remains separate; do not double-enter or roll these expenses into profit calculations until an accounting integration is explicitly designed.
- Closing and payments are restricted to platform super_admin; staff entry grants are explicit. No credentials or actual partner identities are seeded.

## CI verification
The branch includes .github/workflows/delivery-partner-checks.yml and disposable PostgreSQL fixtures. The SQL job applies the draft against synthetic orders and verifies totals, duplicate rollback, partner/date report filters, day closure, partial/full payment, overpayment prevention and direct-access denial. The TypeScript job installs locked dependencies and runs typecheck and targeted ESLint. A successful CI run is not a substitute for staging authentication, browser, and production configuration checks. No successful CI result has been observed yet.

## Administrator setup and release status (2026-12-04)
- Production database migration delivery_partner_settlement_initial applied; eight tables and four RPCs verified with RLS and no direct anon/authenticated grants. CI SQL, typecheck and lint passed at b9e6146. Vercel preview build ready at that commit.
- New super-admin-only /admin/now/delivery-partners/setup page supports creating company records, provisioning a dedicated password account for a verified representative, linking an existing confirmed Auth UUID, removing membership, and granting/revoking entry permissions for existing active Now staff. Account creation and membership are separate operations; if linking fails, link the existing confirmed UUID instead of creating another account. Deliver credentials privately, not in reports or chat. No actual user or company has been provisioned.
- Repeat CI and Vercel build for this change, then verify authenticated flows with actual authorized accounts before financial reliance. No production frontend release at time of this note.
