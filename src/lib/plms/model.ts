export type Role = "admin" | "loan_officer" | "loan_manager" | "accounts_officer" | "management";
export type Status =
  "Pending" | "Approved" | "Active" | "Completed" | "Overdue" | "Rejected" | "Returned";
export type CurrencyCode = "GHS" | "USD" | "GBP";
export type InterestMethod = "flat" | "reducing_balance";
export type RepaymentFrequency = "daily" | "weekly" | "biweekly" | "monthly";
export type ApprovalRole = "loan_manager" | "management";
export type ReleaseRole = "accounts_officer" | "management";
export type MaritalStatus = "Single" | "Married" | "Widowed";
export type StallOwnership = "Own" | "Rent";
export type GuarantorRelationship = "Fellow Trader" | "Family" | "Friend";

export interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string;
  identification: string;
  address: string;
  created_at: string;
  // Market Women specific fields
  nickname?: string;
  date_of_birth?: string;
  ghana_card_no?: string;
  digital_address?: string;
  marital_status?: MaritalStatus;
  dependants_count?: number;
}

export interface MarketProfile {
  customer_id: string;
  market_name: string;
  stall_number?: string;
  stall_location?: string;
  products_sold: string;
  years_in_market?: number;
  stall_ownership?: StallOwnership;
  market_days?: string;
  daily_sales?: number;
  weekly_sales?: number;
  weekly_profit?: number;
  has_other_business: boolean;
  other_business_details?: string;
  created_at: string;
  updated_at: string;
}

export interface Guarantor {
  id: string;
  loan_id: string;
  full_name: string;
  market_stall_no?: string;
  phone: string;
  relationship: GuarantorRelationship;
  signature_data?: string;
  is_primary: boolean;
  created_at: string;
}

export interface Loan {
  id: string;
  reference: string;
  customer_id: string;
  principal: number;
  interest_rate: number;
  interest_method: InterestMethod;
  repayment_frequency: RepaymentFrequency;
  currency_code: CurrencyCode;
  approval_role: ApprovalRole;
  release_role: ReleaseRole;
  months: number;
  total_due: number;
  paid: number;
  status: Status;
  purpose: string;
  disbursed_at: string | null;
  created_at: string;
  // Market Women extended fields
  term_weeks?: number;
  weekly_repayment_amount?: number;
  previous_loan?: boolean;
  previous_loan_source?: string;
  previous_loan_completed?: boolean;
  applicant_declaration?: boolean;
  declaration_date?: string;
  // Signature and thumbprint images are not carried in list payloads — they were being sent as
  // base64 for every loan on every page view. These flags say whether one exists; fetch the
  // image itself per loan with getLoanSignaturesFn.
  has_applicant_signature?: boolean;
  has_officer_signature?: boolean;
  applicant_signature_data?: string;
  // The open return, when status is 'Returned': why it came back, and from whom. Absent once
  // the officer resubmits, because the return is then resolved.
  // The date the borrower first repaid, which anchors the arrears schedule. Absent until they
  // pay something, and then the loan is measured from disbursement instead.
  first_repayment_date?: string;
  return_reason?: string;
  returned_at?: string;
  returned_by_email?: string;
  // Officer approval fields (filled by loan manager during approval)
  officer_name?: string;
  officer_visit_date?: string;
  business_verified?: boolean;
  approved_amount?: number;
  approved_weekly_repayment?: number;
  officer_signature_data?: string;
  approval_date?: string;
  // Relations
  guarantors?: Guarantor[];
  customer?: Customer;
  market_profile?: MarketProfile;
}

export interface Repayment {
  id: string;
  loan_id: string;
  amount: number;
  payment_date: string;
  method: string;
  reference: string;
  created_at: string;
}

export interface WorkspaceSettings {
  appBaseUrl: string;
  currencyCode: CurrencyCode;
  interestMethod: InterestMethod;
  repaymentFrequency: RepaymentFrequency;
  minTermMonths: number;
  maxTermMonths: number;
  approvalRole: ApprovalRole;
  releaseRole: ReleaseRole;
  smsEnabled: boolean;
  smsWebhookUrl: string;
  smsSenderName: string;
  smsApiKeyConfigured: boolean;
  emailConfigured: boolean;
}

