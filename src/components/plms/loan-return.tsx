import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { Loan } from "@/lib/plms/model";
import type { ReturnedLoanEdit } from "@/lib/plms/store";
import { ReturnedApplicationEditor } from "./returned-application-editor";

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
            <ReturnedApplicationEditor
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
