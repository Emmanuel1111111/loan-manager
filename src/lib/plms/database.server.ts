import { getRequestHeader } from "@tanstack/react-start/server";
import postgres, { type ISql } from "postgres";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { Role } from "./model";

const COOKIE = "plms_session";

export const SESSION_TTL_HOURS = 24;
// Renew only once the session is past halfway, so a read does not write on every request.
const SESSION_RENEW_AFTER_HOURS = SESSION_TTL_HOURS / 2;

type Sql = ReturnType<typeof postgres>;

// One pool for the process. Creating a pool per request — and ending it — meant a fresh TCP and
// TLS handshake for every query, three per loan creation. Never call .end() on this; the pool
// lives as long as the server.
let pool: Sql | undefined;

/**
 * Whether the connection string points at a transaction-mode pooler.
 *
 * Supabase's transaction pooler (port 6543) hands each statement to whichever backend is free,
 * so the named prepared statements this driver creates by default are gone by the next query
 * and every query fails. Session mode (port 5432) keeps them and is what this app wants, but
 * detecting the other port means a connection string copied from the wrong tab degrades to
 * unprepared queries instead of breaking the whole deployment.
 */
export function usesTransactionPooler(url: string) {
  try {
    return new URL(url).port === "6543";
  } catch {
    return false;
  }
}

export function database(): Sql {
  if (!pool) {
    const url = process.env["DATABASE_URL"];
    if (!url) throw new Error("DATABASE_URL is not configured.");
    pool = postgres(url, {
      max: Number(process.env["DATABASE_POOL_MAX"] ?? 10),
      idle_timeout: 30,
      connect_timeout: 10,
      ...(usesTransactionPooler(url) && { prepare: false }),
    });
  }
  return pool;
}

// For tests and graceful shutdown only. Request handlers must not call this.
export async function closeDatabase() {
  if (!pool) return;
  const closing = pool;
  pool = undefined;
  await closing.end();
}

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function readSessionToken() {
  const cookie = getRequestHeader("cookie");
  if (!cookie) return null;
  const match = cookie
    .split(/;\s*/)
    .map((part) => part.split("=", 2))
    .find(([name]) => name === COOKIE);
  return match?.[1] ?? null;
}

export function clientAddress() {
  const forwarded = getRequestHeader("x-forwarded-for");
  const first = forwarded?.split(",")[0]?.trim();
  return first || getRequestHeader("x-real-ip")?.trim() || "unknown";
}

const SCRYPT_N = 1 << 17;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;
const SCRYPT_MAXMEM = 256 * 1024 * 1024;

function derive(password: string, salt: string, n: number, r: number, p: number) {
  return scryptSync(password, salt, SCRYPT_KEYLEN, { N: n, r, p, maxmem: SCRYPT_MAXMEM });
}

export function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = derive(password, salt, SCRYPT_N, SCRYPT_R, SCRYPT_P).toString("hex");
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${hash}`;
}

interface VerifyResult {
  valid: boolean;

  needsRehash: boolean;
}

export function verifyPassword(password: string, stored: string): VerifyResult {
  const parts = stored.split("$");
  const fail: VerifyResult = { valid: false, needsRehash: false };

  let salt: string | undefined;
  let hash: string | undefined;
  let n = 16384;
  let r = 8;
  let p = 1;
  let legacy = true;

  if (parts[0] !== "scrypt") return fail;
  if (parts.length === 6) {
    const [, rawN, rawR, rawP, rawSalt, rawHash] = parts;
    n = Number(rawN);
    r = Number(rawR);
    p = Number(rawP);
    if (!Number.isInteger(n) || !Number.isInteger(r) || !Number.isInteger(p)) return fail;
    salt = rawSalt;
    hash = rawHash;
    legacy = false;
  } else if (parts.length === 3) {
    salt = parts[1];
    hash = parts[2];
  } else {
    return fail;
  }
  if (!salt || !hash) return fail;

  let actual: Buffer;
  try {
    actual = derive(password, salt, n, r, p);
  } catch {
    return fail;
  }
  const expected = Buffer.from(hash, "hex");
  if (expected.length !== actual.length) return fail;
  const valid = timingSafeEqual(actual, expected);
  return { valid, needsRehash: valid && (legacy || n < SCRYPT_N) };
}

export function isRole(value: string): value is Role {
  return ["admin", "loan_officer", "loan_manager", "accounts_officer", "management"].includes(
    value,
  );
}

export interface Identity {
  id: string;
  email: string;
  role: string;
  mustChangePassword: boolean;
}

export async function currentUser(): Promise<Identity | null> {
  const token = readSessionToken();
  if (!token) return null;
  const sql = database();
  const rows = await sql<
    {
      id: string;
      email: string;
      role: string;
      must_change_password: boolean;
      renew: boolean;
    }[]
  >`
    select u.id::text as id, u.email, u.role, u.must_change_password,
           (s.expires_at < now() + ${`${SESSION_RENEW_AFTER_HOURS} hours`}::interval) as renew
    from plms.sessions s
    join plms.users u on u.id = s.user_id
    where s.token_hash = ${hashToken(token)} and s.expires_at > now()
      -- Deactivating deletes the account's sessions, so this is the backstop for one issued
      -- in the same instant. A deactivated account must not hold a live identity.
      and u.deactivated_at is null
  `;
  const row = rows[0];
  if (!row) return null;
  // Sliding expiry: an actively used session does not expire mid-shift.
  if (row.renew) {
    await sql`
      update plms.sessions
      set expires_at = now() + ${`${SESSION_TTL_HOURS} hours`}::interval
      where token_hash = ${hashToken(token)}
    `;
  }
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    mustChangePassword: row.must_change_password,
  };
}

/** Authenticated identity with a validated role, or a thrown error. */
export async function requireUser(allowed?: readonly Role[]) {
  const user = await currentUser();
  if (!user) throw new Error("Unauthorized");
  if (!isRole(user.role)) throw new Error("Invalid staff role");
  const role: Role = user.role;
  if (allowed && !allowed.includes(role) && role !== "admin")
    throw new Error("You do not have access to this action.");
  return { ...user, role };
}

/**
 * Append an audit row. Pass the surrounding transaction so the audit entry cannot commit
 * separately from the change it describes. `ISql` is the base both the pool and a transaction
 * handle share.
 */
export async function recordActivity(
  executor: ISql,
  actor: string,
  action: string,
  entity: string,
  entityId: string,
) {
  await executor`
    insert into plms.activity (actor, action, entity, entity_id)
    values (${actor}::uuid, ${action}, ${entity}, ${entityId}::uuid)
  `;
}

export type { Sql };
