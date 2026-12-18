import {
  amountHeading,
  count,
  date,
  downloadExcel,
  heading,
  label,
  money,
  percent,
  text,
  title,
} from "./export-excel";
import type { Loan, Repayment } from "./model";

/**
 * The per-loan statement workbook.
 *
 * Kept out of the loans screen because it is export logic rather than UI: the screen only needs
 * to know which loan the officer clicked.
 */
export async function downloadLoanStatement(loan: Loan, customer: string, repayments: Repayment[]) {
  const paid = repayments.filter((row) => row.loan_id === loan.id);
  await downloadExcel(`${loan.reference} statement`, {
    name: "Statement",
    columnWidths: [24, 18, 18, 22],
    rows: [
      [title(`Loan statement — ${loan.reference}`)],
      [],
      [label("Customer"), text(customer)],
      [label("Loan reference"), text(loan.reference)],
      [label("Currency"), text(loan.currency_code)],
      [label("Principal"), money(loan.principal)],
      [
        label(
          loan.interest_method === "flat"
            ? "Flat interest (%)"
            : "Annual reducing-balance rate (%)",
        ),
        percent(loan.interest_rate),
      ],
      [label("Repayment frequency"), text(loan.repayment_frequency)],
      [label("Term (months)"), count(loan.months)],
      [label("Disbursed"), date(loan.disbursed_at)],
      [label("Status"), text(loan.status)],
      [],
      [label("Total due"), money(loan.total_due)],
      [label("Total paid"), money(loan.paid)],
      [label("Balance"), money(loan.total_due - loan.paid)],
      [],
      [
        heading("Payment date"),
        amountHeading("Amount", loan.currency_code),
        heading("Method"),
        heading("Reference"),
      ],
      ...paid.map((row) => [
        date(row.payment_date),
        money(row.amount),
        text(row.method),
        text(row.reference),
      ]),
      ...(paid.length === 0 ? [[text("No repayments recorded yet.")]] : []),
    ],
  });
}
