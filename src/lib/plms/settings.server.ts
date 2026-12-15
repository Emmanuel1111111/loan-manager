import { database } from "./database.server";
import { isArkeselConfigured } from "./arkesel.server";
import { isResendConfigured } from "./email.server";
import {
  type ApprovalRole,
  type CurrencyCode,
  type InterestMethod,
  type RepaymentFrequency,
  type ReleaseRole,
  type WorkspaceSettings,
} from "./model";

interface SettingsRow {
  app_base_url: string;
  currency_code: CurrencyCode;
  interest_method: InterestMethod;
  repayment_frequency: RepaymentFrequency;
  min_term_months: number;
  max_term_months: number;
  approval_role: ApprovalRole;
  release_role: ReleaseRole;
  sms_enabled: boolean | null;
  sms_webhook_url: string | null;
  sms_sender_name: string | null;
}

export async function readWorkspaceSettings(): Promise<WorkspaceSettings> {
  const sql = database();
  const rows = await sql<SettingsRow[]>`
    select app_base_url, currency_code, interest_method, repayment_frequency, min_term_months,
           max_term_months, approval_role, release_role, sms_enabled,
           sms_webhook_url, sms_sender_name
    from plms.workspace_settings
    where singleton = true
  `;
  const row = rows[0];
  if (!row) throw new Error("Workspace settings are missing.");
  return {
    appBaseUrl: row.app_base_url,
    currencyCode: row.currency_code,
    interestMethod: row.interest_method,
    repaymentFrequency: row.repayment_frequency,
    minTermMonths: row.min_term_months,
    maxTermMonths: row.max_term_months,
    approvalRole: row.approval_role,
    releaseRole: row.release_role,
    smsEnabled: row.sms_enabled ?? process.env["SMS_ENABLED"] === "true",
    smsWebhookUrl: row.sms_webhook_url ?? process.env["SMS_WEBHOOK_URL"] ?? "",
    smsSenderName: row.sms_sender_name ?? process.env["SMS_SENDER_NAME"] ?? "",
    smsApiKeyConfigured: isArkeselConfigured(),
    emailConfigured: isResendConfigured(),
  };
}
