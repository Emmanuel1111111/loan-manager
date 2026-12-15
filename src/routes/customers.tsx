import { createFileRoute } from "@tanstack/react-router";
import { requireSignedIn } from "@/lib/plms/route-guards";
import { z } from "zod";
import { Shell } from "@/components/plms/shell";
import { Customers } from "@/components/plms/customer-records";
export const Route = createFileRoute("/customers")({
  beforeLoad: async () => {
    await requireSignedIn(["loan_officer", "loan_manager", "accounts_officer", "management"]);
  },
  validateSearch: z.object({ q: z.string().optional() }),
  head: () => ({ meta: [{ title: "Customers — Loan Manager" }, { name: "description", content: "Customers in Loan Manager." }, { property: "og:title", content: "Customers — Loan Manager" }, { property: "og:description", content: "Customers in Loan Manager." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Page,
});

function Page() {
  const { q } = Route.useSearch();
  return <Shell section="Customers"><Customers initialSearch={q ?? ""} /></Shell>;
}
