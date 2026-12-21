import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { database, recordActivity, requireUser } from "./database.server";
import type { InterestMethod, RepaymentFrequency, Status } from "./model";

// Sending a loan back to the officer, correcting it, and putting it up for review again.
//
// These live apart from transitionLoanFn because each needs something a bare status change
// cannot express: a return needs a reason, a correction needs the loan's terms revalidated, and
// a resubmission needs the open return closed. transitionLoanFn no longer accepts 'Returned' or
// 'Pending' at all, so there is no path that reaches Returned without a reason attached.
//
// Correcting a returned loan lives in loan-application.functions.ts: the officer edits the
// whole application there, not just its terms.

const reasonField = z
  .string()
  .trim()
  .min(10, "Say what needs changing, in at least a few words.")
  .max(2000, "Keep the reason under 2000 characters.");

interface LoanGuard {
  status: Status;
  approval_role: "loan_manager" | "management";
  paid: number;
  interest_method: InterestMethod;
  repayment_frequency: RepaymentFrequency;
}

export const returnLoanFn = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z.object({ id: z.uuid("Invalid loan ID"), reason: reasonField }).parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser();
    const sql = database();

    await sql.begin(async (transaction) => {
      // Locked read: the status is both the guard and the thing being changed.
      const rows = await transaction<LoanGuard[]>`
        select status, approval_role, paid::float8, interest_method, repayment_frequency
        from plms.loans where id = ${data.id}::uuid for update
      `;
      const loan = rows[0];
      if (!loan) throw new Error("Loan not found");
      if (loan.status !== "Pending")
        throw new Error("Only a loan awaiting review can be returned to the officer.");
      if (user.role !== "admin" && user.role !== loan.approval_role)
        throw new Error("Access required for this loan transition");

      await transaction`
        update plms.loans set status = 'Returned' where id = ${data.id}::uuid
      `;
      // Any earlier round is closed first, so the partial unique index always sees one open row.
      await transaction`
        update plms.loan_returns set resolved_at = now()
        where loan_id = ${data.id}::uuid and resolved_at is null
      `;
      await transaction`
        insert into plms.loan_returns (loan_id, reason, returned_by)
        values (${data.id}::uuid, ${data.reason}, ${user.id}::uuid)
      `;
      await recordActivity(transaction, user.id, "loan.returned", "loan", data.id);
    });

    return { ok: true };
  });

/** Put a corrected loan back under review, closing the return it is answering. */
export const resubmitLoanFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => z.object({ id: z.uuid("Invalid loan ID") }).parse(data))
  .handler(async ({ data }) => {
    const user = await requireUser(["admin", "loan_officer"]);
    const sql = database();

    await sql.begin(async (transaction) => {
      const rows = await transaction<LoanGuard[]>`
        select status, approval_role, paid::float8, interest_method, repayment_frequency
        from plms.loans where id = ${data.id}::uuid for update
      `;
      const loan = rows[0];
      if (!loan) throw new Error("Loan not found");
      if (loan.status !== "Returned") throw new Error("This loan is not awaiting correction.");

      await transaction`update plms.loans set status = 'Pending' where id = ${data.id}::uuid`;
      await transaction`
        update plms.loan_returns set resolved_at = now()
        where loan_id = ${data.id}::uuid and resolved_at is null
      `;
      await recordActivity(transaction, user.id, "loan.resubmitted", "loan", data.id);
    });

    return { ok: true };
  });
