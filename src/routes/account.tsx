import { createFileRoute } from "@tanstack/react-router";
import { Shell } from "@/components/plms/shell";
import { Account } from "@/components/plms/account";
import { requireSession } from "@/lib/plms/route-guards";

export const Route = createFileRoute("/account")({
  // Only a session is required: this is where a forced password change is completed, so it
  // must stay reachable while mustChangePassword is still set.
  beforeLoad: async () => {
    await requireSession();
  },
  head: () => ({
    meta: [
      { title: "Your account — Loan Manager" },
      { name: "description", content: "Your sign-in details in Loan Manager." },
      { property: "og:title", content: "Your account — Loan Manager" },
      { property: "og:description", content: "Your sign-in details in Loan Manager." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  return (
    <Shell section="Account">
      <Account />
    </Shell>
  );
}
