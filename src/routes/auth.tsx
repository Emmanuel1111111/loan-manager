import { useState, type FormEvent } from "react";
import { BrandLogo } from "@/components/plms/brand";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { loginFn, signupAdminFn } from "@/lib/plms/server";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Staff sign in — Loan Manager" },
      { name: "description", content: "Sign in to Loan Manager." },
      { property: "og:title", content: "Staff sign in — Loan Manager" },
      {
        property: "og:description",
        content: "Sign in to Loan Manager.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const email = data.get("email");
    const password = data.get("password");
    if (typeof email !== "string" || typeof password !== "string") return;
    setBusy(true);
    setError("");
    let result: { ok: boolean };
    try {
      result =
        mode === "signin"
          ? await loginFn({ data: { email, password } })
          : await signupAdminFn({ data: { email, password } });
    } catch (caught) {
      setBusy(false);
      setError(caught instanceof Error ? caught.message : "Sign in failed");
      return;
    }
    setBusy(false);
    if (!result.ok) {
      setError(mode === "signin" ? "Sign in failed" : "Account creation failed");
      return;
    }
    await queryClient.invalidateQueries({ queryKey: ["identity"] });
    void navigate({ to: "/" });
  }
  return (
    <main className="auth-layout">
      <div className="w-full max-w-[410px]">
        <form
          onSubmit={(e) => {
            void submit(e);
          }}
          className="auth-form relative space-y-5 rounded-2xl border border-white/50 bg-card/95 p-7 shadow-2xl backdrop-blur-md"
        >
          <BrandLogo className="mx-auto max-w-[260px] rounded-lg" />
          <div>
            <h1 className="text-2xl font-semibold">
              {mode === "signin" ? "Staff sign in" : "Create administrator"}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {mode === "signin"
                ? "Sign in to securely access your workspace."
                : "Set up the first administrator account."}
            </p>
          </div>
          <label className="block text-sm">
            Email
            <input
              name="email"
              type="email"
              required
              autoComplete="email"
              className="mt-1 w-full rounded-md border bg-background px-3 py-2"
            />
          </label>
          <label className="block text-sm">
            Password
            <input
              name="password"
              type="password"
              required
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              className="mt-1 w-full rounded-md border bg-background px-3 py-2"
            />
          </label>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy
              ? mode === "signin"
                ? "Signing in…"
                : "Creating account…"
              : mode === "signin"
                ? "Sign in"
                : "Create administrator"}
          </Button>
          <button
            type="button"
            className="w-full text-center text-sm text-primary"
            onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
          >
            {mode === "signin" ? "Create the first administrator account" : "Back to staff sign in"}
          </button>
        </form>
        <p className="mt-4 text-center text-xs text-white/80">Powered by Ken IT Solution</p>
      </div>
    </main>
  );
}
