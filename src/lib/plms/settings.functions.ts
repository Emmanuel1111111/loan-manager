import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { database, recordActivity, requireUser } from "./database.server";
import {
  APPROVAL_ROLES,
  CURRENCY_CODES,
  INTEREST_METHODS,
  RELEASE_ROLES,
  REPAYMENT_FREQUENCIES,
  type EditableWorkspaceSettings,
} from "./model";
import { isArkeselConfigured } from "./arkesel.server";
import { readWorkspaceSettings } from "./settings.server";

// Unions come from model.ts so every validator agrees. The hand-written copy here previously
// omitted "daily", so saving daily repayment settings failed with "Invalid workspace settings."
// even though the database and the loan handlers both accepted it.
const settingsInput = z
  .object({
    appBaseUrl: z.string().trim().min(1, "Enter the staff website URL."),
    currencyCode: z.enum(CURRENCY_CODES),
    interestMethod: z.enum(INTEREST_METHODS),
    repaymentFrequency: z.enum(REPAYMENT_FREQUENCIES),
    minTermMonths: z.number().int().min(1).max(120),
    maxTermMonths: z.number().int().min(1).max(120),
    approvalRole: z.enum(APPROVAL_ROLES),
    releaseRole: z.enum(RELEASE_ROLES),
    smsEnabled: z.boolean(),
    smsWebhookUrl: z.string().trim().max(2048).default(""),
    smsSenderName: z.string().trim().max(32),
  })
  .refine(
    (value) => value.minTermMonths <= value.maxTermMonths,
    "The shortest loan term cannot be longer than the longest.",
  );

function validateSettings(data: unknown): EditableWorkspaceSettings {
  const parsed = settingsInput.parse(data);

  let appBaseUrl: URL;
  try {
    appBaseUrl = new URL(parsed.appBaseUrl);
  } catch {
    throw new Error("Enter a valid website URL for staff invitations.");
  }
  if (
    !["http:", "https:"].includes(appBaseUrl.protocol) ||
    appBaseUrl.username ||
    appBaseUrl.password ||
    appBaseUrl.search ||
    appBaseUrl.hash
  )
    throw new Error("Staff website URL must be a valid HTTP or HTTPS base URL.");

  // The provider endpoint and sender id are server configuration (ARKESEL_*), not editable
  // settings, so enabling SMS only needs the toggle; the handler checks the server is ready.

  return {
    appBaseUrl: appBaseUrl.origin,
    currencyCode: parsed.currencyCode,
    interestMethod: parsed.interestMethod,
    repaymentFrequency: parsed.repaymentFrequency,
    minTermMonths: parsed.minTermMonths,
    maxTermMonths: parsed.maxTermMonths,
    approvalRole: parsed.approvalRole,
    releaseRole: parsed.releaseRole,
    smsEnabled: parsed.smsEnabled,
    smsWebhookUrl: parsed.smsWebhookUrl,
    smsSenderName: parsed.smsSenderName,
  };
}

export const getWorkspaceSettingsFn = createServerFn({ method: "GET" }).handler(async () => {
  const user = await requireUser();
  const settings = await readWorkspaceSettings();
  if (user.role === "admin") return settings;
  return {
    ...settings,
    emailConfigured: false,
    smsEnabled: false,
    smsWebhookUrl: "",
    smsSenderName: "",
    smsApiKeyConfigured: false,
  };
});

export const saveWorkspaceSettingsFn = createServerFn({ method: "POST" })
  .validator(validateSettings)
  .handler(async ({ data }) => {
    const user = await requireUser(["admin"]);
    if (data.smsEnabled && !isArkeselConfigured())
      throw new Error(
        "Set ARKESEL_API_KEY and ARKESEL_SENDER_ID on the server before switching SMS on.",
      );

    const sql = database();
    await sql.begin(async (transaction) => {
      const updated = await transaction`
        update plms.workspace_settings
        set app_base_url=${data.appBaseUrl},
            currency_code=${data.currencyCode},
            interest_method=${data.interestMethod},
            repayment_frequency=${data.repaymentFrequency},
            min_term_months=${data.minTermMonths},
            max_term_months=${data.maxTermMonths},
            approval_role=${data.approvalRole},
            release_role=${data.releaseRole},
            sms_enabled=${data.smsEnabled},
            sms_webhook_url=${data.smsWebhookUrl},
            sms_sender_name=${data.smsSenderName},
            updated_at=now()
        where singleton=true
        returning singleton
      `;
      if (updated.length !== 1) throw new Error("Workspace settings are missing.");
      await recordActivity(transaction, user.id, "settings.update", "workspace", user.id);
    });

    return readWorkspaceSettings();
  });
