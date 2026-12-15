import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Separator } from "@/components/ui/separator";
import { currency, roleNames, isGuarantorRelationship } from "@/lib/plms/model";
import type { StepProps } from "./market-women-state";

// Steps 4-6: guarantor, declaration, and the review panel shown before submission.
export function MarketWomenStepsLate({
  step,
  form,
  update,
  guarantors,
  setGuarantors,
  store,
  calculated,
}: StepProps) {
  switch (step) {
    case 4:
      return (
        <div className="space-y-5">
          <h4 className="font-medium">Primary Guarantor (Required)</h4>
          <div className="space-y-4 border rounded-lg p-4">
            {guarantors.slice(0, 1).map((g, idx) => (
              <div key={idx} className="space-y-3">
                <div className="form-grid">
                  <label className="field">
                    Guarantor full name
                    <input
                      required
                      value={g.full_name}
                      onChange={(e) =>
                        setGuarantors((prev) =>
                          prev.map((gg, i) =>
                            i === idx ? { ...gg, full_name: e.target.value } : gg,
                          ),
                        )
                      }
                    />
                  </label>
                  <label className="field">
                    Guarantor market/stall no.
                    <input
                      value={g.market_stall_no}
                      onChange={(e) =>
                        setGuarantors((prev) =>
                          prev.map((gg, i) =>
                            i === idx ? { ...gg, market_stall_no: e.target.value } : gg,
                          ),
                        )
                      }
                    />
                  </label>
                  <label className="field">
                    Guarantor phone number
                    <input
                      type="tel"
                      required
                      value={g.phone}
                      onChange={(e) =>
                        setGuarantors((prev) =>
                          prev.map((gg, i) => (i === idx ? { ...gg, phone: e.target.value } : gg)),
                        )
                      }
                    />
                  </label>
                  <label className="field">
                    Relationship
                    <Select
                      value={g.relationship}
                      onValueChange={(v) => {
                        if (!isGuarantorRelationship(v)) return;
                        setGuarantors((prev) =>
                          prev.map((gg, i) => (i === idx ? { ...gg, relationship: v } : gg)),
                        );
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Fellow Trader">Fellow Trader</SelectItem>
                        <SelectItem value="Family">Family</SelectItem>
                        <SelectItem value="Friend">Friend</SelectItem>
                      </SelectContent>
                    </Select>
                  </label>
                </div>
                <label className="field">
                  Signature / Thumbprint (base64 or text)
                  <Textarea
                    placeholder="Enter signature data or thumbprint reference"
                    value={g.signature_data}
                    onChange={(e) =>
                      setGuarantors((prev) =>
                        prev.map((gg, i) =>
                          i === idx ? { ...gg, signature_data: e.target.value } : gg,
                        ),
                      )
                    }
                  />
                </label>
              </div>
            ))}
          </div>

          <Separator />
          <h4 className="font-medium">Previous Loan History</h4>
          <div className="space-y-3">
            <label className="flex items-center gap-3">
              <Checkbox
                checked={form.previousLoan}
                onCheckedChange={(checked) => {
                  if (checked === true) update({ previousLoan: true });
                  else if (checked === false) update({ previousLoan: false });
                }}
              />
              <span>Have you taken a loan before?</span>
            </label>
            {form.previousLoan && (
              <div className="form-grid ml-6">
                <label className="field">
                  From where?
                  <input
                    value={form.previousLoanSource}
                    onChange={(e) => update({ previousLoanSource: e.target.value })}
                  />
                </label>
                <label className="flex items-center gap-3">
                  <Checkbox
                    checked={form.previousLoanCompleted}
                    onCheckedChange={(checked) => {
                      if (checked === true) update({ previousLoanCompleted: true });
                      else if (checked === false) update({ previousLoanCompleted: false });
                    }}
                  />
                  <span>Did you finish paying it?</span>
                </label>
              </div>
            )}
          </div>
        </div>
      );
    case 5:
      return (
        <div className="space-y-5">
          <div className="rounded-md bg-muted p-4 text-sm space-y-2">
            <p className="font-medium">Declaration by Applicant</p>
            <p>
              I confirm that all the information I have given is true. I promise to pay back the
              loan on time as agreed. I understand that if I do not pay, my guarantor will be asked
              to pay.
            </p>
          </div>
          <div className="space-y-3">
            <label className="flex items-start gap-3">
              <Checkbox
                checked={form.applicantDeclaration}
                onCheckedChange={(checked) => {
                  if (checked === true) update({ applicantDeclaration: true });
                  else if (checked === false) update({ applicantDeclaration: false });
                }}
              />
              <div className="pt-1 text-sm">
                I confirm that all the information I have given is true. I promise to pay back the
                loan on time as agreed. I understand that if I do not pay, my guarantor will be
                asked to pay.
              </div>
            </label>
            <label className="field">
              Applicant signature / thumbprint
              <Textarea
                placeholder="Enter signature data or thumbprint reference"
                value={form.applicantSignatureData}
                onChange={(e) => update({ applicantSignatureData: e.target.value })}
              />
            </label>
            <label className="field">
              Date
              <input
                type="date"
                value={form.declarationDate}
                onChange={(e) => update({ declarationDate: e.target.value })}
              />
            </label>
          </div>
        </div>
      );
    case 6:
      return (
        <div className="space-y-5">
          <h4 className="font-medium">Review Your Application</h4>
          <dl className="grid grid-cols-2 gap-4 rounded-md bg-secondary p-4 text-xs">
            {[
              ["Customer", store.customers.find((c) => c.id === form.customerId)?.name ?? "—"],
              ["Loan amount", currency(form.principal, store.settings.currencyCode)],
              ["Interest form.rate", `${form.rate}%`],
              ["Term", `${form.months} form.months`],
              ["Repayment frequency", form.repaymentFrequency],
              [
                "Total repayment",
                calculated ? currency(calculated.total, store.settings.currencyCode) : "—",
              ],
              [
                "Instalment",
                calculated ? currency(calculated.instalment, store.settings.currencyCode) : "—",
              ],
              ["Purpose", form.purpose],
              ["Market", form.marketName],
              ["Products sold", form.productsSold],
              ["Daily sales", currency(form.dailySales, store.settings.currencyCode)],
              ["Weekly profit", currency(form.weeklyProfit, store.settings.currencyCode)],
              ["Guarantor", guarantors[0]?.full_name ?? "—"],
              ["Previous loan", form.previousLoan ? "Yes" : "No"],
              ["Declaration", form.applicantDeclaration ? "Confirmed" : "Not confirmed"],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="mt-1 font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-muted-foreground">
            By submitting, this application will be sent to the{" "}
            {roleNames[store.settings.approvalRole]} for approval.
          </p>
        </div>
      );
    default:
      return null;
  }
}
