import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { currency, isRepaymentFrequency, type RepaymentFrequency } from "@/lib/plms/model";

function isStallOwnership(value: string): value is "Own" | "Rent" {
  return value === "Own" || value === "Rent";
}

const FREQUENCY_WORDS: Record<RepaymentFrequency, { unit: string; label: string }> = {
  daily: { unit: "Daily", label: "daily" },
  weekly: { unit: "Weekly", label: "weekly" },
  biweekly: { unit: "Fortnightly", label: "fortnightly" },
  monthly: { unit: "Monthly", label: "monthly" },
};

function frequencyUnit(frequency: RepaymentFrequency) {
  return FREQUENCY_WORDS[frequency].unit;
}

function frequencyLabel(frequency: RepaymentFrequency) {
  return FREQUENCY_WORDS[frequency].label;
}
import type { StepProps } from "./market-women-state";

// Steps 1-3: loan details, market and business information, sales and income.
// State lives in the parent form, which owns validation and submission; these render only.
export function MarketWomenStepsEarly({
  step,
  form,
  update,
  store,
  calculated,
  lockCustomer = false,
}: StepProps) {
  switch (step) {
    case 1:
      return (
        <div className="space-y-5">
          <label className="field">
            Customer
            <select
              name="customer"
              required
              defaultValue=""
              disabled={lockCustomer}
              value={form.customerId}
              onChange={(e) => update({ customerId: e.target.value })}
            >
              <option value="" disabled>
                Select a customer
              </option>
              {store.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            {lockCustomer && (
              <span className="text-xs text-muted-foreground">
                The customer cannot be changed on a correction. Lending to someone else is a new
                application.
              </span>
            )}
          </label>
          <div className="form-grid">
            <label className="field">
              Loan amount ({store.settings.currencyCode})
              <input
                type="number"
                min="0.01"
                max="999999999999"
                step="0.01"
                required
                value={form.principal}
                onChange={(e) => update({ principal: Number(e.target.value) })}
              />
            </label>
            <label className="field">
              {store.settings.interestMethod === "flat"
                ? "Flat interest (%)"
                : "Annual interest form.rate (%)"}
              <input
                type="number"
                min="0"
                max="100"
                step="0.01"
                required
                value={form.rate}
                onChange={(e) => update({ rate: Number(e.target.value) })}
              />
            </label>
            <label className="field">
              Duration (months)
              <input
                type="number"
                min={store.settings.minTermMonths}
                max={store.settings.maxTermMonths}
                required
                value={form.months}
                onChange={(e) => update({ months: Number(e.target.value) })}
              />
            </label>
            <label className="field">
              Repayment frequency
              <Select
                value={form.repaymentFrequency}
                onValueChange={(v) => {
                  if (isRepaymentFrequency(v)) update({ repaymentFrequency: v });
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="daily">Daily</SelectItem>
                  <SelectItem value="weekly">Weekly</SelectItem>
                  <SelectItem value="biweekly">Biweekly</SelectItem>
                  <SelectItem value="monthly">Monthly</SelectItem>
                </SelectContent>
              </Select>
            </label>
            {/* Both are read-only: they are the schedule, not extra questions. The server
                derives the same two numbers on submit, so what is shown here is what is
                stored. They fill in the moment an amount, rate and term are present. */}
            <label className="field">
              Number of instalments
              <input
                readOnly
                tabIndex={-1}
                value={calculated ? String(calculated.periodCount) : "—"}
                className="bg-muted/60"
              />
              <span className="text-xs text-muted-foreground">
                {frequencyUnit(form.repaymentFrequency)} payments over {form.months} months
              </span>
            </label>
            <label className="field">
              Expected {frequencyLabel(form.repaymentFrequency)} repayment (GH₵)
              <input
                readOnly
                tabIndex={-1}
                value={calculated ? calculated.instalment.toFixed(2) : "—"}
                className="bg-muted/60"
              />
              <span className="text-xs text-muted-foreground">
                {calculated
                  ? `${currency(calculated.total, store.settings.currencyCode)} total over ${String(calculated.periodCount)} payments`
                  : "Enter the amount, rate and term"}
              </span>
            </label>
            <label className="field sm:col-span-2">
              Purpose
              <input
                name="form.purpose"
                required
                placeholder="e.g. To buy tomatoes in bulk, To expand business"
                value={form.purpose}
                onChange={(e) => update({ purpose: e.target.value })}
              />
            </label>
          </div>
          {calculated && (
            <div className="space-y-2 rounded-md bg-accent p-4 text-xs">
              <div className="flex justify-between text-muted-foreground">
                <span>Total interest</span>
                <span>{currency(calculated.interest, store.settings.currencyCode)}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Total repayment</span>
                <span>{currency(calculated.total, store.settings.currencyCode)}</span>
              </div>
              <div className="flex justify-between border-t border-primary/15 pt-2 font-semibold text-primary">
                <span>
                  {form.repaymentFrequency === "monthly"
                    ? "Monthly"
                    : form.repaymentFrequency === "biweekly"
                      ? "Biweekly"
                      : form.repaymentFrequency === "weekly"
                        ? "Weekly"
                        : "Daily"}{" "}
                  instalment
                </span>
                <span>{currency(calculated.instalment, store.settings.currencyCode)}</span>
              </div>
            </div>
          )}
        </div>
      );
    case 2:
      return (
        <div className="space-y-5">
          <div className="form-grid">
            <label className="field">
              Name of market
              <input
                placeholder="e.g. Makola Market, Madina Market, Kaneshie Market"
                value={form.marketName}
                onChange={(e) => update({ marketName: e.target.value })}
              />
            </label>
            <label className="field">
              Stall/Shop number
              <input
                placeholder="e.g. A-12, Block B"
                value={form.stallNumber}
                onChange={(e) => update({ stallNumber: e.target.value })}
              />
            </label>
            <label className="field">
              Location of stall in market
              <input
                placeholder="e.g. Near main entrance, Row 3"
                value={form.stallLocation}
                onChange={(e) => update({ stallLocation: e.target.value })}
              />
            </label>
            <label className="field">
              What do you sell?
              <input
                placeholder="e.g. Tomatoes, Cloth, Fish, Provisions"
                value={form.productsSold}
                onChange={(e) => update({ productsSold: e.target.value })}
              />
            </label>
            <label className="field">
              Years in this market
              <input
                type="number"
                min="0"
                max="100"
                value={form.yearsInMarket}
                onChange={(e) => update({ yearsInMarket: Number(e.target.value) })}
              />
            </label>
            <label className="field">
              Stall ownership
              <Select
                value={form.stallOwnership}
                onValueChange={(v) => {
                  if (isStallOwnership(v)) update({ stallOwnership: v });
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Own">Own</SelectItem>
                  <SelectItem value="Rent">Rent</SelectItem>
                </SelectContent>
              </Select>
            </label>
            <label className="field">
              Market days
              <Select value={form.marketDays} onValueChange={(v) => update({ marketDays: v })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Every Day">Every Day</SelectItem>
                  <SelectItem value="Mondays Only">Mondays Only</SelectItem>
                  <SelectItem value="Weekends Only">Weekends Only</SelectItem>
                  <SelectItem value="Other">Other</SelectItem>
                </SelectContent>
              </Select>
            </label>
          </div>
        </div>
      );
    case 3:
      return (
        <div className="space-y-5">
          <div className="form-grid">
            <label className="field">
              Daily sales (GH₵)
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.dailySales}
                onChange={(e) => update({ dailySales: Number(e.target.value) })}
              />
            </label>
            <label className="field">
              Weekly sales (GH₵)
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.weeklySales}
                onChange={(e) => update({ weeklySales: Number(e.target.value) })}
              />
            </label>
            <label className="field">
              Weekly profit (GH₵)
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.weeklyProfit}
                onChange={(e) => update({ weeklyProfit: Number(e.target.value) })}
              />
            </label>
          </div>
          <div className="space-y-3">
            <label className="flex items-center gap-3">
              <Checkbox
                checked={form.hasOtherBusiness}
                onCheckedChange={(checked) => {
                  if (checked === true) update({ hasOtherBusiness: true });
                  else if (checked === false) update({ hasOtherBusiness: false });
                }}
              />
              <span>Do you have other business apart from market?</span>
            </label>
            {form.hasOtherBusiness && (
              <label className="field">
                Other business details
                <Textarea
                  placeholder="Describe your other business"
                  value={form.otherBusinessDetails}
                  onChange={(e) => update({ otherBusinessDetails: e.target.value })}
                />
              </label>
            )}
          </div>
        </div>
      );
    default:
      return null;
  }
}
