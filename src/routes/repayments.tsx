import { createFileRoute } from "@tanstack/react-router";
import { requireSignedIn } from "@/lib/plms/route-guards";
import { Shell } from "@/components/plms/shell";
import { Repayments } from "@/components/plms/repayment-records";
export const Route = createFileRoute("/repayments")({
  beforeLoad: async () => {
    await requireSignedIn();
  },
  head: () => ({ meta: [{ title: "Repayments — Loan Manager" }, { name: "description", content: "Repayments in Loan Manager." }, { property: "og:title", content: "Repayments — Loan Manager" }, { property: "og:description", content: "Repayments in Loan Manager." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Page,
});

function Page() {
  return <Shell section="Repayments"><Repayments /></Shell>;
}
