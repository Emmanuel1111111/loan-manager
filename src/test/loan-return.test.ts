import { describe, expect, it } from "vitest";
import { terms, STATUSES, type Status } from "@/lib/plms/model";

// total_due stopped being a generated column in migration 0004, so every write path has to
// recompute it. These pin the arithmetic an edit to a returned loan must reproduce.
describe("returned loan corrections", () => {
  it("recomputes the amount owed from the corrected terms", () => {
    expect(terms(3000, 5, 6, "flat", "monthly").total).toBe(3150);
    expect(terms(5000, 10, 6, "flat", "monthly").total).toBe(5500);
    // Reducing the principal must reduce what is owed, not leave the old figure behind.
    expect(terms(3000, 10, 6, "flat", "monthly").total).toBeLessThan(
      terms(5000, 10, 6, "flat", "monthly").total,
    );
  });

  it("keeps the amount owed to the pesewa", () => {
    const { total } = terms(1333.33, 7.5, 3, "flat", "weekly");
    expect(total).toBe(Math.round(total * 100) / 100);
  });

  it("refuses terms it cannot compute, rather than writing a wrong figure", () => {
    for (const bad of [
      () => terms(0, 10, 6, "flat", "monthly"),
      () => terms(-100, 10, 6, "flat", "monthly"),
      () => terms(1000, 101, 6, "flat", "monthly"),
      () => terms(1000, 10, 0, "flat", "monthly"),
      () => terms(1000, 10, 121, "flat", "monthly"),
      () => terms(1000, 10, 1.5, "flat", "monthly"),
    ])
      expect(bad).toThrow();
  });

  // A correction that drops the amount owed below what has been repaid would hit the
  // paid <= total_due CHECK as a raw constraint violation, so the handler checks it first.
  it("detects a correction that falls below what has been repaid", () => {
    const paid = 2000;
    expect(terms(1000, 5, 6, "flat", "monthly").total).toBeLessThan(paid);
    expect(terms(5000, 5, 6, "flat", "monthly").total).toBeGreaterThan(paid);
  });
});

describe("return workflow statuses", () => {
  it("still recognises Returned as a loan status", () => {
    const returned: Status = "Returned";
    expect(STATUSES).toContain(returned);
    expect(STATUSES).toContain("Pending");
  });
});
