import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import Layout from "./components/Layout";
import LoginPage from "./pages/LoginPage";
import DashboardPage from "./pages/DashboardPage";
import BorrowersPage from "./pages/BorrowersPage";
import BorrowerFormPage from "./pages/BorrowerFormPage";
import BorrowerProfilePage from "./pages/BorrowerProfilePage";
import LoansPage from "./pages/LoansPage";
import CreateLoanPage from "./pages/CreateLoanPage";
import LoanDetailPage from "./pages/LoanDetailPage";
import CalculatorPage from "./pages/CalculatorPage";
import PaymentsPage from "./pages/PaymentsPage";
import CollectPaymentPage from "./pages/CollectPaymentPage";
import CalendarPage from "./pages/CalendarPage";
import LedgerPage from "./pages/LedgerPage";
import ReportsPage from "./pages/ReportsPage";
import NotificationsPage from "./pages/NotificationsPage";
import SettingsPage from "./pages/SettingsPage";

function AdminRoute({ children }) {
  const { isAdmin } = useAuth();
  if (!isAdmin) return <Navigate to="/" replace />;
  return children;
}

function AppRoutes() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B162C] text-white flex items-center justify-center text-sm">
        Initializing SmartMoney...
      </div>
    );
  }
  if (!user) {
    return <LoginPage />;
  }

  return (
    <Layout>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/borrowers" element={<BorrowersPage />} />
        <Route
          path="/borrowers/new"
          element={
            <AdminRoute>
              <BorrowerFormPage />
            </AdminRoute>
          }
        />
        <Route
          path="/borrowers/:id/edit"
          element={
            <AdminRoute>
              <BorrowerFormPage />
            </AdminRoute>
          }
        />
        <Route path="/borrowers/:id" element={<BorrowerProfilePage />} />

        <Route path="/loans" element={<LoansPage />} />
        <Route
          path="/loans/new"
          element={
            <AdminRoute>
              <CreateLoanPage />
            </AdminRoute>
          }
        />
        <Route path="/loans/:id" element={<LoanDetailPage />} />

        <Route path="/payments" element={<PaymentsPage />} />
        <Route path="/payments/collect" element={<CollectPaymentPage />} />
        <Route path="/calculator" element={<CalculatorPage />} />
        <Route path="/calendar" element={<CalendarPage />} />
        <Route path="/ledger" element={<LedgerPage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  );
}
