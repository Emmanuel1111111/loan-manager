import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { database, recordActivity, requireUser } from "./database.server";
import {
  terms,
  isCalendarDate,
  GUARANTOR_RELATIONSHIPS,
  REPAYMENT_FREQUENCIES,
  STALL_OWNERSHIPS,
  type InterestMethod,
  type RepaymentFrequency,
  type Status,
} from "./model";
import { readWorkspaceSettings } from "./settings.server";

// Reading and rewriting a returned loan's whole application.
//
// A reviewer returns a loan over whatever is wrong with it, and that is rarely only the
// amount: the sales figures may not support the instalment, the guarantor may be unreachable,
// the declaration may be unsigned. The officer therefore gets the same six sections they
// filled in originally, not just the loan terms.
//
// The customer is the one thing not editable here. Changing who the loan is for is a new
// application, not a correction, and the reference and audit trail already point at this one.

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

const profileInput = z.object({
  market_name: z.string().trim().min(1, "Enter the market name.").max(160),
  stall_number: z.string().trim().max(60).optional(),
  stall_location: z.string().trim().max(200).optional(),
  products_sold: z.string().trim().min(1, "Enter what the applicant sells.").max(300),
  years_in_market: z.number().int().min(0).max(100).optional(),
  stall_ownership: z.enum(STALL_OWNERSHIPS).optional(),
  market_days: z.string().trim().max(120).optional(),
  daily_sales: z.number().nonnegative().max(99_999_999_999).optional(),
  weekly_sales: z.number().nonnegative().max(99_999_999_999).optional(),
  weekly_profit: z.number().nonnegative().max(99_999_999_999).optional(),
  has_other_business: z.boolean().default(false),
  other_business_details: z.string().trim().max(500).optional(),
});

// The same rules addLoanFn applies, so a correction cannot save an application the original
// form would have refused. term_weeks and weekly_repayment_amount are absent for the same
// reason as there: they fall out of the schedule and are derived below.
const applicationInput = z.object({
  id: z.uuid("Invalid loan ID"),
  principal: z.number().positive("Enter a loan amount above zero."),
  interest_rate: z.number().min(0).max(100),
  months: z.number().int("Enter a whole number of months.").min(1).max(120),
  purpose: z.string().trim().min(1, "Enter the loan purpose.").max(500),
  repayment_frequency: z.enum(REPAYMENT_FREQUENCIES),
  previous_loan: z.boolean().default(false),
  previous_loan_source: z.string().trim().max(200).optional(),
  previous_loan_completed: z.boolean().optional(),
  applicant_declaration: z.boolean().default(false),
  applicant_signature_data: z.string().max(1_000_000).optional(),
  declaration_date: z.string().refine(isCalendarDate, "Enter a valid declaration date.").optional(),
  profile: profileInput,
  guarantors: z.array(guarantorInput).min(1, "Enter at least one guarantor.").max(4),
});

export type ReturnedApplicationInput = z.infer<typeof applicationInput>;

interface ApplicationRow {
  customer_id: string;
  customer_name: string;
  principal: number;
  interest_rate: number;
  months: number;
  purpose: string;
  repayment_frequency: RepaymentFrequency;
  status: Status;
  previous_loan: boolean;
  previous_loan_source: string | null;
  previous_loan_completed: boolean | null;
  applicant_declaration: boolean;
  applicant_signature_data: string | null;
  declaration_date: string | null;
}

/**
 * Everything the officer needs to correct a returned loan, in one round trip.
 *
 * The market profile hangs off the customer rather than the loan, so it is fetched by the
 * loan's customer and may legitimately be missing on an older application.
 */
export const getReturnedApplicationFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => z.object({ id: z.uuid("Invalid loan ID") }).parse(data))
  .handler(async ({ data }) => {
    await requireUser(["admin", "loan_officer"]);
    const sql = database();

    const loans = await sql<ApplicationRow[]>`
      select l.customer_id::text, c.name as customer_name, l.principal::float8,
             l.interest_rate::float8, l.months, l.purpose, l.repayment_frequency, l.status,
             l.previous_loan, l.previous_loan_source, l.previous_loan_completed,
             l.applicant_declaration, l.applicant_signature_data,
             l.declaration_date::text
      from plms.loans l
      join plms.customers c on c.id = l.customer_id
      where l.id = ${data.id}::uuid
    `;
    const loan = loans[0];
    if (!loan) throw new Error("Loan not found");

    const profiles = await sql<
      {
        market_name: string;
        stall_number: string | null;
        stall_location: string | null;
        products_sold: string;
        years_in_market: number | null;
        stall_ownership: string | null;
        market_days: string | null;
        daily_sales: number | null;
        weekly_sales: number | null;
        weekly_profit: number | null;
        has_other_business: boolean;
        other_business_details: string | null;
      }[]
    >`
      select market_name, stall_number, stall_location, products_sold, years_in_market,
             stall_ownership, market_days, daily_sales::float8, weekly_sales::float8,
             weekly_profit::float8, has_other_business, other_business_details
      from plms.market_profiles where customer_id = ${loan.customer_id}::uuid
    `;

    const guarantors = await sql<
      {
        full_name: string;
        market_stall_no: string | null;
        phone: string;
        relationship: string;
        signature_data: string | null;
        is_primary: boolean;
      }[]
    >`
      select full_name, market_stall_no, phone, relationship, signature_data, is_primary
      from plms.guarantors where loan_id = ${data.id}::uuid order by is_primary desc, created_at
    `;

    return { loan, profile: profiles[0] ?? null, guarantors };
  });

