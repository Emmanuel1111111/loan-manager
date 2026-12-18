import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  currency,
  isRepaymentFrequency,
  REPAYMENT_FREQUENCIES,
  type Loan,
  type RepaymentFrequency,
} from "@/lib/plms/model";
import type { ReturnedLoanEdit } from "@/lib/plms/store";

const frequencyNames: Record<RepaymentFrequency, string> = {
  daily: "Daily",
  weekly: "Weekly",
  biweekly: "Biweekly",
  monthly: "Monthly",
};

/**
 * Asks the reviewer why the loan is going back.
 *
 * The reason is required rather than optional: a loan returned with no explanation leaves the
 * officer guessing at what to change, which is the problem this whole flow exists to solve.
 */
export function ReturnReasonDialog({
  loan,
  busy,
  onCancel,
  onReturn,
}: {
  loan: Loan;
  busy: boolean;
  onCancel: () => void;
  onReturn: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  const tooShort = reason.trim().length < 10;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tooShort) onReturn(reason.trim());
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <h3 className="font-semibold">Return {loan.reference} to the officer</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          The officer sees this reason on the loan, corrects what you name here, and sends it back
          for review. Nothing is rejected — the application stays open.
        </p>
      </div>
      <label className="field">
        What needs changing?
        <textarea
          value={reason}
          onChange={(event) => {
            setReason(event.target.value);
          }}
          rows={5}
          autoFocus
          required
          placeholder="e.g. The weekly repayment is above what the stated sales can cover. Reduce the principal to GHS 2,000 or extend the term."
          className="rounded-md border bg-background px-3 py-2"
        />
        <span className="text-xs text-muted-foreground">
          {tooShort
            ? "Give the officer something specific to act on."
            : `${String(reason.trim().length)} characters`}
        </span>
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy || tooShort}>
          {busy ? "Returning…" : "Return for correction"}
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** The reviewer's reason, shown on a returned loan. */
export function ReturnNotice({ loan }: { loan: Loan }) {
  if (!loan.return_reason) return null;
  return (
    <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3">
      <p className="text-xs font-medium">Returned for correction</p>
      <p className="mt-1 whitespace-pre-wrap text-sm">{loan.return_reason}</p>
      <p className="mt-2 text-xs text-muted-foreground">
        {loan.returned_by_email ? `From ${loan.returned_by_email}` : "From the reviewer"}
        {loan.returned_at ? ` on ${loan.returned_at.slice(0, 10)}` : ""}
      </p>
    </div>
  );
}

function numberField(form: FormData, name: string) {
  const raw = form.get(name);
  return typeof raw === "string" && raw.trim() ? Number(raw) : null;
}

/**
 * The officer's correction form, available only while the loan is Returned.
 *
 * Only the terms a reviewer sends a loan back over are editable. The customer, guarantors and
 * signed declaration are not: changing who the loan is for, or what was signed, is a new
 * application rather than a correction.
 */
export function ReturnedLoanEditor({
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
  const [frequency, setFrequency] = useState<RepaymentFrequency>(loan.repayment_frequency);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const principal = numberField(form, "principal");
    const interestRate = numberField(form, "interest_rate");
    const months = numberField(form, "months");
    const purpose = form.get("purpose");
    if (principal == null || interestRate == null || months == null) return;
    if (typeof purpose !== "string") return;

    const termWeeks = numberField(form, "term_weeks");
    const weekly = numberField(form, "weekly_repayment_amount");
    onSave({
      id: loan.id,
      principal,
      interest_rate: interestRate,
      months,
      purpose: purpose.trim(),
      repayment_frequency: frequency,
      ...(termWeeks != null && { term_weeks: termWeeks }),
      ...(weekly != null && { weekly_repayment_amount: weekly }),
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <h3 className="font-semibold">Correct {loan.reference}</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Amount owed is recalculated from the principal and rate. Saving does not resubmit the loan
          — review the figures, then send it back for review.
        </p>
      </div>
      <ReturnNotice loan={loan} />
      <div className="form-grid">
        <label className="field">
          Principal ({loan.currency_code})
          <input
            name="principal"
            type="number"
            min="1"
            step="0.01"
            required
            defaultValue={loan.principal}
          />
        </label>
        <label className="field">
          Interest rate (%)
          <input
            name="interest_rate"
            type="number"
            min="0"
            max="100"
            step="0.01"
            required
            defaultValue={loan.interest_rate}
          />
        </label>
        <label className="field">
          Term (months)
          <input
            name="months"
            type="number"
            min="1"
            max="120"
            required
            defaultValue={loan.months}
          />
        </label>
        <label className="field">
          Repayment frequency
          <select
            value={frequency}
            onChange={(event) => {
              if (isRepaymentFrequency(event.target.value)) setFrequency(event.target.value);
            }}
          >
            {REPAYMENT_FREQUENCIES.map((item) => (
              <option key={item} value={item}>
                {frequencyNames[item]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Term (weeks, optional)
          <input
            name="term_weeks"
            type="number"
            min="1"
            max="520"
            defaultValue={loan.term_weeks ?? ""}
          />
        </label>
        <label className="field">
          Weekly repayment (optional)
          <input
            name="weekly_repayment_amount"
            type="number"
            min="0"
            step="0.01"
            defaultValue={loan.weekly_repayment_amount ?? ""}
          />
        </label>
      </div>
      <label className="field">
        Purpose
        <textarea name="purpose" rows={3} required defaultValue={loan.purpose} />
      </label>
      <p className="text-xs text-muted-foreground">
        Currently owing {currency(loan.total_due, loan.currency_code)} on a principal of{" "}
        {currency(loan.principal, loan.currency_code)}.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save corrections"}
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/**
 * Both return dialogs, so the loans screen only has to say which loan is in which flow.
 *
 * `onReturn` and `onSave` report whether the server accepted the change; the dialog stays open
 * on failure so the text the officer typed is not lost to a toast.
 */
export function LoanReturnDialogs({
  returningLoan,
  editingLoan,
  busy,
  onCloseReturn,
  onCloseEdit,
  onReturn,
  onSave,
}: {
  returningLoan: Loan | undefined;
  editingLoan: Loan | undefined;
  busy: boolean;
  onCloseReturn: () => void;
  onCloseEdit: () => void;
  onReturn: (loan: Loan, reason: string) => Promise<boolean>;
  onSave: (edit: ReturnedLoanEdit) => Promise<boolean>;
}) {
  return (
    <>
      <Dialog
        open={Boolean(returningLoan)}
        onOpenChange={(open) => {
          if (!open) onCloseReturn();
        }}
      >
        <DialogContent className="max-w-xl">
          <DialogTitle className="sr-only">Return loan for correction</DialogTitle>
          <DialogDescription className="sr-only">
            Record why this loan is going back to the officer.
          </DialogDescription>
          {returningLoan && (
            <ReturnReasonDialog
              loan={returningLoan}
              busy={busy}
              onCancel={onCloseReturn}
              onReturn={(reason) => {
                void onReturn(returningLoan, reason).then((ok) => {
                  if (ok) onCloseReturn();
                });
              }}
            />
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(editingLoan)}
        onOpenChange={(open) => {
          if (!open) onCloseEdit();
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogTitle className="sr-only">Correct returned loan</DialogTitle>
          <DialogDescription className="sr-only">
            Edit the terms the reviewer asked you to change.
          </DialogDescription>
          {editingLoan && (
            <ReturnedLoanEditor
              loan={editingLoan}
              busy={busy}
              onCancel={onCloseEdit}
              onSave={(edit) => {
                void onSave(edit).then((ok) => {
                  if (ok) onCloseEdit();
                });
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
