import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { CartProvider } from './hooks/useCart';
import { AuthProvider } from './hooks/useAuth';
import { Navbar } from './components/Navbar';
import { MobileCartBar } from './components/MobileCartBar';
import { ProtectedRoute } from './components/ProtectedRoute';
import { MenuPage } from './pages/MenuPage';
import { CartPage } from './pages/CartPage';
import { StaffLoginPage } from './pages/StaffLoginPage';
import { StaffDashboardPage } from './pages/StaffDashboardPage';
import { OrderHistoryPage } from './pages/OrderHistoryPage';
import { AdminMenuPage } from './pages/admin/AdminMenuPage';
import { TrackingPage } from './pages/TrackingPage';
import OwnerReportPage from './pages/OwnerReportPage';
import { StaffLayout } from './layouts/StaffLayout';

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <AuthProvider>
        <CartProvider>
          <Routes>
            {/* ── Internal routes: shared StaffLayout (sidebar + header), no Navbar ── */}
            {/* Nav items, titles and roles live in config/staffNav.ts */}
            <Route path="/staff/login" element={<StaffLoginPage />} />
            <Route element={<ProtectedRoute />}>
              {/* Legacy link from the history feature; keeps old bookmarks working. */}
              <Route path="/admin/history" element={<Navigate to="/staff/history" replace />} />
              <Route element={<StaffLayout />}>
                <Route path="/staff/orders" element={<StaffDashboardPage />} />
                <Route path="/staff/history" element={<OrderHistoryPage />} />
                <Route element={<ProtectedRoute roles={['ADMIN', 'OWNER']} />}>
                  <Route path="/admin/menus" element={<AdminMenuPage />} />
                </Route>
                <Route element={<ProtectedRoute roles={['OWNER']} />}>
                  <Route path="/owner/reports" element={<OwnerReportPage />} />
                </Route>
              </Route>
            </Route>

            {/* ── Menu + Cart: shared Navbar + cart UX ── */}
            <Route
              path="/*"
              element={
                <div className="min-h-screen bg-surface-muted text-ink flex flex-col font-sans selection:bg-brand selection:text-ink">
                  <Navbar />
                  <main className="flex-1">
                    <Routes>
                      <Route path="/" element={<MenuPage />} />
                      <Route path="/cart" element={<CartPage />} />
                      <Route path="/tracking" element={<TrackingPage />} />
                      <Route path="/tracking/:orderCode" element={<TrackingPage />} />
                      <Route path="*" element={<Navigate to="/" replace />} />
                    </Routes>
                  </main>
                  <MobileCartBar />
                </div>
              }
            />
          </Routes>
        </CartProvider>
      </AuthProvider>
    </BrowserRouter>
  );
};

export default App;
