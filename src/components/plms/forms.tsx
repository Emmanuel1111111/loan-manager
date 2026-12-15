import { useState } from "react";
import { CircleDollarSign } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { usePlms } from "@/lib/plms/store";
import { currency } from "@/lib/plms/model";
import { formField } from "./form-utils";
interface Props {
  open: boolean;
  onOpenChange: (value: boolean) => void;
}
export function PaymentForm({ open, onOpenChange, loanId = "" }: Props & { loanId?: string }) {
  const store = usePlms();
  const [selected, setSelected] = useState(loanId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const current = store.loans.find((l) => l.id === (selected || loanId));
  async function submit(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const data = new FormData(e.currentTarget);
    try {
      await store.pay(
        selected || loanId,
        Number(data.get("amount")),
        formField(data, "date"),
        formField(data, "method"),
        formField(data, "reference"),
      );
      toast.success("Repayment recorded");
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to record payment");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>Record repayment</DialogTitle>
        <DialogDescription>Payment will update the outstanding balance</DialogDescription>
        <form className="space-y-5" onSubmit={submit}>
          <label className="field">
            Loan
            <select
              required
              value={selected || loanId}
              onChange={(e) => setSelected(e.target.value)}
            >
              <option value="" disabled>
                Select an active loan
              </option>
              {store.loans
                .filter((l) => ["Active", "Overdue"].includes(l.status))
                .map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.reference} · {store.customers.find((c) => c.id === l.customer_id)?.name}
                  </option>
                ))}
            </select>
          </label>
          {current && (
            <div className="flex justify-between rounded-md bg-accent p-4 text-xs text-primary">
              <span>Outstanding balance</span>
              <strong>{currency(current.total_due - current.paid, current.currency_code)}</strong>
            </div>
          )}
          <div className="form-grid">
            <label className="field">
              Amount ({current?.currency_code ?? store.settings.currencyCode})
              <input
                name="amount"
                type="number"
                min="0.01"
                max={
                  current ? Math.round((current.total_due - current.paid) * 100) / 100 : undefined
                }
                step="0.01"
                required
              />
            </label>
            <label className="field">
              Payment date
              <input
                name="date"
                type="date"
                required
                defaultValue={store.today}
                min={current?.disbursed_at ?? undefined}
                max={store.today}
              />
            </label>
            <label className="field">
              Payment method
              <select name="method">
                <option>Bank transfer</option>
                <option>Mobile money</option>
                <option>Cash</option>
              </select>
            </label>
            <label className="field">
              Payment reference
              <input name="reference" />
            </label>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button disabled={busy || !current}>
              <CircleDollarSign />
              {busy ? "Recording…" : "Record payment"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export { MarketWomenLoanForm } from "./market-women-loan-form";
