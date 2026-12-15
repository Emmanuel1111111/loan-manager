import { useState } from "react";
import type { usePlms } from "@/lib/plms/store";
import type {
  GuarantorRelationship,
  RepaymentFrequency,
  terms,
} from "@/lib/plms/model";

export type Step = 1 | 2 | 3 | 4 | 5 | 6;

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
  termWeeks: number;
  weeklyRepaymentAmount: number;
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
    termWeeks: 26,
    weeklyRepaymentAmount: 0,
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

export interface StepProps {
  step: Step;
  form: MarketWomenForm;
  update: (changes: Partial<MarketWomenForm>) => void;
  guarantors: GuarantorDraft[];
  setGuarantors: React.Dispatch<React.SetStateAction<GuarantorDraft[]>>;
  store: ReturnType<typeof usePlms>;
  calculated: ReturnType<typeof terms> | null;
}
