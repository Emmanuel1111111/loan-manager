# Loan Manager

A private loan management system for microfinance lending: customer records, loan applications
and approvals, repayments, reports and staff access control, backed by PostgreSQL.

## Development

Requires **Node.js 22.18 or newer** (Oxlint's TypeScript config loader needs it, and below that
version the project's own lint rules silently do not run) and Bun.

```sh
git clone <this-repository-url>
cd <repository-name>
bun install
cp .env.example .env     # then set DATABASE_URL
bun run db:migrate
bun run dev
```

Run everything CI runs before pushing:

```sh
bun run check            # typecheck -> lint -> migration journal -> tests
```

## PostgreSQL

Copy `.env.example` to `.env` and set `DATABASE_URL`, then run:

```sh
bun run db:migrate
bun run dev
```

Customer passport photos can be uploaded as JPEG or PNG files up to 2 MB and are stored in
PostgreSQL.

### First administrator

Set `ADMIN_EMAIL` and `ADMIN_PASSWORD`, then run the bootstrap command **once**:

```sh
bun run admin:bootstrap
```

Remove both variables from the environment afterwards. Nothing else reads them — the sign-in
path deliberately does not, so a wrong-password attempt cannot trigger a database write.

Staff accounts an administrator creates start with `must_change_password` set: the account is
redirected to **Your account** and cannot use the rest of the workspace until the temporary
password is replaced.

To reset an administrator password locally, run:

```sh
bun run admin:reset-password
```

The command lists administrator email addresses, prompts for the account to reset, and asks for
the new password twice without displaying it. If no administrator exists, it lists staff accounts
and lets you explicitly promote one. It updates the database configured by `DATABASE_URL` and
revokes existing sessions for that account.

## SMS notifications

SMS goes through **Arkesel** (`https://sms.arkesel.com`, v2 API). Set `ARKESEL_API_KEY` and
`ARKESEL_SENDER_ID` on the server — the sender id must be registered with Arkesel and is at
most 11 characters. Administrators switch customer notifications on in Settings; the provider
endpoint is fixed in the code rather than configurable, so no operator setting can redirect the
API key elsewhere.

Ghanaian numbers are accepted in the forms staff actually type — `024 123 4567`,
`+233241234567`, `233241234567` — and normalised to `233XXXXXXXXX`. A number that cannot be
read is reported rather than silently sent nowhere. Delivery is recorded in `plms.sms_log` with
the status and Arkesel's message id; the provider's response body is never logged.

Delivery never fails the operation that triggered it: a repayment or registration commits first
and the notification outcome is reported back, so a provider outage cannot make a saved payment
look unsaved and invite a duplicate entry.

The `arkesel` and `arkesel-js` npm packages are deliberately not used — both were last published
in April 2022 and wrap the older v1 API. [arkesel.server.ts](src/lib/plms/arkesel.server.ts) is
a single typed `fetch` against the documented endpoint, with its own timeout.

## Workspace settings

Administrators can configure the currency (GHS, USD, or GBP), interest method (flat full-term or
reducing balance with an annual rate), repayment frequency, loan-term limits, and approval and
release roles in Settings. These defaults apply to new loan applications; existing loans retain
their saved currency, terms, frequency, and workflow roles.

## Deploying to Render

One **web service**, not a static site plus an API: pages are server-rendered and every
`createServerFn` handler compiles into the same Node process, which also serves the client
assets. `render.yaml` holds the service config.

The database is **Supabase**, not Render Postgres: Render's free Postgres is deleted about 44
days after creation and has no backups, which is not a place for a loan book.

### 1. Supabase

Create the project in **eu-central-1 (Frankfurt)** to match the Render region, and keep the
database password. Then open *Connect* and copy the **Session pooler** URI — port **5432**, host
`aws-0-<region>.pooler.supabase.com`, user `postgres.<project-ref>` — and append
`?sslmode=require`.

Use session mode, not the transaction pooler on 6543. Transaction mode hands each statement to
whichever backend is free, so the named prepared statements this driver creates by default are
gone by the next query. `database()` detects port 6543 and falls back to unprepared queries, so
the wrong string degrades rather than breaking everything, but session mode is the right one.

A free Supabase project **pauses after 7 days without activity** and is restored by hand from
the dashboard. Combined with Render's own spin-down, expect to wake both after a quiet week.

### 2. Migrations, before the first deploy

Free Render services have no shell, so run these from your machine with `DATABASE_URL` pointing
at Supabase:

```bash
bun run db:migrate     # applies all 9 migrations
bun run db:check       # confirms the journal matches the directory
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='…' bun run admin:bootstrap
```

### 3. The web service

New → Web Service → connect this repo, leaving **Root Directory** blank: `package.json`,
`bun.lock` and `vite.config.ts` all sit at the repository root. Render reads `render.yaml`, so
the build and start commands, health check, `HOST` and Node version come from there.

`HOST=0.0.0.0` is not optional. Nitro passes `hostname: process.env.HOST` to srvx unchanged, and
with it unset the server binds IPv6 `::` only; Render scans `0.0.0.0` over IPv4 and fails the
deploy with "no open ports detected on 0.0.0.0". Add the secrets listed in that file in
the dashboard. If the build log reports that `bun` is unavailable, switch the commands to
`npm install && npm run build` and `npm run start`.

### 4. After the first deploy

1. Sign in, then set **Settings → Staff invitation website URL** to
   `https://<service>.onrender.com`. Invitation links are built from it, so until it is changed
   they point at `127.0.0.1` and open on nobody's phone.
2. Delete `ADMIN_EMAIL` and `ADMIN_PASSWORD` from the Render environment.
3. Free services spin down after 15 minutes idle and take about a minute to wake, which loan
   officers in the field will notice.

## Returning a loan for correction

A reviewer who is not ready to approve or reject sends the application back to the officer.

1. **Return** opens a dialog that requires a reason of at least ten characters. There is no path
   to `Returned` without one: `transitionLoanFn` no longer accepts that status at all, so the
   reason cannot be skipped by calling the generic transition endpoint.
2. The reason, the reviewer's email and the date are stored in `plms.loan_returns` and shown on
   the loan. A partial unique index keeps at most one unresolved return per loan, so "the current
   reason" is always a single row, while earlier rounds stay in the loan's history.
3. **Edit loan** lets the officer correct the principal, rate, term, repayment frequency and
   purpose while the loan is `Returned` — and only then, so figures cannot move under a reviewer
   who is mid-review. The customer, guarantors and signed declaration are not editable: changing
   those is a new application, not a correction.
4. Saving recomputes `total_due` through `terms()`. That column stopped being generated in
   migration 0004, so every write path has to recompute it; a correction that would drop the
   amount owed below what has already been repaid is refused with a readable message rather than
   hitting the `paid <= total_due` constraint.
5. **Resubmit for review** returns the loan to `Pending` and marks the return resolved.

## Staff onboarding

Adding a staff member sends them a **single-use invitation link**; they choose their own
password and are signed in. No password is ever typed by an administrator, transmitted, or
shared verbally.

1. An administrator enters the staff email, an optional phone number, and a role, and picks
   email, SMS, or **Copy the link myself**.
2. The account is created with no usable password and `must_change_password` set.
3. A 256-bit token is generated; only its SHA-256 hash is stored in `plms.staff_invitations`,
   the same way session tokens are handled.
4. The link (`/set-password?token=…`) is delivered by Resend and/or Arkesel. Each channel
   reports separately, so one failing never hides the other succeeding.
   **No provider is required:** with *Copy the link myself* the link is shown to the
   administrator to pass on directly, which is the only route available until a domain is
   verified with Resend — its shared `onboarding@resend.dev` sender only delivers to the Resend
   account owner's own address. The same link is available later from **Copy link** on any staff
   row, which issues a fresh token and invalidates the previous one. Treat the link as a
   credential: it sets that account's password, so send it directly, never to a group.
5. The staff member sets a password of at least 12 characters. The token is single-use, expires
   after 7 days, and redemption takes a row lock — so the same link cannot be used twice even
   from two tabs.

Set the staff website URL in Settings to the address staff can actually reach; the default
`http://127.0.0.1:5173` only works for a local setup, and it is what the invitation link is
built from.

"Resend invitation" issues a **new** token and invalidates the previous one, so a forwarded or
stale link stops working. An expired or already-used link shows a plain explanation and a link
to sign in, and reveals nothing about whether the account exists.

Requirements: `RESEND_API_KEY` for email (`RESEND_FROM_EMAIL` is optional and defaults to
`onboarding@resend.dev` for testing — use an address on a domain verified with Resend in
production), and `ARKESEL_API_KEY` plus `ARKESEL_SENDER_ID` for SMS. The Add staff button stays
disabled until at least one channel is configured, and says which is missing.

### Administrators cannot lock themselves out

- An administrator's own row in Staff & access shows their role as read-only text. Changing it
  from that dropdown used to be possible in one click, which removed their own access — and the
  Settings and Staff pages with it — immediately.
- `updateStaffFn` refuses any self-role-change server-side, not only when you are the last
  administrator.
- Adding staff with your own sign-in email is refused with a clear message instead of failing on
  the unique email index with a raw database error.

