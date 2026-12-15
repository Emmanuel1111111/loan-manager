# Production readiness — deep analysis

Date: 2026-12-11. Scope: every server API, route, migration, and cross-cutting
concern in this repository, checked against the UI that calls it.

## Verdict

**Not yet production-ready for real customer money data.** The core MVP is
complete and wired end-to-end — there are no stubbed or missing APIs behind
existing screens — but two medium-severity money-integrity findings from
[SECURITY-REVIEW.md](SECURITY-REVIEW.md) are still open, and the operational
layer (deployment, CI, backups, health checks, audit logging, password
lifecycle) does not exist yet. Fix the P0 list below, then this is deployable
for a single-branch pilot.

Current verified state: TypeScript compiler clean (0 errors), ESLint clean,
production build succeeds (`dist/server/server.js`), 9/9 tests pass. Oxlint
cannot run locally because Node 22.16 is below the 22.18 its TypeScript config
loader requires — a pre-existing environment issue, not a code defect.

## API inventory — nothing behind the UI is missing

20 server functions exist, and every one has a live UI call site. No
`TODO`/`FIXME`/stub markers exist anywhere in `src/`.

| Area | APIs | UI call sites |
|---|---|---|
| Auth & identity | `getIdentityFn`, `signupAdminFn`, `loginFn`, `logoutFn` in [server.ts](src/lib/plms/server.ts#L40) | [auth.tsx](src/routes/auth.tsx#L41), [shell.tsx](src/components/plms/shell.tsx#L53), route guards in [settings.tsx](src/routes/settings.tsx#L6) and [staff.tsx](src/routes/staff.tsx#L18) |
| Customers | `getRecordsFn`, `addCustomerFn` (create + edit, optional passport photo) in [server.ts](src/lib/plms/server.ts#L137) | [store.tsx](src/lib/plms/store.tsx#L92), [customer-form.tsx](src/components/plms/customer-form.tsx) |
| Loans & repayments | `addLoanFn`, `transitionLoanFn`, `payLoanFn` in [loans.functions.ts](src/lib/plms/loans.functions.ts#L17) | [store.tsx](src/lib/plms/store.tsx#L135) |
| Documents | `listDocumentsFn`, `uploadDocumentFn`, `downloadDocumentFn` in [documents.functions.ts](src/lib/plms/documents.functions.ts#L14) | [documents.tsx](src/components/plms/documents.tsx#L63) |
| Customer photo | `getCustomerPhotoFn` in [customer-photo.functions.ts](src/lib/plms/customer-photo.functions.ts#L9) | [customer-profile-photo.tsx](src/components/plms/customer-profile-photo.tsx#L14) |
| Staff | `listStaffFn`, `createStaffFn`, `resendStaffInviteFn`, `updateStaffFn`, `removeStaffFn` in [staff.functions.ts](src/lib/plms/staff.functions.ts#L26) | [staff.tsx](src/routes/staff.tsx#L65) |
| Settings | `getWorkspaceSettingsFn`, `saveWorkspaceSettingsFn` in [settings.functions.ts](src/lib/plms/settings.functions.ts#L110) | [store.tsx](src/lib/plms/store.tsx#L85), [settings.tsx](src/components/plms/settings.tsx) |

All 8 routes (`/`, `/auth`, `/customers`, `/loans`, `/repayments`, `/reports`,
`/settings`, `/staff`) render real components backed by these APIs. Reports
and CSV exports (6 reports) are computed client-side over `getRecordsFn` data
in [reports.tsx](src/components/plms/reports.tsx#L51) — functional, but see
P1-3 on scale.

## P0 — blockers before handling real money

1. **Server-side repayment date validation (still open).**
   [SECURITY-REVIEW.md](SECURITY-REVIEW.md#L11) flagged this and it is
   unfixed: `payLoanFn` in [loans.functions.ts](src/lib/plms/loans.functions.ts#L125)
   only checks the date is a string (line 131) and never selects
   `disbursed_at`. The disbursement/future bounds exist only in the client
   ([store.tsx](src/lib/plms/store.tsx#L146)), so any authenticated accounts
   officer can bypass them by calling the server function directly.
   Fix: select `disbursed_at`, reject malformed dates, dates before
   disbursement, and future dates, before writing.

2. **Atomic repayment balance check (still open).**
   The balance check in [loans.functions.ts](src/lib/plms/loans.functions.ts#L173)
   runs outside the transaction at line 180, which then inserts and increments
   `paid` with no row lock and no conditional update. Two concurrent payments
   can both pass and overpay the loan; the schema has no `paid ≤ total_due`
   check either, and completion is detected by float equality at line 188.
   Fix: `SELECT … FOR UPDATE` inside the transaction (or a conditional
   `UPDATE … WHERE paid + amount ≤ total_due`), plus a DB `CHECK` constraint
   as defence in depth. Apply the same lock-then-update pattern to
   `transitionLoanFn` (line 82), which has the same read-then-write race.

3. **Login rate limiting.** `loginFn` in [server.ts](src/lib/plms/server.ts#L89)
   has no throttling, lockout, or delay — unlimited password guessing against
   staff accounts. Add per-email/IP rate limiting (edge or app-level) before
   exposing the app to a network.

4. **Password lifecycle APIs do not exist.** There is no change-password,
   forgot-password, or reset-token API in `src/`. Staff passwords are set by
   an admin at creation ([staff.functions.ts](src/lib/plms/staff.functions.ts#L49)),
   emailed invitations contain no set-password link
   ([email.server.ts](src/lib/plms/email.server.ts#L32)), and the only reset
   path is the local CLI script
   ([reset-admin-password.ts](scripts/reset-admin-password.ts)). Consequences:
   temporary passwords are never forced to rotate, a forgotten password means
   shell access to the server, and there is no self-service recovery.
   Fix: `changePasswordFn` (current password required, revokes other
   sessions) and a token-based reset flow, or at minimum a forced-change flag
   on admin-created accounts.

5. **Audit log is never written.** The `plms.activity` table exists
   (migration 0000) but no code inserts into it — zero references in `src/`.
   For a lending system, who approved/released/recorded what is an
   accountability requirement, not a nice-to-have. Fix: write activity rows
   inside the same transactions as customer, loan, transition, repayment,
   staff, and settings mutations.

6. **No deployment path.** There is no `start` script in
   [package.json](package.json#L6), no Dockerfile, no CI workflow, no
   `engines` pin, and no health/readiness endpoint ([server.ts](src/server.ts#L50)
   only delegates to TanStack Start). The build outputs `dist/` but nothing
   documents how to run it. Also note:
   - The session cookie is only `Secure` when `NODE_ENV=production`
     ([server.ts](src/lib/plms/server.ts#L25)) — the deploy must set it.
   - `loginFn` auto-creates an admin from `ADMIN_EMAIL`/`ADMIN_PASSWORD` on
     every login attempt ([server.ts](src/lib/plms/server.ts#L98)). Remove
     these env vars after first bootstrap in production.
   - Pin Node ≥22.18 (or Bun) so Oxlint's TypeScript config loads in CI.
   Fix: add a `start` script, a health route, CI running
   `tsc + eslint + oxlint + vitest + build`, and a deploy runbook.

7. **No backup/restore story.** PostgreSQL is the system of record, including
   document and photo bytes (`bytea`). Nothing documents backup frequency,
   restore testing, or migration rollback. Test a restore before go-live.

## P1 — needed for safe day-to-day operations

1. **Correction APIs are missing.** Mistakes currently require direct DB
   access: no void/edit repayment (with atomic `paid`/status recomputation),
   no edit loan terms before disbursement, no delete document, no
   delete/merge duplicate customer. Add `voidRepaymentFn` and
   `deleteDocumentFn` first; they are the ones operations will need weekly.
2. **No pagination; full-table loads.** `getRecordsFn` returns every customer,
   loan, and repayment, and dashboard/reports aggregate client-side. Fine for
   hundreds of rows, unusable at tens of thousands. Add server-side
   pagination/filtering and indexes on `loans(customer_id)`, `loans(status)`,
   `repayments(loan_id)` (none exist today).
3. **Overdue status is client-only.** `effectiveStatus` in
   [model.ts](src/lib/plms/model.ts#L197) computes Overdue in the browser;
   the stored status never becomes `Overdue`, so DB queries and exports that
   bypass the client disagree with the UI. Compute it server-side in
   `getRecordsFn` or persist it with a scheduled job.
4. **SMS failure after commit surfaces as request failure.** `payLoanFn` and
   `addCustomerFn` await `sendText` after the DB write
   ([sms.server.ts](src/lib/plms/sms.server.ts#L4) also has no fetch timeout).
   A provider outage makes a successful payment look failed, inviting a
   duplicate retry. Follow the staff-invite pattern instead: record the
   outcome, return success, retry asynchronously.
5. **Idempotency and uniqueness decisions.** No unique constraint on
   repayment `reference` per loan (duplicate bank transactions can be
   recorded twice) and none on customer `identification`/`phone`/`email`
   (duplicate customers are silently allowed). Decide the business rules and
   enforce them in the schema.
6. **Staff deletion can fail on foreign keys.** `documents.uploaded_by`
   references `users` with no `ON DELETE` action, so deleting a staff member
   who uploaded documents errors with a raw database message. Use
   `ON DELETE SET NULL` (as `customer_photos` already does) or soft-delete
   staff. There is also no session-list/revoke API for admins.
7. **Test coverage is thin.** 9 tests cover pure helpers only
   ([document-validation.test.ts](src/test/document-validation.test.ts),
   [loan-settings.test.ts](src/test/loan-settings.test.ts)) plus one routing
   smoke test. No handler, auth, role, or DB integration tests exist — exactly
   the verification [SECURITY-REVIEW.md](SECURITY-REVIEW.md#L63) recommends.
   Add integration tests for the P0-1/P0-2 fixes and role enforcement on
   every server function.

## P2 — scale and polish

1. **Documents/photos in PostgreSQL.** Base64 payloads through server
   functions (2 MB photos, 5 MB documents) will strain request limits and DB
   size. Move to object storage with signed URLs when volume grows.
2. **Per-request connection pools.** Every handler calls `database()` and
   `sql.end()` ([database.server.ts](src/lib/plms/database.server.ts#L8)).
   Use one shared pool for a long-lived server process.
3. **Empty Drizzle schema.** [schema.ts](drizzle/schema.ts#L1) is `export {}`;
   migrations are hand-written SQL. Either generate the schema from the
   migrations or drop the pretence and document raw-SQL as the approach.
4. **Observability.** Logging is `console.error` only
   ([server.ts](src/server.ts#L31), [start.ts](src/start.ts#L12)) — no
   structured logs, request IDs, or error tracking. Add Sentry (or equivalent)
   and structured logging before go-live.
5. **Consistent route guards.** Only `/settings` and `/staff` use
   `beforeLoad` redirects; other pages rely on the shell gate in
   [shell.tsx](src/components/plms/shell.tsx#L221). Data is still protected
   server-side, but unify the pattern. Also hide the "Create the first
   administrator account" toggle in [auth.tsx](src/routes/auth.tsx#L121) once
   an admin exists (the server already rejects it).
6. **Stale docs.** [roadmap.md](roadmap.md) lists all items unchecked although
   they are implemented; [README.md](README.md#L3) still says "Implement
   exactly the screenshot and nothing else"; line references in
   [SECURITY-REVIEW.md](SECURITY-REVIEW.md) predate the TS4111 fixes.

## Already production-solid

- Passwords hashed with scrypt; session tokens random with only hashes stored;
  cookies `HttpOnly`, `SameSite=Lax`, `Secure` in production.
- CSRF middleware on server functions ([start.ts](src/start.ts#L23));
  parameterized SQL everywhere; server-side role checks on every handler.
- Upload validation by size, MIME type, and file signature; CSV export
  formula-injection guard in [model.ts](src/lib/plms/model.ts#L222).
- First-admin bootstrap protected by a Postgres advisory lock
  ([server.ts](src/lib/plms/server.ts#L59)); settings secrets redacted for
  non-admins ([settings.functions.ts](src/lib/plms/settings.functions.ts#L110)).
- Loan math (`terms`) validates inputs server-side and is unit-tested for
  both flat and reducing-balance methods.

## Recommended sequence

1. **Phase 0 — money integrity (P0-1, P0-2):** repayment date validation,
   transactional balance check, DB check constraint, integration tests.
2. **Phase 1 — safe exposure (P0-3, P0-4, P0-6, P0-7):** rate limiting,
   password change/reset, deploy + CI + health endpoint, backup/restore drill,
   remove `ADMIN_*` env after bootstrap, set `NODE_ENV=production`.
3. **Phase 2 — operations (P0-5, P1):** audit logging, void-repayment and
   delete-document APIs, pagination + indexes, server-side overdue status,
   SMS failure isolation.
4. **Phase 3 — scale (P2):** object storage, shared pool, observability,
   schema/docs cleanup.
