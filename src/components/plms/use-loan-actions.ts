import { useState } from "react";
import { toast } from "sonner";
import { downloadLoanStatement } from "@/lib/plms/loan-statement";
import type { Loan } from "@/lib/plms/model";
import type { usePlms } from "@/lib/plms/store";

/**
 * The loans screen's write actions, behind one shared busy flag.
 *
 * Every one of them is a server round trip that has to disable the buttons while it runs and
 * surface its own failure, so they share a single flag rather than one per action: two of them
 * running at once on the same loan is the bug, not the thing to support.
 */
export function useLoanActions(store: ReturnType<typeof usePlms>) {
  const [busy, setBusy] = useState(false);

  /** Wraps a loan action in the shared busy flag and error toast. */
  async function act(work: () => Promise<void>, done: string) {
    setBusy(true);
    try {
      await work();
      toast.success(done);
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to update loan");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function transition(id: string, next: string) {
    await act(
      () => store.transition(id, next),
      next === "Active" ? "Loan disbursed" : `Application ${next.toLowerCase()}`,
    );
  }

  async function statement(loan: Loan) {
    const customer = store.customers.find((c) => c.id === loan.customer_id)?.name ?? "";
    try {
      await downloadLoanStatement(loan, customer, store.repayments);
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Could not build the statement.");
    }
  }

  return { busy, act, transition, statement };
}
