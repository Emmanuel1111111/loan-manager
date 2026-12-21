import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getIdentityFn, getRecordsFn, addCustomerFn, changePasswordFn } from "./server";
import {
  addLoanFn,
  payLoanFn,
  transitionLoanFn,
  addGuarantorFn,
  getGuarantorsFn,
  approveLoanFn,
} from "./loans.functions";
import { returnLoanFn, resubmitLoanFn } from "./loan-returns.functions";
import {
  updateReturnedApplicationFn,
  type ReturnedApplicationInput,
} from "./loan-application.functions";
import { saveMarketProfileFn } from "./market-profile.functions";
import { getWorkspaceSettingsFn, saveWorkspaceSettingsFn } from "./settings.functions";
import {
  DEFAULT_WORKSPACE_SETTINGS,
  isGuarantorRelationship,
  isStatus,
  validPayment,
  type EditableWorkspaceSettings,
  type Customer,
  type Loan,
  type Repayment,
  type Role,
  type WorkspaceSettings,
  type Guarantor,
  type GuarantorRelationship,
} from "./model";

/**
 * The application an officer may correct while a loan is Returned.
 *
 * This is the whole application, not only its terms: a reviewer returns a loan over sales
 * figures or a missing guarantor at least as often as over the amount.
 */
export type ReturnedLoanEdit = ReturnedApplicationInput;

interface Records {
  customers: Customer[];
  loans: Loan[];
  repayments: Repayment[];
}

type NewLoan = Pick<Loan, "customer_id" | "principal" | "interest_rate" | "months" | "purpose"> &
  Partial<
    Pick<
      Loan,
      | "repayment_frequency"
      | "term_weeks"
      | "weekly_repayment_amount"
      | "previous_loan"
      | "previous_loan_source"
      | "previous_loan_completed"
      | "applicant_declaration"
      | "applicant_signature_data"
      | "declaration_date"
    >
  > & {
    guarantors?: {
      full_name: string;
      market_stall_no?: string;
      phone: string;
      relationship: GuarantorRelationship;
      signature_data?: string;
      is_primary?: boolean;
    }[];
  };

interface MarketProfileDraft {
  customer_id: string;
  market_name: string;
  stall_number?: string;
  stall_location?: string;
  products_sold: string;
  years_in_market?: number;
  stall_ownership?: "Own" | "Rent";
  market_days?: string;
  daily_sales?: number;
  weekly_sales?: number;
  weekly_profit?: number;
  has_other_business?: boolean;
  other_business_details?: string;
}

interface ApprovalDraft {
  id: string;
  officer_name: string;
  officer_visit_date: string;
  business_verified: boolean;
  approved_amount: number;
  officer_signature_data?: string;
  approval_date?: string;
}

interface Store extends Records {
  email: string | null;
  role: Role | null;
  authenticated: boolean;
  mustChangePassword: boolean;
  loading: boolean;
  error: string | null;
  today: string;
  settings: WorkspaceSettings;
  updateSettings: (settings: EditableWorkspaceSettings) => Promise<void>;
  addCustomer: (
    data: Omit<Customer, "id" | "created_at">,
    id?: string,
    photo?: { base64: string; mimeType: string },
  ) => Promise<void>;
  addLoan: (data: NewLoan) => Promise<{ id: string; reference: string }>;
  transition: (id: string, status: string) => Promise<void>;
  returnLoan: (id: string, reason: string) => Promise<void>;
  updateReturnedLoan: (data: ReturnedLoanEdit) => Promise<void>;
  resubmitLoan: (id: string) => Promise<void>;
  pay: (
    id: string,
    amount: number,
    date: string,
    method: string,
    reference: string,
  ) => Promise<void>;
  addGuarantor: (
    data: Omit<Guarantor, "id" | "created_at" | "loan_id">,
    loanId: string,
  ) => Promise<void>;
  getGuarantors: (loanId: string) => Promise<Guarantor[]>;
  approveLoan: (data: ApprovalDraft) => Promise<{ total_due: number; instalment: number }>;
  saveMarketProfile: (data: MarketProfileDraft) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
}

const Context = createContext<Store | null>(null);
const EMPTY_RECORDS: Records = { customers: [], loans: [], repayments: [] };

// Read once at module load, not during render: reading the clock while rendering is impure and
// made every render produce a different value. It is only the fallback shown before the first
// load returns, after which the server's own date takes over.
const BROWSER_TODAY = new Date().toISOString().slice(0, 10);

// Neither of these touches provider state, so they live at module scope rather than being
// rebuilt on every render.
async function getGuarantors(loanId: string): Promise<Guarantor[]> {
  const rows = await getGuarantorsFn({ data: { loan_id: loanId } });
  return rows.map((row) => ({
    ...row,
    // The column has a CHECK constraint, so the guard only restates for the type system what
    // the database already enforces.
    relationship: isGuarantorRelationship(row.relationship) ? row.relationship : "Fellow Trader",
    market_stall_no: row.market_stall_no ?? "",
    signature_data: row.signature_data ?? "",
  }));
}

async function saveMarketProfile(data: MarketProfileDraft) {
  await saveMarketProfileFn({ data });
}

