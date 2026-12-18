import { describe, expect, it } from "vitest";
import {
  effectiveStatus,
  isCalendarDate,
  isRepaymentFrequency,
  terms,
  validPayment,
  type Loan,
} from "@/lib/plms/model";

function loan(overrides: Partial<Loan> = {}): Loan {
  return {
    id: "loan-id",
    reference: "LN-TEST01",
    customer_id: "customer-id",
    principal: 10000,
    interest_rate: 10,
    interest_method: "flat",
    repayment_frequency: "weekly",
    currency_code: "GHS",
    approval_role: "loan_manager",
    release_role: "accounts_officer",
    months: 6,
    total_due: 11000,
    paid: 0,
    status: "Active",
    purpose: "Stock purchase",
    disbursed_at: "2026-03-01",
    created_at: "2026-03-01",
    ...overrides,
  };
}

describe("approved amount drives the repayment schedule", () => {
  // The defect this covers: approveLoanFn recorded approved_amount but left total_due at the
  // applied-for figure, so approving a reduced amount still billed the original schedule.
  it("produces a smaller total when a reduced amount is approved", () => {
    const applied = terms(10000, 10, 6, "flat", "weekly");
    const approved = terms(8000, 10, 6, "flat", "weekly");

    expect(applied.total).toBe(11000);
    expect(approved.total).toBe(8800);
    expect(approved.total).toBeLessThan(applied.total);
    expect(approved.instalment).toBeLessThan(applied.instalment);
  });

  it("keeps the instalment consistent with the total it is derived from", () => {
    const approved = terms(8000, 10, 6, "flat", "weekly");
    // Instalments cover the total to within one rounding step per period.
    const covered = approved.instalment * approved.periodCount;
    expect(Math.abs(covered - approved.total)).toBeLessThan(approved.periodCount * 0.01 + 0.01);
  });

  it("refuses loan terms that are not real money", () => {
    expect(() => terms(0, 10, 6, "flat", "weekly")).toThrow();
    expect(() => terms(-100, 10, 6, "flat", "weekly")).toThrow();
    expect(() => terms(1000, 101, 6, "flat", "weekly")).toThrow();
    expect(() => terms(1000, 10, 0, "flat", "weekly")).toThrow();
    expect(() => terms(1000, 10, 121, "flat", "weekly")).toThrow();
    expect(() => terms(Number.NaN, 10, 6, "flat", "weekly")).toThrow();
    expect(() => terms(Number.POSITIVE_INFINITY, 10, 6, "flat", "weekly")).toThrow();
  });
});

describe("repayment bounds", () => {
  it("rejects a payment above the outstanding balance", () => {
    // 11,000 due with 10,000 paid leaves exactly 1,000 outstanding.
    expect(validPayment(loan({ paid: 10000 }), 1000.01)).toBe(false);
    expect(validPayment(loan({ paid: 10000 }), 2000)).toBe(false);
    expect(validPayment(loan({ paid: 11000 }), 0.01)).toBe(false);
  });

  it("allows a payment that exactly clears the balance", () => {
    expect(validPayment(loan({ paid: 10000, total_due: 11000 }), 1000)).toBe(true);
  });

  it("rejects zero, negative and non-finite amounts", () => {
    for (const amount of [0, -1, Number.NaN, Number.POSITIVE_INFINITY])
      expect(validPayment(loan(), amount)).toBe(false);
  });

  it("only accepts payments against a disbursed loan", () => {
    for (const status of ["Pending", "Approved", "Completed", "Rejected", "Returned"] as const)
      expect(validPayment(loan({ status }), 100)).toBe(false);
    expect(validPayment(loan({ status: "Active" }), 100)).toBe(true);
    expect(validPayment(loan({ status: "Overdue" }), 100)).toBe(true);
  });

  it("tolerates floating-point representation at the pesewa", () => {
    // 0.1 + 0.2 is 0.30000000000000004 as a double; the comparison rounds to 2dp first.
    expect(validPayment(loan({ total_due: 0.3, paid: 0.1 }), 0.2)).toBe(true);
  });
});

describe("calendar dates", () => {
  it("accepts real dates in YYYY-MM-DD form", () => {
    expect(isCalendarDate("2026-03-01")).toBe(true);
    expect(isCalendarDate("2024-02-29")).toBe(true);
  });

  it("rejects malformed values and days that do not exist", () => {
    for (const value of [
      "2026-02-30",
      "2023-02-29",
      "2026-13-01",
      "2026-00-10",
      "01-03-2026",
      "2026-3-1",
      "not a date",
      "",
      "2026-03-01T00:00:00Z",
    ])
      expect(isCalendarDate(value)).toBe(false);
    expect(isCalendarDate(20260301)).toBe(false);
    expect(isCalendarDate(null)).toBe(false);
  });
});

describe("shared union validators", () => {
  // The settings validator used to omit "daily" while the database and loan handlers accepted
  // it, so saving daily repayment settings failed with a message that named no field.
  it("accepts every repayment frequency the database allows, including daily", () => {
    for (const frequency of ["daily", "weekly", "biweekly", "monthly"])
      expect(isRepaymentFrequency(frequency)).toBe(true);
    expect(isRepaymentFrequency("yearly")).toBe(false);
    expect(isRepaymentFrequency("")).toBe(false);
    expect(isRepaymentFrequency(undefined)).toBe(false);
  });
});

describe("arrears", () => {
  // Disbursed 2026-03-01, weekly: instalment one falls due on the 8th. This used to report
  // Overdue on that very date, so a borrower paying on collection day was shown as delinquent.
  // Arrears now begin once the due date has cleared ARREARS_GRACE_DAYS.
  it("reports a loan with nothing paid as overdue once a due date has passed unanswered", () => {
    const active = loan({ months: 1, total_due: 1100, principal: 1000 });
    expect(effectiveStatus(active, "2026-03-07")).toBe("Active");
    expect(effectiveStatus(active, "2026-03-08")).toBe("Active");
    expect(effectiveStatus(active, "2026-03-11")).toBe("Overdue");
  });

  it("never reports an undisbursed or settled loan as overdue", () => {
    expect(effectiveStatus(loan({ status: "Pending", disbursed_at: null }), "2027-01-01")).toBe(
      "Pending",
    );
    expect(effectiveStatus(loan({ status: "Completed" }), "2027-01-01")).toBe("Completed");
    expect(effectiveStatus(loan({ status: "Active", disbursed_at: null }), "2027-01-01")).toBe(
      "Active",
    );
  });

  it("stays Active while repayments keep pace with the schedule", () => {
    const paidUp = loan({ months: 1, total_due: 1100, paid: 1100 });
    expect(effectiveStatus(paidUp, "2026-04-30")).toBe("Active");
  });
});
