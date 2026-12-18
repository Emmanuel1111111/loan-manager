import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { Customer, Loan, Repayment, Role } from "./model";
import { effectiveStatus } from "./model";
import {
  hasValidImageSignature,
  isImageMimeType,
  MAX_CUSTOMER_PHOTO_BYTES,
} from "./document-validation";
import { sendText } from "./sms.server";
import { customerRegisteredMessage } from "./sms-messages";
import { database, recordActivity, requireUser } from "./database.server";

// Authentication and session handling live in auth.functions.ts; they are re-exported here
// because routes and the store import them from this module.
export {
  getIdentityFn,
  signupAdminFn,
  loginFn,
  logoutFn,
  changePasswordFn,
} from "./auth.functions";

const SEES_FULL_PII: readonly Role[] = ["admin", "loan_officer", "loan_manager"];
const SEES_PHONE: readonly Role[] = [...SEES_FULL_PII, "accounts_officer"];

function projectCustomer(row: Customer, role: Role): Customer {
  const full = SEES_FULL_PII.includes(role);
  return {
    ...row,
    phone: SEES_PHONE.includes(role) ? row.phone : "",
    email: full ? row.email : "",
    identification: full ? row.identification : "",
    address: full ? row.address : "",
  };
}

export const getRecordsFn = createServerFn({ method: "GET" }).handler(async () => {
  const user = await requireUser();
  const sql = database();

  const [customers, loans, repayments, serverToday] = await Promise.all([
    sql<Customer[]>`
      select id::text, name, email, phone, identification, address, created_at::text
      from plms.customers order by created_at desc
    `,
    sql<
      {
        id: string;
        reference: string;
        customer_id: string;
        principal: number;
        interest_rate: number;
        interest_method: Loan["interest_method"];
        repayment_frequency: Loan["repayment_frequency"];
        currency_code: Loan["currency_code"];
        approval_role: Loan["approval_role"];
        release_role: Loan["release_role"];
        months: number;
        total_due: number;
        paid: number;
        status: Loan["status"];
        purpose: string;
        disbursed_at: string | null;
        created_at: string;
        term_weeks: number | null;
        weekly_repayment_amount: number | null;
        previous_loan: boolean;
        previous_loan_source: string | null;
        previous_loan_completed: boolean | null;
        applicant_declaration: boolean;
        has_applicant_signature: boolean;
        declaration_date: string | null;
        officer_name: string | null;
        officer_visit_date: string | null;
        business_verified: boolean | null;
        approved_amount: number | null;
        approved_weekly_repayment: number | null;
        has_officer_signature: boolean;
        approval_date: string | null;
        first_repayment_date: string | null;
        return_reason: string | null;
        returned_at: string | null;
        returned_by_email: string | null;
      }[]
    >`
      select id::text, reference, customer_id::text, principal::float8, interest_rate::float8,
             interest_method, repayment_frequency, currency_code, approval_role, release_role,
             months, total_due::float8, paid::float8, status, purpose, disbursed_at::text,
             created_at::text,
             term_weeks, weekly_repayment_amount::float8, previous_loan, previous_loan_source,
             previous_loan_completed, applicant_declaration,
             (applicant_signature_data is not null) as has_applicant_signature,
             declaration_date::text, officer_name, officer_visit_date::text, business_verified,
             approved_amount::float8, approved_weekly_repayment::float8,
             (officer_signature_data is not null) as has_officer_signature,
             approval_date::text,
             ret.return_reason, ret.returned_at, ret.returned_by_email,
             -- Anchors the arrears schedule. A scalar subquery rather than a join, so it adds
             -- no rows and no ambiguity to the unqualified column list above.
             (select min(r.payment_date)::text
                from plms.repayments r where r.loan_id = plms.loans.id) as first_repayment_date
      from plms.loans
      -- A lateral, not a pair of joins: plms.loan_returns and plms.users both carry id and
      -- created_at columns, so joining them made every unqualified name in the list above
      -- ambiguous. Exposing only the three aliased columns keeps the rest unambiguous.
      -- The partial unique index already limits this to one row per loan; the limit states
      -- that for the planner.
      left join lateral (
        select r.reason as return_reason,
               r.created_at::text as returned_at,
               ru.email as returned_by_email
        from plms.loan_returns r
        left join plms.users ru on ru.id = r.returned_by
        where r.loan_id = plms.loans.id and r.resolved_at is null
        limit 1
      ) ret on true
      order by plms.loans.created_at desc
    `,
    sql<Repayment[]>`
      select id::text, loan_id::text, amount::float8, payment_date::text, method, reference,
             created_at::text
      from plms.repayments order by created_at desc
    `,
    sql<{ today: string }[]>`select current_date::text as today`,
  ]);

  const today = serverToday[0]?.today ?? new Date().toISOString().slice(0, 10);

  const resultLoans: Loan[] = loans.map((row) => {
    const loan: Loan = {
      id: row.id,
      reference: row.reference,
      customer_id: row.customer_id,
      principal: row.principal,
      interest_rate: row.interest_rate,
      interest_method: row.interest_method,
      repayment_frequency: row.repayment_frequency,
      currency_code: row.currency_code,
      approval_role: row.approval_role,
      release_role: row.release_role,
      months: row.months,
      total_due: row.total_due,
      paid: row.paid,
      status: row.status,
      purpose: row.purpose,
      disbursed_at: row.disbursed_at || null,
      created_at: row.created_at,
      previous_loan: row.previous_loan ?? false,
      applicant_declaration: row.applicant_declaration ?? false,
      has_applicant_signature: row.has_applicant_signature,
      has_officer_signature: row.has_officer_signature,
      // Optional fields are spread conditionally rather than set to undefined, which
      // exactOptionalPropertyTypes rejects.
      ...(row.term_weeks != null && { term_weeks: row.term_weeks }),
      ...(row.weekly_repayment_amount != null && {
        weekly_repayment_amount: row.weekly_repayment_amount,
      }),
      ...(row.previous_loan_source != null && { previous_loan_source: row.previous_loan_source }),
      ...(row.previous_loan_completed != null && {
        previous_loan_completed: row.previous_loan_completed,
      }),
      ...(row.declaration_date != null && { declaration_date: row.declaration_date }),
      ...(row.officer_name != null && { officer_name: row.officer_name }),
      ...(row.officer_visit_date != null && { officer_visit_date: row.officer_visit_date }),
      ...(row.business_verified != null && { business_verified: row.business_verified }),
      ...(row.approved_amount != null && { approved_amount: row.approved_amount }),
      ...(row.approved_weekly_repayment != null && {
        approved_weekly_repayment: row.approved_weekly_repayment,
      }),
      ...(row.approval_date != null && { approval_date: row.approval_date }),
      ...(row.first_repayment_date != null && {
        first_repayment_date: row.first_repayment_date,
      }),
      ...(row.return_reason != null && { return_reason: row.return_reason }),
      ...(row.returned_at != null && { returned_at: row.returned_at }),
      ...(row.returned_by_email != null && { returned_by_email: row.returned_by_email }),
    };
    // Arrears are derived here, against the server's own date, so exports and future reports
    // agree with the screen. It used to be computed only in the browser.
    return { ...loan, status: effectiveStatus(loan, today) };
  });

  return {
    customers: customers.map((row) => projectCustomer(row, user.role)),
    loans: resultLoans,
    repayments,
    role: user.role,
    today,
  };
});

