import { describe, it, expect } from 'vitest';
import { getNavItemByPath, getNavItemsForRole, STAFF_NAV_ITEMS } from '../config/staffNav';
import { formatIndonesianDateTime } from '../utils/datetime';
import { isSessionEndedError } from '../utils/session';
import { ApiClientError } from '../services/apiClient';

const keysFor = (role: Parameters<typeof getNavItemsForRole>[0]) =>
  getNavItemsForRole(role).map((item) => item.key);

describe('staffNav config', () => {
  it('STAFF sees Pesanan and Riwayat', () => {
    expect(keysFor('STAFF')).toEqual(['orders', 'history']);
  });

  it('ADMIN sees Pesanan, Kelola Menu and Riwayat', () => {
    expect(keysFor('ADMIN')).toEqual(['orders', 'menus', 'history']);
  });

  it('OWNER sees all four items', () => {
    expect(keysFor('OWNER')).toEqual(['orders', 'menus', 'history', 'reports']);
  });

  it('returns no items without a role', () => {
    expect(getNavItemsForRole(null)).toEqual([]);
    expect(getNavItemsForRole(undefined)).toEqual([]);
  });

  it('defines the agreed labels, titles and paths', () => {
    expect(STAFF_NAV_ITEMS.map(({ label, title, path }) => ({ label, title, path }))).toEqual([
      { label: 'Pesanan', title: 'Pesanan Masuk', path: '/staff/orders' },
      { label: 'Kelola Menu', title: 'Kelola Menu', path: '/admin/menus' },
      { label: 'Riwayat', title: 'Riwayat Pesanan', path: '/staff/history' },
      { label: 'Laporan', title: 'Laporan', path: '/owner/reports' },
    ]);
  });

  it('getNavItemByPath matches exact paths, nested paths and trailing slashes', () => {
    expect(getNavItemByPath('/staff/orders')?.title).toBe('Pesanan Masuk');
    expect(getNavItemByPath('/admin/menus')?.title).toBe('Kelola Menu');
    expect(getNavItemByPath('/admin/menus/')?.key).toBe('menus');
    expect(getNavItemByPath('/admin/menus/12')?.key).toBe('menus');
    expect(getNavItemByPath('/staff/history')?.title).toBe('Riwayat Pesanan');
    expect(getNavItemByPath('/owner/reports')?.title).toBe('Laporan');
  });

  it('getNavItemByPath does not match unrelated or prefix-only paths', () => {
    expect(getNavItemByPath('/staff/login')).toBeUndefined();
    expect(getNavItemByPath('/admin/menusX')).toBeUndefined();
    expect(getNavItemByPath('/')).toBeUndefined();
  });
});

describe('formatIndonesianDateTime', () => {
  it('formats as "Sab, 17 Okt 2026 · 14.33"', () => {
    expect(formatIndonesianDateTime(new Date(2026, 9, 17, 14, 33))).toBe('Sab, 17 Okt 2026 · 14.33');
  });

  it('pads hours and minutes with zeros', () => {
    expect(formatIndonesianDateTime(new Date(2026, 0, 4, 7, 5))).toBe('Min, 4 Jan 2026 · 07.05');
  });

  it('uses Indonesian month abbreviations (Mei, Agu, Des)', () => {
    expect(formatIndonesianDateTime(new Date(2026, 4, 1, 0, 0))).toContain(' Mei ');
    expect(formatIndonesianDateTime(new Date(2026, 7, 1, 0, 0))).toContain(' Agu ');
    expect(formatIndonesianDateTime(new Date(2026, 11, 31, 23, 59))).toBe('Kam, 31 Des 2026 · 23.59');
  });
});

describe('isSessionEndedError', () => {
  it('is true for ACCOUNT_INACTIVE, TOKEN_EXPIRED and any 401', () => {
    expect(isSessionEndedError(new ApiClientError(401, 'ACCOUNT_INACTIVE', 'x'))).toBe(true);
    expect(isSessionEndedError(new ApiClientError(401, 'TOKEN_EXPIRED', 'x'))).toBe(true);
    expect(isSessionEndedError(new ApiClientError(401, 'INVALID_TOKEN', 'x'))).toBe(true);
  });

  it('is false for 403, other errors and non-API errors', () => {
    expect(isSessionEndedError(new ApiClientError(403, 'FORBIDDEN', 'x'))).toBe(false);
    expect(isSessionEndedError(new ApiClientError(0, 'NETWORK_ERROR', 'x'))).toBe(false);
    expect(isSessionEndedError(new Error('boom'))).toBe(false);
    expect(isSessionEndedError(null)).toBe(false);
  });
});
