-- Production hardening: money-integrity constraints, the indexes the application actually
-- filters on, password lifecycle, and login throttling.

-- 1. A loan can never be paid beyond what is due.
-- Defence in depth behind the conditional UPDATE in payLoanFn; before this, two concurrent
-- repayments could both pass an unlocked balance check and collectively overpay.
--
-- NOTE FOR AN EXISTING DATABASE: this is validated against current rows, so it fails if any
-- loan is already overpaid — which is exactly the corruption the old race could cause. That is
-- deliberate: silently accepting bad balances is worse than a failed migration. Find offenders
-- with the query below, correct them, then re-run.
--
--   SELECT id, reference, principal, total_due, paid, paid - total_due AS overpaid
--   FROM plms.loans WHERE paid > total_due ORDER BY paid - total_due DESC;
--
-- Likewise, migration 0006 adds a CHECK that approved_amount <= principal and will fail if an
-- approval recorded more than the amount applied for.
ALTER TABLE plms.loans
  DROP CONSTRAINT IF EXISTS loans_paid_within_total_due;
ALTER TABLE plms.loans
  ADD CONSTRAINT loans_paid_within_total_due CHECK (paid <= total_due);

-- 2. Indexes for the columns the application filters and joins on.
-- documents, sessions and guarantors already had theirs; these three were missed.
CREATE INDEX IF NOT EXISTS loans_customer_id_idx ON plms.loans(customer_id);
CREATE INDEX IF NOT EXISTS loans_status_idx ON plms.loans(status);
CREATE INDEX IF NOT EXISTS repayments_loan_id_idx ON plms.repayments(loan_id);
CREATE INDEX IF NOT EXISTS activity_entity_idx ON plms.activity(entity, entity_id);
CREATE INDEX IF NOT EXISTS activity_created_at_idx ON plms.activity(created_at DESC);

-- 3. Password lifecycle.
-- Accounts created by an administrator carry a temporary password, so they must change it
-- before they can do anything else.
ALTER TABLE plms.users
  ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS password_changed_at timestamptz;

-- 4. Login throttling.
-- Counted in the database so the limit holds across instances and survives a restart.
CREATE TABLE IF NOT EXISTS plms.login_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  address text NOT NULL DEFAULT 'unknown',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS login_attempts_email_idx ON plms.login_attempts(email, created_at DESC);
CREATE INDEX IF NOT EXISTS login_attempts_address_idx ON plms.login_attempts(address, created_at DESC);

-- 5. Let an uploader be removed without blocking on their documents.
-- documents.uploaded_by had no ON DELETE action, so deleting a staff member who had uploaded
-- anything failed with a raw foreign-key error. customer_photos already used SET NULL.
-- documents_uploaded_by_fkey is the name Postgres generates for an inline REFERENCES on this
-- column, so it can be dropped and recreated by name.
ALTER TABLE plms.documents
  ALTER COLUMN uploaded_by DROP NOT NULL;

ALTER TABLE plms.documents
  DROP CONSTRAINT IF EXISTS documents_uploaded_by_fkey;

ALTER TABLE plms.documents
  ADD CONSTRAINT documents_uploaded_by_fkey
  FOREIGN KEY (uploaded_by) REFERENCES plms.users(id) ON DELETE SET NULL;
