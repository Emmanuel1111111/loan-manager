import { createFileRoute } from "@tanstack/react-router";
import { requireSignedIn } from "@/lib/plms/route-guards";
import { Shell } from "@/components/plms/shell";
import { Dashboard } from "@/components/plms/dashboard";

export const Route = createFileRoute("/")({
  beforeLoad: async () => {
    await requireSignedIn();
  },
  head: () => ({ meta: [{ title: "Dashboard — Loan Manager" }, { name: "description", content: "Loan portfolio overview in Ghana cedis." }, { property: "og:title", content: "Dashboard — Loan Manager" }, { property: "og:description", content: "Loan portfolio overview in Ghana cedis." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Page,
});

function Page() {
  return <Shell section="Dashboard"><Dashboard /></Shell>;
}
