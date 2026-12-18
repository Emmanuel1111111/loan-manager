import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { database, recordActivity, requireUser } from "./database.server";
import { sendText } from "./sms.server";
import { loanDisbursedMessage } from "./sms-messages";
import {
  periodsInTerm,
  terms,
  isCalendarDate,
  isGuarantorRelationship,
  isRepaymentFrequency,
  GUARANTOR_RELATIONSHIPS,
  REPAYMENT_FREQUENCIES,
  type CurrencyCode,
  type InterestMethod,
  type RepaymentFrequency,
  type Status,
} from "./model";
import { readWorkspaceSettings } from "./settings.server";

// 'Returned' and 'Pending' are deliberately absent: returning a loan requires a reason and
// resubmitting one closes that reason, so both go through loan-returns.functions.ts. Leaving
// them here left a path to Returned with nothing recorded about why.
const TRANSITION_STATUSES = ["Approved", "Rejected", "Active"] as const;

/** Money is rounded to the pesewa before it reaches SQL, so numeric(14,2) never sees drift. */
function money(value: number) {
  return Math.round(value * 100) / 100;
}

const guarantorInput = z.object({
  full_name: z.string().trim().min(2, "Enter the guarantor's full name."),
  market_stall_no: z.string().trim().max(60).optional(),
  phone: z.string().trim().min(5, "Enter the guarantor's phone number.").max(40),
  relationship: z.enum(GUARANTOR_RELATIONSHIPS),
  signature_data: z.string().max(1_000_000).optional(),
  is_primary: z.boolean().default(true),
});

const loanInput = z.object({
  customer_id: z.uuid("Select a customer."),
  principal: z.number().positive("Enter a loan amount above zero."),
  interest_rate: z.number().min(0).max(100),
  months: z.number().int("Enter a whole number of months.").min(1).max(120),
  purpose: z.string().trim().min(1, "Enter the loan purpose.").max(500),
  repayment_frequency: z.enum(REPAYMENT_FREQUENCIES),
  // term_weeks and weekly_repayment_amount are NOT accepted from the form. They are the
  // instalment count and the instalment itself, both of which fall out of the schedule, and
  // letting the form send them produced loans whose stored figures disagreed with their own
  // terms — a monthly loan carrying a 24-week term and a monthly instalment labelled weekly.
  previous_loan: z.boolean().default(false),
  previous_loan_source: z.string().trim().max(200).optional(),
  previous_loan_completed: z.boolean().optional(),
  applicant_declaration: z.boolean().default(false),
  applicant_signature_data: z.string().max(1_000_000).optional(),
  declaration_date: z.string().refine(isCalendarDate, "Enter a valid declaration date.").optional(),
  // Guarantors are accepted with the loan so they commit in the same transaction. Previously
  // the form posted them separately with an empty loan_id, which Postgres rejected outright.
  guarantors: z.array(guarantorInput).max(4).default([]),
});

export const addLoanFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => loanInput.parse(data))
  .handler(async ({ data }) => {
    const user = await requireUser(["loan_officer"]);
    const settings = await readWorkspaceSettings();
    if (data.months < settings.minTermMonths || data.months > settings.maxTermMonths)
      throw new Error(
        `Loan term must be between ${settings.minTermMonths} and ${settings.maxTermMonths} months.`,
      );
    const calculated = terms(
      data.principal,
      data.interest_rate,
      data.months,
      settings.interestMethod,
      data.repayment_frequency,
    );
    const sql = database();
    let loanId = "";
    let reference = "";
    await sql.begin(async (transaction) => {
      const created = await transaction<{ id: string; reference: string }[]>`
        insert into plms.loans (
          customer_id, principal, interest_rate, interest_method, repayment_frequency,
          currency_code, approval_role, release_role, months, total_due, purpose, status, paid,
          term_weeks, weekly_repayment_amount, previous_loan, previous_loan_source,
          previous_loan_completed, applicant_declaration, applicant_signature_data, declaration_date
        )
        values (
          ${data.customer_id}::uuid, ${money(data.principal)}, ${data.interest_rate},
          ${settings.interestMethod}, ${data.repayment_frequency}, ${settings.currencyCode},
          ${settings.approvalRole}, ${settings.releaseRole}, ${data.months},
          ${money(calculated.total)},
          ${data.purpose}, 'Pending', 0,
          ${calculated.periodCount},
          ${money(calculated.instalment)},
          ${data.previous_loan},
          ${data.previous_loan_source ?? null}, ${data.previous_loan_completed ?? null},
          ${data.applicant_declaration}, ${data.applicant_signature_data ?? null},
          ${data.declaration_date ?? null}::date
        )
        returning id::text as id, reference
      `;
      const loan = created[0];
      if (!loan) throw new Error("Could not create the loan application.");
      loanId = loan.id;
      reference = loan.reference;

      for (const guarantor of data.guarantors) {
        await transaction`
          insert into plms.guarantors (
            loan_id, full_name, market_stall_no, phone, relationship, signature_data, is_primary
          )
          values (
            ${loanId}::uuid, ${guarantor.full_name}, ${guarantor.market_stall_no ?? null},
            ${guarantor.phone}, ${guarantor.relationship}, ${guarantor.signature_data ?? null},
            ${guarantor.is_primary}
          )
        `;
      }

      await recordActivity(transaction, user.id, "loan.create", "loan", loanId);
    });
    return { id: loanId, reference, total_due: money(calculated.total) };
  });

