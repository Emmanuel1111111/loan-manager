import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { z } from "zod";
import { KeyRound, Landmark, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  checkInvitationFn,
  setPasswordWithTokenFn,
} from "@/lib/plms/set-password.functions";

export const Route = createFileRoute("/set-password")({
  // No guard: this is how a new staff member gets in for the first time. The token in the
  // query string is the only credential, and the server validates it.
  validateSearch: z.object({ token: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "Set your password — Loan Manager" },
      { name: "description", content: "Choose a password for your Loan Manager staff account." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

function Page() {
  const { token } = Route.useSearch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [invitation, setInvitation] = useState<{
    valid: boolean;
    email: string;
    role: string;
  } | null>(null);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) {
      setInvitation({ valid: false, email: "", role: "" });
      return;
    }
    let alive = true;
    checkInvitationFn({ data: { token } })
      .then((result) => {
        if (alive) setInvitation(result);
      })
      .catch(() => {
        if (alive) setInvitation({ valid: false, email: "", role: "" });
      });
    return () => {
      alive = false;
    };
  }, [token]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!token) return;
    if (password !== confirmation) {
      setError("The two passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await setPasswordWithTokenFn({ data: { token, password } });
      await queryClient.invalidateQueries({ queryKey: ["identity"] });
      void navigate({ to: "/" });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not set your password.");
      setBusy(false);
    }
  }

  return (
    <main className="auth-layout">
      <div className="w-full max-w-[410px]">
        <div className="auth-form relative space-y-5 rounded-2xl border border-white/50 bg-card/95 p-7 shadow-2xl backdrop-blur-md">
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-primary text-primary-foreground">
              <Landmark size={22} />
            </span>
            <div>
              <p className="text-lg font-semibold tracking-tight">Loan Manager</p>
              <p className="text-[10px] tracking-[0.16em] text-muted-foreground">
                PRIVATE LOAN MANAGEMENT
              </p>
            </div>
          </div>

          {invitation === null && (
            <p className="text-sm text-muted-foreground">Checking your invitation…</p>
          )}

          {invitation && !invitation.valid && (
            <div className="space-y-3">
              <div className="flex gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4">
                <ShieldAlert className="mt-0.5 shrink-0 text-amber-600" size={18} />
                <p className="text-sm">
                  This invitation link is no longer valid. It may have expired, already been
                  used, or been replaced by a newer one. Ask your administrator to send a new
                  invitation.
                </p>
              </div>
              <Button variant="outline" className="w-full" asChild>
                <a href="/auth">Go to sign in</a>
              </Button>
            </div>
          )}

          {invitation?.valid && (
            <form
              onSubmit={(event) => {
                void submit(event);
              }}
              className="space-y-5"
            >
              <div>
                <h1 className="text-2xl font-semibold">Choose your password</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  Setting up <strong>{invitation.email}</strong> as {invitation.role}.
                </p>
              </div>
              <label className="block text-sm">
                New password
                <input
                  type="password"
                  autoComplete="new-password"
                  minLength={12}
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="mt-1 w-full rounded-md border bg-background px-3 py-2"
                />
                <span className="mt-1 block text-xs text-muted-foreground">
                  At least 12 characters.
                </span>
              </label>
              <label className="block text-sm">
                Confirm password
                <input
                  type="password"
                  autoComplete="new-password"
                  minLength={12}
                  required
                  value={confirmation}
                  onChange={(event) => setConfirmation(event.target.value)}
                  className="mt-1 w-full rounded-md border bg-background px-3 py-2"
                />
              </label>
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              <Button type="submit" className="w-full" disabled={busy}>
                <KeyRound />
                {busy ? "Setting your password…" : "Set password and sign in"}
              </Button>
            </form>
          )}
        </div>
        <p className="mt-4 text-center text-xs text-white/80">Powered by Ken IT Solution</p>
      </div>
    </main>
  );
}
