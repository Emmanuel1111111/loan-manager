import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePlms, type ReturnedLoanEdit } from "@/lib/plms/store";
import { getReturnedApplicationFn } from "@/lib/plms/loan-application.functions";
import { isGuarantorRelationship, isRepaymentFrequency, terms, type Loan } from "@/lib/plms/model";
import {
  emptyGuarantor,
  initialForm,
  shiftStep,
  validateApplicationStep,
  STEP_LABELS,
  type GuarantorDraft,
  type MarketWomenForm,
  type Step,
} from "./market-women-state";
import { StepIndicator } from "./market-women-stepper";
import { MarketWomenStepsEarly } from "./market-women-steps";
import { MarketWomenStepsLate } from "./market-women-review";
import { ReturnNotice } from "./return-notice";

// The officer's correction form. It is the application wizard, not a cut-down version of it:
// a reviewer returns a loan over sales figures, a guarantor or a missing signature at least as
// often as over the amount, and those live in steps 2 to 5. Reusing the same step panels also
// means a field added to the application appears here without anyone remembering to add it.

type Loaded = { form: MarketWomenForm; guarantors: GuarantorDraft[] };

/** Build the wizard's form state from what the loan and the customer's profile already hold. */
function seedForm(
  loaded: Awaited<ReturnType<typeof getReturnedApplicationFn>>,
  today: string,
): Loaded {
  const { loan, profile } = loaded;
  const form: MarketWomenForm = {
    ...initialForm(),
    principal: loan.principal,
    rate: loan.interest_rate,
    months: loan.months,
    repaymentFrequency: isRepaymentFrequency(loan.repayment_frequency)
      ? loan.repayment_frequency
      : "weekly",
    purpose: loan.purpose,
    customerId: loan.customer_id,
    previousLoan: loan.previous_loan,
    previousLoanSource: loan.previous_loan_source ?? "",
    previousLoanCompleted: loan.previous_loan_completed ?? false,
    applicantDeclaration: loan.applicant_declaration,
    applicantSignatureData: loan.applicant_signature_data ?? "",
    // A loan recorded before the declaration date was captured would otherwise fail the date
    // check on save, so it falls back to today rather than to an empty string.
    declarationDate: loan.declaration_date ?? today,
    ...(profile && {
      marketName: profile.market_name,
      stallNumber: profile.stall_number ?? "",
      stallLocation: profile.stall_location ?? "",
      productsSold: profile.products_sold,
      yearsInMarket: profile.years_in_market ?? 0,
      stallOwnership: profile.stall_ownership === "Own" ? ("Own" as const) : ("Rent" as const),
      marketDays: profile.market_days ?? "Every Day",
      dailySales: profile.daily_sales ?? 0,
      weeklySales: profile.weekly_sales ?? 0,
      weeklyProfit: profile.weekly_profit ?? 0,
      hasOtherBusiness: profile.has_other_business,
      otherBusinessDetails: profile.other_business_details ?? "",
    }),
  };

  const guarantors: GuarantorDraft[] = loaded.guarantors.map((item) => ({
    full_name: item.full_name,
    market_stall_no: item.market_stall_no ?? "",
    phone: item.phone,
    relationship: isGuarantorRelationship(item.relationship) ? item.relationship : "Fellow Trader",
    signature_data: item.signature_data ?? "",
    is_primary: item.is_primary,
  }));

  return { form, guarantors: guarantors.length > 0 ? guarantors : [emptyGuarantor()] };
}

/** Everything the server needs, assembled from the wizard's own state. */
function toPayload(loanId: string, form: MarketWomenForm, guarantors: GuarantorDraft[]) {
  return {
    id: loanId,
    principal: form.principal,
    interest_rate: form.rate,
    months: form.months,
    purpose: form.purpose,
    repayment_frequency: form.repaymentFrequency,
    previous_loan: form.previousLoan,
    previous_loan_source: form.previousLoanSource,
    previous_loan_completed: form.previousLoanCompleted,
    applicant_declaration: form.applicantDeclaration,
    applicant_signature_data: form.applicantSignatureData,
    // Only sent when present: the schema checks it is a real calendar date, and an empty
    // string is not one.
    ...(form.declarationDate && { declaration_date: form.declarationDate }),
    profile: {
      market_name: form.marketName,
      stall_number: form.stallNumber,
      stall_location: form.stallLocation,
      products_sold: form.productsSold,
      years_in_market: form.yearsInMarket,
      stall_ownership: form.stallOwnership,
      market_days: form.marketDays,
      daily_sales: form.dailySales,
      weekly_sales: form.weeklySales,
      weekly_profit: form.weeklyProfit,
      has_other_business: form.hasOtherBusiness,
      other_business_details: form.otherBusinessDetails,
    },
    guarantors: guarantors
      .filter((item) => item.full_name.trim())
      .map((item) => ({
        full_name: item.full_name,
        market_stall_no: item.market_stall_no,
        phone: item.phone,
        relationship: item.relationship,
        signature_data: item.signature_data,
        is_primary: item.is_primary,
      })),
  } satisfies ReturnedLoanEdit;
}

