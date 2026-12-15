import { Resend } from "resend";
import { roleNames, type Role } from "./model";

const DEFAULT_FROM_EMAIL = "onboarding@resend.dev";
const ADDRESS = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const ANGLE_ADDR = /^[^<>]*<([^<>\s]+)>$/;

/**
 * The configured sender, or null when it cannot be used.
 *
 * Resend accepts `email@example.com` or `Name <email@example.com>` and rejects anything else at
 * send time. Validating it here means a bad value is caught before a staff account is created
 * rather than after, when the only remedy left was "Resend invitation".
 */
export function resendFromAddress(): string | null {
  const configured = process.env["RESEND_FROM_EMAIL"]?.trim();
  if (!configured) return DEFAULT_FROM_EMAIL;
  const address = ANGLE_ADDR.exec(configured)?.[1] ?? configured;
  return ADDRESS.test(address) ? configured : null;
}

export function isResendConfigured() {
  return Boolean(process.env["RESEND_API_KEY"]?.trim()) && resendFromAddress() !== null;
}

/** Why email cannot be sent, phrased for an administrator. Empty when it can. */
export function resendConfigurationProblem() {
  if (!process.env["RESEND_API_KEY"]?.trim())
    return "Email is not configured. Set RESEND_API_KEY on the server.";
  if (resendFromAddress() === null)
    return 'RESEND_FROM_EMAIL is not a sender address. Use notifications@yourdomain.com, or "Loan Manager <notifications@yourdomain.com>".';
  return "";
}

function createResendClient() {
  const apiKey = process.env["RESEND_API_KEY"]?.trim();
  const from = resendFromAddress();
  if (!apiKey || !from) throw new Error(resendConfigurationProblem());
  return { client: new Resend(apiKey), from };
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character] ?? character;
  });
}

/**
 * The staff invitation: a single-use link to choose their own password.
 *
 * No password is included, because none exists — the account has no usable password hash until
 * the link is used. That removes the previous flow's weak point, where an administrator typed a
 * temporary password and had to pass it along by some other means.
 */
export async function sendStaffInvitationEmail(options: {
  email: string;
  role: Role;
  link: string;
  expiresInDays: number;
}) {
  const displayRole = roleNames[options.role];
  const expiry = `This link can be used once and expires in ${String(options.expiresInDays)} days.`;
  const { client, from } = createResendClient();

  const { error } = await client.emails.send({
    from,
    to: options.email,
    subject: "Set up your Loan Manager account",
    text: [
      "Your Loan Manager staff account is ready.",
      `Choose your password here: ${options.link}`,
      expiry,
      `Assigned role: ${displayRole}. Your access is limited to this role.`,
      "If you did not expect this email, you can ignore it and the link will expire on its own.",
    ].join("\n\n"),
    html: [
      "<p>Your Loan Manager staff account is ready.</p>",
      `<p><a href="${escapeHtml(options.link)}">Choose your password</a></p>`,
      `<p>${escapeHtml(expiry)}</p>`,
      `<p>Assigned role: <strong>${escapeHtml(displayRole)}</strong>. Your access is limited to this role.</p>`,
      "<p>If you did not expect this email, you can ignore it and the link will expire on its own.</p>",
    ].join(""),
  });
  if (error) throw new Error(error.message);
}
