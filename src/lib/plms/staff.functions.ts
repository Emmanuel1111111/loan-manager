import { createServerFn } from "@tanstack/react-start";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { database, hashPassword, isRole, recordActivity, requireUser } from "./database.server";
import { isArkeselConfigured, normalisePhone } from "./arkesel.server";
import { isResendConfigured, resendConfigurationProblem } from "./email.server";
import {
  deliverInvitation,
  describeDelivery,
  invitationLink,
  issueInvitation,
  recordInvitationDelivery,
} from "./invitations.server";
import { readWorkspaceSettings } from "./settings.server";
import { ROLES, type Role } from "./model";

const emailField = z.preprocess(
  (value) => (typeof value === "string" ? value.trim().toLowerCase() : value),
  z.email("Enter a valid staff email."),
);

const phoneField = z.preprocess(
  (value) => (typeof value === "string" ? value.trim() : value),
  z.string().max(24).optional(),
);

export const listStaffFn = createServerFn({ method: "GET" }).handler(async () => {
  const admin = await requireUser(["admin"]);
  const sql = database();
  const rows = await sql<
    {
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
    }[]
  >`
    select u.id::text as id, u.email, u.phone, u.role, u.created_at::text,
           u.onboarding_email_sent_at::text, u.must_change_password,
           u.invitation_accepted_at::text, u.deactivated_at::text,
           (select i.expires_at::text
              from plms.staff_invitations i
             where i.user_id = u.id and i.used_at is null and i.expires_at > now()
             limit 1) as invitation_expires_at
    from plms.users u
    order by (u.deactivated_at is not null), u.created_at desc
  `;
  // The signed-in administrator is flagged so the screen can show their own row as read-only;
  // an admin clicking their own role dropdown used to demote themselves in one action.
  return rows.map((row) => ({ ...row, isSelf: row.id === admin.id }));
});

export const createStaffFn = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z
      .object({
        email: emailField,
        phone: phoneField,
        role: z.enum(ROLES),
        viaEmail: z.boolean().default(true),
        viaSms: z.boolean().default(false),
        viaLink: z.boolean().default(false),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const admin = await requireUser(["admin"]);

    // Your own account is never a new staff account. Without this the insert failed on the
    // unique email index and surfaced a raw Postgres error.
    if (data.email === admin.email.trim().toLowerCase())
      throw new Error(
        "That is your own sign-in email. To change your own role or password, use Your account.",
      );

    let phone: string | null = null;
    if (data.phone) {
      phone = normalisePhone(data.phone);
      if (!phone) throw new Error(`"${data.phone}" is not a valid phone number.`);
    }

    if (data.viaSms && !phone)
      throw new Error("Enter a phone number to send the invitation by SMS.");
    if (!data.viaEmail && !data.viaSms && !data.viaLink)
      throw new Error("Choose at least one way to give the staff member their invitation.");
    if (data.viaEmail && !isResendConfigured()) throw new Error(resendConfigurationProblem());
    if (data.viaSms && !isArkeselConfigured())
      throw new Error(
        "Set ARKESEL_API_KEY and ARKESEL_SENDER_ID on the server before sending invitations by SMS.",
      );

    const settings = await readWorkspaceSettings();
    const sql = database();

    const existing = await sql<{ email: string; deactivated: boolean }[]>`
      select email, (deactivated_at is not null) as deactivated
      from plms.users where email = ${data.email}
    `;
    const clash = existing[0];
    if (clash?.deactivated)
      throw new Error(
        `${data.email} belongs to a deactivated account. Use "Reactivate" on that row to give them access again.`,
      );
    if (clash)
      throw new Error(
        `${data.email} already has an account. Use "Resend invitation" on that row instead.`,
      );

    // The account starts with no usable password: a random hash nobody holds the input to. The
    // invitation link is the only way in until the staff member sets their own.
    const unusable = hashPassword(randomBytes(32).toString("hex"));

    let staffId = "";
    let token = "";
    try {
      await sql.begin(async (transaction) => {
        const created = await transaction<{ id: string }[]>`
          insert into plms.users (email, phone, password_hash, role, must_change_password)
          values (${data.email}, ${phone}, ${unusable}, ${data.role}, true)
          returning id::text as id
        `;
        const staff = created[0];
        if (!staff) throw new Error("Could not create the staff account.");
        staffId = staff.id;
        token = await issueInvitation(transaction, staffId);
        await recordActivity(transaction, admin.id, "staff.create", "user", staffId);
      });
    } catch (reason) {
      // A concurrent create can still lose the race to the unique index.
      if (reason instanceof Error && reason.message.includes("users_email_key"))
        throw new Error(`${data.email} already has an account.`, { cause: reason });
      throw reason;
    }

    const link = invitationLink(settings.appBaseUrl, token);
    const outcome = await deliverInvitation({
      email: data.email,
      phone,
      role: data.role,
      link,
      viaEmail: data.viaEmail,
      viaSms: data.viaSms,
    });
    await recordInvitationDelivery(staffId, outcome);

    const summary = describeDelivery(outcome, data.viaLink);
    return {
      id: staffId,
      sent: summary.ok,
      message: summary.ok
        ? summary.message
        : `The account was created, but the invitation could not be sent. ${summary.message} Use "Resend invitation" once the problem is fixed.`,
      // The link is a credential, so it only leaves the server when the administrator asked to
      // hand it over themselves.
      ...(data.viaLink && { link }),
    };
  });

