import React, { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Calculator, CheckCircle2 } from "lucide-react";
import { apiFetch, formatDate, formatMoney } from "../api";
import { useAuth } from "../context/AuthContext";
import { AlertBanner, PageHeader } from "../components/UI";

export default function CreateLoanPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { currency } = useAuth();

  const todayStr = new Date().toISOString().slice(0, 10);
  const addDaysStr = (days) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  };
  const nextMonthDate = new Date();
  nextMonthDate.setMonth(nextMonthDate.getMonth() + 1);
  const nextMonthStr = nextMonthDate.toISOString().slice(0, 10);

  const computeNextFromIssue = (issueStr, freq) => {
    if (!issueStr) return nextMonthStr;
    const parts = issueStr.split("-").map(Number);
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    if (freq === "weekly") {
      d.setDate(d.getDate() + 7);
    } else {
      const targetDay = parts[2];
      d.setMonth(d.getMonth() + 1);
      if (d.getDate() !== targetDay) {
        d.setDate(0);
      }
    }
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };

  const [borrowers, setBorrowers] = useState([]);
  const [form, setForm] = useState({
    borrower_id: searchParams.get("borrowerId") || "",
    principal_amount: "10000",
    monthly_interest_rupees: "1500",
    interest_rate_monthly: "15",
    interest_method: "interest_only", // interest_only | flat | reducing
    repayment_frequency: "monthly", // monthly | weekly
    duration_count: "1",
    issue_date: todayStr,
    first_repayment_date: nextMonthStr,
    payment_due_day: String(nextMonthDate.getDate()),
    custom_installment_amount: "",
    past_periods_paid: "0",
    past_payment_method: "Cash",
    notes: "",
  });

  const [preview, setPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    apiFetch("/api/borrowers?status=active")
      .then((list) => {
        setBorrowers(list);
        if (!form.borrower_id && list.length > 0) {
          setForm((prev) => ({ ...prev, borrower_id: String(list[0].id) }));
        }
      })
      .catch((e) => setError(e.message));
  }, []);

  // Sync Principal / Monthly Interest ₹ / Monthly Rate % cleanly
  const handlePrincipalChange = (val) => {
    const p = Number(val || 0);
    const r = Number(form.interest_rate_monthly || 0);
    const rupees = p > 0 ? ((p * r) / 100).toFixed(2).replace(/\.00$/, "") : "0";
    setForm((prev) => ({ ...prev, principal_amount: val, monthly_interest_rupees: rupees }));
  };

  const handleInterestRupeesChange = (val) => {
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

  const handleFrequencyChange = (freq) => {
    const nextDue = computeNextFromIssue(form.issue_date, freq);
    const dueDay = Number(nextDue.split("-")[2]);
    setForm((prev) => ({
      ...prev,
      repayment_frequency: freq,
      first_repayment_date: nextDue,
      payment_due_day: String(dueDay),
    }));
  };

  const handleIssueDateChange = (newIssueDate) => {
    const nextDue = computeNextFromIssue(newIssueDate, form.repayment_frequency);
    const dueDay = nextDue ? Number(nextDue.split("-")[2]) : 1;
    setForm((prev) => ({
      ...prev,
      issue_date: newIssueDate,
      first_repayment_date: nextDue,
      payment_due_day: String(dueDay),
    }));
  };

  const handleMethodChange = (method) => {
    setForm((prev) => ({
      ...prev,
      interest_method: method,
      duration_count: method === "interest_only" ? "1" : prev.duration_count === "1" ? "6" : prev.duration_count,
      custom_installment_amount: "",
    }));
  };

  const runPreview = async () => {
    if (!form.principal_amount || Number(form.principal_amount) <= 0 || !form.duration_count) return;
    setPreviewLoading(true);
    setError("");
    try {
      const res = await apiFetch("/api/loans/preview", {
        method: "POST",
        body: JSON.stringify({
          principal_amount: Number(form.principal_amount),
          interest_rate_monthly: Number(form.interest_rate_monthly || 0),
          duration_count: Number(form.duration_count || 1),
          interest_method: form.interest_method,
          repayment_frequency: form.repayment_frequency,
          first_repayment_date: form.first_repayment_date || null,
          payment_due_day: Number(form.payment_due_day || 1),
          custom_installment_amount: form.custom_installment_amount ? Number(form.custom_installment_amount) : null,
        }),
      });
      setPreview(res);
    } catch (e) {
      setError(e.message);
    } finally {
      setPreviewLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(runPreview, 250);
    return () => clearTimeout(t);
  }, [
    form.principal_amount,
    form.interest_rate_monthly,
    form.duration_count,
    form.interest_method,
    form.repayment_frequency,
    form.first_repayment_date,
    form.payment_due_day,
    form.custom_installment_amount,
  ]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const created = await apiFetch("/api/loans", {
        method: "POST",
        body: JSON.stringify({
          borrower_id: Number(form.borrower_id),
          principal_amount: Number(form.principal_amount),
          issue_date: form.issue_date,
          interest_rate_monthly: Number(form.interest_rate_monthly),
          interest_method: form.interest_method,
          repayment_frequency: form.repayment_frequency,
          duration_count: Number(form.duration_count || 1),
          first_repayment_date: form.first_repayment_date,
          payment_due_day: Number(form.payment_due_day),
          custom_installment_amount: form.custom_installment_amount ? Number(form.custom_installment_amount) : null,
          processing_fee: 0,
          past_periods_paid: Number(form.past_periods_paid || 0),
          past_payment_method: form.past_payment_method || "Cash",
          notes: form.notes || null,
        }),
      });
      navigate(`/loans/${created.id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const monthlyInt = Number(form.monthly_interest_rupees || 0);
  const weeklyInt = monthlyInt / 4;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Create New Loan"
        subtitle="Set loan amount and monthly interest (in ₹ or %) — weekly amounts calculate automatically."
        actions={
          <button
            onClick={() => navigate("/loans")}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700"
          >
            <ArrowLeft className="w-4 h-4" />
            All Loans
          </button>
        }
      />

      <AlertBanner type="error" message={error} onDismiss={() => setError("")} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={handleCreate} className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <span className="font-bold text-slate-900 text-sm">Loan Details</span>
            <span className="text-xs font-mono px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600">Auto Loan ID</span>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">Borrower *</label>
            <select
              required
              value={form.borrower_id}
              onChange={(e) => setForm({ ...form, borrower_id: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
            >
              <option value="">-- Choose active borrower --</option>
              {borrowers.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.full_name} ({b.borrower_code} • {b.mobile})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">Loan Amount Given ({currency}) *</label>
            <input
              type="number"
              step="1"
              min="1"
              required
              value={form.principal_amount}
              onChange={(e) => handlePrincipalChange(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-base font-bold tabular-nums"
              placeholder="e.g., 10000"
            />
          </div>

          {/* Monthly Interest in ₹ OR % */}
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="text-xs font-bold text-slate-800">
              Monthly Interest (Enter ₹ Amount or % — adjusts automatically per person)
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">Monthly Interest ({currency})</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={form.monthly_interest_rupees}
                  onChange={(e) => handleInterestRupeesChange(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-bold text-emerald-700 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">Monthly Rate (%)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  required
                  value={form.interest_rate_monthly}
                  onChange={(e) => handleRateChange(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold tabular-nums"
                />
              </div>
            </div>
            <div className="text-[11px] text-slate-600 flex items-center justify-between pt-1 border-t border-slate-200">
              <span>Equivalent Weekly Interest (÷ 4 weeks):</span>
              <strong className="text-slate-900 tabular-nums">{formatMoney(weeklyInt, currency)} / week</strong>
            </div>
          </div>

          {/* Collection Cycle */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">Collection Cycle *</label>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { id: "monthly", title: "Monthly Collection", desc: `${formatMoney(monthlyInt, currency)} interest / month` },
                { id: "weekly", title: "Weekly Collection", desc: `${formatMoney(weeklyInt, currency)} interest / week` },
              ].map((c) => (
                <button
                  type="button"
                  key={c.id}
                  onClick={() => handleFrequencyChange(c.id)}
                  className={`text-left p-3 rounded-xl border transition ${
                    form.repayment_frequency === c.id
                      ? "border-[#0B162C] bg-[#0B162C]/5 ring-1 ring-[#0B162C]"
                      : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <div className="text-xs font-bold text-slate-900">{c.title}</div>
                  <div className="text-[11px] text-emerald-700 font-semibold mt-0.5 tabular-nums">{c.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Repayment Style */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">Repayment Style *</label>
            <div className="space-y-2">
              {[
                {
                  id: "interest_only",
                  title: "Pay Interest & Extend (or Pay Full Anytime)",
                  desc: "Borrower pays interest each month/week to extend, or pays full loan + interest to close.",
                },
                {
                  id: "flat",
                  title: "Equal Installments (Principal + Interest)",
                  desc: "Split the full amount + interest into fixed monthly/weekly installments.",
                },
              ].map((m) => (
                <button
                  type="button"
                  key={m.id}
                  onClick={() => handleMethodChange(m.id)}
                  className={`w-full text-left p-3 rounded-xl border transition ${
                    form.interest_method === m.id
                      ? "border-emerald-600 bg-emerald-50/50 ring-1 ring-emerald-600"
                      : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <div className="text-xs font-bold text-slate-900">{m.title}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{m.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {form.interest_method !== "interest_only" && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                  Number of {form.repayment_frequency === "weekly" ? "Weeks" : "Months"}
                </label>
                <input
                  type="number"
                  min="1"
                  max="360"
                  required
                  value={form.duration_count}
                  onChange={(e) => setForm({ ...form, duration_count: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">Custom Installment</label>
                <input
                  type="number"
                  step="1"
                  min="1"
                  value={form.custom_installment_amount}
                  onChange={(e) => setForm({ ...form, custom_installment_amount: e.target.value })}
                  placeholder="Auto"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm tabular-nums"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">Given Date (Old or Today) *</label>
              <input
                type="date"
                required
                value={form.issue_date}
                onChange={(e) => handleIssueDateChange(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">1st / Next Due Date *</label>
              <input
                type="date"
                required
                value={form.first_repayment_date}
                onChange={(e) => {
                  const dt = e.target.value;
                  const day = dt ? Number(dt.split("-")[2]) : 1;
                  setForm({ ...form, first_repayment_date: dt, payment_due_day: String(day) });
                }}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-2.5">
            <div className="text-xs font-bold text-amber-900">
              Adding an Old Loan? (Optional — Already Paid Before Today)
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase text-amber-900/80 mb-1">
                  Past {form.repayment_frequency === "weekly" ? "Weeks" : "Months"} Paid
                </label>
                <input
                  type="number"
                  min="0"
                  max="120"
                  value={form.past_periods_paid}
                  onChange={(e) => setForm({ ...form, past_periods_paid: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-sm font-semibold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase text-amber-900/80 mb-1">Past Payment Mode</label>
                <select
                  value={form.past_payment_method}
                  onChange={(e) => setForm({ ...form, past_payment_method: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-sm"
                >
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                </select>
              </div>
            </div>
            <p className="text-[11px] text-amber-800 leading-relaxed">
              Leave <strong>0</strong> for a new loan (or if you set &quot;1st / Next Due Date&quot; directly to the upcoming unpaid date). Enter <strong>1, 2, 3...</strong> to automatically log past interest collected and move the next due date forward.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">Notes</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
              placeholder="Optional note about borrower agreement..."
            />
          </div>

          <button
            type="submit"
            disabled={submitting || !form.borrower_id}
            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm shadow-sm transition disabled:opacity-50"
          >
            <CheckCircle2 className="w-4 h-4" />
            {submitting ? "Creating Loan..." : "Confirm & Give Loan"}
          </button>
        </form>

        {/* Preview Summary */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-[#0B162C] text-white rounded-2xl p-5 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Calculator className="w-4 h-4 text-emerald-400" />
                <span className="font-bold text-sm">Loan Summary Preview</span>
              </div>
              {previewLoading && <span className="text-xs text-slate-300">Calculating...</span>}
            </div>
            {preview && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-white/10 rounded-xl p-3">
                  <div className="text-[11px] text-slate-300">Loan Given</div>
                  <div className="text-lg font-bold tabular-nums mt-1">{formatMoney(form.principal_amount || 0, currency)}</div>
                </div>
                <div className="bg-white/10 rounded-xl p-3">
                  <div className="text-[11px] text-slate-300">
                    {form.repayment_frequency === "weekly" ? "Weekly Interest" : "Monthly Interest"}
                  </div>
                  <div className="text-lg font-bold text-emerald-300 tabular-nums mt-1">
                    {formatMoney(preview.first_period_interest, currency)}
                  </div>
                </div>
                <div className="bg-white/10 rounded-xl p-3">
                  <div className="text-[11px] text-slate-300">
                    {form.interest_method === "interest_only" ? "Full Payoff (1st Due)" : "Installment Amount"}
                  </div>
                  <div className="text-lg font-bold tabular-nums mt-1">{formatMoney(preview.installment_amount, currency)}</div>
                </div>
                <div className="bg-white/10 rounded-xl p-3">
                  <div className="text-[11px] text-slate-300">Total Payable</div>
                  <div className="text-lg font-bold tabular-nums mt-1">{formatMoney(preview.total_payable, currency)}</div>
                </div>
              </div>
            )}
            {form.interest_method === "interest_only" && preview && (
              <div className="mt-4 text-xs bg-white/10 rounded-xl p-3 text-slate-200 leading-relaxed">
                On <strong>{formatDate(form.first_repayment_date)}</strong>, the borrower can either pay{" "}
                <strong className="text-emerald-300">{formatMoney(preview.first_period_interest, currency)}</strong> (interest only) to extend by 1{" "}
                {form.repayment_frequency === "weekly" ? "week" : "month"}, or pay{" "}
                <strong className="text-white">{formatMoney(preview.total_payable, currency)}</strong> in full to close the loan.
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 font-bold text-sm text-slate-900">
              Schedule Breakdown
            </div>
            <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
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
                  {(preview?.schedule || []).map((row) => (
                    <tr key={row.installment_number} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono text-slate-600">{row.installment_number}</td>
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
        </div>
      </div>
    </div>
  );
}
