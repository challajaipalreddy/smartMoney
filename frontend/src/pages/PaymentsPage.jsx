import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Download, PlusCircle, RotateCcw } from "lucide-react";
import { apiFetch, downloadFile, formatDate, formatMoney } from "../api";
import { useAuth } from "../context/AuthContext";
import { AlertBanner, Modal, PageHeader, StatusBadge } from "../components/UI";

export default function PaymentsPage() {
  const { isAdmin, currency } = useAuth();
  const [payments, setPayments] = useState([]);
  const [method, setMethod] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [reverseTarget, setReverseTarget] = useState(null);
  const [reverseReason, setReverseReason] = useState("");
  const [reversing, setReversing] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (method !== "all") params.set("payment_method", method);
      const res = await apiFetch(`/api/payments?${params.toString()}`);
      setPayments(res);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [method]);

  const handleReverse = async (e) => {
    e.preventDefault();
    if (!reverseTarget) return;
    setReversing(true);
    try {
      await apiFetch(`/api/payments/${reverseTarget.id}/reverse`, {
        method: "POST",
        body: JSON.stringify({ reason: reverseReason }),
      });
      setSuccess(`Receipt ${reverseTarget.receipt_number} has been reversed and ledger updated.`);
      setReverseTarget(null);
      setReverseReason("");
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setReversing(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Payments"
        subtitle="View all recorded repayments, download official PDF receipts, or issue audit-safe reversals."
        actions={
          <Link
            to="/payments/collect"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
          >
            <PlusCircle className="w-4 h-4" />
            Collect Payment
          </Link>
        }
      />

      <AlertBanner type="success" message={success} onDismiss={() => setSuccess("")} />
      <AlertBanner type="error" message={error} onDismiss={() => setError("")} />

      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Filter by Method</div>
        <div className="flex flex-wrap gap-1.5">
          {["all", "Cash", "UPI", "Bank Transfer", "Other"].map((m) => (
            <button
              key={m}
              onClick={() => setMethod(m)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                method === m
                  ? "bg-[#0B162C] text-white border-[#0B162C]"
                  : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
              }`}
            >
              {m === "all" ? "All Methods" : m}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase border-b border-slate-200">
              <tr>
                <th className="text-left px-4 py-3">Receipt #</th>
                <th className="text-left px-4 py-3">Date</th>
                <th className="text-left px-4 py-3">Borrower</th>
                <th className="text-left px-4 py-3">Loan ID</th>
                <th className="text-left px-4 py-3">Method / Ref</th>
                <th className="text-right px-4 py-3">Principal</th>
                <th className="text-right px-4 py-3">Interest</th>
                <th className="text-right px-4 py-3">Total</th>
                <th className="text-left px-4 py-3">Status</th>
                <th className="text-right px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={10} className="p-8 text-center text-slate-500">Loading payments...</td></tr>
              ) : payments.length === 0 ? (
                <tr><td colSpan={10} className="p-8 text-center text-slate-500">No payments recorded.</td></tr>
              ) : (
                payments.map((p) => (
                  <tr key={p.id} className={p.is_reversed ? "bg-red-50/30 opacity-75" : "hover:bg-slate-50/70"}>
                    <td className="px-4 py-3 font-mono text-xs font-bold text-slate-900">{p.receipt_number}</td>
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">{formatDate(p.payment_date)}</td>
                    <td className="px-4 py-3">
                      <Link to={`/borrowers/${p.borrower_id}`} className="font-semibold text-slate-900 hover:text-blue-600">
                        {p.borrower_name}
                      </Link>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">
                      <Link to={`/loans/${p.loan_id}`} className="text-blue-600 hover:underline">
                        {p.loan_code}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <div>{p.payment_method}</div>
                      {p.transaction_ref && <div className="text-[11px] text-slate-400 font-mono">{p.transaction_ref}</div>}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatMoney(p.principal_portion, currency)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-emerald-700">{formatMoney(p.interest_portion, currency)}</td>
                    <td className="px-4 py-3 text-right tabular-nums font-bold">{formatMoney(p.amount_received, currency)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={p.is_reversed ? "reversed" : "completed"} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          onClick={() => downloadFile(`/api/payments/${p.id}/receipt.pdf`, `${p.receipt_number}.pdf`)}
                          title="Download PDF Receipt"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
                        >
                          <Download className="w-3.5 h-3.5" />
                          PDF
                        </button>
                        {isAdmin && !p.is_reversed && (
                          <button
                            onClick={() => setReverseTarget(p)}
                            title="Reverse Transaction (Audit-Safe)"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-xs font-semibold text-red-700"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Reverse
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={!!reverseTarget} onClose={() => setReverseTarget(null)} title={`Reverse Payment ${reverseTarget?.receipt_number}`}>
        <form onSubmit={handleReverse} className="space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            Financial transactions are never permanently deleted. Reversing this payment creates an offsetting reversal entry in the ledger and restores the loan&apos;s outstanding balance.
          </p>
          <div>
            <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">Reason for Reversal *</label>
            <textarea
              required
              minLength={3}
              rows={3}
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              placeholder="e.g., Duplicate entry, bounced cheque, wrong borrower account..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReverseTarget(null)} className="px-4 py-2 rounded-xl bg-slate-100 text-sm font-medium">Cancel</button>
            <button type="submit" disabled={reversing} className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold">
              {reversing ? "Reversing..." : "Confirm Reversal"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
