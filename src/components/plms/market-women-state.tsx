import { useState } from "react";
import type { usePlms } from "@/lib/plms/store";
import type { GuarantorRelationship, RepaymentFrequency, terms } from "@/lib/plms/model";

export type Step = 1 | 2 | 3 | 4 | 5 | 6;

export const STEP_ORDER: readonly Step[] = [1, 2, 3, 4, 5, 6];

/**
 * The six sections, in order. Here rather than beside the progress strip that draws them: the
 * strip is a component, and a module that exports components cannot also export constants
 * without breaking fast refresh.
 */
export const STEP_LABELS: Record<Step, string> = {
  1: "Loan details",
  2: "Market & business",
  3: "Sales & income",
  4: "Guarantor",
  5: "Declaration",
  6: "Review & submit",
};

/**
 * Move one step forwards or backwards, clamped at both ends.
 *
 * Indexing the declared order keeps the result a `Step` without asserting one: arithmetic on the
 * union widens to `number`, which is why the callers used to cast the result back.
 */
export function shiftStep(current: Step, delta: 1 | -1): Step {
  return STEP_ORDER[STEP_ORDER.indexOf(current) + delta] ?? current;
}

export interface GuarantorDraft {
  full_name: string;
  market_stall_no: string;
  phone: string;
  relationship: GuarantorRelationship;
  signature_data: string;
  is_primary: boolean;
}

/**
 * The whole application as one object. It was 26 separate useState values, which meant the step
 * panels could only be split out of the form by threading 50-odd props through them.
 */
export interface MarketWomenForm {
  principal: number;
  rate: number;
  months: number;
  repaymentFrequency: RepaymentFrequency;
  purpose: string;
  customerId: string;
  marketName: string;
  stallNumber: string;
  stallLocation: string;
  productsSold: string;
  yearsInMarket: number;
  stallOwnership: "Own" | "Rent";
  marketDays: string;
  dailySales: number;
  weeklySales: number;
  weeklyProfit: number;
  hasOtherBusiness: boolean;
  otherBusinessDetails: string;
  previousLoan: boolean;
  previousLoanSource: string;
  previousLoanCompleted: boolean;
  applicantDeclaration: boolean;
  applicantSignatureData: string;
  declarationDate: string;
}

export function emptyGuarantor(): GuarantorDraft {
  return {
    full_name: "",
    market_stall_no: "",
    phone: "",
    relationship: "Fellow Trader",
    signature_data: "",
    is_primary: true,
  };
}

export function initialForm(): MarketWomenForm {
  return {
    principal: 10000,
    rate: 10,
    months: 6,
    repaymentFrequency: "weekly",
    purpose: "",
    customerId: "",
    marketName: "",
    stallNumber: "",
    stallLocation: "",
    productsSold: "",
    yearsInMarket: 0,
    stallOwnership: "Rent",
    marketDays: "Every Day",
    dailySales: 0,
    weeklySales: 0,
    weeklyProfit: 0,
    hasOtherBusiness: false,
    otherBusinessDetails: "",
    previousLoan: false,
    previousLoanSource: "",
    previousLoanCompleted: false,
    applicantDeclaration: false,
    applicantSignatureData: "",
    // Set on open rather than at module load, so the date is right for a long-lived tab.
    declarationDate: "",
  };
}

export function useMarketWomenForm() {
  const [form, setForm] = useState<MarketWomenForm>(initialForm);
  const [guarantors, setGuarantors] = useState<GuarantorDraft[]>([emptyGuarantor()]);

  function update(changes: Partial<MarketWomenForm>) {
    setForm((current) => ({ ...current, ...changes }));
  }

  function reset() {
    setForm(initialForm());
    setGuarantors([emptyGuarantor()]);
  }

  return { form, setForm, update, guarantors, setGuarantors, reset };
}

/**
 * What is missing on a step, or null when it is complete.
 *
 * Shared by the new-application wizard and the returned-loan editor: a correction has to clear
 * the same bar the original application did, or a reviewer gets a loan back still missing the
 * guarantor or the signature they returned it over.
 */
export function validateApplicationStep(
  step: Step,
  form: MarketWomenForm,
  guarantors: GuarantorDraft[],
): string | null {
  switch (step) {
    case 1:
      if (!form.customerId) return "Select a customer.";
      if (!form.principal || form.principal <= 0) return "Enter a valid loan amount.";
      if (!form.purpose.trim()) return "Enter the loan purpose.";
      return null;
    case 2:
      if (!form.marketName.trim()) return "Enter the market name.";
      if (!form.productsSold.trim()) return "Enter what the applicant sells.";
      return null;
    case 3:
      if (form.dailySales <= 0) return "Enter the daily sales amount.";
      if (form.weeklySales <= 0) return "Enter the weekly sales amount.";
      if (form.weeklyProfit <= 0) return "Enter the weekly profit amount.";
      return null;
    case 4:
      if (guarantors.length === 0 || !guarantors[0]?.full_name.trim())
        return "Enter at least one guarantor.";
      if (!guarantors[0].phone.trim()) return "Enter the guarantor's phone number.";
      return null;
    case 5:
      if (!form.applicantDeclaration) return "The applicant must confirm the declaration.";
      if (!form.applicantSignatureData.trim())
        return "Record the applicant's signature or thumbprint.";
      return null;
    case 6:
      return null;
  }
}

export interface StepProps {
  step: Step;
  form: MarketWomenForm;
  update: (changes: Partial<MarketWomenForm>) => void;
  guarantors: GuarantorDraft[];
  setGuarantors: React.Dispatch<React.SetStateAction<GuarantorDraft[]>>;
  store: ReturnType<typeof usePlms>;
  calculated: ReturnType<typeof terms> | null;
  /** Set while correcting an existing loan: the customer is fixed and may not be swapped. */
  lockCustomer?: boolean;
}
