import React from 'react';
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import { ToastProvider } from './components/ui';
import { AppProvider } from './store/AppContext';
import { ThemeProvider } from './store/ThemeContext';
import MarketplacePage from './pages/marketplace/MarketplacePage';
import BusinessDetailPage from './pages/marketplace/BusinessDetailPage';
import RegisterBusinessPage from './pages/marketplace/RegisterBusinessPage';
import BusinessOnboardingPage from './pages/auth/BusinessOnboardingPage';
import CheckoutPage from './pages/marketplace/CheckoutPage';
import OrderPaymentPage from './pages/marketplace/OrderPaymentPage';
import CustomerOrdersPage from './pages/marketplace/CustomerOrdersPage';
import { CartDrawer } from './components/marketplace/CartDrawer';
import LandingPage from './pages/landing/LandingPage';
import LoginPage from './pages/auth/LoginPage';
import RegisterPage from './pages/auth/RegisterPage';
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage';
import ResetPasswordPage from './pages/auth/ResetPasswordPage';
import VerifyEmailPage from './pages/auth/VerifyEmailPage';
import AuthActionHandlerPage from './pages/auth/AuthActionHandlerPage';
import AppLayout from './layouts/AppLayout';
import DashboardPage from './pages/dashboard/DashboardPage';
import OrdersPage from './pages/modules/orders/OrdersPage';
import GuidePage from './pages/modules/guide/GuidePage';
import FinancePage from './pages/modules/finance/FinancePage';
import POSPage from './pages/modules/pos/POSPage';
import SettingsPage from './pages/settings/SettingsPage';
import BusinessSystemsPage from './pages/settings/BusinessSystemsPage';
import PaymentsPage from './pages/settings/PaymentsPage';
import BusinessRecordsPage from './pages/modules/shared/BusinessRecordsPage';
import { CUSTOMER_FIELDS, CRM_FIELDS, PLANNING_FIELDS, RECORD_COLLECTIONS } from './pages/modules/shared/businessRecordDefinitions';
import InventoryPage from './pages/modules/inventory/InventoryPage';
import { RequireBusinessSystem } from './components/systems/RequireBusinessSystem';
import { NotFoundView } from './pages/NotFoundView';
import BusinessProfilePage from "./pages/settings/BusinessProfilePage";

function ScrollManager() {
  const { pathname, hash } = useLocation();

  React.useEffect(() => {
    if (hash) {
      const targetId = hash.slice(1);
      const timer = window.setTimeout(() => {
        const el = document.getElementById(targetId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 60);
      return () => window.clearTimeout(timer);
    }

    window.scrollTo({ top: 0, left: 0 });
  }, [pathname, hash]);

  return null;
}

function App() {
  return (
    <ThemeProvider>
      <AppProvider>
        <ToastProvider>
          <BrowserRouter>
            <ScrollManager />
            <CartDrawer />
            <Routes>
              {/* Primary Product Experience: Business Discovery Marketplace */}
              <Route path="/" element={<MarketplacePage />} />
              <Route path="/negocio/:id" element={<BusinessDetailPage />} />
              <Route
                path="/registrar-negocio"
                element={<RegisterBusinessPage />}
              />
              <Route path="/checkout" element={<CheckoutPage />} />
              <Route path="/pedido/:orderId" element={<OrderPaymentPage />} />
              <Route path="/mis-pedidos" element={<CustomerOrdersPage />} />

              {/* Institutional Ecosystem Landing */}
              <Route path="/ecosistema" element={<LandingPage />} />

              {/* Auth Routes */}
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="/verify-email" element={<VerifyEmailPage />} />
              <Route path="/auth/action" element={<AuthActionHandlerPage />} />
              <Route
                path="/app/onboarding"
                element={<BusinessOnboardingPage />}
              />

              {/* Private Ecosystem Routes (App Shell) */}
              <Route path="/app" element={<AppLayout />}>
                <Route index element={<DashboardPage />} />
                <Route path="orders" element={<OrdersPage />} />
                <Route path="guide" element={<GuidePage />} />
                <Route
                  path="finance"
                  element={
                    <RequireBusinessSystem system="pos">
                      <FinancePage />
                    </RequireBusinessSystem>
                  }
                />
                <Route
                  path="pos"
                  element={
                    <RequireBusinessSystem system="pos">
                      <POSPage />
                    </RequireBusinessSystem>
                  }
                />
                <Route path="systems" element={<BusinessSystemsPage />} />
                <Route
                  path="customers"
                  element={
                    <BusinessRecordsPage
                      system="customerManagement"
                      collectionName={RECORD_COLLECTIONS.customers}
                      title="Clientes"
                      description="Contactos vinculados al negocio, con notas internas."
                      fields={CUSTOMER_FIELDS}
                    />
                  }
                />
                <Route path="inventory" element={<InventoryPage />} />
                <Route
                  path="crm"
                  element={
                    <BusinessRecordsPage
                      system="crm"
                      collectionName={RECORD_COLLECTIONS.leads}
                      title="CRM · Prospectos"
                      description="Prospectos y oportunidades con seguimiento por negocio."
                      fields={CRM_FIELDS}
                    />
                  }
                />
                <Route
                  path="planning"
                  element={
                    <BusinessRecordsPage
                      system="planning"
                      collectionName={RECORD_COLLECTIONS.tasks}
                      title="Planificaciones · Tareas"
                      description="Tareas y fechas de seguimiento del negocio."
                      fields={PLANNING_FIELDS}
                    />
                  }
                />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="payments" element={<PaymentsPage />} />
                <Route path="business" element={<BusinessProfilePage />} />
                <Route
                  path="*"
                  element={
                    <NotFoundView
                      homeTo="/app"
                      homeLabel="Volver al Dashboard"
                    />
                  }
                />
              </Route>

              {/* Public 404 */}
              <Route path="*" element={<NotFoundView />} />
            </Routes>
          </BrowserRouter>
        </ToastProvider>
      </AppProvider>
    </ThemeProvider>
  );
}

export default App;
