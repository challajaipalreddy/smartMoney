import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronLeft, ChevronRight, MessageSquare, Send } from "lucide-react";
import { apiFetch, formatDate, formatMoney } from "../api";
import { useAuth } from "../context/AuthContext";
import { AlertBanner, Modal, PageHeader } from "../components/UI";

const COLOR_DOT = {
  green: "bg-emerald-500",
  yellow: "bg-amber-400",
  red: "bg-red-500",
  blue: "bg-blue-500",
};

const COLOR_PILL = {
  green: "bg-emerald-50 text-emerald-800 border-emerald-200",
  yellow: "bg-amber-50 text-amber-800 border-amber-200",
  red: "bg-red-50 text-red-800 border-red-200",
  blue: "bg-blue-50 text-blue-800 border-blue-200",
};

export default function CalendarPage() {
  const navigate = useNavigate();
  const { currency } = useAuth();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [data, setData] = useState(null);
  const [activeBucket, setActiveBucket] = useState("today");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [reminderModal, setReminderModal] = useState(null);
  const [customMsg, setCustomMsg] = useState("");

  const load = async (y, m) => {
    setLoading(true);
    try {
      const res = await apiFetch(`/api/calendar?year=${y}&month=${m}`);
      setData(res);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(year, month);
  }, [year, month]);

  const shiftMonth = (delta) => {
    const dt = new Date(year, month - 1 + delta, 1);
    setYear(dt.getFullYear());
    setMonth(dt.getMonth() + 1);
  };

  const monthLabel = new Date(year, month - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  const daysInMonth = new Date(year, month, 0).getDate();
  const firstWeekday = new Date(year, month - 1, 1).getDay();

  const eventsByDay = {};
  (data?.events || []).forEach((ev) => {
    const day = Number(ev.due_date.split("-")[2]);
    if (!eventsByDay[day]) eventsByDay[day] = [];
    eventsByDay[day].push(ev);
  });

  const bucketList = data?.buckets?.[activeBucket] || [];

  const openReminder = (item) => {
    setReminderModal(item);
    setCustomMsg(item.whatsapp_message);
  };

  const launchChannel = async (channel) => {
    if (!reminderModal) return;
    const phone = String(reminderModal.borrower_mobile || "").replace(/\D/g, "");
    const e164 = phone.length === 10 ? `91${phone}` : phone;
    const encoded = encodeURIComponent(customMsg);
    if (channel === "whatsapp") {
      window.open(`https://wa.me/${e164}?text=${encoded}`, "_blank", "noopener");
    } else {
      window.open(`sms:${reminderModal.borrower_mobile}?body=${encoded}`, "_self");
    }
    try {
      await apiFetch(`/api/calendar/log-reminder?loan_id=${reminderModal.loan_id}&channel=${channel}`, {
        method: "POST",
      });
    } catch {
      // ignore
    }
    setReminderModal(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payment Calendar & Reminders"
        subtitle="Track paid, due soon, overdue, and upcoming installments with instant WhatsApp & SMS reminders."
      />

      <AlertBanner type="error" message={error} onDismiss={() => setError("")} />

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 bg-white rounded-2xl border border-slate-200 px-5 py-3 text-xs font-semibold">
        <span className="flex items-center gap-2"><span className="w-3 h-3 rounded-full bg-emerald-500" /> Green: Paid</span>
        <span className="flex items-center gap-2"><span className="w-3 h-3 rounded-full bg-amber-400" /> Yellow: Due Soon</span>
        <span className="flex items-center gap-2"><span className="w-3 h-3 rounded-full bg-red-500" /> Red: Overdue</span>
        <span className="flex items-center gap-2"><span className="w-3 h-3 rounded-full bg-blue-500" /> Blue: Upcoming</span>
      </div>

      {/* Calendar Grid */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="font-bold text-slate-900">{monthLabel}</h3>
          <div className="flex items-center gap-2">
            <button onClick={() => shiftMonth(-1)} className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => {
                setYear(now.getFullYear());
                setMonth(now.getMonth() + 1);
              }}
              className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold hover:bg-slate-50"
            >
              Today
            </button>
            <button onClick={() => shiftMonth(1)} className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 bg-slate-50 border-b border-slate-200 text-center text-xs font-semibold text-slate-500 py-2">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
            <div key={d}>{d}</div>
          ))}
        </div>

        {loading ? (
          <div className="p-10 text-center text-slate-500 text-sm">Loading calendar...</div>
        ) : (
          <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
            {Array.from({ length: firstWeekday }).map((_, idx) => (
              <div key={`empty-${idx}`} className="min-h-24 bg-slate-50/40 p-2" />
            ))}
            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const day = idx + 1;
              const items = eventsByDay[day] || [];
              const isToday = year === now.getFullYear() && month === now.getMonth() + 1 && day === now.getDate();
              return (
                <div key={day} className={`min-h-24 p-1.5 sm:p-2 ${isToday ? "bg-blue-50/40" : "bg-white"}`}>
                  <div className={`text-xs font-bold mb-1 ${isToday ? "text-blue-700" : "text-slate-600"}`}>
                    {day} {isToday && <span className="text-[10px] font-semibold">(Today)</span>}
                  </div>
                  <div className="space-y-1">
                    {items.map((ev) => (
                      <button
                        key={ev.installment_id}
                        onClick={() => openReminder(ev)}
                        className={`w-full text-left px-1.5 py-1 rounded-lg border text-[11px] leading-tight transition hover:opacity-85 ${COLOR_PILL[ev.color]}`}
                      >
                        <div className="flex items-center gap-1 font-semibold truncate">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${COLOR_DOT[ev.color]}`} />
                          <span className="truncate">{ev.borrower_name}</span>
                        </div>
                        <div className="tabular-nums opacity-90">{formatMoney(ev.amount_due, currency)}</div>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Collection Buckets */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap gap-2">
          {[
            { id: "today", label: `Today (${data?.buckets?.today?.length || 0})` },
            { id: "tomorrow", label: `Tomorrow (${data?.buckets?.tomorrow?.length || 0})` },
            { id: "this_week", label: `This Week (${data?.buckets?.this_week?.length || 0})` },
            { id: "this_month", label: `This Month (${data?.buckets?.this_month?.length || 0})` },
            { id: "overdue", label: `Overdue Borrowers (${data?.buckets?.overdue?.length || 0})` },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveBucket(tab.id)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition ${
                activeBucket === tab.id
                  ? tab.id === "overdue"
                    ? "bg-red-600 text-white"
                    : "bg-[#0B162C] text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
              <tr>
                <th className="text-left px-4 py-3">Borrower</th>
                <th className="text-left px-4 py-3">Loan ID</th>
                <th className="text-left px-4 py-3">Due Date</th>
                <th className="text-right px-4 py-3">Due Amount</th>
                <th className="text-right px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {bucketList.length === 0 ? (
                <tr><td colSpan={5} className="p-6 text-center text-slate-500">No dues in this collection window.</td></tr>
              ) : (
                bucketList.map((item) => (
                  <tr key={item.installment_id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{item.borrower_name}</div>
                      <div className="text-xs text-slate-400">{item.borrower_mobile}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">{item.loan_code} (#{item.installment_number})</td>
                    <td className="px-4 py-3 text-xs">{formatDate(item.due_date)}</td>
                    <td className={`px-4 py-3 text-right tabular-nums font-bold ${item.color === "red" ? "text-red-600" : "text-slate-900"}`}>
                      {formatMoney(item.remaining_due, currency)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          onClick={() => openReminder(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
                        >
                          <MessageSquare className="w-3.5 h-3.5" /> Remind
                        </button>
                        <button
                          onClick={() => navigate(`/payments/collect?borrowerId=${item.borrower_id}&loanId=${item.loan_id}`)}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                        >
                          Collect
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Reminder Modal */}
      <Modal open={!!reminderModal} onClose={() => setReminderModal(null)} title={`Send Payment Reminder — ${reminderModal?.borrower_name}`}>
        <div className="space-y-4">
          <div className="text-xs text-slate-600">
            Loan <strong className="font-mono">{reminderModal?.loan_code}</strong> • Due {formatDate(reminderModal?.due_date)} • Amount{" "}
            <strong>{formatMoney(reminderModal?.remaining_due ?? reminderModal?.amount_due, currency)}</strong>
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">Customizable Reminder Message</label>
            <textarea
              rows={4}
              value={customMsg}
              onChange={(e) => setCustomMsg(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div className="flex flex-wrap justify-between gap-2 pt-2">
            {reminderModal?.status !== "paid" && (
              <button
                type="button"
                onClick={() => navigate(`/payments/collect?borrowerId=${reminderModal.borrower_id}&loanId=${reminderModal.loan_id}`)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
              >
                Go to Collect Payment
              </button>
            )}
            <div className="flex gap-2 ml-auto">
              <button
                type="button"
                onClick={() => launchChannel("sms")}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
              >
                <Send className="w-3.5 h-3.5" /> Send SMS
              </button>
              <button
                type="button"
                onClick={() => launchChannel("whatsapp")}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                <Send className="w-3.5 h-3.5" /> Send WhatsApp
              </button>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
