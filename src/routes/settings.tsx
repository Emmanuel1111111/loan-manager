import { createFileRoute } from "@tanstack/react-router";
import { requireAdmin } from "@/lib/plms/route-guards";
import { Shell } from "@/components/plms/shell";
import { Settings } from "@/components/plms/settings";
export const Route = createFileRoute("/settings")({
  beforeLoad: async () => {
    await requireAdmin();
  },
  head: () => ({
    meta: [
      { title: "Settings — Loan Manager" },
      { name: "description", content: "Settings in Loan Manager." },
      { property: "og:title", content: "Settings — Loan Manager" },
      { property: "og:description", content: "Settings in Loan Manager." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  return (
    <Shell section="Settings">
      <Settings />
    </Shell>
  );
}
