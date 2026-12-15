import { randomBytes } from "node:crypto";
import type { ISql } from "postgres";
import { database, hashToken } from "./database.server";
import { sendSms } from "./arkesel.server";
import {
  sendStaffInvitationEmail,
  isResendConfigured,
  resendConfigurationProblem,
} from "./email.server";
import type { Role } from "./model";

// Staff onboarding works by single-use link rather than a password someone else typed. Only the
// SHA-256 hash of the token is stored, the same way session tokens are handled, so a leaked
// database row cannot be used to claim an account.

const INVITATION_TTL_DAYS = 7;

export interface DeliveryOutcome {
  email: { attempted: boolean; delivered: boolean; message: string };
  sms: { attempted: boolean; delivered: boolean; message: string };
}

const NOT_ATTEMPTED = { attempted: false, delivered: false, message: "" };

export function invitationTtlDays() {
  return INVITATION_TTL_DAYS;
}

/**
 * Issue a fresh invitation for a staff account inside the caller's transaction, replacing any
 * outstanding one. Returns the plaintext token, which is only ever held in memory long enough
 * to build the link.
 */
export async function issueInvitation(transaction: ISql, userId: string) {
  const token = randomBytes(32).toString("hex");
  await transaction`delete from plms.staff_invitations where user_id = ${userId}::uuid`;
  await transaction`
    insert into plms.staff_invitations (token_hash, user_id, expires_at)
    values (
      ${hashToken(token)},
      ${userId}::uuid,
      now() + ${`${INVITATION_TTL_DAYS} days`}::interval
    )
  `;
  return token;
}

export function invitationLink(appBaseUrl: string, token: string) {
  const url = new URL("/set-password", appBaseUrl);
  url.searchParams.set("token", token);
  return url.toString();
}

/** Record which channels carried the link, for the administrator's own reference. */
export async function recordInvitationDelivery(
  userId: string,
  outcome: DeliveryOutcome,
) {
  const channels = [
    outcome.email.delivered ? "email" : null,
    outcome.sms.delivered ? "sms" : null,
  ].filter(Boolean);
  if (channels.length === 0) return;

  const sql = database();
  await sql`
    update plms.staff_invitations
    set sent_via = ${channels.join("+")}
    where user_id = ${userId}::uuid
  `;
  await sql`
    update plms.users set onboarding_email_sent_at = now() where id = ${userId}::uuid
  `;
}

/**
 * Deliver an invitation link over the channels the administrator asked for.
 *
 * Each channel reports independently: when a staff member has an email and a phone, one failing
 * does not hide the other succeeding, and the administrator is told exactly which got through.
 */
export async function deliverInvitation(options: {
  email: string;
  phone: string | null;
  role: Role;
  link: string;
  viaEmail: boolean;
  viaSms: boolean;
}): Promise<DeliveryOutcome> {
  const outcome: DeliveryOutcome = { email: { ...NOT_ATTEMPTED }, sms: { ...NOT_ATTEMPTED } };

  if (options.viaEmail) {
    outcome.email.attempted = true;
    if (!isResendConfigured()) {
      outcome.email.message = resendConfigurationProblem();
    } else {
      try {
        await sendStaffInvitationEmail({
          email: options.email,
          role: options.role,
          link: options.link,
          expiresInDays: INVITATION_TTL_DAYS,
        });
        outcome.email.delivered = true;
      } catch (reason) {
        outcome.email.message =
          reason instanceof Error ? reason.message : "The invitation email could not be sent.";
      }
    }
  }

  if (options.viaSms && options.phone) {
    outcome.sms.attempted = true;
    const result = await sendSms(
      options.phone,
      `Loan Manager: your staff account is ready. Set your password here (expires in ${String(
        INVITATION_TTL_DAYS,
      )} days): ${options.link}`,
    );
    outcome.sms.delivered = result.delivered;
    outcome.sms.message = result.message;
  }

  return outcome;
}

/**
 * A one-line summary of what happened, for a toast.
 *
 * `byLink` means the administrator asked for the link to hand over themselves. That is a
 * complete outcome, not a failure: until a domain is verified with Resend, or Arkesel credit is
 * bought, it is the only way to onboard anyone at all.
 */
export function describeDelivery(outcome: DeliveryOutcome, byLink = false) {
  const sent: string[] = [];
  const failed: string[] = [];
  if (outcome.email.attempted) (outcome.email.delivered ? sent : failed).push("email");
  if (outcome.sms.attempted) (outcome.sms.delivered ? sent : failed).push("SMS");

  const problems = [outcome.email.message, outcome.sms.message].filter(Boolean).join(" ");
  const alsoLink = byLink ? " The invitation link is below." : "";

  if (sent.length === 0 && failed.length === 0)
    return byLink
      ? { ok: true, message: "Account created. Copy the invitation link below and send it over." }
      : { ok: false, message: "The invitation could not be sent on any channel." };

  if (failed.length === 0)
    return { ok: true, message: `Invitation sent by ${sent.join(" and ")}.${alsoLink}` };

  if (sent.length > 0)
    return {
      ok: true,
      message: `Invitation sent by ${sent.join(" and ")}, but ${failed.join(" and ")} failed. ${problems}${alsoLink}`.trim(),
    };

  return byLink
    ? {
        ok: true,
        message: `Sending by ${failed.join(" and ")} failed, so use the invitation link below instead. ${problems}`.trim(),
      }
    : { ok: false, message: problems || "The invitation could not be sent on any channel." };
}
