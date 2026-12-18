import { createFileRoute } from "@tanstack/react-router";
import { RotateCcw } from "lucide-react";
import { requireAdmin } from "@/lib/plms/route-guards";
import { PageHeading, Shell } from "@/components/plms/shell";
import { roleNames, isRoleValue, ROLES, type Role } from "@/lib/plms/model";
import { usePlms } from "@/lib/plms/store";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  listStaffFn,
  createStaffFn,
  resendStaffInviteFn,
  updateStaffFn,
  removeStaffFn,
  reactivateStaffFn,
  getDeliveryChannelsFn,
} from "@/lib/plms/staff.functions";
import {
  InvitationLink,
  StaffInviteForm,
  type DeliveryChoice,
  type InviteValues,
} from "@/components/plms/staff-invite";

export const Route = createFileRoute("/staff")({
  beforeLoad: async () => {
    await requireAdmin();
  },
  head: () => ({
    meta: [
      { title: "Staff & access — Loan Manager" },
      { name: "description", content: "Staff roles and permissions in Loan Manager." },
      { property: "og:title", content: "Staff & access — Loan Manager" },
      { property: "og:description", content: "Staff roles and permissions in Loan Manager." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

const duties: Record<Role, string> = {
  admin: "Full access, including staff accounts.",
  loan_officer: "Registers customers and submits loan applications.",
  loan_manager: "Reviews loan applications; approval and release roles are configurable.",
  accounts_officer: "Records repayments and may release approved loans.",
  management: "Views dashboards and reports; may be assigned approval or release access.",
};

interface StaffRow {
  id: string;
  email: string;
  phone: string | null;
  role: Role;
  created_at: string;
  onboarding_email_sent_at: string | null;
  must_change_password: boolean;
  invitation_accepted_at: string | null;
  invitation_expires_at: string | null;
  deactivated_at: string | null;
  isSelf: boolean;
}

function invitationState(row: StaffRow) {
  if (row.deactivated_at) return `Deactivated ${row.deactivated_at.slice(0, 10)}`;
  if (row.invitation_accepted_at) return "Password set";
  if (row.invitation_expires_at)
    return `Invited, expires ${row.invitation_expires_at.slice(0, 10)}`;
  if (row.onboarding_email_sent_at) return "Invitation expired";
  return "Not invited";
}

function Page() {
  const { email, role } = usePlms();
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [channels, setChannels] = useState({ email: false, sms: false });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Which row is busy AND what it is doing. A single id made every action on that row claim to
  // be the one running, so clicking "Copy link" made "Resend invitation" say "Sending…".
  const [running, setRunning] = useState<{ id: string; kind: "send" | "link" | "revive" } | null>(
    null,
  );
  const [link, setLink] = useState("");
  const [choice, setChoice] = useState<DeliveryChoice>({
    viaEmail: false,
    viaSms: false,
    viaLink: true,
  });

  const refresh = useCallback(async () => {
    if (role !== "admin") return;
    try {
      const [rows, available] = await Promise.all([listStaffFn(), getDeliveryChannelsFn()]);
      setStaff(rows);
      setChannels(available);
      // Default to whatever the server can actually send on, and fall back to handing the link
      // over by hand when it can send on nothing.
      setChoice({
        viaEmail: available.email,
        viaSms: !available.email && available.sms,
        viaLink: !available.email && !available.sms,
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load staff");
    }
  }, [role]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const canSend = (choice.viaEmail && channels.email) || (choice.viaSms && channels.sms);

  async function addStaff(values: InviteValues) {
    setBusy(true);
    setError("");
    setLink("");
    try {
      const result = await createStaffFn({ data: { ...values, ...choice } });
      await refresh();
      if (result.link) setLink(result.link);
      if (result.sent) toast.success(result.message);
      else toast.warning(result.message);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Could not create staff";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  /** `byLink` asks for a fresh link to hand over instead of sending it anywhere. */
  async function resendInvite(row: StaffRow, byLink: boolean) {
    setError("");
    setLink("");
    setRunning({ id: row.id, kind: byLink ? "link" : "send" });
    try {
      const result = await resendStaffInviteFn({
        data: {
          id: row.id,
          viaEmail: !byLink && channels.email,
          viaSms: !byLink && channels.sms && Boolean(row.phone),
          viaLink: byLink,
        },
      });
      await refresh();
      if (result.link) setLink(result.link);
      toast.success(result.message);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Could not send the invitation.";
      setError(message);
      toast.error(message);
    } finally {
      setRunning(null);
    }
  }

  async function reactivate(row: StaffRow) {
    setError("");
    setLink("");
    setRunning({ id: row.id, kind: "revive" });
    try {
      const result = await reactivateStaffFn({
        data: {
          id: row.id,
          viaEmail: channels.email,
          viaSms: channels.sms && Boolean(row.phone),
          viaLink: true,
        },
      });
      await refresh();
      if (result.link) setLink(result.link);
      toast.success(result.message);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Could not reactivate.";
      setError(message);
      toast.error(message);
    } finally {
      setRunning(null);
    }
  }

  async function changeRole(id: string, nextRole: Role) {
    setError("");
    try {
      await updateStaffFn({ data: { id, role: nextRole } });
      await refresh();
      toast.success("Role updated.");
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Could not change role";
      setError(message);
      toast.error(message);
      await refresh();
    }
  }

  async function remove(row: StaffRow) {
    setError("");
    try {
      const result = await removeStaffFn({ data: { id: row.id } });
      await refresh();
      if (result.deactivated) toast.warning(result.message);
      else toast.success(result.message);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Could not remove staff";
      setError(message);
      toast.error(message);
    }
  }

  return (
    <Shell section="Staff & access">
      <PageHeading
        title="Staff & access"
        description={
          email
            ? `Signed in as ${email} — ${role ? roleNames[role] : "no role assigned"}`
            : "Staff access and permissions"
        }
      />
      <ul className="grid gap-3 sm:grid-cols-2">
        {ROLES.map((item) => (
          <li key={item} className="rounded-lg border bg-card p-4">
            <p className="font-medium">{roleNames[item]}</p>
            <p className="text-sm text-muted-foreground">{duties[item]}</p>
          </li>
        ))}
      </ul>
      {role === "admin" && (
        <section className="mt-8 space-y-5">
          <StaffInviteForm
            channels={channels}
            choice={choice}
            onChoiceChange={setChoice}
            busy={busy}
            onSubmit={(values) => {
              void addStaff(values);
            }}
          />

          {link && (
            <InvitationLink
              link={link}
              onDismiss={() => {
                setLink("");
              }}
            />
          )}

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="p-3">Email</th>
                  <th className="p-3">Phone</th>
                  <th className="p-3">Role</th>
                  <th className="p-3">Invitation</th>
                  <th className="p-3">Action</th>
                </tr>
              </thead>
              <tbody>
                {staff.map((item) => (
                  <tr key={item.id} className="border-b last:border-0">
                    <td className={`p-3 ${item.deactivated_at ? "text-muted-foreground" : ""}`}>
                      {item.email}
                      {item.deactivated_at && (
                        <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                          no access
                        </span>
                      )}
                      {item.isSelf && (
                        <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                          you
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-muted-foreground">{item.phone ?? "—"}</td>
                    <td className="p-3">
                      {item.isSelf || item.deactivated_at ? (
                        // Your own role is read-only here. One click on this dropdown used to
                        // remove your own access, and the Settings and Staff pages with it.
                        <span title="Ask another administrator to change your role.">
                          {roleNames[item.role]}
                        </span>
                      ) : (
                        <select
                          aria-label={`Role for ${item.email}`}
                          value={item.role}
                          onChange={(event) => {
                            const nextRole = event.target.value;
                            if (isRoleValue(nextRole)) void changeRole(item.id, nextRole);
                          }}
                          className="rounded-md border bg-background px-2 py-1"
                        >
                          {ROLES.map((itemRole) => (
                            <option key={itemRole} value={itemRole}>
                              {roleNames[itemRole]}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td className="p-3 text-muted-foreground">{invitationState(item)}</td>
                    <td className="p-3">
                      {!item.isSelf && item.deactivated_at && (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={running?.id === item.id}
                          onClick={() => {
                            void reactivate(item);
                          }}
                        >
                          <RotateCcw />
                          {running?.id === item.id && running.kind === "revive"
                            ? "Working…"
                            : "Reactivate"}
                        </Button>
                      )}
                      {!item.isSelf && !item.deactivated_at && (
                        <>
                          {canSend && (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={running?.id === item.id}
                              onClick={() => {
                                void resendInvite(item, false);
                              }}
                            >
                              {running?.id === item.id && running.kind === "send"
                                ? "Sending…"
                                : "Resend invitation"}
                            </Button>
                          )}
                          <Button
                            variant="outline"
                            size="sm"
                            className={canSend ? "ml-2" : ""}
                            disabled={running?.id === item.id}
                            onClick={() => {
                              void resendInvite(item, true);
                            }}
                          >
                            {running?.id === item.id && running.kind === "link"
                              ? "Making link…"
                              : "New link"}
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="ml-2"
                            onClick={() => {
                              void remove(item);
                            }}
                          >
                            Remove
                          </Button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </Shell>
  );
}
