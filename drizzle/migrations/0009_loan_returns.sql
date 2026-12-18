-- Returning a loan to the officer now carries a reason.
--
-- 'Returned' was already a valid status and the officer could already push the loan back to
-- 'Pending', but nothing recorded *why* it came back, so the officer saw a returned loan with no
-- indication of what to change. The reason is the whole point of a return.
--
-- This is a history table rather than a column on plms.loans: a loan can be sent back more than
-- once, and the earlier rounds are part of the loan file. The partial unique index keeps at most
-- one unresolved return per loan, so "the current reason" is always a single row.

CREATE TABLE IF NOT EXISTS plms.loan_returns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id uuid NOT NULL REFERENCES plms.loans(id) ON DELETE CASCADE,
  -- An empty reason is the same as no reason, so it is refused in the database as well as in
  -- the handler.
  reason text NOT NULL CHECK (length(btrim(reason)) > 0),
  -- Kept if the account is later removed: the loan file should not lose its history with it.
  returned_by uuid REFERENCES plms.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Set when the officer resubmits, which closes that round of review.
  resolved_at timestamptz
);

CREATE INDEX IF NOT EXISTS loan_returns_loan_idx
  ON plms.loan_returns (loan_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS loan_returns_one_open_per_loan
  ON plms.loan_returns (loan_id)
  WHERE resolved_at IS NULL;

-- Any loan already sitting in Returned predates this table and has no recorded reason. Give it
-- a placeholder so the officer sees something honest rather than an empty panel.
INSERT INTO plms.loan_returns (loan_id, reason)
SELECT id, 'Returned before reasons were recorded. Ask the reviewer what needs changing.'
FROM plms.loans
WHERE status = 'Returned'
  AND NOT EXISTS (
    SELECT 1 FROM plms.loan_returns r WHERE r.loan_id = plms.loans.id AND r.resolved_at IS NULL
  );
