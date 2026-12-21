import { describe, expect, it } from "vitest";
import { can, effectiveStatus, terms, type Loan, type WorkspaceSettings } from "@/lib/plms/model";

describe("workspace loan settings", () => {
  it("preserves flat full-term interest while calculating frequency-specific instalments", () => {
    expect(terms(1000, 10, 6, "flat", "monthly")).toEqual({
      total: 1100,
      interest: 100,
      instalment: 183.33,
      periodCount: 6,
    });
    // Four weeks to a month, so six months is 24 collections and not the calendar's 26.
    expect(terms(1000, 10, 6, "flat", "weekly").periodCount).toBe(24);
    expect(terms(1000, 10, 3, "flat", "weekly").periodCount).toBe(12);
    expect(terms(1000, 10, 6, "flat", "biweekly").periodCount).toBe(12);
  });

  it("calculates a reducing-balance loan using its annual rate", () => {
    const result = terms(12000, 12, 12, "reducing_balance", "monthly");
    expect(result.instalment).toBe(1066.19);
    expect(result.total).toBe(12794.28);
  });

  it("uses each loan's saved frequency to determine overdue status", () => {
    const loan: Loan = {
      id: "loan-id",
      reference: "LN-123",
      customer_id: "customer-id",
      principal: 1000,
      interest_rate: 10,
      interest_method: "flat",
      repayment_frequency: "weekly",
      currency_code: "GHS",
      approval_role: "loan_manager",
      release_role: "accounts_officer",
      months: 1,
      total_due: 1100,
      paid: 0,
      status: "Active",
      purpose: "Working capital",
      disbursed_at: "2026-03-01",
      created_at: "2026-03-01",
    };

    expect(effectiveStatus(loan, "2026-03-07")).toBe("Active");
    // The 8th is the due date itself, which is inside the arrears grace period.
    expect(effectiveStatus(loan, "2026-03-08")).toBe("Active");
    expect(effectiveStatus(loan, "2026-03-11")).toBe("Overdue");
  });

  it("uses the configured workflow roles for approvals and release", () => {
    const workflow: Pick<WorkspaceSettings, "approvalRole" | "releaseRole"> = {
      approvalRole: "management",
      releaseRole: "management",
    };
    expect(can("management", "approve", workflow)).toBe(true);
    expect(can("loan_manager", "approve", workflow)).toBe(false);
    expect(can("management", "release", workflow)).toBe(true);
    expect(can("accounts_officer", "release", workflow)).toBe(false);
  });
});
