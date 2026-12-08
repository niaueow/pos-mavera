import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate, useOutletContext } from 'react-router-dom';
import { Menu as MenuIcon } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useSessionGuard } from '../hooks/useSessionGuard';
import { useDialogBehavior } from '../hooks/useDialogBehavior';
import { getActiveOrders } from '../services/internalOrderService';
import { getNavItemByPath, getNavItemsForRole } from '../config/staffNav';
import { formatIndonesianDateTime } from '../utils/datetime';
import { StaffSidebar } from '../components/staff/StaffSidebar';

const BADGE_REFRESH_MS = 30_000;
const CLOCK_REFRESH_MS = 30_000;

export interface StaffOutletContext {
  /**
   * Lets a page push a fresh active-order count to the sidebar badge right
   * after it loads orders, so the badge always matches the page content.
   */
  setActiveOrderCount: (count: number) => void;
}

const NOOP_CONTEXT: StaffOutletContext = { setActiveOrderCount: () => {} };

/**
 * Access the StaffLayout outlet context from an internal page.
 * Note: a nested `<ProtectedRoute roles=...>` renders its own `<Outlet />`,
 * which does not forward this context. Pages under such a guard get a no-op
 * fallback instead of crashing (the badge then refreshes on its own every 30s).
 */
export function useStaffLayout(): StaffOutletContext {
  return useOutletContext<StaffOutletContext | undefined>() ?? NOOP_CONTEXT;
}

/**
 * Shared shell for every internal page (orders, menus, history, reports):
 * sidebar (desktop) / drawer (mobile), header with page title, clock and
 * Live badge, plus the "Pesanan" badge that is refreshed every 30 seconds.
 */
export const StaffLayout: React.FC = () => {
  const { user, token, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const handleSessionError = useSessionGuard();

  const [currentTime, setCurrentTime] = useState<Date>(new Date());
  const [activeOrderCount, setActiveOrderCountState] = useState<number | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  const drawerRef = useRef<HTMLDivElement>(null);
  const hamburgerRef = useRef<HTMLButtonElement>(null);

  const navItems = getNavItemsForRole(user?.role);
  const pageTitle = getNavItemByPath(location.pathname)?.title ?? 'Dashboard';

  // Clock
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), CLOCK_REFRESH_MS);
    return () => clearInterval(timer);
  }, []);

  // "Pesanan" badge: fetched on mount and every 30s. Failures hide the badge silently.
  const refreshBadge = useCallback(async () => {
    if (!token) return;
    try {
      const res = await getActiveOrders(token);
      setActiveOrderCountState(res.data.length);
    } catch (err) {
      if (handleSessionError(err)) return;
      setActiveOrderCountState(null);
    }
  }, [token, handleSessionError]);

  useEffect(() => {
    refreshBadge();
    const interval = setInterval(refreshBadge, BADGE_REFRESH_MS);
    return () => clearInterval(interval);
  }, [refreshBadge]);

  const setActiveOrderCount = useCallback((count: number) => {
    setActiveOrderCountState(count);
  }, []);

  // Close the drawer automatically on route change.
  useEffect(() => {
    setIsDrawerOpen(false);
  }, [location.pathname]);

  const closeDrawer = useCallback(() => setIsDrawerOpen(false), []);

  useDialogBehavior({
    isOpen: isDrawerOpen,
    containerRef: drawerRef,
    onEscape: closeDrawer,
    returnFocusRef: hamburgerRef,
  });

  const handleLogout = () => {
    logout();
    navigate('/staff/login', { replace: true });
  };

  const outletContext: StaffOutletContext = { setActiveOrderCount };

  return (
    <div className="min-h-screen bg-[#FAF9F5] flex font-sans text-ink">
      {/* ── Desktop Sidebar ─────────────────────────────────────────── */}
      <aside className="hidden md:flex md:w-60 lg:w-64 bg-surface border-r border-border shrink-0 md:sticky md:top-0 md:h-screen">
        <StaffSidebar
          user={user}
          navItems={navItems}
          activeOrderCount={activeOrderCount}
          onLogout={handleLogout}
        />
      </aside>

      {/* ── Mobile Drawer ───────────────────────────────────────────── */}
      {isDrawerOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div
            className="absolute inset-0 bg-ink/50 backdrop-blur-xs"
            onClick={closeDrawer}
            aria-hidden="true"
          />
          <div
            ref={drawerRef}
            id="staff-nav-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Menu navigasi"
            tabIndex={-1}
            className="absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-surface shadow-modal flex focus:outline-none"
          >
            <StaffSidebar
              user={user}
              navItems={navItems}
              activeOrderCount={activeOrderCount}
              onLogout={handleLogout}
              onClose={closeDrawer}
            />
          </div>
        </div>
      )}

      {/* ── Main Content Area ───────────────────────────────────────── */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 bg-surface border-b border-border px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <button
              ref={hamburgerRef}
              type="button"
              onClick={() => setIsDrawerOpen(true)}
              className="md:hidden w-10 h-10 -ml-2 rounded-xl flex items-center justify-center text-ink hover:bg-surface-muted transition-smooth"
              aria-label="Buka menu navigasi"
              aria-expanded={isDrawerOpen}
              aria-controls="staff-nav-drawer"
            >
              <MenuIcon className="w-5 h-5" />
            </button>
            <h1 className="text-lg sm:text-xl font-bold text-ink truncate">{pageTitle}</h1>
          </div>

          <div className="flex items-center gap-3 sm:gap-4 shrink-0">
            <span className="hidden sm:inline-block text-xs text-ink-muted font-medium">
              {formatIndonesianDateTime(currentTime)}
            </span>

            {/* Live Badge */}
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E3F7EC] text-[#007A4C] text-xs font-bold">
              <span className="w-2 h-2 rounded-full bg-[#007A4C] animate-pulse" />
              Live
            </span>
          </div>
        </header>

        <Outlet context={outletContext} />
      </div>
    </div>
  );
};

export default StaffLayout;
