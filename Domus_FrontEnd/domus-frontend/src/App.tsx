import { IntelligencePage } from "./components/IntelligencePage";
import TithePage from "./components/TithePage";
// src/App.tsx
import { Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";

import { DashboardPage } from "./components/DashboardPage";
import ExpensesPage from "./components/ExpensesPage";
import IncomePage from "./components/IncomePage";
import InvestmentsPage from "./components/InvestmentsPage";
import LoginPage from "./components/LoginPage";
import PrivateLayout from "./layouts/PrivateLayout";
import { Payments } from "./components/Payments";
import { NotificationReviewPage } from "./components/NotificationReviewPage";
import { FinancialAccountsPage } from "./components/FinancialAccountsPage";
import { CashMovementsPage } from "./components/CashMovementsPage";
import { CardStatementsPage } from "./components/CardStatementsPage";
import { CreditCardsPage } from "./components/CreditCardsPage";



// === APP PRINCIPAL ===
export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/" element={<Navigate to="/login" />} />
        <Route path="/login" element={<LoginPage />} />

        {/* ROTAS PROTEGIDAS COM NAVEGAÇÃO */}
        <Route element={<PrivateLayout />}>
          <Route path="/intelligence" element={<IntelligencePage />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/accounts" element={<FinancialAccountsPage />} />
          <Route path="/movements" element={<CashMovementsPage />} />
          <Route path="/income" element={<IncomePage />} />
          <Route path="/tithe" element={<TithePage />} />
          <Route path="/expenses" element={<ExpensesPage />} />
          <Route path="/investments" element={<InvestmentsPage />} />
          <Route path="/payments" element={<Payments />} />
          <Route path="/review" element={<NotificationReviewPage />} />
          <Route path="/cards" element={<CreditCardsPage />} />
          <Route path="/statements" element={<CardStatementsPage />} />
        </Route>
      </Routes>
    </AuthProvider>
  );
}
