import { describe, expect, it } from "vitest";
import {
  emptyGuarantor,
  initialForm,
  validateApplicationStep,
  STEP_ORDER,
  type GuarantorDraft,
  type MarketWomenForm,
} from "@/components/plms/market-women-state";

// A returned loan is corrected through the same six steps the application was filled in on, so
// one rule set covers both. These pin that down: before this was shared, the correction form
// only exposed the loan terms and could save an application the original form would have
// refused — no guarantor, no signature, no sales figures.

function completeApplication(): { form: MarketWomenForm; guarantors: GuarantorDraft[] } {
  return {
    form: {
      ...initialForm(),
      customerId: "11111111-1111-4111-8111-111111111111",
      principal: 5000,
      purpose: "Restock the stall",
      marketName: "Makola",
      productsSold: "Provisions",
      dailySales: 400,
      weeklySales: 2400,
      weeklyProfit: 600,
      applicantDeclaration: true,
      applicantSignatureData: "data:image/png;base64,AAAA",
      declarationDate: "2026-12-21",
    },
    guarantors: [{ ...emptyGuarantor(), full_name: "Ama Serwaa", phone: "0241234567" }],
  };
}

describe("returned loan correction", () => {
  it("accepts a complete application on every step", () => {
    const { form, guarantors } = completeApplication();
    for (const step of STEP_ORDER)
      expect(validateApplicationStep(step, form, guarantors), `step ${String(step)}`).toBeNull();
  });

  it("names what is missing on each step rather than failing silently", () => {
    const base = completeApplication();
    const cases: {
      step: 1 | 2 | 3 | 4 | 5;
      form: MarketWomenForm;
      guarantors: GuarantorDraft[];
    }[] = [
      { step: 1, form: { ...base.form, purpose: "  " }, guarantors: base.guarantors },
      { step: 2, form: { ...base.form, marketName: "" }, guarantors: base.guarantors },
      { step: 3, form: { ...base.form, weeklyProfit: 0 }, guarantors: base.guarantors },
      { step: 4, form: base.form, guarantors: [{ ...emptyGuarantor(), full_name: "" }] },
      { step: 5, form: { ...base.form, applicantDeclaration: false }, guarantors: base.guarantors },
    ];
    for (const item of cases) {
      const problem = validateApplicationStep(item.step, item.form, item.guarantors);
      expect(problem, `step ${String(item.step)}`).toBeTruthy();
      expect(problem?.length ?? 0, `step ${String(item.step)}`).toBeGreaterThan(5);
    }
  });

  // A guarantor with a name but no phone number cannot be contacted, which is the whole point
  // of recording one.
  it("requires a phone number once a guarantor is named", () => {
    const { form } = completeApplication();
    const guarantors = [{ ...emptyGuarantor(), full_name: "Ama Serwaa", phone: "" }];
    expect(validateApplicationStep(4, form, guarantors)).toBe(
      "Enter the guarantor's phone number.",
    );
  });

  it("requires a signature, not just the declaration tick", () => {
    const { form, guarantors } = completeApplication();
    expect(validateApplicationStep(5, { ...form, applicantSignatureData: "" }, guarantors)).toBe(
      "Record the applicant's signature or thumbprint.",
    );
  });
});
