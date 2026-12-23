import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Edit2, Eye, Search, UserPlus, UserX } from "lucide-react";
import { apiFetch, formatDate, formatMoney } from "../api";
import { useAuth } from "../context/AuthContext";
import { AlertBanner, ConfirmDialog, PageHeader, StatusBadge } from "../components/UI";

export default function BorrowersPage() {
  const { isAdmin, currency } = useAuth();
  const navigate = useNavigate();
  const [borrowers, setBorrowers] = useState([]);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (status !== "all") params.set("status", status);
      const res = await apiFetch(`/api/borrowers?${params.toString()}`);
      setBorrowers(res);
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

  const handleDeactivate = async () => {
    if (!confirmTarget) return;
    setBusy(true);
    try {
      await apiFetch(`/api/borrowers/${confirmTarget.id}`, { method: "DELETE" });
      setConfirmTarget(null);
      load();
    } catch (e) {
      setError(e.message);
      setConfirmTarget(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Borrowers"
        subtitle="Manage borrower profiles, loan exposure, repayment history, and KYC records."
        actions={
          isAdmin && (
            <Link
              to="/borrowers/new"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0B162C] hover:bg-slate-800 text-white text-sm font-semibold"
            >
              <UserPlus className="w-4 h-4" />
              Add Borrower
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
            placeholder="Search by name, mobile number, or Borrower ID..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 text-sm focus:border-[#0B162C] outline-none"
          />
        </div>
        <div className="flex items-center gap-2">
          {["all", "active", "inactive"].map((st) => (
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
                <th className="text-left px-4 py-3">Borrower</th>
                <th className="text-left px-4 py-3">Mobile</th>
                <th className="text-left px-4 py-3">Loans</th>
                <th className="text-right px-4 py-3">Total Borrowed</th>
                <th className="text-right px-4 py-3">Total Repaid</th>
                <th className="text-right px-4 py-3">Outstanding</th>
                <th className="text-left px-4 py-3">Status</th>
                <th className="text-right px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-500">
                    Loading borrowers...
                  </td>
                </tr>
              ) : borrowers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-500">
                    No borrowers match your search.
                  </td>
                </tr>
              ) : (
                borrowers.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {b.photo_url ? (
                          <img src={b.photo_url} alt={b.full_name} className="w-9 h-9 rounded-full object-cover border border-slate-200" />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-slate-900 text-white text-xs font-bold flex items-center justify-center">
                            {b.full_name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <Link to={`/borrowers/${b.id}`} className="font-semibold text-slate-900 hover:text-blue-600">
                            {b.full_name}
                          </Link>
                          <div className="text-xs text-slate-500 font-mono">
                            {b.borrower_code} • Reg {formatDate(b.date_registered)}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700 tabular-nums">
                      <div>{b.mobile}</div>
                      {b.alt_mobile && <div className="text-xs text-slate-400">{b.alt_mobile}</div>}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      <span className="font-semibold">{b.active_loans_count}</span> active / {b.loans_count} total
                      {b.overdue_loans_count > 0 && (
                        <div className="text-red-600 font-semibold">{b.overdue_loans_count} overdue</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums">{formatMoney(b.total_borrowed, currency)}</td>
                    <td className="px-4 py-3 text-right font-medium text-emerald-700 tabular-nums">{formatMoney(b.total_repaid, currency)}</td>
                    <td className="px-4 py-3 text-right font-bold text-slate-900 tabular-nums">{formatMoney(b.outstanding_balance, currency)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={b.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => navigate(`/borrowers/${b.id}`)}
                          title="View Profile"
                          className="p-1.5 rounded-lg text-slate-600 hover:text-blue-600 hover:bg-blue-50"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {isAdmin && (
                          <>
                            <button
                              onClick={() => navigate(`/borrowers/${b.id}/edit`)}
                              title="Edit Borrower"
                              className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            {b.status === "active" && (
                              <button
                                onClick={() => setConfirmTarget(b)}
                                title="Deactivate Borrower"
                                className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50"
                              >
                                <UserX className="w-4 h-4" />
                              </button>
                            )}
                          </>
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

      <ConfirmDialog
        open={!!confirmTarget}
        onClose={() => setConfirmTarget(null)}
        onConfirm={handleDeactivate}
        loading={busy}
        danger
        title="Deactivate Borrower"
        message={`Are you sure you want to mark ${confirmTarget?.full_name} as inactive? Borrowers with active or overdue loans cannot be deactivated.`}
        confirmText="Deactivate"
      />
    </div>
  );
}
