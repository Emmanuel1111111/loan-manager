import { createFileRoute } from "@tanstack/react-router";
import { requireSignedIn } from "@/lib/plms/route-guards";
import { Shell } from "@/components/plms/shell";
import { Reports } from "@/components/plms/reports";


export const Route = createFileRoute("/reports")({
  beforeLoad: async () => {
    await requireSignedIn();
  },
  head: () => ({ meta: [{ title: "Reports — Loan Manager" }, 
    { name: "description", content: "Reports in Loan Manager." }, 
    { property: "og:title", content: "Reports — Loan Manager" }, 
    { property: "og:description", content: "Reports in Loan Manager." }, 
    { property: "og:type", content: "website" }, 
    { name: "twitter:card", content: "summary" }] 
  }),
  component: Page,
});

function Page() {
  return <Shell section="Reports"><Reports /></Shell>;
}
