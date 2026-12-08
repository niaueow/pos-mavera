import { Receipt, SlidersHorizontal, History, BarChart3, LucideIcon } from 'lucide-react';
import { AuthUser } from '../services/authService';

/**
 * Single source of truth for the internal (staff/admin/owner) navigation:
 * sidebar items, header titles, and which roles may see each page.
 *
 * NOTE: Hiding a nav item is a UX convenience only. Every page is still
 * guarded by <ProtectedRoute roles={...}> and every API endpoint enforces
 * its own authorization on the backend.
 */
export interface StaffNavItem {
  key: 'orders' | 'menus' | 'history' | 'reports';
  /** Sidebar label */
  label: string;
  /** Header title shown by StaffLayout */
  title: string;
  path: string;
  icon: LucideIcon;
  roles: AuthUser['role'][];
}

export const STAFF_NAV_ITEMS: readonly StaffNavItem[] = [
  {
    key: 'orders',
    label: 'Pesanan',
    title: 'Pesanan Masuk',
    path: '/staff/orders',
    icon: Receipt,
    roles: ['STAFF', 'ADMIN', 'OWNER'],
  },
  {
    key: 'menus',
    label: 'Kelola Menu',
    title: 'Kelola Menu',
    path: '/admin/menus',
    icon: SlidersHorizontal,
    roles: ['ADMIN', 'OWNER'],
  },
  {
    key: 'history',
    label: 'Riwayat',
    title: 'Riwayat Pesanan',
    path: '/staff/history',
    icon: History,
    roles: ['STAFF', 'ADMIN', 'OWNER'],
  },
  {
    key: 'reports',
    label: 'Laporan',
    title: 'Laporan',
    path: '/owner/reports',
    icon: BarChart3,
    roles: ['OWNER'],
  },
];

export function getNavItemsForRole(role: AuthUser['role'] | null | undefined): StaffNavItem[] {
  if (!role) return [];
  return STAFF_NAV_ITEMS.filter((item) => item.roles.includes(role));
}

/**
 * Finds the nav item for a pathname. Matches the exact path or any nested
 * path below it (e.g. `/admin/menus/12` -> Kelola Menu). Trailing slashes
 * are ignored.
 */
export function getNavItemByPath(pathname: string): StaffNavItem | undefined {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return STAFF_NAV_ITEMS.find(
    (item) => normalized === item.path || normalized.startsWith(`${item.path}/`)
  );
}
