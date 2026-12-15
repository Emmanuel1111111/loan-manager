import { useState } from "react";
import {
  CircleDollarSign,
  ArrowLeft,
  ArrowRight,
  Check,
  Building2,
  DollarSign,
  FileText,
  Users,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { usePlms } from "@/lib/plms/store";
import { terms } from "@/lib/plms/model";
import { useMarketWomenForm, type Step } from "./market-women-state";
import { MarketWomenStepsEarly } from "./market-women-steps";
import { MarketWomenStepsLate } from "./market-women-review";

interface Props {
  open: boolean;
  onOpenChange: (value: boolean) => void;
}

const STEP_LABELS: Record<Step, string> = {
  1: "Loan details",
  2: "Market & business",
  3: "Sales & income",
  4: "Guarantor",
  5: "Declaration",
  6: "Review & submit",
};

const STEP_ICONS: Record<Step, React.ReactNode> = {
  1: <CircleDollarSign size={16} />,
  2: <Building2 size={16} />,
  3: <DollarSign size={16} />,
  4: <Users size={16} />,
  5: <FileText size={16} />,
  6: <ShieldCheck size={16} />,
};

export function MarketWomenLoanForm({ open, onOpenChange }: Props) {
  const store = usePlms();
  const { form, update, guarantors, setGuarantors, reset } = useMarketWomenForm();
  const [step, setStep] = useState<Step>(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // The term is clamped where it is read rather than synced back into state by an effect, so
  // there is no render-then-correct pass and no dependency the linter has to be told to ignore.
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

  // Seed the declaration date from the server's day the first time the dialog opens, without
  // reading the clock during render.
  const [seeded, setSeeded] = useState(false);
  if (open && !seeded && store.today) {
    setSeeded(true);
    if (!form.declarationDate) update({ declarationDate: store.today });
  }
  if (!open && seeded) setSeeded(false);

  function validateStep(): boolean {
    switch (step) {
      case 1:
        if (!form.customerId) return fail("Select a customer.");
        if (!form.principal || form.principal <= 0) return fail("Enter a valid loan amount.");
        if (!form.purpose.trim()) return fail("Enter the loan purpose.");
        break;
      case 2:
        if (!form.marketName.trim()) return fail("Enter the market name.");
        if (!form.productsSold.trim()) return fail("Enter what the applicant sells.");
        break;
      case 3:
        if (form.dailySales <= 0) return fail("Enter the daily sales amount.");
        if (form.weeklySales <= 0) return fail("Enter the weekly sales amount.");
        if (form.weeklyProfit <= 0) return fail("Enter the weekly profit amount.");
        break;
      case 4:
        if (guarantors.length === 0 || !guarantors[0]?.full_name.trim())
          return fail("Enter at least one guarantor.");
        if (!guarantors[0]?.phone.trim()) return fail("Enter the guarantor's phone number.");
        break;
      case 5:
        if (!form.applicantDeclaration) return fail("The applicant must confirm the declaration.");
        if (!form.applicantSignatureData.trim())
          return fail("Record the applicant's signature or thumbprint.");
        break;
      case 6:
        break;
    }
    setError("");
    return true;
  }

  function fail(message: string) {
    setError(message);
    return false;
  }

  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validateStep()) return;
    setBusy(true);
    setError("");

    try {
      // Saved through a server function. This used to open a Postgres connection from the
      // browser via a dynamic import of database.server, which threw on every submission, so
      // the form could never save anything at all.
      await store.saveMarketProfile({
        customer_id: form.customerId,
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
      });

      // Guarantors travel with the loan so they commit in the same transaction. They were
      // previously posted separately with an empty loan_id, which Postgres rejected outright,
      // so no guarantor was ever recorded.
      const created = await store.addLoan({
        customer_id: form.customerId,
        principal: form.principal,
        interest_rate: form.rate,
        months,
        purpose: form.purpose,
        repayment_frequency: form.repaymentFrequency,
        term_weeks: form.termWeeks,
        weekly_repayment_amount: form.weeklyRepaymentAmount || calculated?.instalment || 0,
        previous_loan: form.previousLoan,
        previous_loan_source: form.previousLoanSource,
        previous_loan_completed: form.previousLoanCompleted,
        applicant_declaration: form.applicantDeclaration,
        applicant_signature_data: form.applicantSignatureData,
        declaration_date: form.declarationDate,
        guarantors: guarantors
          .filter((g) => g.full_name.trim())
          .map((g) => ({
            full_name: g.full_name,
            market_stall_no: g.market_stall_no,
            phone: g.phone,
            relationship: g.relationship,
            signature_data: g.signature_data,
            is_primary: g.is_primary,
          })),
      });

      toast.success(`Application ${created.reference} submitted for approval`);
      onOpenChange(false);
      reset();
      setStep(1);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to submit the loan application.",
      );
    } finally {
      setBusy(false);
    }
  }

  const stepProps = { step, form, update, guarantors, setGuarantors, store, calculated };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogTitle>Market women loan application</DialogTitle>
        <DialogDescription>
          Step {step} of 6 — {STEP_LABELS[step]}
        </DialogDescription>

        <ol className="mb-6 flex flex-wrap gap-2">
          {([1, 2, 3, 4, 5, 6] as Step[]).map((n) => (
            <li
              key={n}
              aria-current={n === step ? "step" : undefined}
              className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs ${
                n === step
                  ? "border-primary bg-primary/10 font-medium text-primary"
                  : n < step
                    ? "border-transparent bg-muted text-muted-foreground"
                    : "border-dashed text-muted-foreground"
              }`}
            >
              {n < step ? <Check size={14} /> : STEP_ICONS[n]}
              <span className="hidden sm:inline">{STEP_LABELS[n]}</span>
            </li>
          ))}
        </ol>

        <form
          onSubmit={(event) => {
            void submit(event);
          }}
          className="space-y-5"
        >
          <MarketWomenStepsEarly {...stepProps} />
          <MarketWomenStepsLate {...stepProps} />

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          <div className="flex justify-between gap-2 border-t pt-4">
            <Button
              type="button"
              variant="outline"
              disabled={step === 1 || busy}
              onClick={() => {
                setError("");
                setStep((current) => (current > 1 ? ((current - 1) as Step) : current));
              }}
            >
              <ArrowLeft />
              Back
            </Button>
            {step < 6 ? (
              <Button
                type="button"
                onClick={() => {
                  if (validateStep())
                    setStep((current) => (current < 6 ? ((current + 1) as Step) : current));
                }}
              >
                Next
                <ArrowRight />
              </Button>
            ) : (
              <Button disabled={busy}>
                <Check />
                {busy ? "Submitting…" : "Submit application"}
              </Button>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
