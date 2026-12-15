import { useState } from "react";
import { Plus, Search, Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { usePlms } from "@/lib/plms/store";
import { can, currency } from "@/lib/plms/model";
import { date, downloadExcel, headingRow, money, text } from "@/lib/plms/export-excel";
import { PageHeading, Person } from "./shell";
import { PaymentForm } from "./forms";

export function Repayments() {
  const store = usePlms();
  const [form, setForm] = useState(false);
  const [search, setSearch] = useState("");
  const filtered = store.repayments.filter((r) => {
    const loan = store.loans.find((l) => l.id === r.loan_id);
    const customer = store.customers.find((c) => c.id === loan?.customer_id);
    return `${r.reference} ${loan?.reference} ${customer?.name}`
      .toLowerCase()
      .includes(search.toLowerCase());
  });
  async function exportData() {
    try {
      await downloadExcel("Loan Manager - Repayments", {
        name: "Repayments",
        columnWidths: [14, 26, 14, 10, 14, 16, 20],
        rows: [
          headingRow([
            "Loan",
            "Customer",
            "Date",
            "Currency",
            "Amount",
            "Method",
            "Reference",
          ]),
          ...filtered.map((r) => {
            const l = store.loans.find((loan) => loan.id === r.loan_id);
            return [
              text(l?.reference),
              text(store.customers.find((c) => c.id === l?.customer_id)?.name),
              date(r.payment_date),
              text(l?.currency_code),
              money(r.amount),
              text(r.method),
              text(r.reference),
            ];
          }),
        ],
      });
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Could not build the Excel file.");
    }
  }
  return (
    <>
      <PageHeading
        title="Repayments"
        description="Accurate collections. Clear balances. Complete payment history."
      >
        <Button variant="outline" onClick={() => { void exportData(); }}>
          <Download />
          Export
        </Button>
        {can(store.role, "payment") && (
          <Button onClick={() => setForm(true)}>
            <Plus />
            Record repayment
          </Button>
        )}
      </PageHeading>
      <div className="panel">
        <div className="filters">
          <h2 className="text-sm font-semibold">Payment history</h2>
          <div className="search-box w-72 max-w-full">
            <Search size={15} />
            <input
              aria-label="Search repayments"
              placeholder="Search customer or reference…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Customer / loan</th>
                <th>Payment date</th>
                <th>Amount</th>
                <th>Method</th>
                <th>Reference</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r, i) => {
                const l = store.loans.find((l) => l.id === r.loan_id);
                return (
                  <tr key={r.id}>
                    <td>
                      <Person
                        name={
                          store.customers.find((c) => c.id === l?.customer_id)?.name ?? "Customer"
                        }
                        detail={l?.reference ?? ""}
                        index={i}
                      />
                    </td>
                    <td>{r.payment_date}</td>
                    <td className="font-medium text-primary">
                      {currency(r.amount, l?.currency_code ?? store.settings.currencyCode)}
                    </td>
                    <td>{r.method}</td>
                    <td>{r.reference || "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!filtered.length && (
            <p className="empty">
              {store.loading ? "Loading repayments…" : "No repayments found."}
            </p>
          )}
        </div>
        <div className="border-t border-border px-5 py-3 text-xs text-muted-foreground">
          {filtered.length} recorded payments
        </div>
      </div>
      <PaymentForm open={form} onOpenChange={setForm} />
    </>
  );
}