export const addGuarantorFn = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    guarantorInput.extend({ loan_id: z.uuid("Invalid loan ID") }).parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(["loan_officer", "loan_manager"]);
    const sql = database();
    await sql.begin(async (transaction) => {
      const loans = await transaction<{ id: string }[]>`
        select id::text as id from plms.loans where id=${data.loan_id}::uuid
      `;
      if (!loans[0]) throw new Error("Loan not found.");
      await transaction`
        insert into plms.guarantors (
          loan_id, full_name, market_stall_no, phone, relationship, signature_data, is_primary
        )
        values (
          ${data.loan_id}::uuid, ${data.full_name}, ${data.market_stall_no ?? null}, ${data.phone},
          ${data.relationship}, ${data.signature_data ?? null}, ${data.is_primary}
        )
      `;
      await recordActivity(transaction, user.id, "guarantor.create", "loan", data.loan_id);
    });
    return { ok: true };
  });

export const getGuarantorsFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => z.object({ loan_id: z.uuid("Invalid loan ID") }).parse(data))
  .handler(async ({ data }) => {
    // Guarantor records carry names, phone numbers and signature images. Only the roles that
    // assess or originate a loan may read them; this used to be any signed-in account.
    await requireUser(["loan_officer", "loan_manager", "management"]);
    const sql = database();
    return sql<
      {
        id: string;
        loan_id: string;
        full_name: string;
        market_stall_no: string | null;
        phone: string;
        relationship: string;
        signature_data: string | null;
        is_primary: boolean;
        created_at: string;
      }[]
    >`
      select id::text, loan_id::text, full_name, market_stall_no, phone, relationship,
             signature_data, is_primary, created_at::text
      from plms.guarantors
      where loan_id = ${data.loan_id}::uuid
      order by created_at
    `;
  });

/** Signature images for one loan, kept out of the list payload. */
export const getLoanSignaturesFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => z.object({ id: z.uuid("Invalid loan ID") }).parse(data))
  .handler(async ({ data }) => {
    await requireUser(["loan_officer", "loan_manager", "management"]);
    const sql = database();
    const rows = await sql<
      { applicant_signature_data: string | null; officer_signature_data: string | null }[]
    >`
      select applicant_signature_data, officer_signature_data
      from plms.loans where id=${data.id}::uuid
    `;
    const row = rows[0];
    if (!row) throw new Error("Loan not found");
    return {
      applicant: row.applicant_signature_data,
      officer: row.officer_signature_data,
    };
  });

export const approveLoanFn = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z
      .object({
        id: z.uuid("Invalid loan ID"),
        officer_name: z.string().trim().min(2, "Enter the verifying officer's name.").max(160),
        officer_visit_date: z.string().refine(isCalendarDate, "Enter a valid business visit date."),
        business_verified: z.boolean(),
        approved_amount: z.number().positive("The approved amount must be above zero."),
        officer_signature_data: z.string().max(1_000_000).optional(),
        approval_date: z.string().refine(isCalendarDate, "Enter a valid approval date.").optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser();
    const sql = database();
    let result = { total_due: 0, instalment: 0 };

    await sql.begin(async (transaction) => {
      const rows = await transaction<
        {
          status: Status;
          approval_role: "loan_manager" | "management";
          principal: number;
          interest_rate: number;
          months: number;
          interest_method: InterestMethod;
          repayment_frequency: RepaymentFrequency;
          paid: number;
        }[]
      >`
        select status, approval_role, principal::float8, interest_rate::float8, months,
               interest_method, repayment_frequency, paid::float8
        from plms.loans
        where id=${data.id}::uuid
        for update
      `;
      const loan = rows[0];
      if (!loan) throw new Error("Loan not found");
      if (loan.status !== "Pending") throw new Error("Loan must be in Pending status for approval");
      if (user.role !== "admin" && user.role !== loan.approval_role)
        throw new Error("Access required for loan approval");

      // The approved amount is what the customer actually owes against, so the repayment
      // schedule is recomputed from it. Before this, approving a reduced amount recorded the
      // figure and left total_due at the applied-for value — the customer was billed the
      // original schedule and the loan could never reach Completed.
      if (data.approved_amount > loan.principal)
        throw new Error(
          "The approved amount cannot exceed the amount applied for. Return the application to the loan officer to change the request.",
        );
      if (data.approved_amount < loan.paid)
        throw new Error("The approved amount is below what has already been repaid.");

      const recalculated = terms(
        data.approved_amount,
        loan.interest_rate,
        loan.months,
        loan.interest_method,
        loan.repayment_frequency,
      );

      await transaction`
        update plms.loans
        set status='Approved',
            total_due=${money(recalculated.total)},
            officer_name=${data.officer_name},
            officer_visit_date=${data.officer_visit_date}::date,
            business_verified=${data.business_verified},
            approved_amount=${money(data.approved_amount)},
            approved_weekly_repayment=${money(recalculated.instalment)},
            weekly_repayment_amount=${money(recalculated.instalment)},
            officer_signature_data=${data.officer_signature_data ?? null},
            approval_date=${data.approval_date ?? null}::date
        where id=${data.id}::uuid
      `;
      await recordActivity(transaction, user.id, "loan.approve", "loan", data.id);
      result = { total_due: money(recalculated.total), instalment: money(recalculated.instalment) };
    });

    return result;
  });

