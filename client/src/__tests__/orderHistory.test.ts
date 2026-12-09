import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  buildCalendarMonthGrid,
  detectActivePreset,
  formatIndonesianPeriodLabel,
  formatIndonesianShortDate,
  formatWibOrderTime,
  getHistoryPresetRange,
  toWibDateKey,
} from '../utils/wibDate';
import {
  getOrderHistory,
  getOrderStatusMeta,
  getPaymentStatusMeta,
} from '../services/internalOrderService';

describe('Client WIB Date Helpers for Order History', () => {
  it('computes WIB date key accurately across UTC midnight boundary', () => {
    // 2026-10-17T18:30:00Z === 2026-10-18 01:30 WIB
    const earlyMorningWib = new Date('2026-10-17T18:30:00.000Z');
    expect(toWibDateKey(earlyMorningWib)).toBe('2026-10-18');
  });

  it('computes Hari Ini, 7 Hari, and Bulan Ini presets and detects active preset', () => {
    const refNow = new Date('2026-10-17T07:32:00.000Z'); // 2026-10-17 14:32 WIB

    const today = getHistoryPresetRange('today', refNow);
    expect(today).toEqual({ from: '2026-10-17', to: '2026-10-17' });
    expect(detectActivePreset(today.from, today.to, refNow)).toBe('today');

    const last7 = getHistoryPresetRange('7d', refNow);
    expect(last7).toEqual({ from: '2026-10-11', to: '2026-10-17' });
    expect(detectActivePreset(last7.from, last7.to, refNow)).toBe('7d');

    const thisMonth = getHistoryPresetRange('month', refNow);
    expect(thisMonth).toEqual({ from: '2026-10-01', to: '2026-10-17' });
    expect(detectActivePreset(thisMonth.from, thisMonth.to, refNow)).toBe('month');

    expect(detectActivePreset('2026-10-05', '2026-10-10', refNow)).toBeNull();
  });

  it('formats Indonesian dates, periods, and WIB times cleanly', () => {
    expect(formatIndonesianShortDate('2026-10-17')).toBe('17 Okt 2026');
    expect(formatIndonesianPeriodLabel('2026-10-17', '2026-10-17')).toBe('Periode 17 Okt 2026');
    expect(formatIndonesianPeriodLabel('2026-10-11', '2026-10-17')).toBe('Periode 11–17 Okt 2026');

    const iso = '2026-10-17T07:28:00.000Z'; // 14:28 WIB
    expect(formatWibOrderTime(iso, false)).toBe('14:28');
    expect(formatWibOrderTime(iso, true)).toBe('17 Okt, 14:28');
  });

  it('builds a Monday-first calendar month grid', () => {
    // October 2026 starts on Thursday -> 3 leading blanks (Sen, Sel, Rab) + 31 days = 34 cells
    const grid = buildCalendarMonthGrid(2026, 9);
    expect(grid.slice(0, 3).every((cell) => cell.dateKey === null)).toBe(true);
    expect(grid[3]).toEqual({ dateKey: '2026-10-01', dayNumber: 1 });
    expect(grid[grid.length - 1]).toEqual({ dateKey: '2026-10-31', dayNumber: 31 });
  });
});

describe('Order History Service & Status Meta', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({
        success: true,
        message: 'Riwayat pesanan berhasil diambil',
        data: {
          orders: [],
          summary: { total_transactions: 0, total_amount: 0 },
        },
        meta: { page: 1, limit: 20, total_items: 0, total_pages: 0 },
      }),
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('serializes query parameters cleanly and omits ALL filters', async () => {
    await getOrderHistory('test-jwt', {
      from: '2026-10-17',
      to: '2026-10-17',
      order_status: 'COMPLETED',
      payment_status: 'ALL',
      order_type: 'DINE_IN',
      search: '  Nisa  ',
      page: 2,
      limit: 20,
    });

    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = (globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mock
      .calls[0];
    expect(String(calledUrl)).toContain(
      'staff/orders/history?from=2026-10-17&to=2026-10-17&order_status=COMPLETED&order_type=DINE_IN&search=Nisa&page=2&limit=20'
    );
    expect(String(calledUrl)).not.toContain('payment_status');
    expect(calledInit.headers.Authorization).toBe('Bearer test-jwt');
  });

  it('provides display metadata for all order and payment statuses', () => {
    expect(getOrderStatusMeta('PENDING_PAYMENT').label).toBe('Menunggu Bayar');
    expect(getOrderStatusMeta('COMPLETED').label).toBe('Selesai');
    expect(getOrderStatusMeta('CANCELLED').label).toBe('Dibatalkan');

    expect(getPaymentStatusMeta('PAID').label).toBe('Lunas');
    expect(getPaymentStatusMeta('PENDING').label).toBe('Menunggu');
    expect(getPaymentStatusMeta('EXPIRED').label).toBe('Kedaluwarsa');
    expect(getPaymentStatusMeta('FAILED').label).toBe('Gagal');
    expect(getPaymentStatusMeta('CANCELLED').label).toBe('Dibatalkan');
  });
});
