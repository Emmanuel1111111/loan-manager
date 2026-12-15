// Arkesel SMS (https://sms.arkesel.com), written against their documented v2 REST endpoint.
//
// Not using the `arkesel` or `arkesel-js` npm packages: both were last published in April 2022,
// take ~30 downloads a month, and wrap the older v1 API. A single typed fetch against the
// documented endpoint is less code than the wrapper, and it lets us set our own timeout and
// keep the provider's response body out of the log.

const ENDPOINT = "https://sms.arkesel.com/api/v2/sms/send";
const REQUEST_TIMEOUT_MS = 10_000;

export interface SmsResult {
  delivered: boolean;
  /** Empty when delivered; otherwise something the operator can act on. */
  message: string;
  /** Arkesel's message id, when it gave one. */
  reference?: string;
}

export function isArkeselConfigured() {
  return Boolean(process.env["ARKESEL_API_KEY"]?.trim() && senderId());
}

function senderId() {
  // Arkesel sender IDs are at most 11 characters and must be registered with them.
  return process.env["ARKESEL_SENDER_ID"]?.trim().slice(0, 11) ?? "";
}

/**
 * Normalise a Ghanaian number to the international form Arkesel expects (233XXXXXXXXX).
 *
 * Accepts the forms staff actually type: 024 123 4567, +233241234567, 233241234567. Returns
 * null when it cannot be read as a valid number, so a bad number is reported rather than
 * silently sent nowhere.
 */
export function normalisePhone(raw: string): string | null {
  const digits = raw.replace(/[^\d+]/g, "");
  const bare = digits.startsWith("+") ? digits.slice(1) : digits;

  // 0XXXXXXXXX (10 digits, local)
  if (/^0\d{9}$/.test(bare)) return `233${bare.slice(1)}`;
  // 233XXXXXXXXX (12 digits, international)
  if (/^233\d{9}$/.test(bare)) return bare;
  // XXXXXXXXX (9 digits, no trunk prefix)
  if (/^\d{9}$/.test(bare)) return `233${bare}`;
  // Any other country code: accept 10-15 digits and pass it through.
  if (/^\d{10,15}$/.test(bare)) return bare;
  return null;
}

interface ArkeselResponse {
  status?: unknown;
  message?: unknown;
  data?: unknown;
}

/**
 * The body is whatever the provider sent, so it is narrowed rather than asserted. Every field
 * stays `unknown` and is checked at the point of use; only being an object is required here.
 */
function isArkeselResponse(value: unknown): value is ArkeselResponse {
  return typeof value === "object" && value !== null;
}

/**
 * Send one SMS. Never throws for a delivery failure — the caller has usually already committed
 * the change the message is about, and a provider outage must not look like that change failed.
 */
export async function sendSms(phone: string, message: string): Promise<SmsResult> {
  const apiKey = process.env["ARKESEL_API_KEY"]?.trim();
  const sender = senderId();
  if (!apiKey || !sender)
    return {
      delivered: false,
      message: "SMS is not configured. Set ARKESEL_API_KEY and ARKESEL_SENDER_ID on the server.",
    };

  const recipient = normalisePhone(phone);
  if (!recipient) return { delivered: false, message: `"${phone}" is not a valid phone number.` };

  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ sender, message, recipients: [recipient] }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      redirect: "error",
    });

    if (!response.ok)
      return {
        delivered: false,
        message: `The SMS provider rejected the message (HTTP ${String(response.status)}).`,
      };

    // Arkesel answers 200 with {"status":"success"|"error", ...}; an error status still arrives
    // as 200, so the body has to be read rather than trusting the HTTP code.
    const payload: unknown = await response.json();
    if (!isArkeselResponse(payload))
      return {
        delivered: false,
        message: "The SMS provider returned a response that could not be read.",
      };
    if (payload.status !== "success")
      return {
        delivered: false,
        message:
          typeof payload.message === "string" && payload.message
            ? `The SMS provider rejected the message: ${payload.message}`
            : "The SMS provider rejected the message.",
      };

    const reference = messageId(payload.data);
    return { delivered: true, message: "", ...(reference ? { reference } : {}) };
  } catch (reason) {
    const detail =
      reason instanceof Error && reason.name === "TimeoutError"
        ? "the provider did not respond in time"
        : reason instanceof Error
          ? reason.message
          : "the provider could not be reached";
    return { delivered: false, message: `The message was not sent: ${detail}.` };
  }
}

/** Arkesel returns an array of per-recipient results; pull the first message id if present. */
function messageId(data: unknown): string | undefined {
  if (!Array.isArray(data)) return undefined;
  const first: unknown = data[0];
  if (typeof first !== "object" || first === null) return undefined;
  const id = (first as { id?: unknown }).id;
  return typeof id === "string" ? id : undefined;
}
