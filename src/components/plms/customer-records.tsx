import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Plus, Search, Download, ArrowUpRight, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { usePlms } from "@/lib/plms/store";
import { can, currency, type Customer } from "@/lib/plms/model";
import { date, downloadExcel, headingRow, text } from "@/lib/plms/export-excel";
import { PageHeading, Person, StatusBadge } from "./shell";
import { CustomerForm } from "./customer-form";
import { DocumentsPanel } from "./documents";
import { CustomerProfilePhoto } from "./customer-profile-photo";

export function Customers({ initialSearch = "" }: { initialSearch?: string }) {
  const store = usePlms();
  const [search, setSearch] = useState(initialSearch);
  const [form, setForm] = useState(false);
  const [edit, setEdit] = useState<Customer | undefined>();
  const [detail, setDetail] = useState<Customer | null>(null);
  const filtered = store.customers.filter((c) =>
    `${c.name} ${c.phone} ${c.email} ${c.identification}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  async function exportData() {
    try {
      await downloadExcel("Loan Manager - Customers", {
        name: "Customers",
        columnWidths: [26, 28, 16, 20, 34, 12],
        rows: [
          headingRow(["Name", "Email", "Phone", "Identification", "Address", "Registered"]),
          ...filtered.map((c) => [
            text(c.name),
            text(c.email),
            text(c.phone),
            text(c.identification),
            text(c.address),
            date(c.created_at.slice(0, 10)),
          ]),
        ],
      });
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Could not build the Excel file.");
    }
  }
  return (
    <>
      <PageHeading
        title="Customers"
        description="Know your customers. Keep every relationship in view."
      >
        <Button variant="outline" onClick={() => { void exportData(); }}>
          <Download />
          Export
        </Button>
        {can(store.role, "customer") && (
          <Button
            onClick={() => {
              setEdit(undefined);
              setForm(true);
            }}
          >
            <Plus />
            Register customer
          </Button>
        )}
      </PageHeading>
      <div className="panel">
        <div className="filters">
          <h2 className="text-sm font-semibold">
            All customers{" "}
            <span className="ml-2 text-xs font-normal text-muted-foreground">
              {store.customers.length}
            </span>
          </h2>
          <div className="search-box w-72 max-w-full">
            <Search size={15} />
            <input
              aria-label="Search customers"
              placeholder="Search name, phone or ID…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Customer</th>
                <th>Phone</th>
                <th>Location</th>
                <th>Loans</th>
                <th>Registered</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filtered.map((c, i) => (
                <tr key={c.id}>
                  <td>
                    <Person name={c.name} detail={c.email} index={i} />
                  </td>
                  <td>{c.phone}</td>
                  <td>{c.address || "—"}</td>
                  <td>{store.loans.filter((l) => l.customer_id === c.id).length}</td>
                  <td>{c.created_at.slice(0, 10)}</td>
                  <td>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`View ${c.name}`}
                      onClick={() => setDetail(c)}
                    >
                      <ArrowUpRight />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!filtered.length && (
            <p className="empty">{store.loading ? "Loading customers…" : "No customers found."}</p>
          )}
        </div>
        <div className="border-t border-border px-5 py-3 text-xs text-muted-foreground">
          {filtered.length} customers
        </div>
      </div>
      <CustomerForm
        key={edit?.id ?? "new"}
        open={form}
        onOpenChange={setForm}
        {...(edit ? { customer: edit } : {})}
      />
      <Dialog
        open={!!detail}
        onOpenChange={(value) => {
          if (!value) setDetail(null);
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogTitle>{detail?.name}</DialogTitle>
          <DialogDescription>Customer profile and loan history</DialogDescription>
          {detail && (
            <>
              <CustomerProfilePhoto customerId={detail.id} customerName={detail.name} />
              <dl className="grid grid-cols-2 gap-5 text-xs">
                {[
                  ["Email", detail.email],
                  ["Phone", detail.phone],
                  ["Identification", detail.identification],
                  ["Address", detail.address],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="mt-1 font-medium">{value || "—"}</dd>
                  </div>
                ))}
              </dl>
              <h3 className="mt-4 text-sm">Loan history</h3>
              {store.loans
                .filter((l) => l.customer_id === detail.id)
                .map((l) => (
                  <Link
                    key={l.id}
                    to="/loans"
                    search={{ q: l.reference }}
                    onClick={() => setDetail(null)}
                    className="flex items-center justify-between border-t border-border py-3 text-xs"
                  >
                    <span>
                      {l.reference}
                      <span className="mt-1 block text-muted-foreground">
                        {currency(l.principal, l.currency_code)}
                      </span>
                    </span>
                    <StatusBadge status={l.status} />
                  </Link>
                ))}
              {can(store.role, "documents") && (
                <DocumentsPanel
                  kind="customer"
                  recordId={detail.id}
                  authenticated={store.authenticated}
                />
              )}
              {can(store.role, "customer") && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setEdit(detail);
                    setDetail(null);
                    setForm(true);
                  }}
                >
                  <Pencil />
                  Edit customer
                </Button>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