export function PlmsProvider({ children }: { children: ReactNode }) {
  const [identity, setIdentity] = useState<{
    id: string;
    email: string;
    mustChangePassword: boolean;
  } | null>(null);
  const [ready, setReady] = useState(false);
  const queryClient = useQueryClient();
  useEffect(() => {
    let alive = true;
    getIdentityFn()
      .then((user) => {
        if (alive) {
          setIdentity(
            user
              ? {
                  id: user.id,
                  email: user.email,
                  mustChangePassword: user.mustChangePassword,
                }
              : null,
          );
          setReady(true);
        }
      })
      .catch(() => {
        if (alive) setReady(true);
      });
    return () => {
      alive = false;
    };
  }, []);
  // Root owns the sole auth subscription and signals identity changes through query invalidation.
  const identityQuery = useQuery({
    queryKey: ["identity"],
    queryFn: async () => {
      const user = await getIdentityFn();
      return user
        ? { id: user.id, email: user.email, mustChangePassword: user.mustChangePassword }
        : null;
    },
    enabled: ready,
  });
  const user = identityQuery.data === undefined ? identity : identityQuery.data;
  const settingsQuery = useQuery({
    queryKey: ["workspace-settings", user?.id],
    queryFn: () => getWorkspaceSettingsFn(),
    enabled: !!user,
  });
  const query = useQuery({
    queryKey: ["plms", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const data = await getRecordsFn();
      const loans: Loan[] = data.loans.map((row) => {
        if (!isStatus(row.status)) throw new Error("Invalid loan status");
        return { ...row, status: row.status };
      });
      return {
        customers: data.customers,
        loans,
        repayments: data.repayments,
        role: data.role,
        today: data.today,
      };
    },
  });
  const records = query.data ?? EMPTY_RECORDS;
  // The server's own date, so arrears and date bounds agree with what it will accept. Falling
  // back to the browser clock only matters before the first load completes.
  const today = query.data?.today ?? BROWSER_TODAY;

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ["plms"] });
  }
  async function addCustomer(
    data: Omit<Customer, "id" | "created_at">,
    id?: string,
    photo?: { base64: string; mimeType: string },
  ) {
    await addCustomerFn({
      data: {
        ...data,
        id,
        ...(photo
          ? { profilePhotoBase64: photo.base64, profilePhotoMimeType: photo.mimeType }
          : {}),
      },
    });
    await refresh();
  }
  async function addLoan(data: NewLoan) {
    const created = await addLoanFn({ data });
    await refresh();
    return { id: created.id, reference: created.reference };
  }
  async function transition(id: string, status: string) {
    await transitionLoanFn({ data: { id, status } });
    await refresh();
  }
  async function returnLoan(id: string, reason: string) {
    await returnLoanFn({ data: { id, reason } });
    await refresh();
  }
  async function updateReturnedLoan(data: ReturnedLoanEdit) {
    await updateReturnedApplicationFn({ data });
    await refresh();
  }
  async function resubmitLoan(id: string) {
    await resubmitLoanFn({ data: { id } });
    await refresh();
  }
  async function pay(id: string, amount: number, date: string, method: string, reference: string) {
    // These bounds are also enforced on the server; checking here keeps the message immediate.
    const loan = records.loans.find((l) => l.id === id);
    if (!loan || !validPayment(loan, amount))
      throw new Error("Payment cannot exceed the outstanding balance.");
    if (date > today || (loan.disbursed_at && date < loan.disbursed_at))
      throw new Error("Choose a date between disbursement and today.");
    await payLoanFn({ data: { loan_id: id, amount, date, method, reference } });
    await refresh();
  }
  async function addGuarantor(
    data: Omit<Guarantor, "id" | "created_at" | "loan_id">,
    loanId: string,
  ) {
    await addGuarantorFn({ data: { ...data, loan_id: loanId } });
    await refresh();
  }
  async function approveLoan(data: ApprovalDraft) {
    const result = await approveLoanFn({ data });
    await refresh();
    return result;
  }
  async function changePassword(currentPassword: string, newPassword: string) {
    await changePasswordFn({ data: { currentPassword, newPassword } });
    await queryClient.invalidateQueries({ queryKey: ["identity"] });
  }
  async function updateSettings(settings: EditableWorkspaceSettings) {
    const updated = await saveWorkspaceSettingsFn({ data: settings });
    queryClient.setQueryData(["workspace-settings", user?.id], updated);
  }
  return (
    <Context.Provider
      value={{
        ...records,
        email: user?.email ?? null,
        role: query.data?.role ?? null,
        authenticated: !!user,
        mustChangePassword: user?.mustChangePassword ?? false,
        loading: !ready || (!!user && (query.isPending || settingsQuery.isPending)),
        error: query.error?.message ?? settingsQuery.error?.message ?? null,
        today,
        settings: settingsQuery.data ?? DEFAULT_WORKSPACE_SETTINGS,
        updateSettings,
        addCustomer,
        addLoan,
        transition,
        returnLoan,
        updateReturnedLoan,
        resubmitLoan,
        pay,
        addGuarantor,
        getGuarantors,
        approveLoan,
        saveMarketProfile,
        changePassword,
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function usePlms() {
  const store = useContext(Context);
  if (!store) throw new Error("PLMS provider missing");
  return store;
}
