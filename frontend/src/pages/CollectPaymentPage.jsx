import React, { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CalendarPlus, CheckCircle2, Download, Printer, Sparkles } from "lucide-react";
import { apiFetch, downloadFile, formatDate, formatMoney } from "../api";
import { useAuth } from "../context/AuthContext";
import { AlertBanner, PageHeader } from "../components/UI";

export default function CollectPaymentPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { currency, refreshNotifications } = useAuth();

  const [borrowers, setBorrowers] = useState([]);
  const [loans, setLoans] = useState([]);
  const [selectedLoanDetail, setSelectedLoanDetail] = useState(null);

  const [form, setForm] = useState({
    borrower_id: searchParams.get("borrowerId") || "",
    loan_id: searchParams.get("loanId") || "",
    payment_date: new Date().toISOString().slice(0, 10),
    amount_received: "",
    payment_method: "UPI",
    transaction_ref: "",
    principal_portion: "",
    interest_portion: "",
    late_fee: "0",
    remarks: "",
  });

  const [receipt, setReceipt] = useState(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    apiFetch("/api/borrowers")
      .then(setBorrowers)
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    if (!form.borrower_id) {
      setLoans([]);
      return;
    }
    apiFetch(`/api/loans?borrower_id=${form.borrower_id}`)
      .then((list) => {
        const openLoans = list.filter((l) => l.status !== "closed" && l.status !== "renewed");
        setLoans(openLoans);
        if (openLoans.length > 0 && !openLoans.some((l) => String(l.id) === String(form.loan_id))) {
          setForm((prev) => ({ ...prev, loan_id: String(openLoans[0].id) }));
        } else if (openLoans.length === 0) {
          setForm((prev) => ({ ...prev, loan_id: "" }));
          setSelectedLoanDetail(null);
        }
      })
      .catch((e) => setError(e.message));
  }, [form.borrower_id]);

  useEffect(() => {
    if (!form.loan_id) {
      setSelectedLoanDetail(null);
      return;
    }
    apiFetch(`/api/loans/${form.loan_id}`)
      .then((detail) => {
        setSelectedLoanDetail(detail);
        const mode = searchParams.get("mode");
        if (mode === "extend" || detail.interest_method === "interest_only") {
          applyPayInterestAndExtend(detail);
        } else if (mode === "full") {
          applyPayFullSettlement(detail);
        } else {
          const suggestedTotal = detail.installment_amount;
          setForm((prev) => ({ ...prev, amount_received: String(suggestedTotal) }));
          runSuggestSplit(detail.id, suggestedTotal, form.late_fee || 0);
        }
      })
      .catch((e) => setError(e.message));
  }, [form.loan_id, refreshKey]);

  const applyPayInterestAndExtend = (detail) => {
    const intDue = detail.current_period_interest ?? detail.installment_amount;
    const periodLabel = detail.repayment_frequency === "weekly" ? "1 week" : "1 month";
    setForm((prev) => ({
      ...prev,
      amount_received: String(intDue),
      interest_portion: String(intDue),
      principal_portion: "0",
      late_fee: "0",
      remarks: `Paid interest & extended by ${periodLabel}`,
    }));
  };

  const applyPayFullSettlement = (detail) => {
    const intDue = detail.current_period_interest ?? 0;
    const remP = detail.remaining_principal;
    const total = Number((Number(remP) + Number(intDue)).toFixed(2));
    setForm((prev) => ({
      ...prev,
      amount_received: String(total),
      interest_portion: String(intDue),
      principal_portion: String(remP),
      late_fee: "0",
      remarks: "Paid full amount + interest (loan closed)",
    }));
  };

  const runSuggestSplit = async (loanId, amt, fee) => {
    if (!loanId || !amt || Number(amt) <= 0) return;
    try {
      const res = await apiFetch(
        `/api/payments/suggest-split?loan_id=${loanId}&amount_received=${amt}&late_fee=${fee || 0}`
      );
      setForm((prev) => ({
        ...prev,
        interest_portion: String(res.interest_portion),
        principal_portion: String(res.principal_portion),
      }));
    } catch {
      // ignore
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const created = await apiFetch("/api/payments", {
        method: "POST",
        body: JSON.stringify({
          borrower_id: Number(form.borrower_id),
          loan_id: Number(form.loan_id),
          payment_date: form.payment_date,
          amount_received: Number(form.amount_received),
          payment_method: form.payment_method,
          transaction_ref: form.transaction_ref || null,
          principal_portion: Number(form.principal_portion || 0),
          interest_portion: Number(form.interest_portion || 0),
          late_fee: Number(form.late_fee || 0),
          remarks: form.remarks || null,
        }),
      });
      setReceipt(created);
      refreshNotifications();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const splitSum =
    Number(form.principal_portion || 0) + Number(form.interest_portion || 0) + Number(form.late_fee || 0);
  const amtMismatch = form.amount_received && Math.abs(splitSum - Number(form.amount_received)) > 0.01;

  if (receipt) {
    return (
      <div className="max-w-2xl mx-auto space-y-5">
        <div className="bg-white rounded-3xl border border-emerald-200 shadow-lg overflow-hidden">
          <div className="bg-emerald-600 text-white px-6 py-5 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-7 h-7" />
              <div>
                <h2 className="font-bold text-lg">Payment Recorded</h2>
                <p className="text-xs text-emerald-100">Receipt #{receipt.receipt_number}</p>
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs text-emerald-100">Amount Received</div>
              <div className="text-2xl font-bold tabular-nums">{formatMoney(receipt.amount_received, currency)}</div>
            </div>
          </div>

          <div className="p-6 space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-4 bg-slate-50 rounded-2xl p-4 border border-slate-200">
              <div><span className="text-xs text-slate-500 block">Borrower</span><strong>{receipt.borrower_name}</strong></div>
              <div><span className="text-xs text-slate-500 block">Loan ID</span><strong className="font-mono">{receipt.loan_code}</strong></div>
              <div><span className="text-xs text-slate-500 block">Date</span><strong>{formatDate(receipt.payment_date)}</strong></div>
              <div><span className="text-xs text-slate-500 block">Method</span><strong>{receipt.payment_method}</strong></div>
              <div><span className="text-xs text-slate-500 block">Principal Paid</span><strong className="tabular-nums">{formatMoney(receipt.principal_portion, currency)}</strong></div>
              <div><span className="text-xs text-slate-500 block">Interest Paid</span><strong className="text-emerald-700 tabular-nums">{formatMoney(receipt.interest_portion, currency)}</strong></div>
              <div className="col-span-2 pt-2 border-t border-slate-200 flex justify-between">
                <span className="text-slate-600 font-semibold">Remaining Loan Amount:</span>
                <strong className="text-slate-900 tabular-nums">{formatMoney(receipt.remaining_principal, currency)}</strong>
              </div>
            </div>

            <div className="flex flex-wrap justify-between gap-2 pt-2 no-print">
              <div className="flex gap-2">
                <button
                  onClick={() => downloadFile(`/api/payments/${receipt.id}/receipt.pdf`, `${receipt.receipt_number}.pdf`)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B162C] text-white text-sm font-semibold"
                >
                  <Download className="w-4 h-4" /> PDF Receipt
                </button>
                <button
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium"
                >
                  <Printer className="w-4 h-4" /> Print
                </button>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    setReceipt(null);
                    setForm((prev) => ({ ...prev, transaction_ref: "", remarks: "" }));
                    setRefreshKey((k) => k + 1);
                  }}
                  className="px-4 py-2 rounded-xl bg-emerald-50 text-emerald-700 text-sm font-semibold"
                >
                  Collect Another
                </button>
                <button onClick={() => navigate("/payments")} className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium">
                  All Payments
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <PageHeader
        title="Collect Payment"
        subtitle="Record interest-only payment (extends 1 month/week), full payoff (closes loan), or partial principal payment."
      />

      <AlertBanner type="error" message={error} onDismiss={() => setError("")} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={handleSubmit} className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">Borrower *</label>
              <select
                required
                value={form.borrower_id}
                onChange={(e) => setForm({ ...form, borrower_id: e.target.value, loan_id: "" })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="">-- Choose borrower --</option>
                {borrowers.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.full_name} ({b.borrower_code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">Active Loan *</label>
              <select
                required
                value={form.loan_id}
                onChange={(e) => setForm({ ...form, loan_id: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="">-- Choose loan --</option>
                {loans.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.loan_code} — Pending: {formatMoney(l.remaining_principal, currency)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 1-Click Payment Options */}
          {selectedLoanDetail && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => applyPayInterestAndExtend(selectedLoanDetail)}
                className="text-left p-3 rounded-xl border border-amber-300 bg-amber-50/70 hover:bg-amber-100/70 transition"
              >
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                  <CalendarPlus className="w-4 h-4 text-amber-700" />
                  Pay Interest &amp; Extend {selectedLoanDetail.repayment_frequency === "weekly" ? "1 Week" : "1 Month"}
                </div>
                <div className="text-sm font-bold text-amber-800 mt-1 tabular-nums">
                  {formatMoney(selectedLoanDetail.current_period_interest, currency)} (Interest Only)
                </div>
              </button>

              <button
                type="button"
                onClick={() => applyPayFullSettlement(selectedLoanDetail)}
                className="text-left p-3 rounded-xl border border-emerald-300 bg-emerald-50/70 hover:bg-emerald-100/70 transition"
              >
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  Pay Full Amount + Interest
                </div>
                <div className="text-sm font-bold text-emerald-800 mt-1 tabular-nums">
                  {formatMoney(selectedLoanDetail.full_payoff_amount, currency)} (Close Loan)
                </div>
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">Payment Date *</label>
              <input
                type="date"
                required
                value={form.payment_date}
                onChange={(e) => setForm({ ...form, payment_date: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">Amount Received *</label>
              <div className="flex gap-2">
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={form.amount_received}
                  onChange={(e) => setForm({ ...form, amount_received: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm tabular-nums font-semibold"
                />
                <button
                  type="button"
                  onClick={() => runSuggestSplit(form.loan_id, form.amount_received, form.late_fee)}
                  className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5 text-emerald-600" /> Split
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">Payment Method</label>
              <select
                value={form.payment_method}
                onChange={(e) => setForm({ ...form, payment_method: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="UPI">UPI</option>
                <option value="Cash">Cash</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">Reference # (Optional)</label>
              <input
                type="text"
                value={form.transaction_ref}
                onChange={(e) => setForm({ ...form, transaction_ref: e.target.value })}
                placeholder="UPI / UTR Ref"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
            <div>
              <label className="block text-[11px] font-semibold uppercase text-slate-600 mb-1">Principal Paid</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={form.principal_portion}
                onChange={(e) => setForm({ ...form, principal_portion: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase text-slate-600 mb-1">Interest Paid</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={form.interest_portion}
                onChange={(e) => setForm({ ...form, interest_portion: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase text-slate-600 mb-1">Late Fee</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={form.late_fee}
                onChange={(e) => setForm({ ...form, late_fee: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm tabular-nums"
              />
            </div>
          </div>

          {amtMismatch && (
            <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              Principal + Interest + Late Fee ({formatMoney(splitSum, currency)}) must equal Amount Received ({formatMoney(form.amount_received, currency)}).
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">Remarks</label>
            <textarea
              rows={2}
              value={form.remarks}
              onChange={(e) => setForm({ ...form, remarks: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || !form.loan_id || amtMismatch}
            className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm shadow-sm transition disabled:opacity-50"
          >
            {submitting ? "Recording Payment..." : "Save Payment & Generate Receipt"}
          </button>
        </form>

        <div className="lg:col-span-5">
          <div className="bg-[#0B162C] text-white rounded-2xl p-5 shadow-xs space-y-3">
            <div className="text-sm font-bold border-b border-white/15 pb-2.5">Loan Summary</div>
            {!selectedLoanDetail ? (
              <div className="text-xs text-slate-300 py-4">Select a borrower and loan to view balances.</div>
            ) : (
              <div className="space-y-2 text-sm">
                <div className="flex justify-between"><span className="text-slate-300">Loan ID</span><span className="font-mono font-bold">{selectedLoanDetail.loan_code}</span></div>
                <div className="flex justify-between"><span className="text-slate-300">Remaining Principal</span><span className="tabular-nums font-bold text-amber-300">{formatMoney(selectedLoanDetail.remaining_principal, currency)}</span></div>
                <div className="flex justify-between"><span className="text-slate-300">Monthly Interest</span><span className="tabular-nums">{formatMoney(selectedLoanDetail.monthly_interest_amount, currency)}</span></div>
                <div className="flex justify-between"><span className="text-slate-300">Weekly Interest (÷ 4)</span><span className="tabular-nums">{formatMoney(selectedLoanDetail.weekly_interest_amount, currency)}</span></div>
                <div className="flex justify-between"><span className="text-slate-300">Current Period Interest Due</span><span className="tabular-nums text-emerald-300 font-semibold">{formatMoney(selectedLoanDetail.current_period_interest, currency)}</span></div>
                <div className="flex justify-between pt-2 border-t border-white/15"><span className="text-slate-300">Full Close Amount</span><span className="tabular-nums font-bold">{formatMoney(selectedLoanDetail.full_payoff_amount, currency)}</span></div>
                <div className="flex justify-between"><span className="text-slate-300">Next Due Date</span><span>{formatDate(selectedLoanDetail.next_due_date)}</span></div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
