import { useState } from "react";
import { UserCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { usePlms } from "@/lib/plms/store";
import { currency, terms, type Loan } from "@/lib/plms/model";

function today() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * The schedule the approved amount produces. It is shown rather than typed because the server
 * recomputes total_due from the approved amount — a typed figure could disagree with what the
 * customer is actually charged.
 */
function ApprovalSchedule({ loan, approvedAmount }: { loan: Loan; approvedAmount: number }) {
  let computed: ReturnType<typeof terms> | null = null;
  try {
    computed = terms(
      approvedAmount,
      loan.interest_rate,
      loan.months,
      loan.interest_method,
      loan.repayment_frequency,
    );
  } catch {
    computed = null;
  }

  if (!computed)
    return (
      <p className="rounded-md border border-dashed px-3 py-2 text-sm text-muted-foreground">
        Enter an approved amount to see the repayment schedule.
      </p>
    );

  return (
    <div className="rounded-md border bg-muted/40 px-4 py-3 text-sm">
      <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        Repayment schedule on approval
      </p>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
        <dt className="text-muted-foreground">Total repayable</dt>
        <dd className="text-right font-medium tabular-nums">
          {currency(computed.total, loan.currency_code)}
        </dd>
        <dt className="text-muted-foreground">Interest</dt>
        <dd className="text-right tabular-nums">
          {currency(computed.interest, loan.currency_code)}
        </dd>
        <dt className="text-muted-foreground">
          Instalment ({loan.repayment_frequency}, {computed.periodCount} payments)
        </dt>
        <dd className="text-right font-medium tabular-nums">
          {currency(computed.instalment, loan.currency_code)}
        </dd>
      </dl>
    </div>
  );
}

interface Props {
  loan: Loan | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function LoanApprovalDialog({ loan, open, onOpenChange }: Props) {
  const store = usePlms();
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    officer_name: "",
    officer_visit_date: today(),
    business_verified: false,
    approved_amount: 0,
    officer_signature_data: "",
    approval_date: today(),
  });
  const [initialisedFor, setInitialisedFor] = useState<string | null>(null);

  // Seed the form from the loan the first time this dialog opens for it, without an effect.
  if (open && loan && initialisedFor !== loan.id) {
    setInitialisedFor(loan.id);
    setForm({
      officer_name: store.email?.split("@")[0] ?? "",
      officer_visit_date: today(),
      business_verified: false,
      approved_amount: loan.principal,
      officer_signature_data: "",
      approval_date: today(),
    });
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!loan) return;
    setBusy(true);
    try {
      const result = await store.approveLoan({ id: loan.id, ...form });
      toast.success(
        `Approved. Total repayable ${currency(result.total_due, loan.currency_code)} at ${currency(
          result.instalment,
          loan.currency_code,
        )} per ${loan.repayment_frequency === "monthly" ? "month" : "payment"}.`,
      );
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to approve loan");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogTitle>Loan officer approval verification</DialogTitle>
        <DialogDescription>
          Complete the verification details before approving this loan application.
        </DialogDescription>
        {loan && (
          <form
            onSubmit={(event) => {
              void submit(event);
            }}
            className="space-y-5"
          >
            <div className="mb-4 space-y-1 rounded-md bg-muted p-4 text-sm">
              <p className="font-medium">Loan: {loan.reference}</p>
              <p>Customer: {store.customers.find((c) => c.id === loan.customer_id)?.name}</p>
              <p>Requested amount: {currency(loan.principal, loan.currency_code)}</p>
            </div>

            <div className="space-y-4">
              <label className="field">
                <Label>Name of loan officer</Label>
                <Input
                  required
                  value={form.officer_name}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, officer_name: e.target.value }))
                  }
                />
              </label>

              <label className="field">
                <Label>Date of visit to stall</Label>
                <Input
                  type="date"
                  required
                  max={today()}
                  value={form.officer_visit_date}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, officer_visit_date: e.target.value }))
                  }
                />
              </label>

              <label className="flex items-center gap-3">
                <Checkbox
                  checked={form.business_verified}
                  onCheckedChange={(checked) =>
                    setForm((prev) => ({ ...prev, business_verified: checked === true }))
                  }
                />
                <Label>Business verified</Label>
              </label>

              <label className="field">
                <Label>
                  Approved amount ({loan.currency_code}) — at most{" "}
                  {currency(loan.principal, loan.currency_code)}
                </Label>
                <Input
                  type="number"
                  min="0.01"
                  max={loan.principal}
                  step="0.01"
                  required
                  value={form.approved_amount}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, approved_amount: Number(e.target.value) }))
                  }
                />
              </label>

              <ApprovalSchedule loan={loan} approvedAmount={form.approved_amount} />

              <label className="field">
                <Label>Officer signature / thumbprint</Label>
                <Textarea
                  placeholder="Enter signature data or thumbprint reference"
                  value={form.officer_signature_data}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, officer_signature_data: e.target.value }))
                  }
                />
              </label>

              <label className="field">
                <Label>Approval date</Label>
                <Input
                  type="date"
                  required
                  max={today()}
                  value={form.approval_date}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, approval_date: e.target.value }))
                  }
                />
              </label>
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button disabled={busy}>
                <UserCheck />
                {busy ? "Approving…" : "Approve loan"}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
