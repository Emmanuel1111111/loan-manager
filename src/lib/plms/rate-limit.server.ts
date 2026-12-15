import { clientAddress, database } from "./database.server";

// Failures are counted in the database rather than in memory so the limit holds across
// instances and survives a restart — an in-process counter is reset by the crash an attacker
// can cause, and does nothing behind more than one server.
const WINDOW_MINUTES = 15;
const MAX_PER_EMAIL = 5;
const MAX_PER_ADDRESS = 20;
const LOCKOUT_MESSAGE =
  "Too many sign-in attempts. Wait 15 minutes before trying again, or ask an administrator to reset your password.";

/**
 * Throw when this email or address has failed too often recently. Called before any password
 * is verified, so a locked-out caller never reaches the scrypt work either.
 */
export async function assertLoginAllowed(email: string) {
  const sql = database();
  const address = clientAddress();
  const rows = await sql<{ by_email: number; by_address: number }[]>`
    select
      count(*) filter (where email = ${email})::int as by_email,
      count(*) filter (where address = ${address})::int as by_address
    from plms.login_attempts
    where created_at > now() - ${`${WINDOW_MINUTES} minutes`}::interval
  `;
  const counts = rows[0];
  if (!counts) return;
  if (counts.by_email >= MAX_PER_EMAIL || counts.by_address >= MAX_PER_ADDRESS)
    throw new Error(LOCKOUT_MESSAGE);
}

export async function recordLoginFailure(email: string) {
  const sql = database();
  await sql`
    insert into plms.login_attempts (email, address)
    values (${email}, ${clientAddress()})
  `;
}

export async function clearLoginFailures(email: string) {
  const sql = database();
  await sql`delete from plms.login_attempts where email = ${email}`;
}

/** Drop rows outside the window so the table does not grow without bound. */
export async function pruneLoginAttempts() {
  const sql = database();
  await sql`
    delete from plms.login_attempts
    where created_at <= now() - ${`${WINDOW_MINUTES} minutes`}::interval
  `;
}
