import React from 'react';
import { NavLink } from 'react-router-dom';
import { LogOut, ChevronDown, X } from 'lucide-react';
import { AuthUser } from '../../services/authService';
import { StaffNavItem } from '../../config/staffNav';

interface StaffSidebarProps {
  user: AuthUser | null;
  navItems: StaffNavItem[];
  /** Active order count for the "Pesanan" badge. `null` hides the badge. */
  activeOrderCount: number | null;
  onLogout: () => void;
  /** When provided (mobile drawer), renders a close button next to the brand. */
  onClose?: () => void;
}

function getUserInitials(name: string | undefined): string {
  if (!name) return 'MV';
  return name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .substring(0, 2)
    .toUpperCase();
}

function getRoleDisplay(role: AuthUser['role'] | undefined): string {
  if (role === 'OWNER') return 'Owner';
  if (role === 'ADMIN') return 'Admin';
  return 'Kasir / Dapur';
}

/**
 * Internal navigation sidebar. Used as the desktop sidebar and inside the
 * mobile drawer in StaffLayout, so both always show the same items.
 */
export const StaffSidebar: React.FC<StaffSidebarProps> = ({
  user,
  navItems,
  activeOrderCount,
  onLogout,
  onClose,
}) => {
  return (
    <div className="flex flex-col justify-between h-full w-full select-none">
      <div className="p-4 space-y-6 overflow-y-auto">
        {/* Brand Header */}
        <div className="flex items-center justify-between gap-3 px-2 pt-1">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-brand flex items-center justify-center text-ink font-extrabold text-sm">
              MG
            </div>
            <div className="leading-tight">
              <span className="block text-base font-extrabold text-ink">Mavera</span>
              <span className="block text-[10px] font-bold text-ink-muted uppercase tracking-wider">
                ADMIN
              </span>
            </div>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="w-10 h-10 rounded-xl flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-muted transition-smooth"
              aria-label="Tutup menu navigasi"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Navigation Menu */}
        <nav className="space-y-1" aria-label="Navigasi internal">
          {navItems.map((item) => {
            const Icon = item.icon;
            const showBadge = item.key === 'orders' && activeOrderCount !== null;
            return (
              <NavLink
                key={item.key}
                to={item.path}
                className={({ isActive }) =>
                  `relative w-full flex items-center justify-between px-3.5 py-3 rounded-2xl text-sm transition-smooth ${
                    isActive
                      ? 'bg-[#FFF6D6] text-ink font-bold'
                      : 'text-ink-muted font-medium hover:bg-surface-muted hover:text-ink'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute -left-4 top-1.5 bottom-1.5 w-1 rounded-r-full bg-brand"
                      />
                    )}
                    <span className="flex items-center gap-3">
                      <Icon className={`w-4 h-4 ${isActive ? 'text-ink' : ''}`} />
                      <span>{item.label}</span>
                    </span>
                    {showBadge && (
                      <span
                        className="min-w-[1.5rem] h-6 px-1.5 rounded-full bg-brand text-ink text-xs font-extrabold flex items-center justify-center"
                        aria-label={`${activeOrderCount} pesanan aktif`}
                      >
                        {activeOrderCount}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>
      </div>

      {/* Bottom User Profile & Logout */}
      <div className="p-4 border-t border-border space-y-2">
        <div className="flex items-center justify-between p-2.5 rounded-2xl bg-surface-muted border border-border/60">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-brand text-ink font-extrabold text-xs flex items-center justify-center shrink-0">
              {getUserInitials(user?.name)}
            </div>
            <div className="min-w-0 leading-tight">
              <p className="text-xs font-bold text-ink truncate">{user?.name || 'Staf Mavera'}</p>
              <p className="text-[11px] text-ink-muted truncate">{getRoleDisplay(user?.role)}</p>
            </div>
          </div>
          <ChevronDown className="w-3.5 h-3.5 text-ink-muted shrink-0" />
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-ink-muted hover:text-danger hover:bg-danger-surface/50 transition-smooth"
        >
          <LogOut className="w-4 h-4" />
          <span>Keluar</span>
        </button>
      </div>
    </div>
  );
};
