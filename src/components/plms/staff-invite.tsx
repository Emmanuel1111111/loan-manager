import { useEffect, useRef, useState, type FormEvent } from "react";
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

/** The site a link points at, or null when it is not a URL at all. */
export function linkOrigin(link: string): string | null {
  try {
    return new URL(link).origin;
  } catch {
    return null;
  }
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

/**
 * Copy the link, with a fallback that works where the async clipboard API does not.
 *
 * navigator.clipboard is undefined outside a secure context, so over plain HTTP the modern call
 * is simply missing and the write silently does nothing — leaving whatever was in the clipboard
 * before, which is how a stale value gets pasted instead of the link. Selecting the field and
 * using the old execCommand path still works there.
 *
 * Returns whether the link actually reached the clipboard, so the button can say so honestly
 * rather than claiming success it cannot verify.
 */
async function copyToClipboard(link: string, field: HTMLTextAreaElement | null) {
  if (navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Invitation link copied.");
      return true;
    } catch {
      // Permission denied or a non-secure context; fall through to the selection path.
    }
  }

  if (field) {
    field.focus();
    field.setSelectionRange(0, field.value.length);
    try {
      if (document.execCommand("copy")) {
        toast.success("Invitation link copied.");
        return true;
      }
    } catch {
      // Nothing left to try.
    }
  }

  toast.error("Could not copy. The link is selected — press Ctrl+C or Cmd+C to copy it.");
  return false;
}

/**
 * The invitation link, for an administrator to pass on themselves.
 *
 * This is the whole credential: whoever opens it sets that account's password. It is single-use
 * and expires, but it still belongs in a direct message rather than a group chat.
 */
export function InvitationLink({ link, onDismiss }: { link: string; onDismiss: () => void }) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState<boolean | null>(null);

  // This panel sits above the staff table, so a link generated from a row further down appeared
  // off-screen: nothing seemed to happen, and the administrator pasted whatever was already in
  // their clipboard. Bring it into view and select it, so Cmd+C works immediately even if the
  // copy button cannot reach the clipboard API.
  useEffect(() => {
    const element = field.current;
    if (!element) return;
    setCopied(null);
    element.scrollIntoView({ block: "center" });
    element.focus();
    element.select();
  }, [link]);

  return (
    <div className="mt-4 rounded-md border border-emerald-500/40 bg-emerald-500/10 p-3">
      <p className="text-xs font-medium">Invitation link — send this to the staff member</p>
      {/* Only the hash of a token is stored, so an earlier link can never be shown again. Each
          new one therefore replaces the last, and an administrator who clicks twice has already
          invalidated whatever they shared first. */}
      <p className="mt-1 text-xs text-muted-foreground">
        Copy it now. Generating another link for this person replaces this one, and no link can be
        shown twice.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {/* A textarea, not an input: the link is ~120 characters and a single-line field shows
            only a fragment of it, so selecting by hand picked up part of the URL or missed it
            entirely. This wraps the whole thing and selects all of it on focus. */}
        <textarea
          ref={field}
          readOnly
          rows={3}
          value={link}
          aria-label="Invitation link"
          onFocus={(event) => {
            event.target.select();
          }}
          className="min-w-0 flex-1 resize-none break-all rounded-md border bg-background px-3 py-2 font-mono text-xs"
        />
        <Button
          type="button"
          size="sm"
          onClick={() => {
            void copyToClipboard(link, field.current).then(setCopied);
          }}
        >
          {copied === true ? "Copied" : "Copy"}
        </Button>
        <Button type="button" size="sm" variant="outline" asChild>
          {/* Opening it is the quickest way to confirm the link is whole and reaches the right
              site; the token is single-use, so this is only safe to click for a test you intend
              to complete. */}
          <a href={link} target="_blank" rel="noreferrer">
            Open
          </a>
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onDismiss}>
          Done
        </Button>
      </div>
      {copied === false && (
        <p role="alert" className="mt-2 text-xs font-medium text-destructive">
          Nothing was copied — your browser blocked it. The link above is already selected: press
          Ctrl+C, or Cmd+C on a Mac.
        </p>
      )}
      {copied === true && (
        <p className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
          Copied. Paste it somewhere and check it starts with {linkOrigin(link) ?? "your site"}.
        </p>
      )}
      <p className="mt-2 text-xs text-muted-foreground">
        Anyone holding this link can set the account password, so send it directly to the staff
        member and not to a group. It can be used once and expires in 7 days. A whole link is{" "}
        {link.length} characters
        {linkOrigin(link) ? ` and starts with ${linkOrigin(link) ?? ""}` : ""} — if what you pasted
        is shorter than that, the copy did not take.
      </p>
      {!isLocalLink(link) && link.startsWith("http://") && (
        <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
          This link is http, not https. Browsers disable copy-to-clipboard outside a secure context,
          and staff will see a warning on the password page. Set the Settings website URL to the
          https address.
        </p>
      )}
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