export function ReturnedApplicationEditor({
  loan,
  busy,
  onCancel,
  onSave,
}: {
  loan: Loan;
  busy: boolean;
  onCancel: () => void;
  onSave: (edit: ReturnedLoanEdit) => void;
}) {
  const store = usePlms();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState("");
  const [step, setStep] = useState<Step>(1);
  const [error, setError] = useState("");

  const today = store.today;
  useEffect(() => {
    let alive = true;
    setLoaded(null);
    setLoadError("");
    getReturnedApplicationFn({ data: { id: loan.id } })
      .then((result) => {
        if (alive) setLoaded(seedForm(result, today));
      })
      .catch((reason: unknown) => {
        if (alive)
          setLoadError(
            reason instanceof Error ? reason.message : "Could not load this application.",
          );
      });
    return () => {
      alive = false;
    };
  }, [loan.id, today]);

  const update = useCallback((changes: Partial<MarketWomenForm>) => {
    setLoaded((current) =>
      current ? { ...current, form: { ...current.form, ...changes } } : current,
    );
  }, []);

  const setGuarantors = useCallback<React.Dispatch<React.SetStateAction<GuarantorDraft[]>>>(
    (action) => {
      setLoaded((current) => {
        if (!current) return current;
        const next = typeof action === "function" ? action(current.guarantors) : action;
        return { ...current, guarantors: next };
      });
    },
    [],
  );

  if (loadError)
    return (
      <div className="space-y-4">
        <p role="alert" className="text-sm text-destructive">
          {loadError}
        </p>
        <Button type="button" variant="outline" onClick={onCancel}>
          Close
        </Button>
      </div>
    );

  if (!loaded) return <p className="text-sm text-muted-foreground">Loading the application…</p>;

  const { form, guarantors } = loaded;
  const months = Math.max(
    store.settings.minTermMonths,
    Math.min(form.months, store.settings.maxTermMonths),
  );

  let calculated: ReturnType<typeof terms> | null = null;
  try {
    calculated = terms(
      form.principal,
      form.rate,
      months,
      store.settings.interestMethod,
      form.repaymentFrequency,
    );
  } catch {
    calculated = null;
  }

  function advance(delta: 1 | -1) {
    if (delta === 1) {
      const problem = validateApplicationStep(step, form, guarantors);
      if (problem) {
        setError(problem);
        return;
      }
    }
    setError("");
    setStep((current) => shiftStep(current, delta));
  }

  function save() {
    // Every step, not just the one on screen: the officer can save from step 6 without having
    // walked back through the others, and a correction must still be a complete application.
    for (const which of [1, 2, 3, 4, 5] as Step[]) {
      const problem = validateApplicationStep(which, form, guarantors);
      if (problem) {
        setStep(which);
        setError(problem);
        return;
      }
    }
    setError("");
    onSave(toPayload(loan.id, { ...form, months }, guarantors));
  }

  const stepProps = { step, form, update, guarantors, setGuarantors, store, calculated };

  return (
    <div className="space-y-5">
      <div>
        <h3 className="font-semibold">Correct {loan.reference}</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Step {step} of 6 — {STEP_LABELS[step]}. Saving does not resubmit the loan; send it back
          for review once the figures are right.
        </p>
      </div>

      <ReturnNotice loan={loan} />
      <StepIndicator step={step} />

      <MarketWomenStepsEarly {...stepProps} lockCustomer />
      <MarketWomenStepsLate {...stepProps} lockCustomer />

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-2 border-t pt-4">
        {step > 1 && (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => {
              advance(-1);
            }}
          >
            <ArrowLeft />
            Back
          </Button>
        )}
        {step < 6 && (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => {
              advance(1);
            }}
          >
            Next
            <ArrowRight />
          </Button>
        )}
        {/* Available on every step: a reviewer who returned the loan over one field should not
            have to page to the end to save that one correction. */}
        <Button type="button" disabled={busy} onClick={save}>
          <Save />
          {busy ? "Saving…" : "Save corrections"}
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
