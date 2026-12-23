import React, { useEffect, useState } from "react";
import { Download, FileSpreadsheet } from "lucide-react";
import { apiFetch, downloadFile, formatMoney } from "../api";
import { useAuth } from "../context/AuthContext";
import { AlertBanner, PageHeader } from "../components/UI";

const REPORT_TYPES = [
  { id: "daily_collection", label: "Daily Collection" },
  { id: "weekly_collection", label: "Weekly Collection" },
  { id: "monthly_collection", label: "Monthly Collection" },
  { id: "yearly_collection", label: "Yearly Collection" },
  { id: "borrower_outstanding", label: "Borrower-wise Outstanding" },
  { id: "loan_outstanding", label: "Loan-wise Outstanding" },
  { id: "interest_income", label: "Interest Income" },
  { id: "principal_recovery", label: "Principal Recovery" },
  { id: "overdue_payments", label: "Overdue Payments" },
  { id: "cash_flow", label: "Cash Flow Report" },
];

export default function ReportsPage() {
  const { currency } = useAuth();
  const [reportType, setReportType] = useState("monthly_collection");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const buildQs = () => {
    const p = new URLSearchParams();
    if (startDate) p.set("start_date", startDate);
    if (endDate) p.set("end_date", endDate);
    return p.toString();
  };

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const qs = buildQs();
      const res = await apiFetch(`/api/reports/${reportType}${qs ? `?${qs}` : ""}`);
      setReport(res);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [reportType, startDate, endDate]);

  const qs = buildQs();

  const formatCell = (val) => {
    if (typeof val === "number") {
      return Number.isInteger(val) && Math.abs(val) < 1000 ? val : formatMoney(val, currency);
    }
    return val;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Financial Reports"
        subtitle="Generate collection, interest profit, principal recovery, overdue, and cash flow reports in PDF or Excel."
        actions={
          <>
            <button
              onClick={() => downloadFile(`/api/reports/${reportType}/export.pdf${qs ? `?${qs}` : ""}`, `${reportType}.pdf`)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-700"
            >
              <Download className="w-4 h-4 text-red-600" />
              Download PDF
            </button>
            <button
              onClick={() => downloadFile(`/api/reports/${reportType}/export.xlsx${qs ? `?${qs}` : ""}`, `${reportType}.xlsx`)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Download Excel
            </button>
          </>
        }
      />

      <AlertBanner type="error" message={error} onDismiss={() => setError("")} />

      {/* Report Selector & Date Filter */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4 shadow-xs">
        <div className="flex flex-wrap gap-2">
          {REPORT_TYPES.map((rt) => (
            <button
              key={rt.id}
              onClick={() => setReportType(rt.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                reportType === rt.id
                  ? "bg-[#0B162C] text-white border-[#0B162C]"
                  : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
              }`}
            >
              {rt.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-3 pt-2 border-t border-slate-100">
          <div>
            <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">Start Date</label>
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 text-xs" />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">End Date</label>
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 text-xs" />
          </div>
          {(startDate || endDate) && (
            <button
              onClick={() => {
                setStartDate("");
                setEndDate("");
              }}
              className="px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              Clear Dates
            </button>
          )}
        </div>
      </div>

      {/* Summary Strip */}
      {report?.summary && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {Object.entries(report.summary).map(([k, v]) => (
            <div key={k} className="bg-[#0B162C] text-white rounded-2xl p-4">
              <div className="text-xs text-slate-300 capitalize">{k.replace(/_/g, " ")}</div>
              <div className="text-xl font-bold mt-1 tabular-nums text-emerald-300">
                {typeof v === "number" && !k.includes("count") && !k.includes("installments") ? formatMoney(v, currency) : v}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Report Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 font-bold text-sm text-slate-900">
          {report?.title || "Report"}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase border-b border-slate-200">
              <tr>
                {(report?.headers || []).map((h) => (
                  <th key={h} className="text-left px-4 py-3 whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={report?.headers?.length || 5} className="p-8 text-center text-slate-500">Generating report...</td></tr>
              ) : (report?.rows || []).length === 0 ? (
                <tr><td colSpan={report?.headers?.length || 5} className="p-8 text-center text-slate-500">No records found for this report period.</td></tr>
              ) : (
                report.rows.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-slate-50/70">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="px-4 py-3 tabular-nums whitespace-nowrap">
                        {formatCell(cell)}
                      </td>
                    ))}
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
