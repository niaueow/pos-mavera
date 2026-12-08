import { describe, it, expect } from 'vitest';
import {
  getWibEndOfDay,
  getWibPresetRange,
  getWibStartOfDay,
  getWibTodayRange,
  isValidCalendarDate,
  parseWibDateRange,
  shiftWibDateKey,
  toWibDateKey,
  toWibMonthKey,
} from '../src/utils/wibDate';
import { generateHistoryOrders, HISTORY_ORDER_COUNT } from '../prisma/seed-history';

describe('WIB Date Helper (F2)', () => {
  it('handles the UTC midnight vs WIB 00:00–06:59 boundary correctly', () => {
    // 2026-10-17T18:00:00.000Z === 2026-10-18 01:00:00 WIB (early morning on Oct 18 WIB!)
    const earlyMorningWib = new Date('2026-10-17T18:00:00.000Z');
    // 2026-10-18T01:00:00.000Z === 2026-10-18 08:00:00 WIB (morning on Oct 18 WIB)
    const morningWib = new Date('2026-10-18T01:00:00.000Z');

    expect(toWibDateKey(earlyMorningWib)).toBe('2026-10-18');
    expect(toWibDateKey(morningWib)).toBe('2026-10-18');
    expect(toWibMonthKey(earlyMorningWib)).toBe('2026-10');

    const rangeEarly = getWibTodayRange(earlyMorningWib);
    const rangeMorning = getWibTodayRange(morningWib);

    // Both must resolve to the exact same WIB day:
    // 2026-10-18 00:00:00.000+07:00 (= 2026-10-17T17:00:00.000Z)
    // to 2026-10-18 23:59:59.999+07:00 (= 2026-10-18T16:59:59.999Z)
    expect(rangeEarly.start.toISOString()).toBe('2026-10-17T17:00:00.000Z');
    expect(rangeEarly.end.toISOString()).toBe('2026-10-18T16:59:59.999Z');
    expect(rangeEarly.start.getTime()).toBe(rangeMorning.start.getTime());
    expect(rangeEarly.end.getTime()).toBe(rangeMorning.end.getTime());
  });

  it('computes start/end of day and presets (today, 7d, 30d, month) accurately in WIB', () => {
    const refNow = new Date('2026-10-17T07:32:00.000Z'); // 2026-10-17 14:32 WIB

    const today = getWibPresetRange('today', refNow);
    expect(today.startDateKey).toBe('2026-10-17');
    expect(today.endDateKey).toBe('2026-10-17');
    expect(today.start.toISOString()).toBe('2026-10-16T17:00:00.000Z');
    expect(today.end.toISOString()).toBe('2026-10-17T16:59:59.999Z');

    const sevenDays = getWibPresetRange('7d', refNow);
    expect(sevenDays.startDateKey).toBe('2026-10-11');
    expect(sevenDays.endDateKey).toBe('2026-10-17');

    const month = getWibPresetRange('month', refNow);
    expect(month.startDateKey).toBe('2026-10-01');
    expect(month.endDateKey).toBe('2026-10-17');

    expect(shiftWibDateKey('2026-03-01', -1)).toBe('2026-02-28');
    expect(shiftWibDateKey('2024-03-01', -1)).toBe('2024-02-29'); // leap year
  });

  it('validates calendar dates and rejects invalid date strings or inverted ranges', () => {
    expect(isValidCalendarDate(2026, 2, 28)).toBe(true);
    expect(isValidCalendarDate(2026, 2, 29)).toBe(false);
    expect(isValidCalendarDate(2026, 2, 30)).toBe(false);
    expect(isValidCalendarDate(2024, 2, 29)).toBe(true);

    const parsed = parseWibDateRange('2026-10-10', '2026-10-17');
    expect(parsed.startDate?.toISOString()).toBe(getWibStartOfDay('2026-10-10').toISOString());
    expect(parsed.endDate?.toISOString()).toBe(getWibEndOfDay('2026-10-17').toISOString());

    expect(() => parseWibDateRange('2026-10-18', '2026-10-17')).toThrow(/tidak boleh lebih besar/i);
    expect(() => parseWibDateRange('2026-02-30', '2026-03-01')).toThrow(/tidak valid/i);
    expect(() => parseWibDateRange('not-a-date')).toThrow(/tidak valid/i);
  });
});

describe('History Seed Data Generator (F3)', () => {
  it('generates 200 deterministic, valid orders including WIB cross-midnight cases', () => {
    const mockMenus = [
      { id: 1, name: 'Ayam Geprek Original', price: 18000, hasSpiceLevel: true },
      { id: 2, name: 'Ayam Geprek Mozzarella', price: 24000, hasSpiceLevel: true },
      { id: 3, name: 'Es Teh Manis', price: 5000, hasSpiceLevel: false },
      { id: 4, name: 'Nasi Putih', price: 5000, hasSpiceLevel: false },
    ];

    const refNow = new Date('2026-10-17T07:32:00.000Z');
    const orders = generateHistoryOrders(mockMenus, HISTORY_ORDER_COUNT, refNow);

    expect(orders).toHaveLength(200);

    const seenCodes = new Set<string>();
    const seenGatewayIds = new Set<string>();
    let crossMidnightCount = 0;

    for (const order of orders) {
      expect(seenCodes.has(order.orderCode)).toBe(false);
      seenCodes.add(order.orderCode);

      expect(order.items.length).toBeGreaterThanOrEqual(1);
      const calculatedTotal = order.items.reduce((sum, item) => sum + item.subtotal, 0);
      expect(order.totalAmount).toBe(calculatedTotal);

      for (const item of order.items) {
        expect(item.subtotal).toBe(item.unitPrice * item.quantity);
        if (item.spiceLevel !== null) {
          expect(item.spiceLevel).toBeGreaterThanOrEqual(0);
          expect(item.spiceLevel).toBeLessThanOrEqual(5);
        }
      }

      if (order.orderType === 'DINE_IN') {
        expect(order.tableNumber).toBeGreaterThanOrEqual(1);
        expect(order.tableNumber).toBeLessThanOrEqual(10);
      } else {
        expect(order.tableNumber).toBeNull();
      }

      expect(order.paymentAttempts).toHaveLength(1);
      const attempt = order.paymentAttempts[0];
      expect(seenGatewayIds.has(attempt.gatewayOrderId)).toBe(false);
      seenGatewayIds.add(attempt.gatewayOrderId);
      expect(attempt.grossAmount).toBe(order.totalAmount);

      if (attempt.paidAt) {
        if (toWibDateKey(order.createdAt) !== toWibDateKey(attempt.paidAt)) {
          crossMidnightCount++;
        }
      }
    }

    // Ensures we have deliberate cross-midnight createdAt vs paidAt cases
    expect(crossMidnightCount).toBeGreaterThanOrEqual(3);
  });
});
