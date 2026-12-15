# Loan Manager implementation

Implemented:

- [x] Build dashboard and customer, loan, repayment, report and staff views.
- [x] Connect private records and staff sign-in through PostgreSQL server functions; no staff profile table.
- [x] Enforce staff roles, loan transitions and repayment balances.
- [x] Add customer and loan forms, and Excel (.xlsx) statements and exports.
- [x] Document-upload and staff-invitation work.
- [x] Market women loan application: market profile, guarantors, and officer approval verification.

Production hardening (12 Dec 2026):

- [x] Market profile saved through a server function — the form no longer opens a Postgres
      connection from the browser, which threw on every submission.
- [x] Guarantors commit in the same transaction as the loan, with a real loan id.
- [x] Migrations 0006 and 0007 registered in `_journal.json`; 0006's invalid
      `ALTER COLUMN ... TYPE ... CHECK` rewritten so `daily` frequency is actually permitted.
      `bun run db:check` guards the journal in CI.
- [x] Approved amount recomputes `total_due` and the instalment inside the approval transaction,
      bounded by the amount applied for.
- [x] Repayments lock the loan row and use a conditional update, with a `paid <= total_due`
      constraint behind it; completion compares rounded numerics instead of float equality.
- [x] Repayment dates validated server-side against `disbursed_at` and the server's date.
- [x] Arrears derived server-side in `getRecordsFn`, so exports and reports agree with the screen.
- [x] Login rate limiting per email and address; bootstrap admin moved out of the sign-in path
      into `bun run admin:bootstrap`.
- [x] Role checks on documents, passport photos and guarantors.
- [x] SMS webhook allowlist, HTTPS-only, private-range blocking, request timeout, and no
      response body in `plms.sms_log`.
- [x] Password lifecycle: `changePasswordFn`, admin-initiated reset, forced rotation of
      temporary passwords, and the empty `passwordreset` stub removed.
- [x] `plms.activity` written inside every mutating transaction.
- [x] Security headers and `GET /health` in `src/server.ts`.
- [x] One process-wide connection pool instead of a new pool per query.
- [x] Signature images removed from the records payload; fetched per loan on demand.
- [x] Indexes on `loans(customer_id)`, `loans(status)`, `repayments(loan_id)`, `activity`.
- [x] `drizzle/schema.ts` corrected to match the migrations (plms schema, `bytea`, text CHECKs).
- [x] Validators moved to Zod and unions shared from `model.ts` — the settings validator no
      longer rejects `daily`.
- [x] Node pinned to >=22.18 so Oxlint runs; every file back under the 400-line limit.
- [x] `start` script, CI workflow, deployment and backup runbook.
- [x] Tests: 62 passing, covering loan money arithmetic, repayment bounds, calendar dates,
      password hashing and upgrade, the SMS allowlist, the session-cookie Secure rule, and the
      Excel export format.
- [x] Every statement and export is a real .xlsx workbook: amounts as numbers Excel can total,
      dates as sortable dates, bold headings and set column widths. The old standard loan form
      was removed; the market women application is the single origination form.

Remaining before production:

- [ ] **Server-side pagination.** `getRecordsFn` still returns every customer, loan and
      repayment; the dashboard, six reports and Excel exports all aggregate client-side. The
      payload is much smaller now that signature images are excluded and the indexes exist, but
      this needs SQL aggregates and paged queries to work at tens of thousands of rows. It is a
      feature-level change to the dashboard and reports, not a patch.
- [ ] **Handler integration tests against a real database.** The current tests cover pure
      logic. The locked-repayment race, the approval recalculation and role enforcement on all
      25 server functions should be proved against PostgreSQL; CI already provisions one.
- [ ] **Rehearse a restore.** The runbook is written; the drill has not been done.
- [ ] Correction APIs operations will want weekly: void/edit a repayment with atomic `paid`
      recomputation, edit loan terms before disbursement, merge duplicate customers.
- [ ] Decide and enforce uniqueness rules: repayment `reference` per loan, and customer
      `identification`/`phone`.
- [ ] Capture the Market Women customer fields (`nickname`, `ghana_card_no`, `digital_address`,
      `marital_status`, `dependants_count`) in the customer form — the columns and model types
      exist but no screen writes them.
- [ ] Structured logging and error tracking; logging is still `console.error`.
- [ ] Object storage for documents and photos once volume grows.
