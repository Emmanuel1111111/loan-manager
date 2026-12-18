import { describe, expect, it } from "vitest";
import {
  amountDueBy,
  ARREARS_GRACE_DAYS,
  effectiveStatus,
  instalmentsDue,
  periodsInTerm,
  type Loan,
} from "@/lib/plms/model";

function loan(overrides: Partial<Loan> = {}): Loan {
  return {
    id: "l1",
    reference: "LN-TEST",
    customer_id: "c1",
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
    purpose: "Stock",
    disbursed_at: "2026-12-10",
    created_at: "2026-12-10T00:00:00Z",
    ...overrides,
  };
}

describe("arrears", () => {
  // The reported bug: a loan barely past its first collection day was tagged Overdue.
  it("does not flag a loan that has just been disbursed", () => {
    for (const today of ["2026-12-10", "2026-12-11", "2026-12-13", "2026-12-16"])
      expect(effectiveStatus(loan(), today), today).toBe("Active");
  });

  it("owes nothing before the first instalment falls due", () => {
    expect(instalmentsDue(loan(), "2026-12-16")).toBe(0);
    expect(amountDueBy(loan(), "2026-12-16")).toBe(0);
  });

  // Weekly loan disbursed on the 10th: instalment 1 is due on the 17th, plus three days' grace.
  it("starts counting only after the due date clears the grace period", () => {
    expect(instalmentsDue(loan(), "2026-12-17")).toBe(0); // due today, not late
    expect(instalmentsDue(loan(), "2026-12-19")).toBe(0); // inside grace
    expect(instalmentsDue(loan(), "2026-12-20")).toBe(1); // grace spent
    expect(effectiveStatus(loan(), "2026-12-20")).toBe("Overdue");
  });

  it("still catches a borrower who has genuinely stopped paying", () => {
    // 70 days after disbursement is ten collection days, but the grace period means only nine
    // have gone unanswered long enough to count.
    expect(instalmentsDue(loan(), "2027-02-18")).toBe(9);
    expect(effectiveStatus(loan(), "2027-02-18")).toBe("Overdue");
  });

  it("leaves a borrower who is up to date alone", () => {
    const periods = periodsInTerm(6, "weekly");
    const owed = Math.round(((11000 * 9) / periods) * 100) / 100;
    expect(effectiveStatus(loan({ paid: owed }), "2027-02-18")).toBe("Active");
    // A pesewa short is still short.
    expect(effectiveStatus(loan({ paid: owed - 1 }), "2027-02-18")).toBe("Overdue");
  });

  it("never counts more instalments than the loan has", () => {
    const periods = periodsInTerm(6, "weekly");
    expect(instalmentsDue(loan(), "2030-01-01")).toBe(periods);
    expect(amountDueBy(loan(), "2030-01-01")).toBe(11000);
  });

  it("only applies to disbursed, active loans", () => {
    expect(effectiveStatus(loan({ status: "Pending", disbursed_at: null }), "2030-01-01")).toBe(
      "Pending",
    );
    expect(effectiveStatus(loan({ status: "Completed" }), "2030-01-01")).toBe("Completed");
    expect(effectiveStatus(loan({ disbursed_at: null }), "2030-01-01")).toBe("Active");
  });

  // Month arithmetic has to survive a 31st falling into a 30- or 28-day month.
  it("handles monthly instalments across short months", () => {
    const monthly = loan({ repayment_frequency: "monthly", disbursed_at: "2026-01-31", months: 6 });
    expect(instalmentsDue(monthly, "2026-02-28")).toBe(0); // 28 Feb is the due date itself
    expect(instalmentsDue(monthly, "2026-03-03")).toBe(1); // grace spent
    expect(instalmentsDue(monthly, "2026-04-03")).toBe(2);
  });

  it("treats a loan disbursed in the future as owing nothing", () => {
    expect(instalmentsDue(loan({ disbursed_at: "2027-06-01" }), "2026-12-18")).toBe(0);
  });

  it("exposes the grace period rather than burying it", () => {
    expect(ARREARS_GRACE_DAYS).toBeGreaterThan(0);
  });
});

describe("arrears anchor", () => {
  // Collection rarely starts the day money is released. Counting from disbursement made a
  // borrower who was paying on their real cycle look behind from the very first week.
  it("counts from the first repayment, not from disbursement", () => {
    // Disbursed on the 10th, first collection on the 17th: a week later they owe one instalment.
    const paying = loan({ first_repayment_date: "2026-12-17" });
    expect(instalmentsDue(paying, "2026-12-27")).toBe(1);
    // Measured from disbursement the same date would already be two instalments in.
    expect(instalmentsDue(loan(), "2026-12-27")).toBe(2);
  });

  it("gives the borrower the grace period from their own first payment", () => {
    const paying = loan({ first_repayment_date: "2026-12-17" });
    expect(instalmentsDue(paying, "2026-12-24")).toBe(0); // due date itself
    expect(instalmentsDue(paying, "2026-12-26")).toBe(0); // inside grace
    expect(instalmentsDue(paying, "2026-12-27")).toBe(1); // grace spent
  });

  // The load-bearing fallback: anchoring only to the first repayment would mean a borrower who
  // never pays anything could never be flagged.
  it("still catches a borrower who has never repaid at all", () => {
    // No anchor at all: loan() does not set one, which is the state before any repayment.
    const silent = loan({ paid: 0 });
    expect(instalmentsDue(silent, "2027-02-18")).toBe(9);
    expect(effectiveStatus(silent, "2027-02-18")).toBe("Overdue");
  });

  it("does not let a late first payment push the loan past its own term", () => {
    const late = loan({ first_repayment_date: "2027-01-10" });
    const periods = periodsInTerm(6, "weekly");
    expect(instalmentsDue(late, "2030-01-01")).toBe(periods);
    expect(amountDueBy(late, "2030-01-01")).toBe(11000);
  });

  it("ignores an unparseable anchor rather than owing nothing forever", () => {
    const broken = loan({ first_repayment_date: "not-a-date" });
    expect(instalmentsDue(broken, "2027-02-18")).toBe(9); // falls back to disbursement
  });
});
