import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, FilePlus2, PlusCircle, Search } from "lucide-react";
import { apiFetch, formatDate, formatMoney } from "../api";
import { useAuth } from "../context/AuthContext";
import { AlertBanner, PageHeader, StatusBadge } from "../components/UI";

export default function LoansPage() {
  const { isAdmin, currency } = useAuth();
  const navigate = useNavigate();
  const [loans, setLoans] = useState([]);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (status !== "all") params.set("status", status);
      const res = await apiFetch(`/api/loans?${params.toString()}`);
      setLoans(res);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [q, status]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Loans"
        subtitle="Track all active, overdue, closed, and renewed loans across borrowers."
        actions={
          isAdmin && (
            <Link
              to="/loans/new"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0B162C] hover:bg-slate-800 text-white text-sm font-semibold"
            >
              <FilePlus2 className="w-4 h-4" />
              Create New Loan
            </Link>
          )
        }
      />

      <AlertBanner type="error" message={error} onDismiss={() => setError("")} />

      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between shadow-xs">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by Loan ID, borrower name, or phone..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 text-sm focus:border-[#0B162C] outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {["all", "active", "overdue", "closed", "renewed"].map((st) => (
            <button
              key={st}
              onClick={() => setStatus(st)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold capitalize border transition ${
                status === st
                  ? "bg-[#0B162C] text-white border-[#0B162C]"
                  : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase border-b border-slate-200">
              <tr>
                <th className="text-left px-4 py-3">Loan ID</th>
                <th className="text-left px-4 py-3">Borrower</th>
                <th className="text-left px-4 py-3">Terms</th>
                <th className="text-right px-4 py-3">Principal</th>
                <th className="text-right px-4 py-3">Installment</th>
                <th className="text-right px-4 py-3">Remaining</th>
                <th className="text-right px-4 py-3">Interest Earned</th>
                <th className="text-left px-4 py-3">Next Due</th>
                <th className="text-left px-4 py-3">Status</th>
                <th className="text-right px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={10} className="p-8 text-center text-slate-500">
                    Loading loans...
                  </td>
                </tr>
              ) : loans.length === 0 ? (
                <tr>
                  <td colSpan={10} className="p-8 text-center text-slate-500">
                    No loans found.
                  </td>
                </tr>
              ) : (
                loans.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-semibold text-blue-600">
                      <Link to={`/loans/${l.id}`} className="hover:underline">
                        {l.loan_code}
                      </Link>
                      <div className="text-[11px] text-slate-400 font-sans">{formatDate(l.issue_date)}</div>
                    </td>
                    <td className="px-4 py-3">
                      <Link to={`/borrowers/${l.borrower_id}`} className="font-semibold text-slate-900 hover:text-blue-600">
                        {l.borrower_name}
                      </Link>
                      <div className="text-xs text-slate-400">{l.borrower_mobile}</div>
                    </td>
                    <td className="px-4 py-3 text-xs capitalize text-slate-600">
                      <div>
                        {l.interest_method === "interest_only" ? "Interest & Extend" : l.interest_method} • {l.interest_rate_monthly}%/mo
                      </div>
                      <div className="text-slate-400">
                        {l.repayment_frequency} ({formatMoney(l.current_period_interest, currency)}/period)
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-medium">{formatMoney(l.principal_amount, currency)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatMoney(l.installment_amount, currency)}</td>
                    <td className="px-4 py-3 text-right tabular-nums font-bold text-slate-900">
                      {formatMoney(l.remaining_principal, currency)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-emerald-700 font-medium">
                      {formatMoney(l.interest_collected, currency)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{formatDate(l.next_due_date)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={l.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => navigate(`/loans/${l.id}`)}
                          title="View Schedule & Details"
                          className="p-1.5 rounded-lg text-slate-600 hover:text-blue-600 hover:bg-blue-50"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {l.status !== "closed" && l.status !== "renewed" && (
                          <button
                            onClick={() => navigate(`/payments/collect?borrowerId=${l.borrower_id}&loanId=${l.id}`)}
                            title="Collect Repayment"
                            className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50"
                          >
                            <PlusCircle className="w-4 h-4" />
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
    </div>
  );
}
