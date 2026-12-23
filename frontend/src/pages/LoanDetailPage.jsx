import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Download, PlusCircle, RefreshCw, ShieldAlert } from "lucide-react";
import { apiFetch, downloadFile, formatDate, formatMoney } from "../api";
import { useAuth } from "../context/AuthContext";
import { AlertBanner, Modal, PageHeader, StatusBadge } from "../components/UI";

export default function LoanDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { isAdmin, currency } = useAuth();
  const [loan, setLoan] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Early Closure Modal
  const [closureOpen, setClosureOpen] = useState(false);
  const [closureDate, setClosureDate] = useState(new Date().toISOString().slice(0, 10));
  const [foreclosureFee, setForeclosureFee] = useState("0");
  const [interestWaiver, setInterestWaiver] = useState("0");
  const [closureMethod, setClosureMethod] = useState("Bank Transfer");
  const [closureRef, setClosureRef] = useState("");
  const [quote, setQuote] = useState(null);
  const [closingBusy, setClosingBusy] = useState(false);

  // Renew Modal
  const [renewOpen, setRenewOpen] = useState(false);
  const [renewForm, setRenewForm] = useState({
    new_principal_amount: "",
    interest_rate_monthly: "",
    duration_count: "12",
    interest_method: "reducing",
    repayment_frequency: "monthly",
    issue_date: new Date().toISOString().slice(0, 10),
    first_repayment_date: "",
    processing_fee: "0",
    notes: "",
  });
  const [renewBusy, setRenewBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch(`/api/loans/${id}`);
      setLoan(res);
      const nextMo = new Date();
      nextMo.setMonth(nextMo.getMonth() + 1);
      setRenewForm((prev) => ({
        ...prev,
        new_principal_amount: String(res.remaining_principal > 0 ? res.remaining_principal : res.principal_amount),
        interest_rate_monthly: String(res.interest_rate_monthly),
        interest_method: res.interest_method,
        repayment_frequency: res.repayment_frequency,
        first_repayment_date: nextMo.toISOString().slice(0, 10),
      }));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [id]);

  const fetchQuote = async () => {
    try {
      const params = new URLSearchParams({
        closure_date: closureDate,
        foreclosure_fee: foreclosureFee || "0",
        interest_waiver: interestWaiver || "0",
      });
      const q = await apiFetch(`/api/loans/${id}/early-closure-quote?${params.toString()}`);
      setQuote(q);
    } catch (e) {
      setError(e.message);
    }
  };

  useEffect(() => {
    if (closureOpen) fetchQuote();
  }, [closureOpen, closureDate, foreclosureFee, interestWaiver]);

  const handleEarlyClose = async (e) => {
    e.preventDefault();
    setClosingBusy(true);
    try {
      const res = await apiFetch(`/api/loans/${id}/early-close`, {
        method: "POST",
        body: JSON.stringify({
          closure_date: closureDate,
          foreclosure_fee: Number(foreclosureFee || 0),
          interest_waiver: Number(interestWaiver || 0),
          payment_method: closureMethod,
          transaction_ref: closureRef || null,
        }),
      });
      setClosureOpen(false);
      setSuccess(`Loan closed successfully! Receipt: ${res.receipt_number}`);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setClosingBusy(false);
    }
  };

  const handleRenew = async (e) => {
    e.preventDefault();
    setRenewBusy(true);
    try {
      const created = await apiFetch(`/api/loans/${id}/renew`, {
        method: "POST",
        body: JSON.stringify({
          ...renewForm,
          new_principal_amount: Number(renewForm.new_principal_amount),
          interest_rate_monthly: Number(renewForm.interest_rate_monthly),
          duration_count: Number(renewForm.duration_count),
          processing_fee: Number(renewForm.processing_fee || 0),
        }),
      });
      setRenewOpen(false);
      navigate(`/loans/${created.id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setRenewBusy(false);
    }
  };

  if (loading) return <div className="p-8 text-center text-slate-500">Loading loan details...</div>;
  if (!loan) return <AlertBanner type="error" message={error || "Loan not found"} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Loan ${loan.loan_code}`}
        subtitle={`${loan.borrower_name} (${loan.borrower_code}) • Issued ${formatDate(loan.issue_date)}`}
        actions={
          <>
            <button
              onClick={() => navigate("/loans")}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700"
            >
              <ArrowLeft className="w-4 h-4" />
              All Loans
            </button>
            <button
              onClick={() => downloadFile(`/api/loans/${loan.id}/schedule.pdf`, `${loan.loan_code}_schedule.pdf`)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="w-4 h-4" />
              Schedule PDF
            </button>
            {loan.status !== "closed" && loan.status !== "renewed" && (
              <>
                <Link
                  to={`/payments/collect?borrowerId=${loan.borrower_id}&loanId=${loan.id}&mode=extend`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-semibold"
                >
                  Pay Interest &amp; Extend
                </Link>
                <Link
                  to={`/payments/collect?borrowerId=${loan.borrower_id}&loanId=${loan.id}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
                >
                  <PlusCircle className="w-4 h-4" />
                  Collect Payment
                </Link>
                {isAdmin && (
                  <>
                    <button
                      onClick={() => setClosureOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B162C] hover:bg-slate-800 text-white text-sm font-semibold"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Early Closure
                    </button>
                    <button
                      onClick={() => setRenewOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold"
                    >
                      <RefreshCw className="w-4 h-4" />
                      Renew Loan
                    </button>
                  </>
                )}
              </>
            )}
          </>
        }
      />

      <AlertBanner type="success" message={success} onDismiss={() => setSuccess("")} />
      <AlertBanner type="error" message={error} onDismiss={() => setError("")} />

      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs text-slate-500">Loan Amount Given</div>
          <div className="text-lg font-bold mt-1 tabular-nums">{formatMoney(loan.principal_amount, currency)}</div>
          <div className="mt-1"><StatusBadge status={loan.status} /></div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs text-slate-500">
            {loan.repayment_frequency === "weekly" ? "Weekly Interest" : "Monthly Interest"}
          </div>
          <div className="text-lg font-bold text-emerald-700 mt-1 tabular-nums">
            {formatMoney(loan.current_period_interest, currency)}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            {loan.interest_rate_monthly}%/mo ({formatMoney(loan.weekly_interest_amount, currency)}/wk)
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs text-slate-500">Principal Recovered</div>
          <div className="text-lg font-bold text-blue-700 mt-1 tabular-nums">{formatMoney(loan.principal_recovered, currency)}</div>
          <div className="text-xs text-slate-400 mt-1">{loan.repayment_frequency} cycle</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs text-slate-500">Interest Profit Collected</div>
          <div className="text-lg font-bold text-emerald-700 mt-1 tabular-nums">{formatMoney(loan.interest_collected, currency)}</div>
          <div className="text-xs text-slate-400 mt-1">Pure interest earned</div>
        </div>
        <div className="bg-[#0B162C] text-white rounded-2xl p-4">
          <div className="text-xs text-slate-300">Money Still Pending</div>
          <div className="text-lg font-bold mt-1 tabular-nums">{formatMoney(loan.remaining_principal, currency)}</div>
          <div className="text-xs text-slate-400 mt-1">Next due: {formatDate(loan.next_due_date)}</div>
        </div>
        <div className="bg-white rounded-2xl border border-amber-200 p-4">
          <div className="text-xs text-slate-500">Full Close Amount</div>
          <div className="text-lg font-bold text-slate-900 mt-1 tabular-nums">{formatMoney(loan.full_payoff_amount, currency)}</div>
          <div className="text-xs text-slate-400 mt-1">Principal + period interest</div>
        </div>
      </div>

      {/* Installment Schedule */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="font-bold text-slate-900 text-sm">Repayment Schedule</h3>
          <span className="text-xs text-slate-500 capitalize">{loan.repayment_frequency} • Due day {loan.payment_due_day}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
              <tr>
                <th className="text-left px-4 py-3">#</th>
                <th className="text-left px-4 py-3">Due Date</th>
                <th className="text-right px-4 py-3">Principal Due</th>
                <th className="text-right px-4 py-3">Interest Due</th>
                <th className="text-right px-4 py-3">Total Due</th>
                <th className="text-right px-4 py-3">Principal Paid</th>
                <th className="text-right px-4 py-3">Interest Paid</th>
                <th className="text-left px-4 py-3">Paid Date</th>
                <th className="text-left px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loan.installments.map((inst) => (
                <tr key={inst.id} className={inst.status === "overdue" ? "bg-red-50/40" : "hover:bg-slate-50"}>
                  <td className="px-4 py-3 font-mono text-xs">{inst.installment_number}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{formatDate(inst.due_date)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatMoney(inst.principal_due, currency)}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-emerald-700">{formatMoney(inst.interest_due, currency)}</td>
                  <td className="px-4 py-3 text-right tabular-nums font-bold">{formatMoney(inst.total_due, currency)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatMoney(inst.principal_paid, currency)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatMoney(inst.interest_paid, currency)}</td>
                  <td className="px-4 py-3 text-xs text-slate-500">{formatDate(inst.paid_date)}</td>
                  <td className="px-4 py-3"><StatusBadge status={inst.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Payments on this Loan */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 font-bold text-slate-900 text-sm">
          Loan Payment History ({loan.payments.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
              <tr>
                <th className="text-left px-4 py-3">Date</th>
                <th className="text-left px-4 py-3">Receipt #</th>
                <th className="text-left px-4 py-3">Method / Ref</th>
                <th className="text-right px-4 py-3">Principal</th>
                <th className="text-right px-4 py-3">Interest</th>
                <th className="text-right px-4 py-3">Late Fee</th>
                <th className="text-right px-4 py-3">Total</th>
                <th className="text-right px-4 py-3">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loan.payments.length === 0 ? (
                <tr><td colSpan={8} className="p-6 text-center text-slate-500">No payments recorded yet.</td></tr>
              ) : (
                loan.payments.map((p) => (
                  <tr key={p.id} className={p.is_reversed ? "opacity-60 bg-red-50/30" : ""}>
                    <td className="px-4 py-3 text-xs">{formatDate(p.payment_date)}</td>
                    <td className="px-4 py-3 font-mono text-xs font-semibold">
                      {p.receipt_number} {p.is_reversed && <StatusBadge status="reversed" />}
                    </td>
                    <td className="px-4 py-3 text-xs">{p.payment_method} {p.transaction_ref ? `• ${p.transaction_ref}` : ""}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatMoney(p.principal_portion, currency)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-emerald-700">{formatMoney(p.interest_portion, currency)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatMoney(p.late_fee, currency)}</td>
                    <td className="px-4 py-3 text-right tabular-nums font-bold">{formatMoney(p.amount_received, currency)}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => downloadFile(`/api/payments/${p.id}/receipt.pdf`, `${p.receipt_number}.pdf`)}
                        className="text-xs font-semibold text-blue-600 hover:underline"
                      >
                        PDF
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {loan.disclosure_text && (
        <div className="bg-slate-100 rounded-2xl border border-slate-200 p-4 text-xs text-slate-600">
          <div className="font-semibold text-slate-800 flex items-center gap-1.5 mb-1">
            <ShieldAlert className="w-4 h-4 text-slate-600" /> Recorded Loan Terms &amp; Legal Disclosure
          </div>
          {loan.disclosure_text}
        </div>
      )}

      {/* Early Loan Closure Modal */}
      <Modal open={closureOpen} onClose={() => setClosureOpen(false)} title="Early Loan Closure Calculator">
        <form onSubmit={handleEarlyClose} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Closure Date</label>
              <input type="date" value={closureDate} onChange={(e) => setClosureDate(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Foreclosure Fee</label>
              <input type="number" step="0.01" min="0" value={foreclosureFee} onChange={(e) => setForeclosureFee(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Interest Waiver</label>
              <input type="number" step="0.01" min="0" value={interestWaiver} onChange={(e) => setInterestWaiver(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
            </div>
          </div>

          {quote && (
            <div className="bg-[#0B162C] text-white rounded-xl p-4 space-y-2 text-sm">
              <div className="flex justify-between"><span>Remaining Principal</span><span className="font-semibold tabular-nums">{formatMoney(quote.remaining_principal, currency)}</span></div>
              <div className="flex justify-between"><span>Accrued / Due Interest</span><span className="tabular-nums">{formatMoney(quote.accrued_or_due_interest, currency)}</span></div>
              <div className="flex justify-between text-emerald-300"><span>Interest Waiver</span><span className="tabular-nums">-{formatMoney(quote.interest_waiver, currency)}</span></div>
              <div className="flex justify-between"><span>Foreclosure Fee</span><span className="tabular-nums">{formatMoney(quote.foreclosure_fee, currency)}</span></div>
              <div className="flex justify-between pt-2 border-t border-white/20 text-base font-bold">
                <span>Total Settlement Payable</span>
                <span className="text-emerald-300 tabular-nums">{formatMoney(quote.total_settlement_amount, currency)}</span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Payment Method</label>
              <select value={closureMethod} onChange={(e) => setClosureMethod(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="UPI">UPI</option>
                <option value="Cash">Cash</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Transaction Ref</label>
              <input type="text" value={closureRef} onChange={(e) => setClosureRef(e.target.value)} placeholder="Optional UTR/Ref" className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setClosureOpen(false)} className="px-4 py-2 rounded-xl bg-slate-100 text-sm font-medium">Cancel</button>
            <button type="submit" disabled={closingBusy} className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold">
              {closingBusy ? "Closing..." : "Settle & Close Loan"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Loan Renewal Modal */}
      <Modal open={renewOpen} onClose={() => setRenewOpen(false)} title={`Renew Loan ${loan.loan_code}`}>
        <form onSubmit={handleRenew} className="space-y-4">
          <p className="text-xs text-slate-500">
            Marks {loan.loan_code} as renewed and issues a linked replacement loan for {loan.borrower_name}.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">New Principal *</label>
              <input type="number" step="0.01" required value={renewForm.new_principal_amount} onChange={(e) => setRenewForm({ ...renewForm, new_principal_amount: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Monthly Rate (%) *</label>
              <input type="number" step="0.01" required value={renewForm.interest_rate_monthly} onChange={(e) => setRenewForm({ ...renewForm, interest_rate_monthly: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Method</label>
              <select value={renewForm.interest_method} onChange={(e) => setRenewForm({ ...renewForm, interest_method: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">
                <option value="reducing">Reducing Balance</option>
                <option value="flat">Flat Monthly</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Duration (Installments)</label>
              <input type="number" min="1" required value={renewForm.duration_count} onChange={(e) => setRenewForm({ ...renewForm, duration_count: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Issue Date</label>
              <input type="date" required value={renewForm.issue_date} onChange={(e) => setRenewForm({ ...renewForm, issue_date: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">First Repayment Date</label>
              <input type="date" required value={renewForm.first_repayment_date} onChange={(e) => setRenewForm({ ...renewForm, first_repayment_date: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRenewOpen(false)} className="px-4 py-2 rounded-xl bg-slate-100 text-sm font-medium">Cancel</button>
            <button type="submit" disabled={renewBusy} className="px-4 py-2 rounded-xl bg-[#0B162C] text-white text-sm font-semibold">
              {renewBusy ? "Renewing..." : "Create Renewed Loan"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
