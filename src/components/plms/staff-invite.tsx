import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { roleNames, isRoleValue, ROLES, type Role } from "@/lib/plms/model";

export interface DeliveryChannels {
  email: boolean;
  sms: boolean;
}

export interface DeliveryChoice {
  viaEmail: boolean;
  viaSms: boolean;
  viaLink: boolean;
}

export interface InviteValues {
  email: string;
  phone?: string;
  role: Role;
}

/** Whether a link can only be opened on the machine that generated it. */
export function isLocalLink(link: string) {
  try {
    const { hostname } = new URL(link);
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
  } catch {
    return false;
  }
}

async function copyToClipboard(link: string) {
  try {
    // Unavailable over plain HTTP on anything but localhost, so the field below stays
    // selectable as the fallback rather than this being the only way to get the link.
    if (!navigator.clipboard) throw new Error("The clipboard is not available here.");
    await navigator.clipboard.writeText(link);
    toast.success("Invitation link copied.");
  } catch {
    toast.error("Could not copy automatically. Select the link and copy it.");
  }
}

/**
 * The invitation link, for an administrator to pass on themselves.
 *
 * This is the whole credential: whoever opens it sets that account's password. It is single-use
 * and expires, but it still belongs in a direct message rather than a group chat.
 */
export function InvitationLink({ link, onDismiss }: { link: string; onDismiss: () => void }) {
  return (
    <div className="mt-4 rounded-md border border-emerald-500/40 bg-emerald-500/10 p-3">
      <p className="text-xs font-medium">Invitation link — send this to the staff member</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <input
          readOnly
          value={link}
          aria-label="Invitation link"
          onFocus={(event) => {
            event.target.select();
          }}
          className="min-w-0 flex-1 rounded-md border bg-background px-3 py-2 font-mono text-xs"
        />
        <Button
          type="button"
          size="sm"
          onClick={() => {
            void copyToClipboard(link);
          }}
        >
          Copy
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onDismiss}>
          Done
        </Button>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Anyone holding this link can set the account password, so send it directly to the staff
        member and not to a group. It can be used once and expires in 7 days.
      </p>
      {isLocalLink(link) && (
        <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
          This link points at this computer, so it will not open on anyone else’s device. Set “Staff
          invitation website URL” in Settings to your public address once the app is hosted.
        </p>
      )}
    </div>
  );
}

function channelLabel(ready: boolean, provider: string) {
  return ready ? `(${provider} ready)` : `(${provider} not configured)`;
}

export function StaffInviteForm(props: {
  channels: DeliveryChannels;
  choice: DeliveryChoice;
  onChoiceChange: (choice: DeliveryChoice) => void;
  busy: boolean;
  onSubmit: (values: InviteValues) => void;
}) {
  const { channels, choice, onChoiceChange, busy } = props;
  const [role, setRole] = useState<Role>("loan_officer");
  const canDeliver =
    (choice.viaEmail && channels.email) || (choice.viaSms && channels.sms) || choice.viaLink;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = form.get("email");
    const phone = form.get("phone");
    if (typeof email !== "string") return;
    props.onSubmit({
      email,
      role,
      ...(typeof phone === "string" && phone.trim() ? { phone } : {}),
    });
    event.currentTarget.reset();
  }

  return (
    <div className="rounded-lg border bg-card p-5">
      <h2 className="font-semibold">Add staff</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        The staff member receives a single-use link and chooses their own password. You never set or
        share a password.
      </p>

      <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-4">
        <input
          name="email"
          type="email"
          required
          placeholder="Staff email"
          className="rounded-md border bg-background px-3 py-2"
        />
        <input
          name="phone"
          type="tel"
          placeholder="Phone (e.g. 024 123 4567)"
          className="rounded-md border bg-background px-3 py-2"
        />
        <select
          name="role"
          aria-label="Role"
          value={role}
          onChange={(event) => {
            if (isRoleValue(event.target.value)) setRole(event.target.value);
          }}
          className="rounded-md border bg-background px-3 py-2"
        >
          {ROLES.map((item) => (
            <option key={item} value={item}>
              {roleNames[item]}
            </option>
          ))}
        </select>
        <Button type="submit" disabled={busy || !canDeliver}>
          {busy ? "Working…" : "Add staff"}
        </Button>
      </form>

      <div className="mt-4 flex flex-wrap items-center gap-5 border-t pt-4 text-xs">
        <span className="text-muted-foreground">Give them the invitation by</span>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={choice.viaEmail}
            disabled={!channels.email}
            onChange={(event) => {
              onChoiceChange({ ...choice, viaEmail: event.target.checked });
            }}
          />
          Email{" "}
          <span className="text-muted-foreground">{channelLabel(channels.email, "Resend")}</span>
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={choice.viaSms}
            disabled={!channels.sms}
            onChange={(event) => {
              onChoiceChange({ ...choice, viaSms: event.target.checked });
            }}
          />
          SMS <span className="text-muted-foreground">{channelLabel(channels.sms, "Arkesel")}</span>
        </label>
        {/* Never disabled: this is the one route that needs no provider at all. */}
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={choice.viaLink}
            onChange={(event) => {
              onChoiceChange({ ...choice, viaLink: event.target.checked });
            }}
          />
          Copy the link myself
        </label>
        {!canDeliver && (
          <span className="text-destructive">Choose at least one way to deliver it.</span>
        )}
      </div>
    </div>
  );
}