export const transitionLoanFn = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z.object({ id: z.uuid("Invalid loan ID"), status: z.enum(TRANSITION_STATUSES) }).parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser();
    const sql = database();
    await sql.begin(async (transaction) => {
      // Locked read: the status is both the guard and the thing being changed, so reading it
      // outside the transaction allowed two transitions to race.
      const rows = await transaction<
        {
          status: Status;
          approval_role: "loan_manager" | "management";
          release_role: "accounts_officer" | "management";
          approved_amount: number | null;
        }[]
      >`
        select status, approval_role, release_role, approved_amount::float8
        from plms.loans
        where id=${data.id}::uuid
        for update
      `;
      const loan = rows[0];
      if (!loan) throw new Error("Loan not found");

      const approvalTransition = ["Approved", "Rejected"].includes(data.status);
      const allowed =
        (approvalTransition &&
          loan.status === "Pending" &&
          (user.role === "admin" || user.role === loan.approval_role)) ||
        (data.status === "Active" &&
          loan.status === "Approved" &&
          (user.role === "admin" || user.role === loan.release_role));
      if (!allowed) throw new Error("Access required for this loan transition");

      // Funds are released against an approved figure. Approving through this endpoint skips
      // the schedule recalculation, so it cannot be used to reach Approved.
      if (data.status === "Approved")
        throw new Error("Record the officer's verification to approve this loan.");
      if (data.status === "Active" && loan.approved_amount == null)
        throw new Error("This loan has no approved amount and cannot be released.");

      await transaction`
        update plms.loans
        set status=${data.status},
            disbursed_at=case when ${data.status}='Active' then current_date else disbursed_at end
        where id=${data.id}::uuid
      `;
      await recordActivity(
        transaction,
        user.id,
        `loan.${data.status.toLowerCase()}`,
        "loan",
        data.id,
      );
    });

    // Notification happens after the commit, never inside it: the money has been released, and
    // a provider outage must not roll that back or make it look like it failed. sendText
    // already swallows delivery errors and records them in plms.sms_log.
    if (data.status !== "Active")
      return { ok: true, notification: { delivered: false, message: "" } };

    const sql2 = database();
    const rows = await sql2<
      {
        reference: string;
        name: string;
        phone: string;
        currency_code: CurrencyCode;
        repayment_frequency: RepaymentFrequency;
        months: number;
        total_due: number;
        released: number;
      }[]
    >`
      select l.reference, c.name, c.phone, l.currency_code, l.repayment_frequency, l.months,
             l.total_due::float8 as total_due,
             coalesce(l.approved_amount, l.principal)::float8 as released
      from plms.loans l join plms.customers c on c.id = l.customer_id
      where l.id = ${data.id}::uuid
    `;
    const loan = rows[0];
    if (!loan?.phone) return { ok: true, notification: { delivered: false, message: "" } };

    const periodCount = periodsInTerm(loan.months, loan.repayment_frequency);
    const notification = await sendText(
      loan.phone,
      loanDisbursedMessage({
        name: loan.name,
        reference: loan.reference,
        amount: loan.released,
        currencyCode: loan.currency_code,
        instalment: Math.round((loan.total_due / periodCount) * 100) / 100,
        periodCount,
        frequency: loan.repayment_frequency,
      }),
    );
    return { ok: true, notification };
  });
// Recording a repayment lives in repayments.functions.ts; re-exported because the store
// imports it from this module.
export { payLoanFn } from "./repayments.functions";
export { isGuarantorRelationship, isRepaymentFrequency };
