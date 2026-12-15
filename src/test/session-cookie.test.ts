import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A `Secure` cookie is discarded by the browser over plain HTTP. Emitting it unconditionally
// broke local sign-in: the login request succeeded and set the header, the browser dropped the
// cookie, and the next request looked signed out — so the app redirected straight back to /auth.
// These cases pin the rule down in both directions.

const headers = new Map<string, string>();

vi.mock("@tanstack/react-start/server", () => ({
  getRequestHeader: (name: string) => headers.get(name.toLowerCase()),
  setResponseHeader: () => {},
}));

const { allowInsecureCookie, sessionCookie } = await import("@/lib/plms/cookies.server");

describe("session cookie Secure flag", () => {
  const originalNodeEnv = process.env["NODE_ENV"];
  const originalOverride = process.env["ALLOW_INSECURE_COOKIES"];

  beforeEach(() => {
    headers.clear();
    delete process.env["ALLOW_INSECURE_COOKIES"];
    process.env["NODE_ENV"] = "development";
  });

  afterEach(() => {
    if (originalNodeEnv === undefined) delete process.env["NODE_ENV"];
    else process.env["NODE_ENV"] = originalNodeEnv;
    if (originalOverride === undefined) delete process.env["ALLOW_INSECURE_COOKIES"];
    else process.env["ALLOW_INSECURE_COOKIES"] = originalOverride;
  });

  it("omits Secure for plain HTTP on localhost in development", () => {
    for (const host of ["localhost:5173", "127.0.0.1:3000", "localhost", "::1", "[::1]:5173", "[::1]"]) {
      headers.set("host", host);
      expect(allowInsecureCookie(), `${host} should allow an insecure cookie`).toBe(true);
    }
  });

  it("always sets Secure in production, even on localhost", () => {
    process.env["NODE_ENV"] = "production";
    headers.set("host", "localhost:5173");
    expect(allowInsecureCookie()).toBe(false);
  });

  it("sets Secure when the request arrived over HTTPS", () => {
    headers.set("host", "localhost:5173");
    headers.set("x-forwarded-proto", "https");
    expect(allowInsecureCookie()).toBe(false);
  });

  it("reads only the first value of a forwarded proto chain", () => {
    headers.set("host", "localhost:5173");
    headers.set("x-forwarded-proto", "https, http");
    expect(allowInsecureCookie()).toBe(false);
  });

  it("sets Secure for plain HTTP to a non-loopback host, so a bad deploy fails loudly", () => {
    for (const host of ["loans.example.com", "10.0.0.5", "staging.internal"]) {
      headers.set("host", host);
      expect(allowInsecureCookie(), `${host} must still get Secure`).toBe(false);
    }
  });

  it("honours an explicit ALLOW_INSECURE_COOKIES override", () => {
    process.env["ALLOW_INSECURE_COOKIES"] = "true";
    headers.set("host", "loans.example.com");
    expect(allowInsecureCookie()).toBe(true);
  });

  it("sets Secure when no host header is present at all", () => {
    expect(allowInsecureCookie()).toBe(false);
  });

  it("emits a cookie the browser will keep over http://localhost", () => {
    headers.set("host", "localhost:5173");
    const header = sessionCookie("abc123", 86400);
    expect(header).not.toContain("Secure");
    expect(header).toContain("plms_session=abc123");
    expect(header).toContain("HttpOnly");
    expect(header).toContain("SameSite=Lax");
  });

  it("emits a Secure cookie in production", () => {
    process.env["NODE_ENV"] = "production";
    headers.set("host", "loans.example.com");
    expect(sessionCookie("abc123", 86400)).toContain("; Secure");
  });

  it("clears with the same attributes it set, so the cookie actually goes away", () => {
    headers.set("host", "localhost:5173");
    const set = sessionCookie("abc123", 86400);
    const cleared = sessionCookie("", 0);
    expect(cleared).toContain("Max-Age=0");
    expect(cleared.includes("Secure")).toBe(set.includes("Secure"));
  });
});
