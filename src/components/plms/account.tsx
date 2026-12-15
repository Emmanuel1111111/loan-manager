import { useState, type FormEvent } from "react";
import { KeyRound, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { usePlms } from "@/lib/plms/store";
import { roleNames } from "@/lib/plms/model";
import { PageHeading } from "./shell";

export function Account() {
  const store = usePlms();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (newPassword !== confirmation) {
      setError("The new passwords do not match.");
      return;
    }
    if (newPassword.length < 12) {
      setError("Your new password must be at least 12 characters.");
      return;
    }
    setBusy(true);
    try {
      await store.changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmation("");
      toast.success("Password changed. Your other sessions have been signed out.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not change your password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeading title="Your account" description="Sign-in details for this workspace." />

      {store.mustChangePassword && (
        <div
          role="alert"
          className="mb-6 flex gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4"
        >
          <ShieldAlert className="mt-0.5 shrink-0 text-amber-600" size={18} />
          <div className="text-sm">
            <p className="font-medium">Change your temporary password to continue</p>
            <p className="mt-1 text-muted-foreground">
              An administrator set this password for you. Choose your own before using the rest of
              the workspace.
            </p>
          </div>
        </div>
      )}

      <div className="panel max-w-xl p-6">
        <dl className="mb-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          <dt className="text-muted-foreground">Email</dt>
          <dd className="font-medium">{store.email ?? "—"}</dd>
          <dt className="text-muted-foreground">Role</dt>
          <dd className="font-medium">{store.role ? roleNames[store.role] : "Awaiting access"}</dd>
        </dl>

        <form
          onSubmit={(event) => {
            void submit(event);
          }}
          className="space-y-4"
        >
          <label className="field">
            <Label>Current password</Label>
            <Input
              type="password"
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
          </label>
          <label className="field">
            <Label>New password (at least 12 characters)</Label>
            <Input
              type="password"
              autoComplete="new-password"
              minLength={12}
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </label>
          <label className="field">
            <Label>Confirm new password</Label>
            <Input
              type="password"
              autoComplete="new-password"
              minLength={12}
              required
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
            />
          </label>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button disabled={busy}>
            <KeyRound />
            {busy ? "Changing…" : "Change password"}
          </Button>
        </form>
      </div>
    </>
  );
}
