import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  CircleDollarSign,
  Clock3,
  Download,
  FileCheck2,
  HandCoins,
  Plus,
  TriangleAlert,
  Users,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { usePlms } from "@/lib/plms/store";
import { can, currency, currencyTotals } from "@/lib/plms/model";
import { downloadExcel, headingRow, money, text } from "@/lib/plms/export-excel";
import { PageHeading, Person, StatusBadge } from "./shell";
import { MarketWomenLoanForm } from "./forms";
import { DashboardPerformance } from "./dashboard-performance";

const chartColors = ["var(--primary)", "var(--warning)", "var(--info)", "var(--destructive)"];

export function Dashboard() {
  const { customers, loans, repayments, today, role, settings } = usePlms();
  const [form, setForm] = useState(false);
  const disbursed = loans.filter((loan) => loan.disbursed_at);
  const pending = loans.filter((loan) => loan.status === "Pending");
  const overdue = loans.filter((loan) => loan.status === "Overdue");
  const approved = loans.filter((loan) => loan.status === "Approved");
  const repaymentAmounts = repayments.map((repayment) => ({
    amount: repayment.amount,
    currencyCode:
      loans.find((loan) => loan.id === repayment.loan_id)?.currency_code ?? settings.currencyCode,
  }));
  const statuses = [
    { name: "Active", value: loans.filter((loan) => loan.status === "Active").length },
    { name: "Pending", value: pending.length },
    { name: "Completed", value: loans.filter((loan) => loan.status === "Completed").length },
    { name: "Overdue", value: overdue.length },
  ];

  async function exportPortfolio() {
    try {
      await downloadExcel("Loan Manager - Portfolio", {
        name: "Portfolio",
        columnWidths: [14, 26, 10, 14, 14, 14, 14, 12],
        rows: [
          headingRow([
            "Loan",
            "Customer",
            "Currency",
            "Principal",
            "Total due",
            "Paid",
            "Outstanding",
            "Status",
          ]),
          ...loans.map((loan) => [
            text(loan.reference),
            text(customers.find((customer) => customer.id === loan.customer_id)?.name),
            text(loan.currency_code),
            money(loan.principal),
            money(loan.total_due),
            money(loan.paid),
            money(loan.total_due - loan.paid),
            text(loan.status),
          ]),
        ],
      });
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Could not build the Excel file.");
    }
  }

  const metrics = [
    {
      title: "Total loans disbursed",
      value: currencyTotals(
        disbursed.map((loan) => ({ amount: loan.principal, currencyCode: loan.currency_code })),
        settings.currencyCode,
      ),
      icon: Wallet,
      tone: "positive",
      foot: `${disbursed.length} loans disbursed`,
    },
    {
      title: "Repayments received",
      value: currencyTotals(repaymentAmounts, settings.currencyCode),
      icon: CircleDollarSign,
      tone: "info",
      foot: "Total collected to date",
    },
    {
      title: "Outstanding balance",
      value: currencyTotals(
        disbursed.map((loan) => ({
          amount: loan.total_due - loan.paid,
          currencyCode: loan.currency_code,
        })),
        settings.currencyCode,
      ),
      icon: HandCoins,
      tone: "warning",
      foot: `${loans.filter((loan) => ["Active", "Overdue"].includes(loan.status)).length} open loans`,
    },
    {
      title: "Registered customers",
      value: String(customers.length).padStart(2, "0"),
      icon: Users,
      tone: "positive",
      foot: "Across your customer portfolio",
    },
  ];

  return (
    <>
      <PageHeading
        title="Portfolio overview"
        description="A clear picture of your lending business, all in one place."
      >
        <Button variant="outline" onClick={() => { void exportPortfolio(); }}>
          <Download />
          Export report
        </Button>
        {can(role, "loan") && (
          <Button onClick={() => setForm(true)}>
            <Plus />
            New loan application
          </Button>
        )}
      </PageHeading>

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xs font-medium">Your portfolio at a glance</h2>
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          <CalendarDays size={13} />
          {new Date(`${today}T00:00:00Z`).toLocaleDateString("en-GB", {
            weekday: "short",
            day: "numeric",
            month: "long",
            year: "numeric",
            timeZone: "UTC",
          })}
          <span className="ml-2 h-1 w-1 rounded-full bg-positive" />
          Live overview
        </div>
      </div>

      <section className="metric-grid">
        {metrics.map((item) => (
          <article className="metric-card" key={item.title}>
            <div className="flex items-center justify-between gap-2">
              <h3>{item.title}</h3>
              <span className={`metric-icon bg-${item.tone}-soft text-${item.tone}`}>
                <item.icon size={16} />
              </span>
            </div>
            <div className="metric-value">{item.value}</div>
            <div className="metric-foot">
              <ArrowUpRight size={12} className="text-positive" />
              {item.foot}
            </div>
          </article>
        ))}
      </section>

      <div className="chart-grid">
        <DashboardPerformance
          loans={loans}
          repayments={repayments}
          today={today}
          defaultCurrency={settings.currencyCode}
        />

        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Loan status</h2>
              <p>Where your portfolio stands</p>
            </div>
            <HandCoins size={17} className="text-muted-foreground" />
          </div>
          <div className="donut-wrap">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={
                    statuses.some((status) => status.value)
                      ? statuses
                      : [{ name: "No loans", value: 1 }]
                  }
                  dataKey="value"
                  innerRadius={61}
                  outerRadius={78}
                  paddingAngle={4}
                  cornerRadius={3}
                  stroke="none"
                  startAngle={90}
                  endAngle={-270}
                >
                  {statuses.map((status, index) => (
                    <Cell key={status.name} fill={chartColors[index] ?? "var(--border)"} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
            <div className="donut-center">
              <strong>{loans.length}</strong>
              <span>Total loans</span>
            </div>
          </div>
          <div className="status-legend">
            {statuses.map((status, index) => (
              <div key={status.name}>
                <span
                  className={`h-2 w-2 rounded-sm ${
                    index === 0
                      ? "bg-primary"
                      : index === 1
                        ? "bg-warning"
                        : index === 2
                          ? "bg-info"
                          : "bg-destructive"
                  }`}
                />
                {status.name}
                <b>{status.value}</b>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="bottom-grid">
        <section className="panel">
          <div className="panel-head pb-5">
            <div>
              <h2>Recent loans</h2>
              <p>The latest activity in your loan portfolio</p>
            </div>
            <Button variant="link" size="sm" asChild>
              <Link to="/loans">
                View all <ArrowRight />
              </Link>
            </Button>
          </div>
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Loan amount</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {loans.slice(0, 5).map((loan, index) => (
                  <tr key={loan.id}>
                    <td>
                      <Person
                        name={
                          customers.find((customer) => customer.id === loan.customer_id)?.name ??
                          "Customer"
                        }
                        detail={loan.reference}
                        index={index}
                      />
                    </td>
                    <td className="font-medium">{currency(loan.principal, loan.currency_code)}</td>
                    <td>
                      <StatusBadge status={loan.status} />
                    </td>
                    <td>
                      <Button variant="ghost" size="icon" asChild>
                        <Link
                          to="/loans"
                          search={{ q: loan.reference }}
                          aria-label={`View ${loan.reference}`}
                        >
                          <ArrowUpRight />
                        </Link>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!loans.length && <p className="empty">No loans yet.</p>}
          </div>
          <div className="border-t border-border px-5 py-3 text-[10px] text-muted-foreground">
            Showing {Math.min(loans.length, 5)} of {loans.length} loans
          </div>
        </section>

        <section className="panel">
          <div className="panel-head pb-2">
            <div>
              <h2>Needs your attention</h2>
              <p>Keep your lending operations moving</p>
            </div>
            <span className="status status-pending">
              {pending.length + overdue.length + approved.length} items
            </span>
          </div>
          {[
            {
              title: "Pending approvals",
              description: `${pending.length} applications awaiting review`,
              count: pending.length,
              icon: Clock3,
              tone: "warning",
              status: "Pending",
            },
            {
              title: "Overdue repayments",
              description: `${overdue.length} loans require follow-up`,
              count: overdue.length,
              icon: TriangleAlert,
              tone: "destructive",
              status: "Overdue",
            },
            {
              title: "Ready for disbursement",
              description: `${approved.length} approved loans`,
              count: approved.length,
              icon: FileCheck2,
              tone: "info",
              status: "Approved",
            },
          ].map((item) => (
            <Link to="/loans" search={{ status: item.status }} className="task" key={item.title}>
              <span
                className={`task-icon ${
                  item.tone === "destructive"
                    ? "bg-danger-soft text-destructive"
                    : item.tone === "warning"
                      ? "bg-warning-soft text-warning"
                      : "bg-info-soft text-info"
                }`}
              >
                <item.icon size={17} />
              </span>
              <div className="flex-1">
                <h3>{item.title}</h3>
                <p>{item.description}</p>
              </div>
              <ArrowRight size={15} className="text-muted-foreground" />
            </Link>
          ))}
          <div className="mx-5 mb-5 mt-4 flex items-center gap-2 rounded-md bg-accent px-3 py-3 text-[10px] text-primary">
            <FileCheck2 size={14} />
            Every transaction. A clear audit trail.
          </div>
        </section>
      </div>
      <MarketWomenLoanForm open={form} onOpenChange={setForm} />
    </>
  );
}