export type EditableWorkspaceSettings = Omit<
  WorkspaceSettings,
  "smsApiKeyConfigured" | "emailConfigured"
>;

export const DEFAULT_WORKSPACE_SETTINGS: WorkspaceSettings = {
  appBaseUrl: "http://127.0.0.1:5173",
  currencyCode: "GHS",
  interestMethod: "flat",
  repaymentFrequency: "monthly",
  minTermMonths: 1,
  maxTermMonths: 120,
  approvalRole: "loan_manager",
  releaseRole: "accounts_officer",
  smsEnabled: false,
  smsWebhookUrl: "",
  smsSenderName: "",
  smsApiKeyConfigured: false,
  emailConfigured: false,
};

// One predicate per union, shared by every validator. Three hand-written copies had already
// drifted: the settings validator omitted "daily", so saving daily repayment settings failed
// with a message that named no field.
export const ROLES = [
  "admin",
  "loan_officer",
  "loan_manager",
  "accounts_officer",
  "management",
] as const;
export const STATUSES = [
  "Pending",
  "Approved",
  "Active",
  "Completed",
  "Overdue",
  "Rejected",
  "Returned",
] as const;
export const CURRENCY_CODES = ["GHS", "USD", "GBP"] as const;
export const INTEREST_METHODS = ["flat", "reducing_balance"] as const;
export const REPAYMENT_FREQUENCIES = ["daily", "weekly", "biweekly", "monthly"] as const;
export const APPROVAL_ROLES = ["loan_manager", "management"] as const;
export const RELEASE_ROLES = ["accounts_officer", "management"] as const;
export const MARITAL_STATUSES = ["Single", "Married", "Widowed"] as const;
export const STALL_OWNERSHIPS = ["Own", "Rent"] as const;
export const GUARANTOR_RELATIONSHIPS = ["Fellow Trader", "Family", "Friend"] as const;

function isMember<T extends string>(allowed: readonly T[], value: unknown): value is T {
  return typeof value === "string" && allowed.some((entry) => entry === value);
}

export const isRoleValue = (value: unknown): value is Role => isMember(ROLES, value);
export const isStatus = (value: unknown): value is Status => isMember(STATUSES, value);
export const isCurrencyCode = (value: unknown): value is CurrencyCode =>
  isMember(CURRENCY_CODES, value);
export const isInterestMethod = (value: unknown): value is InterestMethod =>
  isMember(INTEREST_METHODS, value);
export const isRepaymentFrequency = (value: unknown): value is RepaymentFrequency =>
  isMember(REPAYMENT_FREQUENCIES, value);
export const isApprovalRole = (value: unknown): value is ApprovalRole =>
  isMember(APPROVAL_ROLES, value);
export const isReleaseRole = (value: unknown): value is ReleaseRole =>
  isMember(RELEASE_ROLES, value);
export const isMaritalStatus = (value: unknown): value is MaritalStatus =>
  isMember(MARITAL_STATUSES, value);
export const isStallOwnership = (value: unknown): value is StallOwnership =>
  isMember(STALL_OWNERSHIPS, value);
export const isGuarantorRelationship = (value: unknown): value is GuarantorRelationship =>
  isMember(GUARANTOR_RELATIONSHIPS, value);

/** A calendar date in YYYY-MM-DD form that names a real day. */
export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export const roleNames: Record<Role, string> = {
  admin: "Administrator",
  loan_officer: "Loan officer",
  loan_manager: "Loan manager",
  accounts_officer: "Accounts officer",
  management: "Management",
};

export const money = (value: number) =>
  new Intl.NumberFormat("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
    value,
  );

