import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Bell, CheckCheck, CheckCircle2, Info } from "lucide-react";
import { apiFetch, formatDate } from "../api";
import { useAuth } from "../context/AuthContext";
import { AlertBanner, PageHeader } from "../components/UI";

export default function NotificationsPage() {
  const { refreshNotifications } = useAuth();
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch("/api/notifications");
      setItems(res.items || []);
      setUnread(res.unread_count || 0);
      refreshNotifications();
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const markRead = async (id) => {
    await apiFetch(`/api/notifications/${id}/read`, { method: "POST" });
    load();
  };

  const markAllRead = async () => {
    await apiFetch("/api/notifications/read-all", { method: "POST" });
    load();
  };

  const iconFor = (sev) => {
    if (sev === "danger") return <AlertTriangle className="w-5 h-5 text-red-600" />;
    if (sev === "warning") return <Bell className="w-5 h-5 text-amber-600" />;
    if (sev === "success") return <CheckCircle2 className="w-5 h-5 text-emerald-600" />;
    return <Info className="w-5 h-5 text-blue-600" />;
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <PageHeader
        title="Notifications"
        subtitle={`${unread} unread alerts covering upcoming due dates, missed repayments, new loans, and closures.`}
        actions={
          unread > 0 && (
            <button
              onClick={markAllRead}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B162C] text-white text-sm font-semibold"
            >
              <CheckCheck className="w-4 h-4" />
              Mark All Read
            </button>
          )
        }
      />

      <AlertBanner type="error" message={error} onDismiss={() => setError("")} />

      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs divide-y divide-slate-100">
        {loading ? (
          <div className="p-8 text-center text-slate-500">Loading notifications...</div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center text-slate-500">All caught up! No notifications yet.</div>
        ) : (
          items.map((n) => (
            <div
              key={n.id}
              className={`p-4 sm:p-5 flex items-start justify-between gap-4 ${n.is_read ? "bg-white opacity-75" : "bg-blue-50/30"}`}
            >
              <div className="flex items-start gap-3.5">
                <div className="p-2 rounded-xl bg-slate-100 shrink-0 mt-0.5">{iconFor(n.severity)}</div>
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="font-bold text-sm text-slate-900">{n.title}</h4>
                    {!n.is_read && <span className="w-2 h-2 rounded-full bg-blue-600" />}
                  </div>
                  <p className="text-sm text-slate-600 mt-0.5">{n.message}</p>
                  <div className="flex items-center gap-3 mt-2 text-xs text-slate-400">
                    <span>{formatDate(n.created_at)}</span>
                    {n.related_loan_id && (
                      <Link to={`/loans/${n.related_loan_id}`} className="text-blue-600 font-semibold hover:underline">
                        View Loan
                      </Link>
                    )}
                    {n.related_borrower_id && (
                      <Link to={`/borrowers/${n.related_borrower_id}`} className="text-blue-600 font-semibold hover:underline">
                        View Borrower
                      </Link>
                    )}
                  </div>
                </div>
              </div>
              {!n.is_read && (
                <button
                  onClick={() => markRead(n.id)}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 shrink-0"
                >
                  Mark Read
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
