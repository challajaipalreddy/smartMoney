import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Download, Edit2, FilePlus2, Phone, PlusCircle, Shield } from "lucide-react";
import { apiFetch, downloadFile, formatDate, formatMoney } from "../api";
import { useAuth } from "../context/AuthContext";
import { AlertBanner, PageHeader, StatusBadge } from "../components/UI";

export default function BorrowerProfilePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { isAdmin, currency } = useAuth();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    apiFetch(`/api/borrowers/${id}`)
      .then(setProfile)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <div className="p-8 text-center text-slate-500">Loading borrower profile...</div>;
  if (error) return <AlertBanner type="error" message={error} />;
  if (!profile) return null;

  const activeLoans = profile.loans.filter((l) => l.status === "active" || l.status === "overdue");
  const closedLoans = profile.loans.filter((l) => l.status === "closed" || l.status === "renewed");

  return (
    <div className="space-y-6">
      <PageHeader
        title={profile.full_name}
        subtitle={`Borrower ID: ${profile.borrower_code} • Registered ${formatDate(profile.date_registered)}`}
        actions={
          <>
            <button
              onClick={() => navigate("/borrowers")}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700"
            >
              <ArrowLeft className="w-4 h-4" />
              All Borrowers
            </button>
            <button
              onClick={() => downloadFile(`/api/borrowers/${id}/statement.pdf`, `${profile.borrower_code}_statement.pdf`)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="w-4 h-4" />
              Account Statement PDF
            </button>
            <Link
              to={`/payments/collect?borrowerId=${profile.id}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
            >
              <PlusCircle className="w-4 h-4" />
              Collect Payment
            </Link>
            {isAdmin && (
              <>
                <Link
                  to={`/loans/new?borrowerId=${profile.id}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B162C] hover:bg-slate-800 text-white text-sm font-semibold"
                >
                  <FilePlus2 className="w-4 h-4" />
                  Issue Loan
                </Link>
                <Link
                  to={`/borrowers/${profile.id}/edit`}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700"
                >
                  <Edit2 className="w-4 h-4" />
                  Edit
                </Link>
              </>
            )}
          </>
        }
      />

      {/* Profile Header + Financial Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
          <div className="flex items-center gap-4">
            {profile.photo_url ? (
              <img src={profile.photo_url} alt={profile.full_name} className="w-16 h-16 rounded-2xl object-cover border border-slate-200" />
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-[#0B162C] text-white font-bold text-xl flex items-center justify-center">
                {profile.full_name.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-900">{profile.full_name}</span>
                <StatusBadge status={profile.status} />
              </div>
              <div className="text-xs text-slate-500 mt-1 flex items-center gap-1">
                <Phone className="w-3.5 h-3.5" /> {profile.mobile} {profile.alt_mobile ? ` / ${profile.alt_mobile}` : ""}
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 text-xs space-y-2 text-slate-600">
            <div>
              <span className="font-semibold text-slate-800">Address:</span> {profile.address || "-"}
            </div>
            <div className="flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-emerald-600" />
              <span className="font-semibold text-slate-800">KYC ID:</span>{" "}
              {profile.id_type ? `${profile.id_type}: ${profile.id_number_masked || "Not provided"}` : "Not provided"}
            </div>
            <div>
              <span className="font-semibold text-slate-800">Notes:</span> {profile.notes || "-"}
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
            <div className="text-xs font-semibold text-slate-500">Total Borrowed</div>
            <div className="text-xl font-bold text-slate-900 mt-2 tabular-nums">{formatMoney(profile.total_borrowed, currency)}</div>
            <div className="text-xs text-slate-400 mt-1">{profile.loans_count} loans total</div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
            <div className="text-xs font-semibold text-slate-500">Total Repaid</div>
            <div className="text-xl font-bold text-emerald-700 mt-2 tabular-nums">{formatMoney(profile.total_repaid, currency)}</div>
            <div className="text-xs text-slate-400 mt-1">Principal + Interest</div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
            <div className="text-xs font-semibold text-slate-500">Interest Paid</div>
            <div className="text-xl font-bold text-emerald-700 mt-2 tabular-nums">{formatMoney(profile.total_interest_paid, currency)}</div>
            <div className="text-xs text-slate-400 mt-1">Collected profit</div>
          </div>
          <div className="bg-[#0B162C] text-white rounded-2xl p-4 shadow-xs">
            <div className="text-xs font-semibold text-slate-300">Outstanding Principal</div>
            <div className="text-xl font-bold mt-2 tabular-nums">{formatMoney(profile.outstanding_balance, currency)}</div>
            <div className="text-xs text-slate-400 mt-1">{activeLoans.length} active loans</div>
          </div>
        </div>
      </div>

      {/* Active & Closed Loans */}
      {[
        { title: `Active & Overdue Loans (${activeLoans.length})`, list: activeLoans },
        { title: `Closed & Renewed Loans (${closedLoans.length})`, list: closedLoans },
      ].map((section) => (
        <div key={section.title} className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 font-bold text-slate-900 text-sm">{section.title}</div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
                <tr>
                  <th className="text-left px-4 py-3">Loan ID</th>
                  <th className="text-left px-4 py-3">Method &amp; Rate</th>
                  <th className="text-right px-4 py-3">Original Principal</th>
                  <th className="text-right px-4 py-3">Installment</th>
                  <th className="text-right px-4 py-3">Total Paid</th>
                  <th className="text-right px-4 py-3">Interest Paid</th>
                  <th className="text-right px-4 py-3">Remaining Principal</th>
                  <th className="text-right px-4 py-3">Pending Interest</th>
                  <th className="text-left px-4 py-3">Next Due</th>
                  <th className="text-left px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {section.list.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="p-6 text-center text-slate-500">
                      No loans in this category.
                    </td>
                  </tr>
                ) : (
                  section.list.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <Link to={`/loans/${l.id}`} className="font-mono font-semibold text-blue-600 hover:underline">
                          {l.loan_code}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-xs capitalize text-slate-600">
                        {l.interest_method} • {l.interest_rate_monthly}%/mo ({l.repayment_frequency})
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-medium">{formatMoney(l.principal_amount, currency)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{formatMoney(l.installment_amount, currency)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-emerald-700 font-medium">{formatMoney(l.total_paid, currency)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-emerald-700">{formatMoney(l.interest_collected, currency)}</td>
                      <td className="px-4 py-3 text-right tabular-nums font-bold">{formatMoney(l.remaining_principal, currency)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-amber-700">{formatMoney(l.pending_interest, currency)}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">{formatDate(l.next_payment_date)}</td>
                      <td className="px-4 py-3">
                        <StatusBadge status={l.status} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ))}

      {/* Complete Transaction History */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 font-bold text-slate-900 text-sm">
          Complete Payment History ({profile.payments.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
              <tr>
                <th className="text-left px-4 py-3">Date</th>
                <th className="text-left px-4 py-3">Receipt #</th>
                <th className="text-left px-4 py-3">Loan ID</th>
                <th className="text-left px-4 py-3">Method</th>
                <th className="text-right px-4 py-3">Principal Paid</th>
                <th className="text-right px-4 py-3">Interest Paid</th>
                <th className="text-right px-4 py-3">Total Amount</th>
                <th className="text-left px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {profile.payments.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-slate-500">
                    No payments recorded yet.
                  </td>
                </tr>
              ) : (
                profile.payments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-xs text-slate-600">{formatDate(p.payment_date)}</td>
                    <td className="px-4 py-3 font-mono text-xs font-semibold">{p.receipt_number}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{p.loan_code}</td>
                    <td className="px-4 py-3 text-xs">{p.payment_method}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatMoney(p.principal_portion, currency)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-emerald-700">{formatMoney(p.interest_portion, currency)}</td>
                    <td className="px-4 py-3 text-right tabular-nums font-bold">{formatMoney(p.amount_received, currency)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={p.is_reversed ? "reversed" : "completed"} />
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
