-- Market Women Loan Application Form - Extended Schema
-- Adds market profiles, guarantors, and officer approval fields.

-- 1. Extend customers table with Market Women specific fields
ALTER TABLE plms.customers
  ADD COLUMN IF NOT EXISTS nickname text,
  ADD COLUMN IF NOT EXISTS date_of_birth date,
  ADD COLUMN IF NOT EXISTS ghana_card_no text,
  ADD COLUMN IF NOT EXISTS digital_address text,
  ADD COLUMN IF NOT EXISTS marital_status text CHECK (marital_status IN ('Single','Married','Widowed')),
  ADD COLUMN IF NOT EXISTS dependants_count integer DEFAULT 0;

-- 2. Create market_profiles table for business information
CREATE TABLE IF NOT EXISTS plms.market_profiles (
  customer_id uuid PRIMARY KEY REFERENCES plms.customers(id) ON DELETE CASCADE,
  market_name text NOT NULL,
  stall_number text,
  stall_location text,
  products_sold text NOT NULL,
  years_in_market integer,
  stall_ownership text CHECK (stall_ownership IN ('Own','Rent')),
  market_days text,
  daily_sales numeric(14,2),
  weekly_sales numeric(14,2),
  weekly_profit numeric(14,2),
  has_other_business boolean NOT NULL DEFAULT false,
  other_business_details text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Create guarantors table.
-- relationship is NOT NULL: a guarantor with no stated relationship to the applicant is not a
-- usable record, and the application layer always supplies one.
CREATE TABLE IF NOT EXISTS plms.guarantors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id uuid NOT NULL REFERENCES plms.loans(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  market_stall_no text,
  phone text NOT NULL,
  relationship text NOT NULL CHECK (relationship IN ('Fellow Trader','Family','Friend')),
  signature_data text,
  is_primary boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS guarantors_loan_id_idx ON plms.guarantors(loan_id);

-- 4. Extend loans table with Market Women specific fields.
-- repayment_frequency is NOT listed here: migration 0004 already created it, so an
-- ADD COLUMN IF NOT EXISTS would be a silent no-op and leave 0004's CHECK — which excludes
-- 'daily' — in force. Step 5 widens that constraint instead.
ALTER TABLE plms.loans
  ADD COLUMN IF NOT EXISTS term_weeks integer,
  ADD COLUMN IF NOT EXISTS weekly_repayment_amount numeric(14,2),
  ADD COLUMN IF NOT EXISTS previous_loan boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS previous_loan_source text,
  ADD COLUMN IF NOT EXISTS previous_loan_completed boolean,
  ADD COLUMN IF NOT EXISTS applicant_declaration boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS applicant_signature_data text,
  ADD COLUMN IF NOT EXISTS declaration_date date,
  -- Officer approval fields
  ADD COLUMN IF NOT EXISTS officer_name text,
  ADD COLUMN IF NOT EXISTS officer_visit_date date,
  ADD COLUMN IF NOT EXISTS business_verified boolean,
  ADD COLUMN IF NOT EXISTS approved_amount numeric(14,2),
  ADD COLUMN IF NOT EXISTS approved_weekly_repayment numeric(14,2),
  ADD COLUMN IF NOT EXISTS officer_signature_data text,
  ADD COLUMN IF NOT EXISTS approval_date date;

-- 5. Allow the 'daily' repayment frequency on both tables.
-- ALTER COLUMN ... TYPE does not accept a CHECK clause, so the constraint is replaced
-- explicitly. Names are the ones Postgres generated for 0004's inline checks.
ALTER TABLE plms.loans
  DROP CONSTRAINT IF EXISTS loans_repayment_frequency_check;
ALTER TABLE plms.loans
  ADD CONSTRAINT loans_repayment_frequency_check
  CHECK (repayment_frequency IN ('daily','weekly','biweekly','monthly'));

ALTER TABLE plms.workspace_settings
  DROP CONSTRAINT IF EXISTS workspace_settings_repayment_frequency_check;
ALTER TABLE plms.workspace_settings
  ADD CONSTRAINT workspace_settings_repayment_frequency_check
  CHECK (repayment_frequency IN ('daily','weekly','biweekly','monthly'));

-- 6. An approved amount must be a real figure within the amount applied for.
ALTER TABLE plms.loans
  DROP CONSTRAINT IF EXISTS loans_approved_amount_check;
ALTER TABLE plms.loans
  ADD CONSTRAINT loans_approved_amount_check
  CHECK (approved_amount IS NULL OR (approved_amount > 0 AND approved_amount <= principal));
