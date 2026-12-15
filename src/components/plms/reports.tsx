import { useState } from "react";
import { toast } from "sonner";
import { ArrowUpRight, CalendarDays, Download, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePlms } from "@/lib/plms/store";
import { currencyTotals } from "@/lib/plms/model";
import {
  count,
  date,
  downloadExcel,
  headingRow,
  money,
  percent,
  text,
  type Row,
} from "@/lib/plms/export-excel";
import { PageHeading } from "./shell";

export function Reports() {
  const store = usePlms();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState(store.today);
  const inRange = (date: string) =>
    (!from || date.slice(0, 10) >= from) && (!to || date.slice(0, 10) <= to);
  const loans = store.loans.filter((loan) => inRange(loan.created_at));
  const disbursed = store.loans.filter((loan) => loan.disbursed_at && inRange(loan.disbursed_at));
  const repayments = store.repayments.filter((repayment) => inRange(repayment.payment_date));

  const customerName = (customerId: string) =>
    store.customers.find((customer) => customer.id === customerId)?.name ?? "";

  // Amounts are written as numbers and dates as real dates, so Excel can sort, filter and total
  // a report without the reader retyping anything.
  const LOAN_WIDTHS = [14, 26, 12, 10, 14, 16, 12, 12, 18, 14, 14, 14, 12];
  const loanRows = (items: typeof loans) => [
    headingRow([
      "Loan",
      "Customer",
      "Date",
      "Currency",
      "Principal",
      "Interest method",
      "Interest rate (%)",
      "Term (months)",
      "Repayment frequency",
      "Total due",
      "Paid",
      "Outstanding",
      "Status",
    ]),
    ...items.map((loan) => [
      text(loan.reference),
      text(customerName(loan.customer_id)),
      date(loan.created_at.slice(0, 10)),
      text(loan.currency_code),
      money(loan.principal),
      text(loan.interest_method),
      percent(loan.interest_rate),
      count(loan.months),
      text(loan.repayment_frequency),
      money(loan.total_due),
      money(loan.paid),
      money(loan.total_due - loan.paid),
      text(loan.status),
    ]),
  ];

  const reports = [
    {
      name: "Customer register",
      description: "Customer contact and identification records",
      count: store.customers.filter((customer) => inRange(customer.created_at)).length,
      widths: [26, 28, 16, 20, 34, 12],
      rows: () => [
        headingRow(["Name", "Email", "Phone", "Identification", "Address", "Registered"]),
        ...store.customers
          .filter((customer) => inRange(customer.created_at))
          .map((customer) => [
            text(customer.name),
            text(customer.email),
            text(customer.phone),
            text(customer.identification),
            text(customer.address),
            date(customer.created_at.slice(0, 10)),
          ]),
      ],
    },
    {
      name: "Loan applications",
      description: "Applications, terms and approval status",
      count: loans.length,
      widths: LOAN_WIDTHS,
      rows: () => loanRows(loans),
    },
    {
      name: "Disbursement report",
      description: "Approved funds released to customers",
      count: disbursed.length,
      widths: [14, 26, 14, 10, 14],
      rows: () => [
        headingRow(["Loan", "Customer", "Disbursed date", "Currency", "Amount"]),
        ...disbursed.map((loan) => [
          text(loan.reference),
          text(customerName(loan.customer_id)),
          date(loan.disbursed_at),
          text(loan.currency_code),
          money(loan.principal),
        ]),
      ],
    },
    {
      name: "Repayment report",
      description: "Collections, payment methods and references",
      count: repayments.length,
      widths: [14, 14, 10, 14, 16, 20],
      rows: () => [
        headingRow(["Loan", "Payment date", "Currency", "Amount", "Method", "Reference"]),
        ...repayments.map((repayment) => {
          const loan = store.loans.find((item) => item.id === repayment.loan_id);
          return [
            text(loan?.reference),
            date(repayment.payment_date),
            text(loan?.currency_code),
            money(repayment.amount),
            text(repayment.method),
            text(repayment.reference),
          ];
        }),
      ],
    },
    {
      name: "Outstanding balances",
      description: "Current unpaid balances on disbursed loans",
      count: disbursed.filter((loan) => loan.total_due > loan.paid).length,
      widths: LOAN_WIDTHS,
      rows: () => loanRows(disbursed.filter((loan) => loan.total_due > loan.paid)),
    },
    {
      name: "Overdue loans",
      description: "Current loans with unpaid due instalments",
      count: disbursed.filter((loan) => loan.status === "Overdue").length,
      widths: LOAN_WIDTHS,
      rows: () => loanRows(disbursed.filter((loan) => loan.status === "Overdue")),
    },
  ];

  // The filename carries the reporting period, so a folder of exports stays self-describing.
  const period = from || to !== store.today ? ` ${from || "start"} to ${to || "today"}` : "";

  async function exportReport(report: { name: string; widths: number[]; rows: () => Row[] }) {
    try {
      await downloadExcel(`Loan Manager - ${report.name}${period}`, {
        name: report.name,
        rows: report.rows(),
        columnWidths: report.widths,
      });
    } catch (reason) {
      toast.error(
        reason instanceof Error ? reason.message : "Could not build the Excel file.",
      );
    }
  }

  const metricTotals = [
    {
      label: "Disbursed in period",
      entries: disbursed.map((loan) => ({
        amount: loan.principal,
        currencyCode: loan.currency_code,
      })),
    },
    {
      label: "Recorded repayments",
      entries: repayments.map((repayment) => ({
        amount: repayment.amount,
        currencyCode:
          store.loans.find((loan) => loan.id === repayment.loan_id)?.currency_code ??
          store.settings.currencyCode,
      })),
    },
    {
      label: "Current outstanding",
      entries: disbursed.map((loan) => ({
        amount: loan.total_due - loan.paid,
        currencyCode: loan.currency_code,
      })),
    },
  ];

  return (
    <>
      <PageHeading
        title="Reports"
        description="Reliable records for informed decisions and accountability."
      />
      <div className="mb-7 flex flex-wrap items-end gap-4 border-b border-border pb-6">
        <span className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">
          <CalendarDays size={15} />
          Reporting period
        </span>
        <label className="field">
          From
          <input
            type="date"
            value={from}
            max={to}
            onChange={(event) => setFrom(event.target.value)}
          />
        </label>
        <label className="field">
          To
          <input
            type="date"
            value={to}
            min={from}
            max={store.today}
            onChange={(event) => setTo(event.target.value)}
          />
        </label>
        <Button
          variant="ghost"
          className="mb-0.5"
          onClick={() => {
            setFrom("");
            setTo(store.today);
          }}
        >
          All time
        </Button>
      </div>
      <div className="mb-7 grid gap-5 sm:grid-cols-3">
        {metricTotals.map((metric) => (
          <div className="border-l-2 border-primary pl-4" key={metric.label}>
            <p className="text-xs text-muted-foreground">{metric.label}</p>
            <p className="mt-2 text-2xl font-semibold">
              {currencyTotals(metric.entries, store.settings.currencyCode)}
            </p>
          </div>
        ))}
      </div>
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {reports.map((report, index) => (
          <article key={report.name} className="panel p-6">
            <div className="mb-5 flex justify-between">
              <span
                className={`metric-icon ${
                  index % 2 ? "bg-info-soft text-info" : "bg-accent text-primary"
                }`}
              >
                <FileSpreadsheet size={18} />
              </span>
              <ArrowUpRight size={17} className="text-muted-foreground" />
            </div>
            <h2 className="text-sm">{report.name}</h2>
            <p className="mt-2 text-xs text-muted-foreground">{report.description}</p>
            <div className="mt-6 flex items-center justify-between border-t border-border pt-4">
              <span className="text-xs text-muted-foreground">{report.count} records</span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  void exportReport(report);
                }}
              >
                <Download />
                Export Excel
              </Button>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
