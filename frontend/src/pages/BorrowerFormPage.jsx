import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Save, Upload } from "lucide-react";
import { apiFetch, getToken } from "../api";
import { AlertBanner, PageHeader } from "../components/UI";

export default function BorrowerFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();

  const [form, setForm] = useState({
    full_name: "",
    mobile: "",
    alt_mobile: "",
    address: "",
    photo_url: "",
    id_type: "PAN",
    id_number: "",
    date_registered: new Date().toISOString().slice(0, 10),
    notes: "",
    status: "active",
  });
  const [maskedExisting, setMaskedExisting] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isEdit) {
      apiFetch(`/api/borrowers/${id}`)
        .then((b) => {
          setForm({
            full_name: b.full_name || "",
            mobile: b.mobile || "",
            alt_mobile: b.alt_mobile || "",
            address: b.address || "",
            photo_url: b.photo_url || "",
            id_type: b.id_type || "PAN",
            id_number: "",
            date_registered: b.date_registered || new Date().toISOString().slice(0, 10),
            notes: b.notes || "",
            status: b.status || "active",
          });
          setMaskedExisting(b.id_number_masked || "");
        })
        .catch((e) => setError(e.message));
    }
  }, [id, isEdit]);

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await fetch("/api/borrowers/upload-photo", {
        method: "POST",
        headers: { Authorization: `Bearer ${getToken()}` },
        body: fd,
      });
      if (!res.ok) throw new Error("Photo upload failed");
      const data = await res.json();
      setForm((prev) => ({ ...prev, photo_url: data.photo_url }));
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      const payload = { ...form };
      if (isEdit && !payload.id_number) {
        delete payload.id_number;
      }
      if (isEdit) {
        await apiFetch(`/api/borrowers/${id}`, { method: "PUT", body: JSON.stringify(payload) });
        navigate(`/borrowers/${id}`);
      } else {
        const created = await apiFetch("/api/borrowers", { method: "POST", body: JSON.stringify(payload) });
        navigate(`/borrowers/${created.id}`);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <PageHeader
        title={isEdit ? "Edit Borrower" : "Add New Borrower"}
        subtitle="Register borrower details with encrypted identification storage."
        actions={
          <button
            onClick={() => navigate(-1)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
        }
      />

      <AlertBanner type="error" message={error} onDismiss={() => setError("")} />

      <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">Full Name *</label>
            <input
              type="text"
              required
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-[#0B162C] outline-none"
              placeholder="e.g., Rajesh Sharma"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">Mobile Number *</label>
            <input
              type="tel"
              required
              value={form.mobile}
              onChange={(e) => setForm({ ...form, mobile: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-[#0B162C] outline-none"
              placeholder="10-digit mobile"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">Alternative Mobile</label>
            <input
              type="tel"
              value={form.alt_mobile}
              onChange={(e) => setForm({ ...form, alt_mobile: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-[#0B162C] outline-none"
              placeholder="Optional secondary contact"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">Address</label>
            <textarea
              rows={2}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-[#0B162C] outline-none"
              placeholder="Residential or shop address"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">ID Type (Optional)</label>
            <select
              value={form.id_type}
              onChange={(e) => setForm({ ...form, id_type: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:border-[#0B162C] outline-none"
            >
              <option value="PAN">PAN Card</option>
              <option value="Aadhaar">Aadhaar (Last 4 / Masked)</option>
              <option value="Voter ID">Voter ID</option>
              <option value="Driving License">Driving License</option>
              <option value="Passport">Passport</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
              ID Number (Encrypted at rest)
            </label>
            <input
              type="text"
              value={form.id_number}
              onChange={(e) => setForm({ ...form, id_number: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-[#0B162C] outline-none"
              placeholder={maskedExisting ? `Current: ${maskedExisting} (leave blank to keep)` : "Optional ID reference"}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">Date Registered</label>
            <input
              type="date"
              disabled={isEdit}
              value={form.date_registered}
              onChange={(e) => setForm({ ...form, date_registered: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white disabled:bg-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">Status</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">Profile Photograph (Optional)</label>
            <div className="flex items-center gap-4">
              {form.photo_url && (
                <img src={form.photo_url} alt="Borrower" className="w-12 h-12 rounded-full object-cover border border-slate-200" />
              )}
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer">
                <Upload className="w-4 h-4" />
                Upload Photo
                <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
              </label>
            </div>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">Notes</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-[#0B162C] outline-none"
              placeholder="Business notes, payment preference, guarantor reference..."
            />
          </div>
        </div>

        <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B162C] hover:bg-slate-800 text-white text-sm font-semibold disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            {saving ? "Saving..." : isEdit ? "Update Borrower" : "Create Borrower"}
          </button>
        </div>
      </form>
    </div>
  );
}
