import { currency, type CurrencyCode, type RepaymentFrequency } from "./model";

/**
 * Customer-facing SMS wording, kept in one place.
 *
 * Arkesel bills per segment of 160 GSM-7 characters, so every message here is written to land
 * inside one segment for realistic inputs. A long customer name can still push a message over;
 * that costs a second segment rather than failing, which is why nothing is truncated.
 *
 * Plain ASCII only: a single non-GSM character (a curly apostrophe, an en dash, ₵) silently
 * switches the whole message to UCS-2 and cuts the segment to 70 characters, roughly doubling
 * the cost. GHS is spelled out for the same reason.
 */

// Shown to customers as the sender of record. The Arkesel sender id is separate server
// configuration; this is the name inside the message body.
export const COMPANY_NAME = "Yorkay78";

/** GSM-7 segment size. A message longer than this is billed as two. */
export const SMS_SEGMENT = 160;

const FREQUENCY_WORD: Record<RepaymentFrequency, string> = {
  daily: "daily",
  weekly: "weekly",
  biweekly: "fortnightly",
  monthly: "monthly",
};

/** First name only: it keeps the message short and reads less like a form letter. */
function firstName(fullName: string) {
  return fullName.trim().split(/\s+/)[0] ?? fullName.trim();
}

/** Money without the currency symbol, so the message stays in the 160-character GSM alphabet. */
function plainAmount(value: number, code: CurrencyCode) {
  return `${code} ${currency(value, code).replace(/[^\d.,]/g, "")}`;
}

export function customerRegisteredMessage(name: string) {
  return `Hello ${firstName(name)}, you are now registered with ${COMPANY_NAME}. We will contact you about your loan application. Do not share your details with anyone.`;
}

export function loanDisbursedMessage(options: {
  name: string;
  reference: string;
  amount: number;
  currencyCode: CurrencyCode;
  instalment: number;
  periodCount: number;
  frequency: RepaymentFrequency;
}) {
  const amount = plainAmount(options.amount, options.currencyCode);
  const each = plainAmount(options.instalment, options.currencyCode);
  return (
    `Hello ${firstName(options.name)}, your ${COMPANY_NAME} loan ${options.reference} of ${amount} has been disbursed. ` +
    `Repay ${each} ${FREQUENCY_WORD[options.frequency]} for ${String(options.periodCount)} payments. Thank you.`
  );
}

/** How many segments a message will be billed as. */
export function segmentsFor(message: string) {
  return Math.max(1, Math.ceil(message.length / SMS_SEGMENT));
}
