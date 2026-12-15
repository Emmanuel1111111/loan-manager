/**
 * Declarative mirror of the hand-written SQL in drizzle/migrations.
 *
 * The migrations are the source of truth — the application talks to Postgres through raw
 * parameterised SQL (`postgres`), not through drizzle-orm, and `drizzle-kit migrate` only needs
 * the journal and the .sql files. This file exists so the shape of the database is readable in
 * one place and so `drizzle-kit` can diff against it.
 *
 * It must therefore match the migrations exactly. An earlier version did not: it declared the
 * tables in the default `public` schema instead of `plms`, typed the document and photo
 * `content` columns as `text` where the migrations create `bytea`, and declared pgEnum columns
 * for several values the migrations store as `text` with a CHECK. Running `drizzle-kit generate`
 * against that would have emitted destructive type changes to columns holding customer
 * documents. If you change anything here, change the matching migration, and vice versa.
 */
import {
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  numeric,
  pgSchema,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const plms = pgSchema("plms");

/** Postgres `bytea`. Document and photo bytes are stored as binary, not base64 text. */
const bytea = customType<{ data: Buffer; notNull: false; default: false }>({
  dataType() {
    return "bytea";
  },
});

/** The one true Postgres enum in this database (migration 0000). */
export const appRoleEnum = plms.enum("app_role", [
  "admin",
  "loan_officer",
  "loan_manager",
  "accounts_officer",
  "management",
]);

// Everything below is stored as text with a CHECK constraint, matching the migrations.
const LOAN_STATUSES = sql`status IN ('Pending','Approved','Active','Completed','Overdue','Rejected','Returned')`;

export const users = plms.table("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: appRoleEnum("role").notNull().default("loan_officer"),
  onboardingEmailSentAt: timestamp("onboarding_email_sent_at", { withTimezone: true }),
  // 0007
  mustChangePassword: boolean("must_change_password").notNull().default(false),
  passwordChangedAt: timestamp("password_changed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = plms.table(
  "sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("sessions_user_id_idx").on(table.userId)],
);

/** 0007 — database-backed login throttling, so the limit survives a restart. */
export const loginAttempts = plms.table(
  "login_attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    address: text("address").notNull().default("unknown"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("login_attempts_email_idx").on(table.email, table.createdAt.desc()),
    index("login_attempts_address_idx").on(table.address, table.createdAt.desc()),
  ],
);

export const customers = plms.table(
  "customers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    email: text("email").notNull().default(""),
    phone: text("phone").notNull().default(""),
    identification: text("identification").notNull().default(""),
    address: text("address").notNull().default(""),
    // 0006 — Market Women fields
    nickname: text("nickname"),
    dateOfBirth: date("date_of_birth"),
    ghanaCardNo: text("ghana_card_no"),
    digitalAddress: text("digital_address"),
    maritalStatus: text("marital_status"),
    dependantsCount: integer("dependants_count").default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  () => [
    check("customers_name_check", sql`length(trim(name)) > 1`),
    check("customers_marital_status_check", sql`marital_status IN ('Single','Married','Widowed')`),
  ],
);

export const marketProfiles = plms.table(
  "market_profiles",
  {
    customerId: uuid("customer_id")
      .primaryKey()
      .references(() => customers.id, { onDelete: "cascade" }),
    marketName: text("market_name").notNull(),
    stallNumber: text("stall_number"),
    stallLocation: text("stall_location"),
    productsSold: text("products_sold").notNull(),
    yearsInMarket: integer("years_in_market"),
    stallOwnership: text("stall_ownership"),
    marketDays: text("market_days"),
    dailySales: numeric("daily_sales", { precision: 14, scale: 2 }),
    weeklySales: numeric("weekly_sales", { precision: 14, scale: 2 }),
    weeklyProfit: numeric("weekly_profit", { precision: 14, scale: 2 }),
    hasOtherBusiness: boolean("has_other_business").notNull().default(false),
    otherBusinessDetails: text("other_business_details"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  () => [check("market_profiles_stall_ownership_check", sql`stall_ownership IN ('Own','Rent')`)],
);

export const loans = plms.table(
  "loans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reference: text("reference")
      .notNull()
      .unique()
      .default(sql`('LN-' || upper(substr(gen_random_uuid()::text, 1, 8)))`),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    principal: numeric("principal", { precision: 14, scale: 2 }).notNull(),
    interestRate: numeric("interest_rate", { precision: 7, scale: 2 }).notNull(),
    months: integer("months").notNull(),
    // 0004 dropped the GENERATED expression this column originally had, so it is writable:
    // approveLoanFn recomputes it from the approved amount.
    totalDue: numeric("total_due", { precision: 14, scale: 2 }).notNull().default("0"),
    paid: numeric("paid", { precision: 14, scale: 2 }).notNull().default("0"),
    status: text("status").notNull().default("Pending"),
    purpose: text("purpose").notNull().default(""),
    disbursedAt: date("disbursed_at"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // 0004
    currencyCode: text("currency_code").notNull().default("GHS"),
    interestMethod: text("interest_method").notNull().default("flat"),
    repaymentFrequency: text("repayment_frequency").notNull().default("monthly"),
    approvalRole: appRoleEnum("approval_role").notNull().default("loan_manager"),
    releaseRole: appRoleEnum("release_role").notNull().default("accounts_officer"),
    // 0006
    termWeeks: integer("term_weeks"),
    weeklyRepaymentAmount: numeric("weekly_repayment_amount", { precision: 14, scale: 2 }),
    previousLoan: boolean("previous_loan").notNull().default(false),
    previousLoanSource: text("previous_loan_source"),
    previousLoanCompleted: boolean("previous_loan_completed"),
    applicantDeclaration: boolean("applicant_declaration").notNull().default(false),
    applicantSignatureData: text("applicant_signature_data"),
    declarationDate: date("declaration_date"),
    officerName: text("officer_name"),
    officerVisitDate: date("officer_visit_date"),
    businessVerified: boolean("business_verified"),
    approvedAmount: numeric("approved_amount", { precision: 14, scale: 2 }),
    approvedWeeklyRepayment: numeric("approved_weekly_repayment", { precision: 14, scale: 2 }),
    officerSignatureData: text("officer_signature_data"),
    approvalDate: date("approval_date"),
  },
  (table) => [
    // 0007
    index("loans_customer_id_idx").on(table.customerId),
    index("loans_status_idx").on(table.status),
    check("loans_principal_check", sql`principal > 0`),
    check("loans_interest_rate_check", sql`interest_rate >= 0 AND interest_rate <= 100`),
    check("loans_months_check", sql`months BETWEEN 1 AND 120`),
    check("loans_paid_check", sql`paid >= 0`),
    check("loans_status_check", LOAN_STATUSES),
    check("loans_currency_code_check", sql`currency_code IN ('GHS','USD','GBP')`),
    check("loans_interest_method_check", sql`interest_method IN ('flat','reducing_balance')`),
    check(
      "loans_repayment_frequency_check",
      sql`repayment_frequency IN ('daily','weekly','biweekly','monthly')`,
    ),
    check("loans_approval_role_check", sql`approval_role IN ('loan_manager','management')`),
    check("loans_release_role_check", sql`release_role IN ('accounts_officer','management')`),
    // 0006 / 0007 — money integrity
    check(
      "loans_approved_amount_check",
      sql`approved_amount IS NULL OR (approved_amount > 0 AND approved_amount <= principal)`,
    ),
    check("loans_paid_within_total_due", sql`paid <= total_due`),
  ],
);

export const repayments = plms.table(
  "repayments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    loanId: uuid("loan_id")
      .notNull()
      .references(() => loans.id),
    amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
    paymentDate: date("payment_date")
      .notNull()
      .default(sql`current_date`),
    method: text("method").notNull().default("Bank transfer"),
    reference: text("reference").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("repayments_loan_id_idx").on(table.loanId),
    check("repayments_amount_check", sql`amount > 0`),
  ],
);

export const guarantors = plms.table(
  "guarantors",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    loanId: uuid("loan_id")
      .notNull()
      .references(() => loans.id, { onDelete: "cascade" }),
    fullName: text("full_name").notNull(),
    marketStallNo: text("market_stall_no"),
    phone: text("phone").notNull(),
    relationship: text("relationship").notNull(),
    signatureData: text("signature_data"),
    isPrimary: boolean("is_primary").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("guarantors_loan_id_idx").on(table.loanId),
    check(
      "guarantors_relationship_check",
      sql`relationship IN ('Fellow Trader','Family','Friend')`,
    ),
  ],
);

export const customerPhotos = plms.table(
  "customer_photos",
  {
    customerId: uuid("customer_id")
      .primaryKey()
      .references(() => customers.id, { onDelete: "cascade" }),
    mimeType: text("mime_type").notNull(),
    content: bytea("content").notNull(),
    uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  () => [
    check("customer_photos_mime_type_check", sql`mime_type IN ('image/jpeg', 'image/png')`),
  ],
);

export const documents = plms.table(
  "documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "cascade" }),
    loanId: uuid("loan_id").references(() => loans.id, { onDelete: "cascade" }),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    fileSize: integer("file_size").notNull(),
    content: bytea("content").notNull(),
    // 0007 made this nullable with ON DELETE SET NULL, so removing a staff member who had
    // uploaded documents no longer fails on a foreign key.
    uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("documents_customer_id_idx").on(table.customerId),
    index("documents_loan_id_idx").on(table.loanId),
    check(
      "documents_mime_type_check",
      sql`mime_type IN ('application/pdf', 'image/jpeg', 'image/png')`,
    ),
    check("documents_file_size_check", sql`file_size > 0 AND file_size <= 5242880`),
    check(
      "documents_customer_or_loan",
      sql`(customer_id IS NOT NULL AND loan_id IS NULL) OR (customer_id IS NULL AND loan_id IS NOT NULL)`,
    ),
  ],
);

export const activity = plms.table(
  "activity",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actor: uuid("actor").references(() => users.id),
    action: text("action").notNull(),
    entity: text("entity").notNull(),
    entityId: uuid("entity_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("activity_entity_idx").on(table.entity, table.entityId),
    index("activity_created_at_idx").on(table.createdAt.desc()),
  ],
);

export const smsLog = plms.table("sms_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  customerId: uuid("customer_id").references(() => customers.id),
  phone: text("phone").notNull(),
  message: text("message").notNull(),
  status: text("status").notNull(),
  detail: text("detail").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const workspaceSettings = plms.table(
  "workspace_settings",
  {
    singleton: boolean("singleton").primaryKey().default(true),
    currencyCode: text("currency_code").notNull().default("GHS"),
    interestMethod: text("interest_method").notNull().default("flat"),
    repaymentFrequency: text("repayment_frequency").notNull().default("monthly"),
    minTermMonths: integer("min_term_months").notNull().default(1),
    maxTermMonths: integer("max_term_months").notNull().default(120),
    approvalRole: appRoleEnum("approval_role").notNull().default("loan_manager"),
    releaseRole: appRoleEnum("release_role").notNull().default("accounts_officer"),
    smsEnabled: boolean("sms_enabled"),
    smsWebhookUrl: text("sms_webhook_url"),
    smsSenderName: text("sms_sender_name"),
    appBaseUrl: text("app_base_url").notNull().default("http://127.0.0.1:5173"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  () => [
    check("workspace_settings_singleton_check", sql`singleton`),
    check("workspace_settings_currency_code_check", sql`currency_code IN ('GHS','USD','GBP')`),
    check(
      "workspace_settings_interest_method_check",
      sql`interest_method IN ('flat','reducing_balance')`,
    ),
    check(
      "workspace_settings_repayment_frequency_check",
      sql`repayment_frequency IN ('daily','weekly','biweekly','monthly')`,
    ),
    check("workspace_settings_min_term_check", sql`min_term_months BETWEEN 1 AND 120`),
    check("workspace_settings_max_term_check", sql`max_term_months BETWEEN 1 AND 120`),
    check("min_max_term", sql`min_term_months <= max_term_months`),
  ],
);

// Type exports for use in application code.
export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Session = typeof sessions.$inferSelect;
export type LoginAttempt = typeof loginAttempts.$inferSelect;
export type Customer = typeof customers.$inferSelect;
export type NewCustomer = typeof customers.$inferInsert;
export type MarketProfile = typeof marketProfiles.$inferSelect;
export type NewMarketProfile = typeof marketProfiles.$inferInsert;
export type Loan = typeof loans.$inferSelect;
export type NewLoan = typeof loans.$inferInsert;
export type Repayment = typeof repayments.$inferSelect;
export type NewRepayment = typeof repayments.$inferInsert;
export type Guarantor = typeof guarantors.$inferSelect;
export type NewGuarantor = typeof guarantors.$inferInsert;
export type CustomerPhoto = typeof customerPhotos.$inferSelect;
export type Document = typeof documents.$inferSelect;
export type Activity = typeof activity.$inferSelect;
export type SmsLog = typeof smsLog.$inferSelect;
export type WorkspaceSettings = typeof workspaceSettings.$inferSelect;
