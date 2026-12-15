import { describe, expect, it } from "vitest";
import { scryptSync } from "node:crypto";
import { hashPassword, verifyPassword } from "@/lib/plms/database.server";

// scrypt at N=2^17 costs roughly two seconds per derivation by design — that slowness is the
// security property. These tests derive several keys each, so they need more than Vitest's
// 5-second default; without it the suite flakes under load instead of failing honestly.
const SLOW = 30_000;

describe("password hashing", () => {
  it("accepts the correct password and rejects a wrong one", () => {
    const stored = hashPassword("correct horse battery staple");
    expect(verifyPassword("correct horse battery staple", stored).valid).toBe(true);
    expect(verifyPassword("Correct horse battery staple", stored).valid).toBe(false);
    expect(verifyPassword("", stored).valid).toBe(false);
  }, SLOW);

  it("records its cost parameters so they can be raised later", () => {
    const stored = hashPassword("a password that is long enough");
    const [scheme, n, r, p] = stored.split("$");
    expect(scheme).toBe("scrypt");
    // N=2^17 follows current OWASP guidance; the previous hash used Node's 16384 default.
    expect(Number(n)).toBe(131072);
    expect(Number(r)).toBe(8);
    expect(Number(p)).toBe(1);
  }, SLOW);

  it("salts each hash, so the same password stores differently", () => {
    expect(hashPassword("the same password")).not.toBe(hashPassword("the same password"));
  }, SLOW);

  it("still verifies legacy hashes and flags them for upgrade", () => {
    // The format written before cost parameters were recorded: scrypt$salt$hash at N=16384.
    const salt = "a".repeat(32);
    const legacy = `scrypt$${salt}$${scryptSync("legacy password", salt, 64).toString("hex")}`;

    const accepted = verifyPassword("legacy password", legacy);
    expect(accepted.valid).toBe(true);
    expect(accepted.needsRehash).toBe(true);

    expect(verifyPassword("wrong password", legacy).valid).toBe(false);
  }, SLOW);

  it("does not ask for a rehash when the stored cost is already current", () => {
    const result = verifyPassword("a password that is long enough", hashPassword("a password that is long enough"));
    expect(result.valid).toBe(true);
    expect(result.needsRehash).toBe(false);
  }, SLOW);

  it("rejects malformed stored values instead of throwing", () => {
    for (const stored of ["", "not-a-hash", "scrypt$only-two", "bcrypt$a$b$c$d$e", "scrypt$x$y$z$s$h"])
      expect(verifyPassword("anything", stored).valid).toBe(false);
  }, SLOW);
});
