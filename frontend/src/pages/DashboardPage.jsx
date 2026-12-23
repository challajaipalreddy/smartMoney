import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  Landmark,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiFetch, formatDate, formatMoney } from "../api";
import { useAuth } from "../context/AuthContext";
import { AlertBanner, PageHeader, StatusBadge } from "../components/UI";

export default function DashboardPage() {
  const { currency } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    apiFetch("/api/dashboard")
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="p-8 text-center text-slate-500">Loading financial dashboard...</div>;
  }
  if (error) {
    return <AlertBanner type="error" message={error} />;
  }

  const c = data.cards;
  const charts = data.charts || [];

  const kpiCards = [
    {
      label: "Total Money Given",
      value: formatMoney(c.total_capital_invested, currency),
      sub: "Total amount lent out",
      icon: Landmark,
      tone: "slate",
    },
    {
      label: "Total Money Received",
      value: formatMoney(c.total_amount_received, currency),
      sub: `${formatMoney(c.total_principal_recovered, currency)} principal + interest`,
      icon: ArrowDownLeft,
      tone: "emerald",
    },
    {
      label: "Interest Profit Earned",
      value: formatMoney(c.total_interest_earned, currency),
      sub: "Pure interest collected",
      icon: TrendingUp,
      tone: "emerald",
    },
    {
      label: "Money Still Pending",
      value: formatMoney(c.outstanding_principal, currency),
      sub: "Remaining principal to collect",
      icon: Wallet,
      tone: "navy",
    },
    {
      label: "Active Loans & People",
      value: `${c.total_active_loans} Loans`,
      sub: `${c.total_borrowers} registered borrowers`,
      icon: Users,
      tone: "blue",
    },
    {
      label: "Overdue Payments",
      value: c.overdue_payments_count,
      sub: `${formatMoney(c.overdue_amount, currency)} overdue`,
      icon: AlertCircle,
      tone: c.overdue_payments_count > 0 ? "red" : "emerald",
    },
  ];

  const toneMap = {
    navy: "bg-[#0B162C] text-white border-[#0B162C]",
    emerald: "bg-white text-slate-900 border-emerald-200",
    red: "bg-red-50/70 text-red-900 border-red-200",
    blue: "bg-white text-slate-900 border-blue-200",
    slate: "bg-white text-slate-900 border-slate-200",
  };

  const iconToneMap = {
    navy: "bg-white/15 text-emerald-300",
    emerald: "bg-emerald-50 text-emerald-600",
    red: "bg-red-100 text-red-600",
    blue: "bg-blue-50 text-blue-600",
    slate: "bg-slate-100 text-slate-700",
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        subtitle="Simple summary of how much money you gave, received, earned as interest, and still have pending."
        actions={
          <>
            <Link
              to="/calculator"
              className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 transition"
            >
              Interest Calculator
            </Link>
            <Link
              to="/reports"
              className="px-3.5 py-2 rounded-xl bg-[#0B162C] hover:bg-slate-800 text-white text-sm font-semibold transition"
            >
              View Reports
            </Link>
          </>
        }
      />

      {/* 6 Clear Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          const isDark = card.tone === "navy";
          return (
            <div
              key={card.label}
              className={`rounded-2xl border p-5 shadow-xs transition hover:shadow-md ${toneMap[card.tone]}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className={`text-xs font-semibold uppercase tracking-wider ${isDark ? "text-slate-300" : "text-slate-500"}`}>
                  {card.label}
                </div>
                <div className={`p-2 rounded-xl ${iconToneMap[card.tone]}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div className={`text-2xl font-bold mt-2 tabular-nums ${card.tone === "emerald" ? "text-emerald-700" : card.tone === "red" ? "text-red-700" : ""}`}>
                {card.value}
              </div>
              <div className={`text-xs mt-1 ${isDark ? "text-slate-400" : "text-slate-500"}`}>{card.sub}</div>
            </div>
          );
        })}
      </div>

      {/* Recent Transactions & Upcoming / Overdue */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="font-bold text-slate-900 text-sm">Recent Transactions</h3>
            <Link to="/ledger" className="text-xs font-semibold text-blue-600 hover:underline flex items-center gap-1">
              Full Ledger <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
                <tr>
                  <th className="text-left px-4 py-3">Date</th>
                  <th className="text-left px-4 py-3">Borrower</th>
                  <th className="text-left px-4 py-3">Loan</th>
                  <th className="text-left px-4 py-3">Type</th>
                  <th className="text-right px-4 py-3">Amount</th>
                  <th className="text-left px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.recent_transactions.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">{formatDate(t.transaction_date)}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{t.borrower_name}</td>
                    <td className="px-4 py-3 text-xs font-mono text-slate-600">{t.loan_code}</td>
                    <td className="px-4 py-3 text-xs capitalize text-slate-600">{t.entry_type.replace("_", " ")}</td>
                    <td className={`px-4 py-3 text-right font-semibold tabular-nums ${t.entry_type === "repayment" || t.entry_type === "closure" ? "text-emerald-700" : "text-slate-900"}`}>
                      {formatMoney(t.total_amount, currency)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={t.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-amber-600" />
              <h3 className="font-bold text-slate-900 text-sm">Upcoming &amp; Overdues</h3>
            </div>
            <Link to="/calendar" className="text-xs font-semibold text-blue-600 hover:underline">
              Calendar
            </Link>
          </div>
          <div className="divide-y divide-slate-100 flex-1 overflow-y-auto max-h-96">
            {data.upcoming_reminders.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-500">No upcoming dues in the next 7 days.</div>
            ) : (
              data.upcoming_reminders.map((r) => (
                <div key={r.installment_id} className="p-4 flex items-center justify-between gap-3 hover:bg-slate-50">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-slate-900 truncate">{r.borrower_name}</span>
                      <StatusBadge status={r.status} />
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {r.loan_code} • Due {formatDate(r.due_date)}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className={`text-sm font-bold tabular-nums ${r.status === "overdue" ? "text-red-600" : "text-slate-900"}`}>
                      {formatMoney(r.amount_due, currency)}
                    </div>
                    <button
                      onClick={() => navigate(`/payments/collect?borrowerId=${r.borrower_id}&loanId=${r.loan_id}`)}
                      className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 mt-0.5"
                    >
                      Collect →
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Clear Financial Graphs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <h3 className="font-bold text-slate-900 text-sm mb-1">Money Given vs Received</h3>
          <p className="text-xs text-slate-500 mb-4">Monthly lending compared with total collections</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(val) => formatMoney(val, currency)} />
                <Legend />
                <Bar dataKey="lent" name="Money Given" fill="#0B162C" radius={[6, 6, 0, 0]} />
                <Bar dataKey="repaid" name="Money Received" fill="#059669" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <h3 className="font-bold text-slate-900 text-sm mb-1">Monthly Interest Profit</h3>
          <p className="text-xs text-slate-500 mb-4">Interest earned month by month</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={charts}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(val) => formatMoney(val, currency)} />
                <Area type="monotone" dataKey="interest" name="Interest Profit" stroke="#059669" fill="#10b981" fillOpacity={0.2} strokeWidth={2.5} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
