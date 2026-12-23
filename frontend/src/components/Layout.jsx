import React, { useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  BarChart3,
  Bell,
  BookOpen,
  Calculator,
  CalendarDays,
  CreditCard,
  FilePlus2,
  HandCoins,
  LayoutDashboard,
  LogOut,
  Menu,
  PlusCircle,
  Settings,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";

export default function Layout({ children }) {
  const { user, isAdmin, settings, unreadCount, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const navGroups = [
    {
      label: "Overview",
      items: [
        { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
        { to: "/notifications", label: "Notifications", icon: Bell, badge: unreadCount },
      ],
    },
    {
      label: "Lending & Borrowers",
      items: [
        { to: "/borrowers", label: "Borrowers", icon: Users, end: true },
        ...(isAdmin ? [{ to: "/borrowers/new", label: "Add Borrower", icon: UserPlus }] : []),
        { to: "/loans", label: "Loans", icon: CreditCard, end: true },
        ...(isAdmin ? [{ to: "/loans/new", label: "Create New Loan", icon: FilePlus2 }] : []),
      ],
    },
    {
      label: "Collections & Tools",
      items: [
        { to: "/payments", label: "Payments", icon: HandCoins, end: true },
        { to: "/payments/collect", label: "Payment Collection", icon: PlusCircle },
        { to: "/calculator", label: "Loan Calculator", icon: Calculator },
        { to: "/calendar", label: "Payment Calendar", icon: CalendarDays },
      ],
    },
    {
      label: "Accounting & System",
      items: [
        { to: "/ledger", label: "Ledger", icon: BookOpen },
        { to: "/reports", label: "Reports", icon: BarChart3 },
        { to: "/settings", label: "Settings", icon: Settings },
      ],
    },
  ];

  const renderLinks = (onNavigate) => (
    <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
      {navGroups.map((group) => (
        <div key={group.label}>
          <div className="px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {group.label}
          </div>
          <div className="space-y-1">
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    `flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                      isActive
                        ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shadow-xs"
                        : "text-slate-300 hover:bg-white/8 hover:text-white border border-transparent"
                    }`
                  }
                >
                  <span className="flex items-center gap-3">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.badge > 0 && (
                    <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-red-500 text-white">
                      {item.badge}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-68 lg:fixed lg:inset-y-0 bg-[#0B162C] text-white border-r border-slate-800 no-print">
        <div className="flex items-center gap-3 px-5 py-5 border-b border-white/10">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 flex items-center justify-center shadow-lg">
            <ShieldCheck className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <div className="font-heading font-bold text-base tracking-tight truncate">SmartMoney</div>
            <div className="text-[11px] text-slate-400 truncate">{settings?.business_name || "Loan Management"}</div>
          </div>
        </div>

        {renderLinks(() => {})}

        <div className="p-4 border-t border-white/10 bg-black/20">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-white truncate">{user?.full_name}</div>
              <div className="text-xs text-emerald-400 capitalize">{user?.role} Access</div>
            </div>
            <button
              onClick={logout}
              title="Sign Out"
              className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="fixed inset-0 bg-slate-950/60" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-72 max-w-[85vw] bg-[#0B162C] text-white flex flex-col h-full z-10 shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-500 flex items-center justify-center">
                  <ShieldCheck className="w-4 h-4 text-white" />
                </div>
                <span className="font-heading font-bold text-base">SmartMoney</span>
              </div>
              <button onClick={() => setMobileOpen(false)} className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10">
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderLinks(() => setMobileOpen(false))}
            <div className="p-4 border-t border-white/10">
              <button
                onClick={logout}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-sm font-semibold"
              >
                <LogOut className="w-4 h-4" />
                Sign Out ({user?.username})
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-68 flex flex-col min-w-0 pb-20 lg:pb-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 sm:px-6 py-3 flex items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="hidden sm:flex items-center gap-2 text-xs font-medium text-slate-500">
              <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
              <span>{settings?.business_name}</span>
              <span className="text-slate-300">•</span>
              <span className="capitalize">{user?.role} Session</span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              onClick={() => navigate("/payments/collect")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold shadow-xs transition"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Collect Payment</span>
            </button>
            {isAdmin && (
              <button
                onClick={() => navigate("/loans/new")}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0B162C] hover:bg-slate-800 text-white text-sm font-semibold transition"
              >
                <FilePlus2 className="w-4 h-4" />
                <span>New Loan</span>
              </button>
            )}
            <button
              onClick={() => navigate("/notifications")}
              className="relative p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 transition"
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#0B162C] text-slate-300 border-t border-slate-800 grid grid-cols-5 py-1.5 no-print">
        {[
          { to: "/", label: "Home", icon: LayoutDashboard },
          { to: "/borrowers", label: "Borrowers", icon: Users },
          { to: "/payments/collect", label: "Collect", icon: PlusCircle },
          { to: "/calendar", label: "Calendar", icon: CalendarDays },
          { to: "/reports", label: "Reports", icon: BarChart3 },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = location.pathname === tab.to;
          return (
            <NavLink
              key={tab.to}
              to={tab.to}
              className={`flex flex-col items-center justify-center py-1 text-[11px] font-medium ${
                active ? "text-emerald-400" : "text-slate-400"
              }`}
            >
              <Icon className="w-5 h-5 mb-0.5" />
              <span>{tab.label}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
