import React from 'react';
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import { ToastProvider } from './components/ui';
import { AppProvider } from './store/AppContext';
import { ThemeProvider } from './store/ThemeContext';
import MarketplacePage from './pages/marketplace/MarketplacePage';
import BusinessDetailPage from './pages/marketplace/BusinessDetailPage';
import RegisterBusinessPage from './pages/marketplace/RegisterBusinessPage';
import CheckoutPage from './pages/marketplace/CheckoutPage';
import OrderPaymentPage from './pages/marketplace/OrderPaymentPage';
import { CartDrawer } from './components/marketplace/CartDrawer';
import LandingPage from './pages/landing/LandingPage';
import LoginPage from './pages/auth/LoginPage';
import RegisterPage from './pages/auth/RegisterPage';
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage';
import ResetPasswordPage from './pages/auth/ResetPasswordPage';
import VerifyEmailPage from './pages/auth/VerifyEmailPage';
import AppLayout from './layouts/AppLayout';
import DashboardPage from './pages/dashboard/DashboardPage';
import DirectoryPage from './pages/modules/directory/DirectoryPage';
import OrdersPage from './pages/modules/orders/OrdersPage';
import GuidePage from './pages/modules/guide/GuidePage';
import FinancePage from './pages/modules/finance/FinancePage';
import POSPage from './pages/modules/pos/POSPage';
import AIPage from './pages/modules/ai/AIPage';
import SettingsPage from './pages/settings/SettingsPage';
import { NotFoundView } from './pages/NotFoundView';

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
              <Route path="/registrar-negocio" element={<RegisterBusinessPage />} />
              <Route path="/checkout" element={<CheckoutPage />} />
              <Route path="/pedido/:orderId" element={<OrderPaymentPage />} />

              {/* Institutional Ecosystem Landing */}
              <Route path="/ecosistema" element={<LandingPage />} />

              {/* Auth Routes */}
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="/verify-email" element={<VerifyEmailPage />} />

              {/* Private Ecosystem Routes (App Shell) */}
              <Route path="/app" element={<AppLayout />}>
                <Route index element={<DashboardPage />} />
                <Route path="directory" element={<DirectoryPage />} />
                <Route path="orders" element={<OrdersPage />} />
                <Route path="guide" element={<GuidePage />} />
                <Route path="finance" element={<FinancePage />} />
                <Route path="pos" element={<POSPage />} />
                <Route path="ai" element={<AIPage />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route
                  path="*"
                  element={<NotFoundView homeTo="/app" homeLabel="Volver al Dashboard" />}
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