export const currency = (value: number, currencyCode: CurrencyCode = "GHS") =>
  new Intl.NumberFormat("en-GH", {
    style: "currency",
    currency: currencyCode,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);

export function currencyTotals(
  entries: { amount: number; currencyCode: CurrencyCode }[],
  fallbackCurrency: CurrencyCode = "GHS",
) {
  const totals = new Map<CurrencyCode, number>();
  for (const entry of entries)
    totals.set(entry.currencyCode, (totals.get(entry.currencyCode) ?? 0) + entry.amount);
  return (
    [...totals].map(([code, amount]) => currency(amount, code)).join(" · ") ||
    currency(0, fallbackCurrency)
  );
}

/**
 * Weeks to a month, for quoting a repayment schedule. Four, not 52/12: see periodsInTerm.
 */
export const WEEKS_PER_MONTH = 4;

/**
 * How many instalments a term of this many months contains.
 *
 * Weekly and fortnightly collection count a month as four weeks, which is how the schedule is
 * quoted to a trader: three months is twelve weekly payments, six months is twenty-four. The
 * calendar-accurate 52/12 was used here before and produced 13 and 26 — a payment the officer
 * had not quoted and the customer had not agreed to.
 *
 * Four-week months run slightly short of the calendar: 24 weekly payments cover 168 days
 * rather than a full half-year. That is deliberate. The term is a count of collections, not a
 * span of calendar time, and arrears are measured against the same count.
 *
 * Daily stays on working days (260 a year, ~22 a month) because a daily schedule tracks
 * trading days rather than weeks.
 */
export function periodsInTerm(months: number, frequency: RepaymentFrequency) {
  if (frequency === "daily") return Math.ceil((months * 260) / 12);
  if (frequency === "weekly") return months * WEEKS_PER_MONTH;
  if (frequency === "biweekly") return months * (WEEKS_PER_MONTH / 2);
  return months;
}

export function terms(
  principal: number,
  rate: number,
  months: number,
  method: InterestMethod = "flat",
  frequency: RepaymentFrequency = "monthly",
) {
  if (
    !Number.isFinite(principal) ||
    principal <= 0 ||
    !Number.isFinite(rate) ||
    rate < 0 ||
    rate > 100 ||
    !Number.isInteger(months) ||
    months < 1 ||
    months > 120 ||
    !["flat", "reducing_balance"].includes(method) ||
    !["daily", "weekly", "biweekly", "monthly"].includes(frequency)
  )
    throw new Error("Enter valid loan terms.");

  const count = periodsInTerm(months, frequency);
  if (method === "flat") {
    const total = Math.round(principal * (1 + rate / 100) * 100) / 100;
    return {
      total,
      interest: Math.round((total - principal) * 100) / 100,
      instalment: Math.round((total / count) * 100) / 100,
      periodCount: count,
    };
  }

  const periodsPerYear =
    frequency === "daily" ? 260 : frequency === "weekly" ? 52 : frequency === "biweekly" ? 26 : 12;
  const periodicRate = rate / 100 / periodsPerYear;
  const rawInstalment =
    periodicRate === 0
      ? principal / count
      : (principal * periodicRate) / (1 - (1 + periodicRate) ** -count);
  const instalment = Math.round(rawInstalment * 100) / 100;
  const total = Math.round(instalment * count * 100) / 100;
  return {
    total,
    interest: Math.round((total - principal) * 100) / 100,
    instalment,
    periodCount: count,
  };
}

export function can(
  role: Role | null,
  action:
    | "customer"
    | "loan"
    | "approve"
    | "release"
    | "payment"
    | "users"
    // Scanned identity papers and passport photos. Mirrors the server-side check in
    // documents.functions.ts and customer-photo.functions.ts, so the UI does not offer a panel
    // the server will refuse.
    | "documents",
  workflow?: Pick<WorkspaceSettings, "approvalRole" | "releaseRole">,
) {
  if (role === "admin") return true;
  if (action === "documents") return role === "loan_officer" || role === "loan_manager";
  if (action === "customer" || action === "loan") return role === "loan_officer";
  if (action === "approve") return role === (workflow?.approvalRole ?? "loan_manager");
  if (action === "release") return role === (workflow?.releaseRole ?? "accounts_officer");
  if (action === "payment") return role === "accounts_officer";
  return false;
}

export function validPayment(loan: Loan, amount: number) {
  return (
    ["Active", "Overdue"].includes(loan.status) &&
    Number.isFinite(amount) &&
    amount > 0 &&
    Math.round(amount * 100) <= Math.round((loan.total_due - loan.paid) * 100)
  );
}

/**
 * Days after an instalment falls due before the loan counts as in arrears.
 *
 * Without this a loan was Overdue the moment a due date passed unpaid — on the due date itself,
 * in fact, since the period boundary and the deadline were the same instant. A borrower paying
 * on collection day was shown as delinquent. Three days matches the usual field practice of a
 * weekly collection round not landing on the same weekday every week.
 */
export const ARREARS_GRACE_DAYS = 3;

/** Add whole months, clamping to the last day when the target month is shorter. */
function addMonthsUtc(from: Date, months: number) {
  const day = from.getUTCDate();
  const shifted = new Date(from.getTime());
  shifted.setUTCDate(1);
  shifted.setUTCMonth(shifted.getUTCMonth() + months);
  const lastDay = new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, 0),
  ).getUTCDate();
  shifted.setUTCDate(Math.min(day, lastDay));
  return shifted;
}

