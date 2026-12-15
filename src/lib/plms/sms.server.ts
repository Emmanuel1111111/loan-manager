import { database } from "./database.server";
import { isArkeselConfigured, sendSms } from "./arkesel.server";
import { readWorkspaceSettings } from "./settings.server";

// Customer notifications go through Arkesel, the same provider as staff invitations.
//
// This replaced an operator-configurable webhook URL: because the destination came from the
// settings table and the request carried the API key as a bearer token, an admin session could
// point it at an internal address and read the reply back out of plms.sms_log. That required an
// allowlist to contain; with a fixed provider endpoint the problem does not exist. The
// provider's response body is still never logged — only a status.

const MAX_DETAIL_LENGTH = 500;

export interface DeliveryResult {
  delivered: boolean;
  message: string;
}

async function logDelivery(options: {
  phone: string;
  message: string;
  status: string;
  detail: string;
  customerId?: string;
}) {
  const sql = database();
  await sql`
    insert into plms.sms_log (customer_id, phone, message, status, detail)
    values (
      ${options.customerId ?? null}::uuid,
      ${options.phone},
      ${options.message},
      ${options.status},
      ${options.detail.slice(0, MAX_DETAIL_LENGTH)}
    )
  `;
}

/**
 * Send a customer notification and report what happened. This never throws for a delivery
 * failure: the database change the message is about has already committed, and a provider
 * outage must not surface as a failed request — that made a recorded payment look unsaved and
 * invited a duplicate entry.
 */
export async function sendText(
  phone: string,
  message: string,
  customerId?: string,
): Promise<DeliveryResult> {
  try {
    const settings = await readWorkspaceSettings();
    if (!settings.smsEnabled || !phone) return { delivered: false, message: "" };

    if (!isArkeselConfigured()) {
      const reason =
        "SMS is switched on but not configured. Set ARKESEL_API_KEY and ARKESEL_SENDER_ID on the server.";
      await logDelivery({ phone, message, status: "Failed", detail: reason, ...(customerId ? { customerId } : {}) });
      return { delivered: false, message: reason };
    }

    const result = await sendSms(phone, message);
    await logDelivery({
      phone,
      message,
      status: result.delivered ? "Sent" : "Failed",
      detail: result.delivered ? (result.reference ?? "") : result.message,
      ...(customerId ? { customerId } : {}),
    });
    return { delivered: result.delivered, message: result.message };
  } catch (reason) {
    const detail =
      reason instanceof Error ? reason.message : "The notification could not be sent.";
    try {
      await logDelivery({ phone, message, status: "Failed", detail, ...(customerId ? { customerId } : {}) });
    } catch {
      // The notification log is best-effort; never mask the original operation.
    }
    return { delivered: false, message: `The notification was not sent: ${detail}` };
  }
}
