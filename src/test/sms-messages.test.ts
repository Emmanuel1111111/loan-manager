import { describe, expect, it } from "vitest";
import type { RepaymentFrequency } from "@/lib/plms/model";
import {
  COMPANY_NAME,
  customerRegisteredMessage,
  loanDisbursedMessage,
  segmentsFor,
  SMS_SEGMENT,
} from "@/lib/plms/sms-messages";

const disbursed = {
  name: "Akosua Mensah",
  reference: "LN-A5CCD416",
  amount: 10000,
  currencyCode: "GHS" as const,
  instalment: 423.08,
  periodCount: 24,
  frequency: "weekly" as RepaymentFrequency,
};

function wordFor(frequency: RepaymentFrequency) {
  return loanDisbursedMessage({ ...disbursed, frequency });
}

// Arkesel bills per 160-character segment, and one non-GSM character drops that to 70. Both
// rules are about money, not style, so they are asserted rather than trusted.
describe("customer SMS", () => {
  it("fits one segment for realistic names", () => {
    for (const name of ["Ama", "Akosua Mensah", "Abena Serwaa Oppong-Boateng"]) {
      expect(segmentsFor(customerRegisteredMessage(name)), name).toBe(1);
      expect(segmentsFor(loanDisbursedMessage({ ...disbursed, name })), name).toBe(1);
    }
  });

  it("stays inside the GSM-7 alphabet", () => {
    // No currency symbol, curly quote or dash: any of them doubles the cost of every message.
    const gsm = /^[A-Za-z0-9 .,:;!?'"()\-+/@&%*=#$\n]*$/;
    expect(customerRegisteredMessage("Akosua Mensah")).toMatch(gsm);
    expect(loanDisbursedMessage(disbursed)).toMatch(gsm);
    expect(loanDisbursedMessage(disbursed)).not.toMatch(/[₵–—’“”]/);
  });

  it("tells the borrower what they owe and how often", () => {
    const message = loanDisbursedMessage(disbursed);
    expect(message).toContain("LN-A5CCD416");
    expect(message).toContain("GHS 10,000.00");
    expect(message).toContain("GHS 423.08");
    expect(message).toContain("weekly");
    expect(message).toContain("24 payments");
    expect(message).toContain(COMPANY_NAME);
  });

  it("names each repayment rhythm in words a borrower would use", () => {
    expect(wordFor("daily")).toContain("daily");
    expect(wordFor("weekly")).toContain("weekly");
    expect(wordFor("biweekly")).toContain("fortnightly");
    expect(wordFor("monthly")).toContain("monthly");
  });

  it("greets by first name only", () => {
    expect(customerRegisteredMessage("Akosua Mensah")).toContain("Hello Akosua,");
    expect(customerRegisteredMessage("  Kofi   Annan ")).toContain("Hello Kofi,");
  });

  it("counts segments the way the provider bills them", () => {
    expect(segmentsFor("a".repeat(SMS_SEGMENT))).toBe(1);
    expect(segmentsFor("a".repeat(SMS_SEGMENT + 1))).toBe(2);
    expect(segmentsFor("")).toBe(1);
  });
});
