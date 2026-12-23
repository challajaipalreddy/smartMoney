import React, { useEffect, useState } from "react";
import { Database, Download, Save, ShieldCheck, Trash2, Upload, UserPlus } from "lucide-react";
import { apiFetch, downloadFile, formatDate, getToken } from "../api";
import { useAuth } from "../context/AuthContext";
import { AlertBanner, ConfirmDialog, PageHeader, StatusBadge } from "../components/UI";

export default function SettingsPage() {
  const { isAdmin, refreshSettings, refreshNotifications } = useAuth();
  const [tab, setTab] = useState("general");
  const [form, setForm] = useState(null);
  const [users, setUsers] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [newUser, setNewUser] = useState({ username: "", full_name: "", email: "", role: "accountant", password: "" });
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [saving, setSaving] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  const load = async () => {
    try {
      const cfg = await apiFetch("/api/settings");
      setForm(cfg);
      if (isAdmin) {
        const [u, logs] = await Promise.all([apiFetch("/api/users"), apiFetch("/api/audit-logs")]);
        setUsers(u);
        setAuditLogs(logs);
      }
    } catch (e) {
      setError(e.message);
    }
  };

  useEffect(() => {
    load();
  }, [isAdmin]);

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      await apiFetch("/api/settings", { method: "PUT", body: JSON.stringify(form) });
      await refreshSettings();
      setSuccess("Settings & compliance disclosures updated.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setError("");
    try {
      await apiFetch("/api/users", { method: "POST", body: JSON.stringify(newUser) });
      setNewUser({ username: "", full_name: "", email: "", role: "accountant", password: "" });
      setSuccess("User account created.");
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleToggleUser = async (uid) => {
    try {
      await apiFetch(`/api/users/${uid}/toggle`, { method: "PATCH" });
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRestore = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    setError("");
    setSuccess("");
    try {
      const res = await fetch("/api/backup/restore", {
        method: "POST",
        headers: { Authorization: `Bearer ${getToken()}` },
        body: fd,
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.detail || "Restore failed");
      }
      setSuccess("Database restored successfully from backup file.");
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  if (!form) return <div className="p-8 text-center text-slate-500">Loading settings...</div>;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings, Compliance & Backups"
        subtitle="Configure lending defaults, Indian legal & RBI transparency disclosures, user roles, audit trail, and database backups."
      />

      <AlertBanner type="success" message={success} onDismiss={() => setSuccess("")} />
      <AlertBanner type="error" message={error} onDismiss={() => setError("")} />

      <div className="flex flex-wrap gap-2">
        {[
          { id: "general", label: "Business & Lending Rules" },
          ...(isAdmin
            ? [
                { id: "users", label: "Users & Roles" },
                { id: "backup", label: "Database Backup & Restore" },
                { id: "audit", label: "Audit Logs" },
              ]
            : []),
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold border transition ${
              tab === t.id ? "bg-[#0B162C] text-white border-[#0B162C]" : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "general" && (
        <form onSubmit={handleSaveSettings} className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">Business Name</label>
              <input disabled={!isAdmin} value={form.business_name} onChange={(e) => setForm({ ...form, business_name: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm disabled:bg-slate-50" />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">Lender Full Name</label>
              <input disabled={!isAdmin} value={form.lender_name} onChange={(e) => setForm({ ...form, lender_name: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm disabled:bg-slate-50" />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">Lender Phone</label>
              <input disabled={!isAdmin} value={form.lender_phone} onChange={(e) => setForm({ ...form, lender_phone: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm disabled:bg-slate-50" />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">Currency Symbol</label>
              <input disabled={!isAdmin} value={form.currency_symbol} onChange={(e) => setForm({ ...form, currency_symbol: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm disabled:bg-slate-50" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">Business Address</label>
              <input disabled={!isAdmin} value={form.lender_address} onChange={(e) => setForm({ ...form, lender_address: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm disabled:bg-slate-50" />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">Default Monthly Rate (%)</label>
              <input type="number" step="0.01" disabled={!isAdmin} value={form.default_interest_rate} onChange={(e) => setForm({ ...form, default_interest_rate: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm disabled:bg-slate-50" />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">Default Method</label>
              <select disabled={!isAdmin} value={form.default_interest_method} onChange={(e) => setForm({ ...form, default_interest_method: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white disabled:bg-slate-50">
                <option value="reducing">Reducing Balance</option>
                <option value="flat">Flat Monthly</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">Default Late Fee</label>
              <input type="number" step="1" disabled={!isAdmin} value={form.default_late_fee} onChange={(e) => setForm({ ...form, default_late_fee: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm disabled:bg-slate-50" />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">Due Soon Reminder Window (Days)</label>
              <input type="number" min="1" max="30" disabled={!isAdmin} value={form.due_soon_days} onChange={(e) => setForm({ ...form, due_soon_days: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm disabled:bg-slate-50" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">WhatsApp Reminder Template</label>
            <textarea rows={2} disabled={!isAdmin} value={form.whatsapp_template} onChange={(e) => setForm({ ...form, whatsapp_template: e.target.value })} className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm disabled:bg-slate-50" />
            <p className="text-[11px] text-slate-400 mt-1">Variables: {"{borrower_name}"}, {"{business_name}"}, {"{amount}"}, {"{loan_code}"}, {"{due_date}"}, {"{remaining_principal}"}</p>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-slate-600 mb-1 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600" /> Lawful Lending &amp; Key Fact Disclosure
            </label>
            <textarea rows={3} disabled={!isAdmin} value={form.legal_disclosure} onChange={(e) => setForm({ ...form, legal_disclosure: e.target.value })} className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm disabled:bg-slate-50" />
          </div>

          {isAdmin && (
            <div className="flex justify-end">
              <button type="submit" disabled={saving} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B162C] hover:bg-slate-800 text-white text-sm font-semibold">
                <Save className="w-4 h-4" /> {saving ? "Saving..." : "Save Settings"}
              </button>
            </div>
          )}
        </form>
      )}

      {tab === "users" && isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleCreateUser} className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3.5 h-fit">
            <div className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-emerald-600" /> Add User Account
            </div>
            <input required placeholder="Username" value={newUser.username} onChange={(e) => setNewUser({ ...newUser, username: e.target.value })} className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
            <input required placeholder="Full Name" value={newUser.full_name} onChange={(e) => setNewUser({ ...newUser, full_name: e.target.value })} className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
            <input type="email" placeholder="Email (optional)" value={newUser.email} onChange={(e) => setNewUser({ ...newUser, email: e.target.value })} className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
            <select value={newUser.role} onChange={(e) => setNewUser({ ...newUser, role: e.target.value })} className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white">
              <option value="accountant">Accountant (View + Collect Payments)</option>
              <option value="admin">Admin (Full Access)</option>
            </select>
            <input required type="password" minLength={6} placeholder="Password (min 6 chars)" value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
            <button type="submit" className="w-full py-2.5 rounded-xl bg-[#0B162C] text-white text-sm font-semibold">Create User</button>
          </form>

          <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500 text-xs uppercase border-b border-slate-200">
                <tr>
                  <th className="text-left px-4 py-3">User</th>
                  <th className="text-left px-4 py-3">Role</th>
                  <th className="text-left px-4 py-3">Status</th>
                  <th className="text-right px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{u.full_name}</div>
                      <div className="text-xs text-slate-500">@{u.username} {u.email ? `• ${u.email}` : ""}</div>
                    </td>
                    <td className="px-4 py-3 capitalize font-medium">{u.role}</td>
                    <td className="px-4 py-3"><StatusBadge status={u.is_active ? "active" : "inactive"} /></td>
                    <td className="px-4 py-3 text-right">
                      <button onClick={() => handleToggleUser(u.id)} className="text-xs font-semibold text-blue-600 hover:underline">
                        {u.is_active ? "Deactivate" : "Activate"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "backup" && isAdmin && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-3">
              <div className="flex items-center gap-2 font-bold text-slate-900">
                <Database className="w-5 h-5 text-emerald-600" /> Export Full Backup
              </div>
              <p className="text-sm text-slate-600">
                Download a complete JSON snapshot of all borrowers, loans, installment schedules, payments, ledger entries, and settings.
              </p>
              <button
                onClick={() => downloadFile("/api/backup/export", `smartmoney_backup_${new Date().toISOString().slice(0, 10)}.json`)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0B162C] hover:bg-slate-800 text-white text-sm font-semibold"
              >
                <Download className="w-4 h-4" /> Download Backup (.json)
              </button>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-3">
              <div className="flex items-center gap-2 font-bold text-slate-900">
                <Upload className="w-5 h-5 text-blue-600" /> Restore from Backup
              </div>
              <p className="text-sm text-slate-600">
                Restore your portfolio from a previously exported SmartMoney JSON backup file. Current transactional records will be replaced.
              </p>
              <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-sm font-semibold text-slate-800 cursor-pointer">
                <Upload className="w-4 h-4" /> Select Backup File to Restore
                <input type="file" accept=".json,application/json" onChange={handleRestore} className="hidden" />
              </label>
            </div>
          </div>

          <div className="bg-red-50/60 rounded-2xl border border-red-200 p-6 space-y-3">
            <div className="flex items-center gap-2 font-bold text-red-900">
              <Trash2 className="w-5 h-5 text-red-600" /> Clear All Data (Start Fresh)
            </div>
            <p className="text-sm text-red-800">
              Permanently delete all borrowers, loans, installments, payments, ledger entries, and notifications so you can start with an empty ledger. Your login account and settings will be kept.
            </p>
            <button
              type="button"
              onClick={() => setResetOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold"
            >
              <Trash2 className="w-4 h-4" /> Delete All Borrowers &amp; Loans
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        danger
        loading={resetting}
        title="Clear All SmartMoney Data?"
        message="This will permanently delete ALL borrowers, loans, payments, ledger history, and notifications. Download a JSON backup first if you want a copy. Your login account will remain active."
        confirmText="Yes, Delete All Data"
        onConfirm={async () => {
          setResetting(true);
          setError("");
          try {
            await apiFetch("/api/backup/reset-all", { method: "POST" });
            setResetOpen(false);
            setSuccess("All borrowers, loans, payments, and ledger entries have been deleted. You are starting fresh.");
            refreshNotifications();
            load();
          } catch (err) {
            setError(err.message);
          } finally {
            setResetting(false);
          }
        }}
      />

      {tab === "audit" && isAdmin && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500 text-xs uppercase border-b border-slate-200">
                <tr>
                  <th className="text-left px-4 py-3">Timestamp</th>
                  <th className="text-left px-4 py-3">User</th>
                  <th className="text-left px-4 py-3">Action</th>
                  <th className="text-left px-4 py-3">Entity</th>
                  <th className="text-left px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">{formatDate(l.created_at)}</td>
                    <td className="px-4 py-3 font-medium">{l.username}</td>
                    <td className="px-4 py-3 font-mono text-xs">{l.action}</td>
                    <td className="px-4 py-3 text-xs">{l.entity_type} ({l.entity_id})</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{l.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
