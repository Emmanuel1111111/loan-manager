import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import {
  currentUser,
  database,
  hashPassword,
  hashToken,
  isRole,
  readSessionToken,
  recordActivity,
  SESSION_TTL_HOURS,
  verifyPassword,
} from "./database.server";
import { assertLoginAllowed, clearLoginFailures, recordLoginFailure } from "./rate-limit.server";
import { sessionCookie } from "./cookies.server";

const MAX_AGE = 60 * 60 * SESSION_TTL_HOURS;

function setSessionCookie(token: string) {
  setResponseHeader("Set-Cookie", sessionCookie(token, MAX_AGE));
}

function clearSessionCookie() {
  setResponseHeader("Set-Cookie", sessionCookie("", 0));
}

const emailField = z.preprocess(
  (value) => (typeof value === "string" ? value.trim().toLowerCase() : value),
  z.email("Enter a valid email address."),
);

const credentials = z.object({
  email: emailField,
  password: z.string().min(1, "Enter your password."),
});

const newCredentials = z.object({
  email: emailField,
  password: z.string().min(12, "Password must be at least 12 characters"),
});

export const getIdentityFn = createServerFn({ method: "GET" }).handler(async () => {
  return currentUser();
});

export const signupAdminFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => newCredentials.parse(data))
  .handler(async ({ data }) => {
    const sql = database();
    const token = randomBytes(32).toString("hex");
    await sql.begin(async (transaction) => {
      await transaction`select pg_advisory_xact_lock(1907283645)`;
      const users = await transaction<
        { count: number }[]
      >`select count(*)::int as count from plms.users`;
      if ((users[0]?.count ?? 0) > 0) {
        throw new Error("An account already exists. Ask an administrator to create staff.");
      }
      const created = await transaction<{ id: string }[]>`
        insert into plms.users (email,password_hash,role,password_changed_at)
        values (${data.email},${hashPassword(data.password)},'admin',now())
        returning id::text as id
      `;
      const user = created[0];
      if (!user) throw new Error("Could not create administrator account.");
      await transaction`
        insert into plms.sessions (token_hash,user_id,expires_at)
        values (${hashToken(token)},${user.id}::uuid,now() + ${`${SESSION_TTL_HOURS} hours`}::interval)
      `;
      await recordActivity(transaction, user.id, "signup", "user", user.id);
    });
    setSessionCookie(token);
    return { ok: true };
  });

export const loginFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => credentials.parse(data))
  .handler(async ({ data }) => {
    await assertLoginAllowed(data.email);

    const sql = database();
    const rows = await sql<
      { id: string; email: string; password_hash: string; role: string; deactivated: boolean }[]
    >`
      select id::text as id, email, password_hash, role,
             (deactivated_at is not null) as deactivated
      from plms.users where email = ${data.email}
    `;
    const user = rows[0];
    const result = user
      ? verifyPassword(data.password, user.password_hash)
      : { valid: false, needsRehash: false };

    // A deactivated account is treated exactly like a wrong password, so this endpoint cannot
    // be used to work out which addresses still belong to staff.
    if (!user || !result.valid || user.deactivated) {
      await recordLoginFailure(data.email);
      throw new Error("Invalid email or password");
    }

    const token = randomBytes(32).toString("hex");
    await sql.begin(async (transaction) => {
      // Expired rows are cleared for everyone; this user's live sessions on other devices are
      // left alone. Signing in on a phone should not sign the same person out at their desk.
      await transaction`delete from plms.sessions where expires_at <= now()`;
      await transaction`
        insert into plms.sessions (token_hash, user_id, expires_at)
        values (${hashToken(token)}, ${user.id}::uuid, now() + ${`${SESSION_TTL_HOURS} hours`}::interval)
      `;
      // Upgrade a hash stored under weaker scrypt parameters, now that the password is known.
      if (result.needsRehash) {
        await transaction`
          update plms.users set password_hash = ${hashPassword(data.password)}
          where id = ${user.id}::uuid
        `;
      }
      await recordActivity(transaction, user.id, "login", "user", user.id);
    });
    await clearLoginFailures(data.email);
    setSessionCookie(token);
    return { ok: true };
  });

export const logoutFn = createServerFn({ method: "POST" }).handler(async () => {
  const token = readSessionToken();
  if (token) {
    const sql = database();
    await sql`delete from plms.sessions where token_hash = ${hashToken(token)}`;
  }
  clearSessionCookie();
  return { ok: true };
});

export const changePasswordFn = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z
      .object({
        currentPassword: z.string().min(1, "Enter your current password."),
        newPassword: z.string().min(12, "New password must be at least 12 characters."),
      })
      .refine(
        (value) => value.currentPassword !== value.newPassword,
        "Choose a password you have not used before.",
      )
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await currentUser();
    if (!user) throw new Error("Unauthorized");
    if (!isRole(user.role)) throw new Error("Invalid staff role");

    const sql = database();
    const rows = await sql<{ password_hash: string }[]>`
      select password_hash from plms.users where id = ${user.id}::uuid
    `;
    const stored = rows[0];
    if (!stored || !verifyPassword(data.currentPassword, stored.password_hash).valid)
      throw new Error("Your current password is incorrect.");

    const token = randomBytes(32).toString("hex");
    await sql.begin(async (transaction) => {
      await transaction`
        update plms.users
        set password_hash = ${hashPassword(data.newPassword)},
            must_change_password = false,
            password_changed_at = now()
        where id = ${user.id}::uuid
      `;
      // Changing a password revokes every other session, including any an attacker holds.
      await transaction`delete from plms.sessions where user_id = ${user.id}::uuid`;
      await transaction`
        insert into plms.sessions (token_hash, user_id, expires_at)
        values (${hashToken(token)}, ${user.id}::uuid, now() + ${`${SESSION_TTL_HOURS} hours`}::interval)
      `;
      await recordActivity(transaction, user.id, "password.change", "user", user.id);
    });
    setSessionCookie(token);
    return { ok: true };
  });
