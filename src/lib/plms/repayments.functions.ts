import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { database, recordActivity, requireUser } from "./database.server";
import { isCalendarDate, type CurrencyCode, type Status } from "./model";
import { sendText } from "./sms.server";

/** Money is rounded to the pesewa before it reaches SQL, so numeric(14,2) never sees drift. */
function money(value: number) {
  return Math.round(value * 100) / 100;
}

export const payLoanFn = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z
      .object({
        loan_id: z.uuid("Invalid loan ID"),
        amount: z.number().positive("Enter a payment amount above zero."),
        date: z.string().refine(isCalendarDate, "Enter a valid payment date."),
        method: z.string().trim().min(1, "Choose a payment method.").max(60),
        reference: z.string().trim().max(120),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(["accounts_officer"]);
    const sql = database();
    const amount = money(data.amount);

    const notification = await sql.begin(async (transaction) => {
      const rows = await transaction<
        {
          status: Status;
          total_due: number;
          paid: number;
          disbursed_at: string | null;
          phone: string;
          customer_name: string;
          currency_code: CurrencyCode;
          today: string;
        }[]
      >`
        select l.status, l.total_due::float8, l.paid::float8, l.disbursed_at::text,
               l.currency_code, c.phone, c.name as customer_name, current_date::text as today
        from plms.loans l join plms.customers c on c.id=l.customer_id
        where l.id=${data.loan_id}::uuid
        for update of l
      `;
      const loan = rows[0];
      if (!loan) throw new Error("Loan not found");
      if (!["Active", "Overdue"].includes(loan.status)) throw new Error("Loan must be disbursed");

      // Date bounds are enforced here, not only in the browser. An accounts officer calling
      // the server function directly could previously backdate or post-date a payment.
      if (data.date > loan.today)
        throw new Error("A payment cannot be dated in the future.");
      if (loan.disbursed_at && data.date < loan.disbursed_at)
        throw new Error(
          `A payment cannot be dated before the loan was disbursed on ${loan.disbursed_at}.`,
        );

      await transaction`
        insert into plms.repayments (loan_id,amount,payment_date,method,reference)
        values (${data.loan_id}::uuid,${amount},${data.date}::date,${data.method},${data.reference})
      `;

      // Conditional update inside the locked transaction. The balance check used to run before
      // the transaction with no lock, so two concurrent payments could both pass it and
      // collectively overpay the loan. Completion compares rounded numerics rather than
      // testing float equality, which left a fully repaid loan Active forever.
      const updated = await transaction<{ paid: number; status: Status }[]>`
        update plms.loans
        set paid = round(paid + ${amount}, 2),
            status = case
                       when round(paid + ${amount}, 2) >= round(total_due, 2) then 'Completed'
                       else status
                     end
        where id = ${data.loan_id}::uuid
          and round(paid + ${amount}, 2) <= round(total_due, 2)
        returning paid::float8, status
      `;
      if (!updated[0]) throw new Error("Payment exceeds the outstanding balance");

      await recordActivity(transaction, user.id, "repayment.create", "loan", data.loan_id);

      return {
        phone: loan.phone,
        customer_name: loan.customer_name,
        currency_code: loan.currency_code,
      };
    });

    // Delivery is reported, never thrown. The payment is committed at this point, and a
    // provider outage must not make a recorded payment look like a failure and invite a
    // duplicate entry.
    const delivery = await sendText(
      notification.phone,
      `Loan Manager payment received: ${new Intl.NumberFormat("en-GH", {
        style: "currency",
        currency: notification.currency_code,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(amount)} for ${notification.customer_name}. Thank you.`,
    );

    return { ok: true, notification: delivery };
  });