export const resendStaffInviteFn = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z
      .object({
        id: z.uuid("Invalid staff account"),
        viaEmail: z.boolean().default(true),
        viaSms: z.boolean().default(false),
        viaLink: z.boolean().default(false),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const admin = await requireUser(["admin"]);
    if (!data.viaEmail && !data.viaSms && !data.viaLink)
      throw new Error("Choose at least one way to give the staff member their invitation.");
    const settings = await readWorkspaceSettings();
    const sql = database();

    const rows = await sql<{ id: string; email: string; phone: string | null; role: string }[]>`
      select id::text as id, email, phone, role from plms.users where id = ${data.id}::uuid
    `;
    const staff = rows[0];
    if (!staff) throw new Error("Staff account not found.");
    if (!isRole(staff.role)) throw new Error("That account has an invalid role.");
    if (data.viaSms && !staff.phone) throw new Error("That account has no phone number on file.");

    // A new link invalidates the previous one, so a forwarded or stale link stops working.
    const token = await sql.begin(async (transaction) => {
      const issued = await issueInvitation(transaction, staff.id);
      await transaction`
        update plms.users set must_change_password = true where id = ${staff.id}::uuid
      `;
      await recordActivity(transaction, admin.id, "staff.invite_resent", "user", staff.id);
      return issued;
    });

    const link = invitationLink(settings.appBaseUrl, token);
    const outcome = await deliverInvitation({
      email: staff.email,
      phone: staff.phone,
      role: staff.role,
      link,
      viaEmail: data.viaEmail,
      viaSms: data.viaSms,
    });
    await recordInvitationDelivery(staff.id, outcome);

    const summary = describeDelivery(outcome, data.viaLink);
    if (!summary.ok) throw new Error(summary.message);
    return { sent: true, message: summary.message, ...(data.viaLink && { link }) };
  });

export const updateStaffFn = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z.object({ id: z.uuid("Invalid staff account"), role: z.enum(ROLES) }).parse(data),
  )
  .handler(async ({ data }) => {
    const admin = await requireUser(["admin"]);

    // An administrator cannot change their own role here at all. Previously this was only
    // blocked for the last remaining admin, so with a second admin present one click on your
    // own row silently removed your access — the Settings and Staff pages simply vanished.
    if (admin.id === data.id)
      throw new Error(
        "You cannot change your own role. Ask another administrator to change it for you.",
      );

    const sql = database();
    await sql.begin(async (transaction) => {
      const rows = await transaction`
        update plms.users set role = ${data.role} where id = ${data.id}::uuid returning id
      `;
      if (rows.length !== 1) throw new Error("Staff account not found.");
      await recordActivity(transaction, admin.id, "staff.role", "user", data.id);
    });
    return { ok: true };
  });

