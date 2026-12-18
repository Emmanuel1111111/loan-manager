-- Removing a staff member who had done anything failed outright:
--
--   update or delete on table "users" violates foreign key constraint
--   "activity_actor_fkey" on table "activity"
--
-- plms.activity.actor references plms.users(id) with no delete rule, so Postgres restricts the
-- delete. That restriction is correct and must stay: the audit trail answers "who approved this
-- loan", and a lender cannot lose that because someone left. Cascading would destroy the trail;
-- setting the actor null would keep the rows but strip the attribution, which is the only part
-- that matters.
--
-- So an account that has acted is deactivated rather than deleted. The row survives, its audit
-- entries keep pointing at a real person, and the account can no longer sign in. An account
-- that never acted still deletes outright — a staff invite sent to the wrong address should
-- leave nothing behind.

ALTER TABLE plms.users
  ADD COLUMN IF NOT EXISTS deactivated_at timestamptz;

-- Partial index: every lookup that matters asks for the accounts that can still sign in.
CREATE INDEX IF NOT EXISTS users_active_idx
  ON plms.users (email)
  WHERE deactivated_at IS NULL;
