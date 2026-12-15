import { closeDatabase, database, hashPassword } from "../src/lib/plms/database.server";

// The first administrator used to be upserted inside loginFn, from ADMIN_EMAIL and
// ADMIN_PASSWORD, on every single login attempt. That meant an unauthenticated wrong-password
// request triggered a database write and a key derivation, and because the upsert was
// `on conflict do nothing`, rotating ADMIN_PASSWORD silently had no effect at all.
//
// Bootstrap is an explicit, one-time deploy step instead. Run it once, then remove ADMIN_EMAIL
// and ADMIN_PASSWORD from the environment.

async function bootstrapAdmin() {
  const email = process.env["ADMIN_EMAIL"]?.trim().toLowerCase();
  const password = process.env["ADMIN_PASSWORD"];

  if (!email || !password)
    throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD before running this command.");
  if (password.length < 12) throw new Error("ADMIN_PASSWORD must be at least 12 characters.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new Error("ADMIN_EMAIL is not a valid email address.");

  const sql = database();
  try {
    const result = await sql.begin(async (transaction) => {
      await transaction`select pg_advisory_xact_lock(1907283645)`;
      const existing = await transaction<{ count: number }[]>`
        select count(*)::int as count from plms.users
      `;
      if ((existing[0]?.count ?? 0) > 0) {
        const match = await transaction<{ id: string; role: string }[]>`
          select id::text as id, role from plms.users where email = ${email}
        `;
        const account = match[0];
        if (!account)
          return {
            created: false,
            message:
              "Accounts already exist and this email is not one of them. Use `bun run admin:reset-password` instead.",
          };
        await transaction`
          update plms.users
          set role = 'admin',
              password_hash = ${hashPassword(password)},
              must_change_password = false,
              password_changed_at = now()
          where id = ${account.id}::uuid
        `;
        await transaction`delete from plms.sessions where user_id = ${account.id}::uuid`;
        return { created: false, message: `Reset the password for the existing admin ${email}.` };
      }

      const created = await transaction<{ id: string }[]>`
        insert into plms.users (email, password_hash, role, password_changed_at)
        values (${email}, ${hashPassword(password)}, 'admin', now())
        returning id::text as id
      `;
      if (!created[0]) throw new Error("Could not create the administrator account.");
      return { created: true, message: `Created the first administrator: ${email}.` };
    });

    console.log(result.message);
    console.log("Now remove ADMIN_EMAIL and ADMIN_PASSWORD from the server environment.");
  } finally {
    await closeDatabase();
  }
}

void bootstrapAdmin().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Could not bootstrap the administrator.");
  process.exitCode = 1;
});
