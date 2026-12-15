import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { currency, isRepaymentFrequency } from "@/lib/plms/model";

function isStallOwnership(value: string): value is "Own" | "Rent" {
  return value === "Own" || value === "Rent";
}
import type { StepProps } from "./market-women-state";

// Steps 1-3: loan details, market and business information, sales and income.
// State lives in the parent form, which owns validation and submission; these render only.
export function MarketWomenStepsEarly({ step, form, update, store, calculated }: StepProps) {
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
              Duration (form.months)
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
            <label className="field">
              Term (weeks) <span className="text-xs text-muted-foreground">(for daily/weekly)</span>
              <input
                type="number"
                min="1"
                max="520"
                value={form.termWeeks}
                onChange={(e) => update({ termWeeks: Number(e.target.value) })}
              />
            </label>
            <label className="field">
              Expected weekly repayment (GH₵)
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.weeklyRepaymentAmount}
                onChange={(e) => update({ weeklyRepaymentAmount: Number(e.target.value) })}
              />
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
