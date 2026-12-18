import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start/server", () => ({
  getRequestHeader: () => undefined,
  setResponseHeader: () => {},
}));

const { normalisePhone, isArkeselConfigured } = await import("@/lib/plms/arkesel.server");
const { invitationLink, describeDelivery } = await import("@/lib/plms/invitations.server");
const { resendFromAddress, isResendConfigured, resendConfigurationProblem } =
  await import("@/lib/plms/email.server");
const { linkOrigin, isLocalLink } = await import("@/components/plms/staff-invite");
const { usesTransactionPooler } = await import("@/lib/plms/database.server");

describe("Ghana phone numbers", () => {
  it("accepts the forms staff actually type", () => {
    // Local, with and without spacing.
    expect(normalisePhone("0241234567")).toBe("233241234567");
    expect(normalisePhone("024 123 4567")).toBe("233241234567");
    expect(normalisePhone("024-123-4567")).toBe("233241234567");
    // International, with and without a plus.
    expect(normalisePhone("+233241234567")).toBe("233241234567");
    expect(normalisePhone("233241234567")).toBe("233241234567");
    expect(normalisePhone(" +233 24 123 4567 ")).toBe("233241234567");
    // Nine digits, no trunk prefix.
    expect(normalisePhone("241234567")).toBe("233241234567");
  });

  it("passes another country's number through rather than mangling it to Ghana", () => {
    expect(normalisePhone("+2348012345678")).toBe("2348012345678");
    expect(normalisePhone("447700900123")).toBe("447700900123");
  });

  it("rejects anything it cannot read, instead of sending nowhere", () => {
    for (const bad of ["", "   ", "abc", "024123", "0241234567890123456", "++233", "0"])
      expect(normalisePhone(bad), `${bad} should be rejected`).toBeNull();
  });
});

describe("SMS configuration", () => {
  const key = process.env["ARKESEL_API_KEY"];
  const sender = process.env["ARKESEL_SENDER_ID"];

  afterEach(() => {
    if (key === undefined) delete process.env["ARKESEL_API_KEY"];
    else process.env["ARKESEL_API_KEY"] = key;
    if (sender === undefined) delete process.env["ARKESEL_SENDER_ID"];
    else process.env["ARKESEL_SENDER_ID"] = sender;
  });

  it("needs both an API key and a sender id", () => {
    delete process.env["ARKESEL_API_KEY"];
    delete process.env["ARKESEL_SENDER_ID"];
    expect(isArkeselConfigured()).toBe(false);

    process.env["ARKESEL_API_KEY"] = "key";
    expect(isArkeselConfigured()).toBe(false);

    process.env["ARKESEL_SENDER_ID"] = "LoanMgr";
    expect(isArkeselConfigured()).toBe(true);
  });
});

describe("invitation link", () => {
  it("puts the token in the query string of the configured base URL", () => {
    const link = invitationLink("https://loans.example.com", "a".repeat(64));
    expect(link).toBe(`https://loans.example.com/set-password?token=${"a".repeat(64)}`);
  });

  it("does not inherit a path from the base URL's trailing segments", () => {
    expect(invitationLink("https://loans.example.com/app", "abc")).toBe(
      "https://loans.example.com/set-password?token=abc",
    );
  });
});

describe("delivery reporting", () => {
  const ok = { attempted: true, delivered: true, message: "" };
  const failed = { attempted: true, delivered: false, message: "Provider rejected it." };
  const skipped = { attempted: false, delivered: false, message: "" };

  it("reports success when every attempted channel worked", () => {
    expect(describeDelivery({ email: ok, sms: skipped })).toEqual({
      ok: true,
      message: "Invitation sent by email.",
    });
    expect(describeDelivery({ email: ok, sms: ok }).message).toBe(
      "Invitation sent by email and SMS.",
    );
  });

  // One channel failing must not hide the other succeeding: the admin needs to know the staff
  // member can still get in.
  it("reports a partial send as success, naming what failed", () => {
    const result = describeDelivery({ email: ok, sms: failed });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("sent by email");
    expect(result.message).toContain("SMS failed");
    expect(result.message).toContain("Provider rejected it.");
  });

  it("reports a total failure with the provider's reason", () => {
    const result = describeDelivery({ email: failed, sms: failed });
    expect(result.ok).toBe(false);
    expect(result.message).toContain("Provider rejected it.");
  });

  it("reports a failure when nothing was attempted at all", () => {
    expect(describeDelivery({ email: skipped, sms: skipped })).toEqual({
      ok: false,
      message: "The invitation could not be sent on any channel.",
    });
  });

  // Handing the link over by hand is a complete outcome, not a failure: with no verified Resend
  // domain and no Arkesel credit it is the only way to onboard anyone.
  it("treats the link on its own as a success", () => {
    const result = describeDelivery({ email: skipped, sms: skipped }, true);
    expect(result.ok).toBe(true);
    expect(result.message).toContain("invitation link");
  });

  it("falls back to the link when every channel failed", () => {
    const result = describeDelivery({ email: failed, sms: skipped }, true);
    expect(result.ok).toBe(true);
    expect(result.message).toContain("use the invitation link");
    expect(result.message).toContain("Provider rejected it.");
  });

  it("still reports a total failure when no link was asked for", () => {
    expect(describeDelivery({ email: failed, sms: skipped }, false).ok).toBe(false);
  });

  it("mentions the link alongside a successful send", () => {
    expect(describeDelivery({ email: ok, sms: skipped }, true).message).toBe(
      "Invitation sent by email. The invitation link is below.",
    );
  });
});

