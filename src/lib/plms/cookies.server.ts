import { getRequestHeader } from "@tanstack/react-start/server";

export const SESSION_COOKIE = "plms_session";

/**
 * Whether this response's session cookie may omit `Secure`.
 *
 * A `Secure` cookie is discarded by the browser over plain HTTP, so emitting it unconditionally
 * breaks local development on http://localhost — the login request succeeds and sets the
 * header, the browser drops the cookie, and the next request looks signed out, which sends the
 * user straight back to the sign-in page.
 *
 * Derived from the request rather than an environment variable, so there is nothing to remember
 * and nothing that silently downgrades production:
 *   - HTTPS request                     -> Secure (always)
 *   - NODE_ENV=production               -> Secure (always)
 *   - plain HTTP to a non-loopback host -> Secure, so a misconfigured deploy fails loudly
 *                                          rather than issuing a session cookie in cleartext
 *   - plain HTTP to localhost in dev    -> Secure omitted
 *
 * This lives in a `.server.ts` module because it reads request headers: exported from a module
 * the client graph can reach, the server-only import is denied at build time.
 */
export function allowInsecureCookie() {
  if (process.env["ALLOW_INSECURE_COOKIES"] === "true") return true;
  if (process.env["NODE_ENV"] === "production") return false;

  const forwarded = getRequestHeader("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (forwarded === "https") return false;

  const host = hostname(getRequestHeader("host"));
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

/** Hostname from a Host header, without the port. Handles bracketed IPv6 (`[::1]:5173`). */
export function hostname(header: string | undefined) {
  const value = header?.trim().toLowerCase() ?? "";
  if (value.startsWith("[")) return value.slice(1, value.indexOf("]"));
  // A bare IPv6 address has several colons; only a host:port pair should be split.
  const colons = value.split(":").length - 1;
  return colons > 1 ? value : (value.split(":")[0] ?? "");
}

/**
 * The session cookie header. Set and clear share one builder so the clearing cookie matches the
 * one that was set — a mismatched `Secure` flag can leave the original cookie in place.
 */
export function sessionCookie(value: string, maxAgeSeconds: number) {
  const secure = allowInsecureCookie() ? "" : "; Secure";
  return `${SESSION_COOKIE}=${value}; HttpOnly${secure}; SameSite=Lax; Path=/; Max-Age=${maxAgeSeconds}`;
}
