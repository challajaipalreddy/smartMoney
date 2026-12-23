import React, { useEffect, useState } from "react";
import { Download, FileSpreadsheet } from "lucide-react";
import { apiFetch, downloadFile, formatDate, formatMoney } from "../api";
import { useAuth } from "../context/AuthContext";
import { AlertBanner, PageHeader, StatusBadge } from "../components/UI";

export default function LedgerPage() {
  const { currency } = useAuth();
  const [entries, setEntries] = useState([]);
  const [borrowers, setBorrowers] = useState([]);
  const [loans, setLoans] = useState([]);
  const [filters, setFilters] = useState({
    start_date: "",
    end_date: "",
    borrower_id: "",
    loan_id: "",
    entry_type: "all",
    status: "all",
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([apiFetch("/api/borrowers"), apiFetch("/api/loans")])
      .then(([b, l]) => {
        setBorrowers(b);
        setLoans(l);
      })
      .catch(() => {});
  }, []);

  const buildQuery = () => {
    const p = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => {
      if (v && v !== "all") p.set(k, v);
    });
    return p.toString();
  };

  const load = async () => {
    setLoading(true);
    try {
      const qs = buildQuery();
      const res = await apiFetch(`/api/ledger${qs ? `?${qs}` : ""}`);
      setEntries(res);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [filters]);

  const qs = buildQuery();

  return (
    <div className="space-y-5">
      <PageHeader
        title="Loan Ledger & Transaction History"
        subtitle="Immutable accounting ledger tracking disbursements, repayments, fees, and reversals."
        actions={
          <>
            <button
              onClick={() => downloadFile(`/api/ledger/export.pdf${qs ? `?${qs}` : ""}`, "smartmoney_ledger.pdf")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-700"
            >
              <Download className="w-4 h-4 text-red-600" />
              Export PDF
            </button>
            <button
              onClick={() => downloadFile(`/api/ledger/export.xlsx${qs ? `?${qs}` : ""}`, "smartmoney_ledger.xlsx")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Export Excel
            </button>
          </>
        }
      />

      <AlertBanner type="error" message={error} onDismiss={() => setError("")} />

      <div className="bg-white rounded-2xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 shadow-xs">
        <div>
          <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">From Date</label>
          <input type="date" value={filters.start_date} onChange={(e) => setFilters({ ...filters, start_date: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs" />
        </div>
        <div>
          <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">To Date</label>
          <input type="date" value={filters.end_date} onChange={(e) => setFilters({ ...filters, end_date: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs" />
        </div>
        <div>
          <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">Borrower</label>
          <select value={filters.borrower_id} onChange={(e) => setFilters({ ...filters, borrower_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white">
            <option value="">All Borrowers</option>
            {borrowers.map((b) => <option key={b.id} value={b.id}>{b.full_name}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">Loan ID</label>
          <select value={filters.loan_id} onChange={(e) => setFilters({ ...filters, loan_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white">
            <option value="">All Loans</option>
            {loans.map((l) => <option key={l.id} value={l.id}>{l.loan_code}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">Type</label>
          <select value={filters.entry_type} onChange={(e) => setFilters({ ...filters, entry_type: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white">
            <option value="all">All Types</option>
            <option value="disbursement">Disbursement</option>
            <option value="repayment">Repayment</option>
            <option value="processing_fee">Processing Fee</option>
            <option value="closure">Early Closure</option>
            <option value="reversal">Reversal</option>
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">Status</label>
          <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white">
            <option value="all">All Statuses</option>
            <option value="completed">Completed</option>
            <option value="reversed">Reversed</option>
          </select>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase border-b border-slate-200">
              <tr>
                <th className="text-left px-4 py-3">Transaction ID</th>
                <th className="text-left px-4 py-3">Date</th>
                <th className="text-left px-4 py-3">Borrower</th>
                <th className="text-left px-4 py-3">Loan ID</th>
                <th className="text-left px-4 py-3">Type</th>
                <th className="text-right px-4 py-3">Principal</th>
                <th className="text-right px-4 py-3">Interest</th>
                <th className="text-right px-4 py-3">Total</th>
                <th className="text-left px-4 py-3">Method</th>
                <th className="text-right px-4 py-3">Remaining Bal</th>
                <th className="text-left px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={11} className="p-8 text-center text-slate-500">Loading ledger...</td></tr>
              ) : entries.length === 0 ? (
                <tr><td colSpan={11} className="p-8 text-center text-slate-500">No ledger transactions match your filters.</td></tr>
              ) : (
                entries.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs font-semibold">{e.transaction_code}</td>
                    <td className="px-4 py-3 text-xs whitespace-nowrap">{formatDate(e.transaction_date)}</td>
                    <td className="px-4 py-3 font-medium">{e.borrower_name}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{e.loan_code}</td>
                    <td className="px-4 py-3 text-xs capitalize">{e.entry_type.replace("_", " ")}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatMoney(e.principal_amount, currency)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-emerald-700">{formatMoney(e.interest_amount, currency)}</td>
                    <td className={`px-4 py-3 text-right tabular-nums font-bold ${e.total_amount < 0 ? "text-red-600" : ""}`}>
                      {formatMoney(e.total_amount, currency)}
                    </td>
                    <td className="px-4 py-3 text-xs">{e.payment_method}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatMoney(e.remaining_loan_balance, currency)}</td>
                    <td className="px-4 py-3"><StatusBadge status={e.status} /></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