function restoreEnv(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

describe("email sender configuration", () => {
  const key = process.env["RESEND_API_KEY"];
  const from = process.env["RESEND_FROM_EMAIL"];

  beforeEach(() => {
    process.env["RESEND_API_KEY"] = "re_test";
  });

  afterEach(() => {
    restoreEnv("RESEND_API_KEY", key);
    restoreEnv("RESEND_FROM_EMAIL", from);
  });

  it("accepts the two forms Resend documents", () => {
    process.env["RESEND_FROM_EMAIL"] = "notifications@example.com";
    expect(resendFromAddress()).toBe("notifications@example.com");

    process.env["RESEND_FROM_EMAIL"] = "Loan Manager <notifications@example.com>";
    expect(resendFromAddress()).toBe("Loan Manager <notifications@example.com>");
    expect(isResendConfigured()).toBe(true);
  });

  it("falls back to the sandbox sender when nothing is set", () => {
    delete process.env["RESEND_FROM_EMAIL"];
    expect(resendFromAddress()).toBe("onboarding@resend.dev");
    process.env["RESEND_FROM_EMAIL"] = "   ";
    expect(resendFromAddress()).toBe("onboarding@resend.dev");
  });

  // A display name on its own is the mistake that is easy to make, and Resend only rejects it at
  // send time — after the staff account has already been created.
  it("rejects a display name with no address", () => {
    for (const bad of ["Loan Manger", "Loan Manager", "Loan Manager <>", "<notifications>", "@"]) {
      process.env["RESEND_FROM_EMAIL"] = bad;
      expect(resendFromAddress(), `${bad} should be rejected`).toBeNull();
      expect(isResendConfigured(), `${bad} should not count as configured`).toBe(false);
      expect(resendConfigurationProblem()).toContain("RESEND_FROM_EMAIL");
    }
  });

  it("blames the missing API key before the sender", () => {
    delete process.env["RESEND_API_KEY"];
    process.env["RESEND_FROM_EMAIL"] = "notifications@example.com";
    expect(isResendConfigured()).toBe(false);
    expect(resendConfigurationProblem()).toContain("RESEND_API_KEY");
  });

  it("reports no problem once both are valid", () => {
    process.env["RESEND_FROM_EMAIL"] = "notifications@example.com";
    expect(resendConfigurationProblem()).toBe("");
  });
});

describe("pooled database connections", () => {
  const host = "aws-0-eu-central-1.pooler.supabase.com";

  // Session mode keeps prepared statements, so the driver default is correct there.
  it("leaves session-mode and direct connections prepared", () => {
    expect(usesTransactionPooler(`postgres://postgres.abc:pw@${host}:5432/postgres`)).toBe(false);
    expect(usesTransactionPooler("postgres://u:p@db.abc.supabase.co:5432/postgres")).toBe(false);
    expect(usesTransactionPooler("postgres://u:p@localhost/loan_manager")).toBe(false);
  });

  // Transaction mode does not, and every query would fail without prepare: false.
  it("detects the transaction pooler", () => {
    expect(usesTransactionPooler(`postgres://postgres.abc:pw@${host}:6543/postgres`)).toBe(true);
    expect(
      usesTransactionPooler(`postgres://postgres.abc:pw@${host}:6543/postgres?sslmode=require`),
    ).toBe(true);
  });

  it("does not throw on a connection string it cannot parse", () => {
    expect(usesTransactionPooler("")).toBe(false);
    expect(usesTransactionPooler("not a url")).toBe(false);
  });
});

describe("invitation link panel", () => {
  it("reads the site off a well-formed link", () => {
    expect(linkOrigin("https://loan-manager-navy.vercel.app/set-password?token=abc")).toBe(
      "https://loan-manager-navy.vercel.app",
    );
  });

  // The panel prints the origin next to the link so an administrator can tell at a glance
  // whether what they pasted is the whole thing. It must never throw while doing so.
  it("returns null rather than throwing on something that is not a link", () => {
    for (const bad of ["", "5x4DaoHqj89fxDuh13sQQyeBvzfeBL6HRQu8Gs4dVXVy", "not a url", "::::"])
      expect(linkOrigin(bad), bad).toBeNull();
  });

  it("recognises a link that only works on the machine that made it", () => {
    expect(isLocalLink("http://127.0.0.1:5173/set-password?token=a")).toBe(true);
    expect(isLocalLink("http://localhost:5173/set-password?token=a")).toBe(true);
    expect(isLocalLink("https://loan-manager-navy.vercel.app/set-password?token=a")).toBe(false);
  });
});
