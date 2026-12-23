import React, { useEffect, useState } from "react";
import { Calculator } from "lucide-react";
import { apiFetch, formatDate, formatMoney } from "../api";
import { useAuth } from "../context/AuthContext";
import { AlertBanner, PageHeader } from "../components/UI";

export default function CalculatorPage() {
  const { currency } = useAuth();
  const [form, setForm] = useState({
    principal_amount: "10000",
    monthly_interest_rupees: "1500",
    interest_rate_monthly: "15",
    duration_count: "1",
    interest_method: "interest_only",
    repayment_frequency: "monthly",
    custom_installment_amount: "",
  });
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handlePrincipalChange = (val) => {
    const p = Number(val || 0);
    const r = Number(form.interest_rate_monthly || 0);
    const rupees = p > 0 ? ((p * r) / 100).toFixed(2).replace(/\.00$/, "") : "0";
    setForm((prev) => ({ ...prev, principal_amount: val, monthly_interest_rupees: rupees }));
  };

  const handleRupeesChange = (val) => {
    const p = Number(form.principal_amount || 0);
    const rupees = Number(val || 0);
    const rate = p > 0 ? ((rupees / p) * 100).toFixed(3).replace(/\.?0+$/, "") : "0";
    setForm((prev) => ({ ...prev, monthly_interest_rupees: val, interest_rate_monthly: rate }));
  };

  const handleRateChange = (val) => {
    const p = Number(form.principal_amount || 0);
    const r = Number(val || 0);
    const rupees = p > 0 ? ((p * r) / 100).toFixed(2).replace(/\.00$/, "") : "0";
    setForm((prev) => ({ ...prev, interest_rate_monthly: val, monthly_interest_rupees: rupees }));
  };

  const compute = async () => {
    if (!form.principal_amount || Number(form.principal_amount) <= 0 || !form.duration_count) return;
    setLoading(true);
    setError("");
    try {
      const res = await apiFetch("/api/calculator/compute", {
        method: "POST",
        body: JSON.stringify({
          principal_amount: Number(form.principal_amount),
          interest_rate_monthly: Number(form.interest_rate_monthly || 0),
          duration_count: Number(form.duration_count || 1),
          interest_method: form.interest_method,
          repayment_frequency: form.repayment_frequency,
          custom_installment_amount: form.custom_installment_amount ? Number(form.custom_installment_amount) : null,
        }),
      });
      setResult(res);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(compute, 200);
    return () => clearTimeout(t);
  }, [form]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Monthly & Weekly Interest Calculator"
        subtitle="Enter loan amount and monthly interest (₹ or %) — automatically calculates monthly & weekly interest and full payoff amounts."
      />

      <AlertBanner type="error" message={error} onDismiss={() => setError("")} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
          <div className="flex items-center gap-2 font-bold text-sm text-slate-900 border-b border-slate-100 pb-3">
            <Calculator className="w-4 h-4 text-emerald-600" /> Quick Interest Calculator
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">Loan Amount ({currency})</label>
            <input
              type="number"
              min="1"
              step="100"
              value={form.principal_amount}
              onChange={(e) => handlePrincipalChange(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-base font-bold tabular-nums"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">Monthly Interest ({currency})</label>
              <input
                type="number"
                step="1"
                min="0"
                value={form.monthly_interest_rupees}
                onChange={(e) => handleRupeesChange(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-bold text-emerald-700 tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">Monthly Rate (%)</label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="100"
                value={form.interest_rate_monthly}
                onChange={(e) => handleRateChange(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">Collection Cycle</label>
            <select
              value={form.repayment_frequency}
              onChange={(e) => setForm({ ...form, repayment_frequency: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
            >
              <option value="monthly">Monthly Collection</option>
              <option value="weekly">Weekly Collection (Monthly ÷ 4)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">Repayment Style</label>
            <select
              value={form.interest_method}
              onChange={(e) =>
                setForm({
                  ...form,
                  interest_method: e.target.value,
                  duration_count: e.target.value === "interest_only" ? "1" : form.duration_count === "1" ? "6" : form.duration_count,
                })
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
            >
              <option value="interest_only">Pay Interest &amp; Extend (or Full Payoff)</option>
              <option value="flat">Equal Installments (Principal + Interest)</option>
            </select>
          </div>

          {form.interest_method !== "interest_only" && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                  {form.repayment_frequency === "weekly" ? "Weeks" : "Months"}
                </label>
                <input
                  type="number"
                  min="1"
                  max="360"
                  value={form.duration_count}
                  onChange={(e) => setForm({ ...form, duration_count: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">Custom Amount</label>
                <input
                  type="number"
                  min="1"
                  value={form.custom_installment_amount}
                  onChange={(e) => setForm({ ...form, custom_installment_amount: e.target.value })}
                  placeholder="Auto"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm tabular-nums"
                />
              </div>
            </div>
          )}
        </div>

        {/* Output */}
        <div className="lg:col-span-8 space-y-5">
          {result && (
            <>
              <div className="bg-[#0B162C] text-white rounded-2xl p-5 shadow-xs">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-sm font-bold">Automatic Calculation Breakdown</span>
                  {loading && <span className="text-xs text-slate-300">Updating...</span>}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-white/10 rounded-xl p-3">
                    <div className="text-[11px] text-slate-300">Monthly Interest</div>
                    <div className="text-lg font-bold text-emerald-300 tabular-nums mt-1">
                      {formatMoney(result.selected.monthly_interest, currency)}
                    </div>
                  </div>
                  <div className="bg-white/10 rounded-xl p-3">
                    <div className="text-[11px] text-slate-300">Weekly Interest (÷ 4)</div>
                    <div className="text-lg font-bold text-emerald-300 tabular-nums mt-1">
                      {formatMoney(result.selected.weekly_interest, currency)}
                    </div>
                  </div>
                  <div className="bg-white/10 rounded-xl p-3">
                    <div className="text-[11px] text-slate-300">1 Month Full Payoff</div>
                    <div className="text-lg font-bold tabular-nums mt-1">
                      {formatMoney(result.selected.full_payoff_1_month, currency)}
                    </div>
                  </div>
                  <div className="bg-white/10 rounded-xl p-3">
                    <div className="text-[11px] text-slate-300">1 Week Full Payoff</div>
                    <div className="text-lg font-bold tabular-nums mt-1">
                      {formatMoney(result.selected.full_payoff_1_week, currency)}
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 font-bold text-sm text-slate-900">
                  Payment Schedule ({form.repayment_frequency === "weekly" ? "Weekly" : "Monthly"})
                </div>
                <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
                  <table className="w-full text-xs sm:text-sm">
                    <thead className="bg-slate-50 text-slate-500 text-xs uppercase sticky top-0">
                      <tr>
                        <th className="text-left px-4 py-2.5">#</th>
                        <th className="text-left px-4 py-2.5">Due Date</th>
                        <th className="text-right px-4 py-2.5">Principal</th>
                        <th className="text-right px-4 py-2.5">Interest</th>
                        <th className="text-right px-4 py-2.5">Total Due</th>
                        <th className="text-right px-4 py-2.5">Remaining</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {result.selected.schedule.map((row) => (
                        <tr key={row.installment_number} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5 font-mono">{row.installment_number}</td>
                          <td className="px-4 py-2.5 whitespace-nowrap">{formatDate(row.due_date)}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums">{formatMoney(row.principal_due, currency)}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-emerald-700">{formatMoney(row.interest_due, currency)}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums font-bold">{formatMoney(row.total_due, currency)}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-slate-600">{formatMoney(row.closing_principal, currency)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
