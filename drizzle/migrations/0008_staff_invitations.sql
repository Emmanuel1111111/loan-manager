-- Staff onboarding by invitation link.
--
-- Previously an administrator typed a temporary password which was never delivered — the
-- onboarding email deliberately omitted it and it had to be shared out of band. Staff now
-- receive a single-use link (by email, SMS, or both) and choose their own password, so no
-- password is ever typed by someone else, transmitted, or shared verbally.

-- 1. A phone number, so an invitation can go by SMS.
ALTER TABLE plms.users
  ADD COLUMN IF NOT EXISTS phone text;

-- 2. Invitation tokens.
-- Only the SHA-256 hash is stored, exactly as session tokens are: a leaked database row cannot
-- be used to claim an account.
CREATE TABLE IF NOT EXISTS plms.staff_invitations (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES plms.users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  -- How the link was sent, for the admin's own record: 'email', 'sms' or 'email+sms'.
  sent_via text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS staff_invitations_user_id_idx ON plms.staff_invitations(user_id);
CREATE INDEX IF NOT EXISTS staff_invitations_expires_at_idx ON plms.staff_invitations(expires_at);

-- 3. Record SMS delivery for staff invitations as well as customer notifications.
-- customer_id already allows NULL, so a staff message simply has none; this column says which
-- staff account a message belonged to.
ALTER TABLE plms.sms_log
  ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES plms.users(id) ON DELETE SET NULL;

-- 4. An account awaiting its first password has no usable password hash. Recording when the
-- invitation was accepted separates "never signed in" from "set their own password".
ALTER TABLE plms.users
  ADD COLUMN IF NOT EXISTS invitation_accepted_at timestamptz;