export const addCustomerFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => {
    const base = z
      .object({
        name: z.string().trim().min(2, "Enter the customer's full name."),
        email: z.string().max(320),
        phone: z.string().max(40),
        identification: z.string().max(80),
        address: z.string().max(500),
        id: z.uuid("Invalid customer ID").optional(),
        profilePhotoBase64: z.string().optional(),
        profilePhotoMimeType: z.string().optional(),
      })
      .parse(data);

    if ((base.profilePhotoBase64 === undefined) !== (base.profilePhotoMimeType === undefined))
      throw new Error("Invalid passport photo.");
    if (base.profilePhotoMimeType !== undefined && !isImageMimeType(base.profilePhotoMimeType))
      throw new Error("Upload a JPEG or PNG passport photo.");
    if (
      base.profilePhotoBase64 !== undefined &&
      base.profilePhotoBase64.length > Math.ceil((MAX_CUSTOMER_PHOTO_BYTES * 4) / 3) + 8
    )
      throw new Error("Passport photo must be 2 MB or smaller.");

    const mimeType = base.profilePhotoMimeType ?? "";
    return {
      name: base.name,
      email: base.email,
      phone: base.phone,
      identification: base.identification,
      address: base.address,
      id: base.id,
      profilePhotoBase64: base.profilePhotoBase64 ?? null,
      // Narrowed through the guard, so the checked value is the one used. Calling the guard on
      // a separate expression left the property itself un-narrowed and needed an assertion.
      profilePhotoMimeType: isImageMimeType(mimeType) ? mimeType : null,
    };
  })
  .handler(async ({ data }) => {
    const user = await requireUser(["loan_officer"]);

    let photoContent: Buffer | null = null;
    if (data.profilePhotoBase64 !== null && data.profilePhotoMimeType !== null) {
      photoContent = Buffer.from(data.profilePhotoBase64, "base64");
      if (
        photoContent.length === 0 ||
        photoContent.length > MAX_CUSTOMER_PHOTO_BYTES ||
        photoContent.toString("base64") !== data.profilePhotoBase64 ||
        !hasValidImageSignature(data.profilePhotoMimeType, photoContent)
      )
        throw new Error("The passport photo is invalid or larger than 2 MB.");
    }

    const sql = database();
    let customerId = "";
    await sql.begin(async (transaction) => {
      if (data.id) {
        const updated = await transaction<{ id: string }[]>`
          update plms.customers
          set name=${data.name}, email=${data.email}, phone=${data.phone},
              identification=${data.identification}, address=${data.address}
          where id=${data.id}::uuid
          returning id::text as id
        `;
        const customer = updated[0];
        if (!customer) throw new Error("Customer not found.");
        customerId = customer.id;
      } else {
        const created = await transaction<{ id: string }[]>`
          insert into plms.customers (name,email,phone,identification,address)
          values (${data.name},${data.email},${data.phone},${data.identification},${data.address})
          returning id::text as id
        `;
        const customer = created[0];
        if (!customer) throw new Error("Could not register customer.");
        customerId = customer.id;
      }

      if (photoContent && data.profilePhotoMimeType) {
        await transaction`
          insert into plms.customer_photos (customer_id,mime_type,content,uploaded_by)
          values (
            ${customerId}::uuid,
            ${data.profilePhotoMimeType},
            decode(${photoContent.toString("base64")},'base64'),
            ${user.id}::uuid
          )
          on conflict (customer_id) do update
          set mime_type=excluded.mime_type,
              content=excluded.content,
              uploaded_by=excluded.uploaded_by,
              updated_at=now()
        `;
      }

      await recordActivity(
        transaction,
        user.id,
        data.id ? "customer.update" : "customer.create",
        "customer",
        customerId,
      );
    });

    // Delivery is reported, never thrown: the customer is registered either way, and a provider
    // outage must not make a successful registration look like a failure.
    const notified = data.id
      ? { delivered: true, message: "" }
      : await sendText(data.phone, customerRegisteredMessage(data.name), customerId);
    return { ok: true, id: customerId, notification: notified };
  });

export type { Customer, Loan, Repayment };
