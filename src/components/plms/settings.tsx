import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { usePlms } from "@/lib/plms/store";
import {
  roleNames,
  type ApprovalRole,
  type CurrencyCode,
  type EditableWorkspaceSettings,
  type InterestMethod,
  type RepaymentFrequency,
  type ReleaseRole,
} from "@/lib/plms/model";
import { PageHeading } from "./shell";

function isCurrencyCode(value: string): value is CurrencyCode {
  return value === "GHS" || value === "USD" || value === "GBP";
}

function isInterestMethod(value: string): value is InterestMethod {
  return value === "flat" || value === "reducing_balance";
}

function isRepaymentFrequency(value: string): value is RepaymentFrequency {
  return value === "monthly" || value === "biweekly" || value === "weekly";
}

function isApprovalRole(value: string): value is ApprovalRole {
  return value === "loan_manager" || value === "management";
}

function isReleaseRole(value: string): value is ReleaseRole {
  return value === "accounts_officer" || value === "management";
}

export function Settings() {
  const store = usePlms();
  const isAdmin = store.role === "admin";
  const [values, setValues] = useState<EditableWorkspaceSettings>(store.settings);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setValues(store.settings);
  }, [store.settings]);

  function set<K extends keyof EditableWorkspaceSettings>(
    key: K,
    value: EditableWorkspaceSettings[K],
  ) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await store.updateSettings(values);
      toast.success("Workspace settings saved");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save workspace settings.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeading
        title="Settings"
        description="Your lending workspace, configured for your business."
      />
      <form className="max-w-3xl space-y-8" onSubmit={submit}>
        <fieldset
          disabled={!isAdmin || busy || store.loading || !!store.error}
          className="space-y-8"
        >
          <section className="space-y-5">
            <div className="border-b border-border pb-4">
              <h2 className="text-sm font-semibold">Loan configuration</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                These defaults apply to new loan applications. Existing loans keep their saved
                terms.
              </p>
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <label className="field">
                Currency
                <select
                  value={values.currencyCode}
                  onChange={(event) => {
                    if (isCurrencyCode(event.target.value)) set("currencyCode", event.target.value);
                  }}
                >
                  <option value="GHS">Ghanaian cedi (GHS)</option>
                  <option value="USD">US dollar (USD)</option>
                  <option value="GBP">British pound (GBP)</option>
                </select>
              </label>
              <label className="field">
                Interest calculation
                <select
                  value={values.interestMethod}
                  onChange={(event) => {
                    if (isInterestMethod(event.target.value))
                      set("interestMethod", event.target.value);
                  }}
                >
                  <option value="flat">Flat rate · full loan term</option>
                  <option value="reducing_balance">Reducing balance · annual rate</option>
                </select>
              </label>
              <label className="field">
                Repayment frequency
                <select
                  value={values.repaymentFrequency}
                  onChange={(event) => {
                    if (isRepaymentFrequency(event.target.value))
                      set("repaymentFrequency", event.target.value);
                  }}
                >
                  <option value="monthly">Monthly</option>
                  <option value="biweekly">Biweekly</option>
                  <option value="weekly">Weekly</option>
                </select>
              </label>
              <div className="form-grid">
                <label className="field">
                  Minimum term (months)
                  <input
                    type="number"
                    min="1"
                    max={values.maxTermMonths}
                    value={values.minTermMonths}
                    onChange={(event) => set("minTermMonths", Number(event.target.value))}
                    required
                  />
                </label>
                <label className="field">
                  Maximum term (months)
                  <input
                    type="number"
                    min={values.minTermMonths}
                    max="120"
                    value={values.maxTermMonths}
                    onChange={(event) => set("maxTermMonths", Number(event.target.value))}
                    required
                  />
                </label>
              </div>
              <label className="field">
                Loan approval role
                <select
                  value={values.approvalRole}
                  onChange={(event) => {
                    if (isApprovalRole(event.target.value)) set("approvalRole", event.target.value);
                  }}
                >
                  <option value="loan_manager">{roleNames.loan_manager}</option>
                  <option value="management">{roleNames.management}</option>
                </select>
              </label>
              <label className="field">
                Loan release role
                <select
                  value={values.releaseRole}
                  onChange={(event) => {
                    if (isReleaseRole(event.target.value)) set("releaseRole", event.target.value);
                  }}
                >
                  <option value="accounts_officer">{roleNames.accounts_officer}</option>
                  <option value="management">{roleNames.management}</option>
                </select>
              </label>
              <label className="field sm:col-span-2">
                Staff invitation website URL
                <input
                  type="url"
                  value={values.appBaseUrl}
                  onChange={(event) => set("appBaseUrl", event.target.value)}
                  required
                />
                <span className="text-xs text-muted-foreground">
                  Invitation emails link to this site’s sign-in page. Use your public URL for
                  off-device staff.
                </span>
              </label>
            </div>
            <p className="text-xs text-muted-foreground">
              Workflow: Loan officer → {roleNames[values.approvalRole]} →{" "}
              {roleNames[values.releaseRole]}
            </p>
          </section>

          {isAdmin && (
            <section className="space-y-5">
              <div className="border-b border-border pb-4">
                <h2 className="text-sm font-semibold">Staff email invitations</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Resend credentials are kept in the server environment and are never shown here.
                </p>
              </div>
              <p className="text-sm">
                Resend status:{" "}
                <span className="font-medium">
                  {store.settings.emailConfigured ? "Configured" : "Not configured"}
                </span>
              </p>
              {!store.settings.emailConfigured && (
                <p className="text-xs text-muted-foreground">
                  Set RESEND_API_KEY on the server before onboarding staff. RESEND_FROM_EMAIL
                  must be a sender address on a domain you have verified with Resend, optionally
                  with a display name in front of it. A name on its own is rejected at send time.
                </p>
              )}
            </section>
          )}

          {isAdmin && (
            <section className="space-y-5">
              <div className="border-b border-border pb-4">
                <h2 className="text-sm font-semibold">SMS notifications</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Configure the webhook and sender. The API key remains on the server and is never
                  shown here.
                </p>
              </div>
              <label className="flex items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  checked={values.smsEnabled}
                  onChange={(event) => set("smsEnabled", event.target.checked)}
                />
                Enable SMS notifications
              </label>
              {/* The provider endpoint and sender id are server configuration, not editable
                  settings. The webhook URL field that used to sit here let an administrator
                  point the server at any address it would then send the API key to. */}
              <p className="text-xs text-muted-foreground">
                Provider: Arkesel —{" "}
                {store.settings.smsApiKeyConfigured
                  ? "configured on the server"
                  : "not configured. Set ARKESEL_API_KEY and ARKESEL_SENDER_ID on the server."}
              </p>
            </section>
          )}
        </fieldset>

        <section className="space-y-3">
          <h2 className="border-b border-border pb-4 text-sm font-semibold">Access and records</h2>
          <p className="flex justify-between gap-4 border-b border-border py-3 text-sm">
            <span className="text-muted-foreground">Staff accounts</span>
            <span>Sign-in details only</span>
          </p>
          <p className="flex justify-between gap-4 py-3 text-sm">
            <span className="text-muted-foreground">Data protection</span>
            <span>Role-restricted access and transaction audit trail</span>
          </p>
        </section>

        {(error || store.error) && (
          <p role="alert" className="text-sm text-destructive">
            {error || store.error}
          </p>
        )}
        {isAdmin ? (
          <Button type="submit" disabled={busy || store.loading || !!store.error}>
            {busy ? "Saving…" : "Save settings"}
          </Button>
        ) : (
          <p className="text-xs text-muted-foreground">
            Only an administrator can change workspace settings.
          </p>
        )}
      </form>
    </>
  );
}