/**
 * How many instalments are past due, counting only those whose date cleared the grace period.
 *
 * Instalment n falls due n periods after disbursement, so a loan disbursed today owes nothing
 * today: the first payment is due at the end of the first period, not at the start of it.
 */
/** Whole repayment periods between two instants, capped, respecting the loan's rhythm. */
function periodsBetween(startMs: number, cutoffMs: number, loan: Loan, cap: number): number {
  if (!Number.isFinite(startMs) || !Number.isFinite(cutoffMs) || cutoffMs < startMs) return 0;
  if (loan.repayment_frequency === "monthly") {
    let passed = 0;
    while (passed < cap && addMonthsUtc(new Date(startMs), passed + 1).getTime() <= cutoffMs)
      passed += 1;
    return passed;
  }
  const daysPerPeriod =
    loan.repayment_frequency === "daily" ? 1 : loan.repayment_frequency === "weekly" ? 7 : 14;
  const elapsed = Math.floor((cutoffMs - startMs) / 86_400_000);
  return Math.max(0, Math.min(cap, Math.floor(elapsed / daysPerPeriod)));
}

/**
 * How many instalments are past due, counting only those whose date cleared the grace period.
 *
 * The schedule is anchored to the first recorded repayment, not to disbursement: collection
 * rarely begins the day money is released, and counting from release made a borrower who was
 * paying on their actual cycle look behind from the start.
 *
 * When nothing has been repaid there is no anchor, so it falls back to the disbursement date.
 * That fallback is deliberate and load-bearing — anchoring only to the first repayment would
 * mean a borrower who never pays a single cedi could never be flagged, which is precisely the
 * borrower arrears reporting exists to surface.
 */
export function instalmentsDue(loan: Loan, today: string): number {
  if (!loan.disbursed_at) return 0;
  const cutoff = Date.parse(`${today}T00:00:00Z`) - ARREARS_GRACE_DAYS * 86_400_000;
  const periods = periodsInTerm(loan.months, loan.repayment_frequency);

  const firstRepayment = loan.first_repayment_date
    ? Date.parse(`${loan.first_repayment_date}T00:00:00Z`)
    : Number.NaN;
  const anchor = Number.isFinite(firstRepayment)
    ? firstRepayment
    : Date.parse(`${loan.disbursed_at}T00:00:00Z`);

  return periodsBetween(anchor, cutoff, loan, periods);
}

/** What the borrower should have repaid by today, to the pesewa. */
export function amountDueBy(loan: Loan, today: string): number {
  const periods = periodsInTerm(loan.months, loan.repayment_frequency);
  if (periods <= 0) return 0;
  return Math.round(((loan.total_due * instalmentsDue(loan, today)) / periods) * 100) / 100;
}

export function effectiveStatus(loan: Loan, today: string): Status {
  if (loan.status !== "Active" || !loan.disbursed_at) return loan.status;
  // The half-pesewa tolerance keeps a loan paid to the last rounded instalment out of arrears.
  return loan.paid + 0.005 < amountDueBy(loan, today) ? "Overdue" : loan.status;
}
