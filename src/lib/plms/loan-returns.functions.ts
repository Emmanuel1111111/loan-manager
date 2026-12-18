import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { database, recordActivity, requireUser } from "./database.server";
import {
  terms,
  REPAYMENT_FREQUENCIES,
  type InterestMethod,
  type RepaymentFrequency,
  type Status,
} from "./model";
import { readWorkspaceSettings } from "./settings.server";

// Sending a loan back to the officer, correcting it, and putting it up for review again.
//
// These live apart from transitionLoanFn because each needs something a bare status change
// cannot express: a return needs a reason, a correction needs the loan's terms revalidated, and
// a resubmission needs the open return closed. transitionLoanFn no longer accepts 'Returned' or
// 'Pending' at all, so there is no path that reaches Returned without a reason attached.

/** Money is rounded to the pesewa before it reaches SQL, so numeric(14,2) never sees drift. */
function money(value: number) {
  return Math.round(value * 100) / 100;
}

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

const editInput = z.object({
  id: z.uuid("Invalid loan ID"),
  principal: z.number().positive("Enter a loan amount above zero."),
  interest_rate: z.number().min(0).max(100),
  months: z.number().int("Enter a whole number of months.").min(1).max(120),
  purpose: z.string().trim().min(1, "Enter the loan purpose.").max(500),
  repayment_frequency: z.enum(REPAYMENT_FREQUENCIES),
  term_weeks: z.number().int().min(1).max(520).optional(),
  weekly_repayment_amount: z.number().nonnegative().optional(),
});

/**
 * Correct a returned loan's terms.
 *
 * Only while the loan is Returned: once it is back under review, or approved, the figures the
 * reviewer is looking at must not move underneath them.
 */
export const updateReturnedLoanFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => editInput.parse(data))
  .handler(async ({ data }) => {
    const user = await requireUser(["admin", "loan_officer"]);
    const settings = await readWorkspaceSettings();
    if (data.months < settings.minTermMonths || data.months > settings.maxTermMonths)
      throw new Error(
        `The term must be between ${String(settings.minTermMonths)} and ${String(
          settings.maxTermMonths,
        )} months.`,
      );

    const sql = database();
    await sql.begin(async (transaction) => {
      const rows = await transaction<LoanGuard[]>`
        select status, approval_role, paid::float8, interest_method, repayment_frequency
        from plms.loans where id = ${data.id}::uuid for update
      `;
      const loan = rows[0];
      if (!loan) throw new Error("Loan not found");
      if (loan.status !== "Returned")
        throw new Error("Only a returned loan can be edited. Ask the reviewer to return it first.");

      // total_due is a plain column, not a generated one: migration 0004 dropped the expression
      // when per-loan interest methods arrived. Changing the principal or rate without
      // recomputing it here would leave the customer billed against the old figure.
      const recalculated = terms(
        data.principal,
        data.interest_rate,
        data.months,
        loan.interest_method,
        data.repayment_frequency,
      );
      // paid <= total_due is enforced by a CHECK, so a reduction below what is already paid
      // would fail as a constraint violation rather than something the officer can read.
      if (money(recalculated.total) < loan.paid)
        throw new Error(
          "These terms bring the amount owed below what has already been repaid on this loan.",
        );

      await transaction`
        update plms.loans
        set principal = ${money(data.principal)},
            interest_rate = ${data.interest_rate},
            months = ${data.months},
            total_due = ${money(recalculated.total)},
            purpose = ${data.purpose},
            repayment_frequency = ${data.repayment_frequency},
            term_weeks = ${data.term_weeks ?? null},
            weekly_repayment_amount = ${
              data.weekly_repayment_amount == null ? null : money(data.weekly_repayment_amount)
            },
            -- The previous review's figures no longer describe this loan.
            approved_amount = null,
            approved_weekly_repayment = null,
            approval_date = null
        where id = ${data.id}::uuid
      `;
      await recordActivity(transaction, user.id, "loan.edited", "loan", data.id);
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
