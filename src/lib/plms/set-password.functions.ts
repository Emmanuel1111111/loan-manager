import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import {
  database,
  hashPassword,
  hashToken,
  recordActivity,
  SESSION_TTL_HOURS,
} from "./database.server";
import { sessionCookie } from "./cookies.server";
import { roleNames, isRoleValue } from "./model";

// These two functions are deliberately unauthenticated — they are how a new staff member gets
// in for the first time. The invitation token is the only credential, so:
//   - only its SHA-256 hash is stored, and the lookup is by hash
//   - the token is 256 bits of randomness, which is not guessable
//   - redemption takes a row lock and checks used_at inside the transaction, so a link cannot
//     be redeemed twice even if two tabs submit at once
//   - a used or expired link reveals nothing about whether the account exists

const tokenField = z.string().regex(/^[0-9a-f]{64}$/, "This invitation link is not valid.");

const INVALID = "This invitation link is no longer valid. Ask an administrator to send a new one.";

/** What the set-password page shows before anything is submitted. */
export const checkInvitationFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => z.object({ token: tokenField }).parse(data))
  .handler(async ({ data }) => {
    const sql = database();
    // The row is fetched without the used/expiry filters so the page can say which of the three
    // things happened. "Expired" and "replaced" look identical to a staff member otherwise, and
    // they call for different actions. This tells the holder of a token what became of that
    // token, which they already have; it reveals nothing about any other account.
    const rows = await sql<{ email: string; role: string; used: boolean; expired: boolean }[]>`
      select u.email, u.role,
             (i.used_at is not null) as used,
             (i.expires_at <= now()) as expired
      from plms.staff_invitations i
      join plms.users u on u.id = i.user_id
      where i.token_hash = ${hashToken(data.token)}
    `;
    const invitation = rows[0];
    // No row at all: the link was superseded, since issuing a new one removes the old.
    if (!invitation)
      return { valid: false as const, reason: "replaced" as const, email: "", role: "" };
    if (invitation.used)
      return { valid: false as const, reason: "used" as const, email: "", role: "" };
    if (invitation.expired)
      return { valid: false as const, reason: "expired" as const, email: "", role: "" };
    return {
      valid: true as const,
      reason: "valid" as const,
      email: invitation.email,
      role: isRoleValue(invitation.role) ? roleNames[invitation.role] : invitation.role,
    };
  });

export const setPasswordWithTokenFn = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z
      .object({
        token: tokenField,
        password: z.string().min(12, "Your password must be at least 12 characters."),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const sql = database();
    const sessionToken = randomBytes(32).toString("hex");

    await sql.begin(async (transaction) => {
      // `for update` on the invitation row: two concurrent submissions of the same link
      // serialise here, and the second sees used_at already set.
      const rows = await transaction<{ user_id: string }[]>`
        select user_id::text as user_id
        from plms.staff_invitations
        where token_hash = ${hashToken(data.token)}
          and used_at is null
          and expires_at > now()
        for update
      `;
      const invitation = rows[0];
      if (!invitation) throw new Error(INVALID);

      await transaction`
        update plms.staff_invitations
        set used_at = now()
        where token_hash = ${hashToken(data.token)}
      `;
      await transaction`
        update plms.users
        set password_hash = ${hashPassword(data.password)},
            must_change_password = false,
            password_changed_at = now(),
            invitation_accepted_at = now()
        where id = ${invitation.user_id}::uuid
      `;
      // Any session opened before the password existed is discarded.
      await transaction`delete from plms.sessions where user_id = ${invitation.user_id}::uuid`;
      await transaction`
        insert into plms.sessions (token_hash, user_id, expires_at)
        values (
          ${hashToken(sessionToken)},
          ${invitation.user_id}::uuid,
          now() + ${`${SESSION_TTL_HOURS} hours`}::interval
        )
      `;
      await recordActivity(
        transaction,
        invitation.user_id,
        "staff.password_set",
        "user",
        invitation.user_id,
      );
    });

    // Signed in straight away, so the first thing they see is the workspace.
    setResponseHeader("Set-Cookie", sessionCookie(sessionToken, 60 * 60 * SESSION_TTL_HOURS));
    return { ok: true };
  });
