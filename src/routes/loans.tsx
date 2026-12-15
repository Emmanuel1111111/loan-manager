import { createFileRoute } from "@tanstack/react-router";
import { requireSignedIn } from "@/lib/plms/route-guards";
import { z } from "zod";
import { Shell } from "@/components/plms/shell";
import { Loans } from "@/components/plms/loan-records";

export const Route = createFileRoute("/loans")({
  beforeLoad: async () => {
    await requireSignedIn();
  },
  validateSearch: z.object({ q: z.string().optional(), status: z.string().optional() }),
  head: () => ({ meta: [{ title: "Loans — Loan Manager" }, { name: "description", content: "Loans in Loan Manager." }, { property: "og:title", content: "Loans — Loan Manager" }, { property: "og:description", content: "Loans in Loan Manager." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Page,
});

function Page() {
  const { q, status } = Route.useSearch();
  return <Shell section="Loans"><Loans initialSearch={q ?? ""} initialStatus={status ?? "All"} /></Shell>;
}