/**
 * Rewrite a returned loan's application.
 *
 * Only while the loan is Returned: once it is back under review the figures the reviewer is
 * looking at must not move underneath them. Everything lands in one transaction, so a
 * correction never half-applies.
 */
export const updateReturnedApplicationFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => applicationInput.parse(data))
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
      // Locked read: the status is both the guard and what the rest of this depends on.
      const rows = await transaction<
        {
          status: Status;
          paid: number;
          interest_method: InterestMethod;
          customer_id: string;
        }[]
      >`
        select status, paid::float8, interest_method, customer_id::text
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
      // paid <= total_due is enforced by a CHECK, so a reduction below what is already repaid
      // would surface as a constraint violation rather than something the officer can read.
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
            term_weeks = ${recalculated.periodCount},
            weekly_repayment_amount = ${money(recalculated.instalment)},
            previous_loan = ${data.previous_loan},
            previous_loan_source = ${data.previous_loan_source ?? null},
            previous_loan_completed = ${data.previous_loan_completed ?? null},
            applicant_declaration = ${data.applicant_declaration},
            applicant_signature_data = ${data.applicant_signature_data ?? null},
            declaration_date = ${data.declaration_date ?? null},
            -- The previous review's figures no longer describe this loan.
            approved_amount = null,
            approved_weekly_repayment = null,
            approval_date = null
        where id = ${data.id}::uuid
      `;

      // The profile belongs to the customer, not the loan, so this corrects it everywhere the
      // customer appears. That is the intent: the trader's market and sales are facts about
      // her, and a reviewer returning a loan over wrong sales figures means they are wrong.
      const profile = data.profile;
      await transaction`
        insert into plms.market_profiles (
          customer_id, market_name, stall_number, stall_location, products_sold,
          years_in_market, stall_ownership, market_days, daily_sales, weekly_sales,
          weekly_profit, has_other_business, other_business_details
        )
        values (
          ${loan.customer_id}::uuid, ${profile.market_name}, ${profile.stall_number ?? null},
          ${profile.stall_location ?? null}, ${profile.products_sold},
          ${profile.years_in_market ?? null}, ${profile.stall_ownership ?? null},
          ${profile.market_days ?? null}, ${profile.daily_sales ?? null},
          ${profile.weekly_sales ?? null}, ${profile.weekly_profit ?? null},
          ${profile.has_other_business}, ${profile.other_business_details ?? null}
        )
        on conflict (customer_id) do update set
          market_name=excluded.market_name,
          stall_number=excluded.stall_number,
          stall_location=excluded.stall_location,
          products_sold=excluded.products_sold,
          years_in_market=excluded.years_in_market,
          stall_ownership=excluded.stall_ownership,
          market_days=excluded.market_days,
          daily_sales=excluded.daily_sales,
          weekly_sales=excluded.weekly_sales,
          weekly_profit=excluded.weekly_profit,
          has_other_business=excluded.has_other_business,
          other_business_details=excluded.other_business_details,
          updated_at=now()
      `;

      // Guarantors are replaced rather than matched up: they carry no history of their own and
      // nothing references them, so rewriting the set is both simpler and correct when the
      // officer swaps one guarantor for another.
      await transaction`delete from plms.guarantors where loan_id = ${data.id}::uuid`;
      for (const guarantor of data.guarantors) {
        await transaction`
          insert into plms.guarantors (
            loan_id, full_name, market_stall_no, phone, relationship, signature_data, is_primary
          )
          values (
            ${data.id}::uuid, ${guarantor.full_name}, ${guarantor.market_stall_no ?? null},
            ${guarantor.phone}, ${guarantor.relationship}, ${guarantor.signature_data ?? null},
            ${guarantor.is_primary}
          )
        `;
      }

      await recordActivity(transaction, user.id, "loan.edited", "loan", data.id);
    });

    return { ok: true };
  });