export const removeStaffFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => z.object({ id: z.uuid("Invalid staff account") }).parse(data))
  .handler(async ({ data }) => {
    const admin = await requireUser(["admin"]);
    if (admin.id === data.id) throw new Error("You cannot remove your own account.");
    const sql = database();

    // An account that has acted is deactivated, not deleted. plms.activity.actor references it
    // and restricts the delete, which is deliberate: the audit trail has to keep saying who
    // approved which loan. An account that never acted leaves nothing behind, so it goes.
    return sql.begin(async (transaction) => {
      const found = await transaction<{ email: string; deactivated_at: string | null }[]>`
        select email, deactivated_at::text
        from plms.users where id = ${data.id}::uuid for update
      `;
      const staff = found[0];
      if (!staff) throw new Error("Staff account not found.");
      if (staff.deactivated_at) throw new Error(`${staff.email} is already deactivated.`);

      const [history] = await transaction<{ count: number }[]>`
        select count(*)::int as count from plms.activity where actor = ${data.id}::uuid
      `;
      const hasHistory = (history?.count ?? 0) > 0;

      // Either way the account stops working immediately.
      await transaction`delete from plms.sessions where user_id = ${data.id}::uuid`;
      await transaction`delete from plms.staff_invitations where user_id = ${data.id}::uuid`;

      if (hasHistory) {
        await transaction`
          update plms.users set deactivated_at = now() where id = ${data.id}::uuid
        `;
        await recordActivity(transaction, admin.id, "staff.deactivate", "user", data.id);
        return {
          ok: true,
          deactivated: true,
          message: `${staff.email} can no longer sign in. The account is kept because it has ${String(
            history?.count ?? 0,
          )} audit entries naming it.`,
        };
      }

      // recordActivity first: once the row is gone the entry could not name it.
      await recordActivity(transaction, admin.id, "staff.remove", "user", data.id);
      await transaction`delete from plms.users where id = ${data.id}::uuid`;
      return { ok: true, deactivated: false, message: `${staff.email} was removed.` };
    });
  });

/**
 * Give a deactivated account access again.
 *
 * The old password is deliberately not revived. An account is switched off for a reason, and
 * sometimes that reason is the credentials themselves; a dormant password quietly working again
 * is the kind of thing nobody notices. Reactivation issues a fresh single-use invitation, so the
 * staff member sets a new password before they can sign in.
 */
export const reactivateStaffFn = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z
      .object({
        id: z.uuid("Invalid staff account"),
        viaEmail: z.boolean().default(false),
        viaSms: z.boolean().default(false),
        viaLink: z.boolean().default(true),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const admin = await requireUser(["admin"]);
    if (!data.viaEmail && !data.viaSms && !data.viaLink)
      throw new Error("Choose at least one way to give the staff member their invitation.");
    const settings = await readWorkspaceSettings();
    const sql = database();

    let token = "";
    let staff = { email: "", phone: null as string | null, role: "loan_officer" as string };
    await sql.begin(async (transaction) => {
      const rows = await transaction<
        { email: string; phone: string | null; role: string; deactivated_at: string | null }[]
      >`
        select email, phone, role, deactivated_at::text
        from plms.users where id = ${data.id}::uuid for update
      `;
      const row = rows[0];
      if (!row) throw new Error("Staff account not found.");
      if (!row.deactivated_at) throw new Error(`${row.email} is already active.`);
      if (!isRole(row.role)) throw new Error("That account has an invalid role.");
      staff = { email: row.email, phone: row.phone, role: row.role };

      await transaction`
        update plms.users
        set deactivated_at = null, must_change_password = true
        where id = ${data.id}::uuid
      `;
      // No usable password until the link is used, exactly like a new account.
      await transaction`
        update plms.users set password_hash = ${hashPassword(randomBytes(32).toString("hex"))}
        where id = ${data.id}::uuid
      `;
      token = await issueInvitation(transaction, data.id);
      await recordActivity(transaction, admin.id, "staff.reactivate", "user", data.id);
    });

    const link = invitationLink(settings.appBaseUrl, token);
    const outcome = await deliverInvitation({
      email: staff.email,
      phone: staff.phone,
      role: isRole(staff.role) ? staff.role : "loan_officer",
      link,
      viaEmail: data.viaEmail,
      viaSms: data.viaSms,
    });
    await recordInvitationDelivery(data.id, outcome);

    const summary = describeDelivery(outcome, data.viaLink);
    return {
      ok: true,
      message: `${staff.email} can sign in again once they set a new password. ${summary.message}`,
      ...(data.viaLink && { link }),
    };
  });

/** What the server can actually deliver, so the screen does not offer a channel that cannot work. */
export const getDeliveryChannelsFn = createServerFn({ method: "GET" }).handler(async () => {
  await requireUser(["admin"]);
  return { email: isResendConfigured(), sms: isArkeselConfigured() };
});

/** Recent audit entries, for the administrator's accountability view. */
export const listActivityFn = createServerFn({ method: "GET" }).handler(async () => {
  await requireUser(["admin", "management"]);
  const sql = database();
  return sql<
    {
      id: string;
      actor_email: string | null;
      action: string;
      entity: string;
      entity_id: string;
      created_at: string;
    }[]
  >`
    select a.id::text, u.email as actor_email, a.action, a.entity, a.entity_id::text,
           a.created_at::text
    from plms.activity a
    left join plms.users u on u.id = a.actor
    order by a.created_at desc
    limit 200
  `;
});
