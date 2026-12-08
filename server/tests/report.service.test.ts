import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

// Each role gets its own user id so the mocked DB lookup in `authenticate`
// (which loads the user by id on every request) returns the matching active user.
const { mockFindMany, mockCount, mockUserFindUnique, ROLE_USER_IDS } = vi.hoisted(() => {
  const ROLE_USER_IDS: Record<string, number> = { STAFF: 1, ADMIN: 2, OWNER: 3 };
  const mockUserFindUnique = vi.fn(async ({ where }: { where: { id: number } }) => {
    const role = Object.keys(ROLE_USER_IDS).find((key) => ROLE_USER_IDS[key] === where.id);
    if (!role) return null;
    return {
      id: where.id,
      email: `${role.toLowerCase()}@mavera.local`,
      name: `Test ${role}`,
      role,
      isActive: true,
    };
  });
  return {
    mockFindMany: vi.fn(),
    mockCount: vi.fn(),
    mockUserFindUnique,
    ROLE_USER_IDS,
  };
});

vi.mock('../src/config/prisma', () => ({
  prisma: {
    paymentAttempt: {
      findMany: mockFindMany,
      count: mockCount,
    },
    user: {
      findUnique: mockUserFindUnique,
    },
  },
}));

import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { getRevenueReport, getPaidTransactions } from '../src/services/report.service';

function signRoleToken(role: string) {
  return jwt.sign(
    {
      id: ROLE_USER_IDS[role],
      email: `${role.toLowerCase()}@mavera.local`,
      name: `Test ${role}`,
      role,
    },
    env.JWT_SECRET,
    { expiresIn: '1h' }
  );
}

describe('Report Service - getRevenueReport', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('menghitung omzet order PAID berdasarkan PaymentAttempt.paidAt, breakdown harian/bulanan, perbandingan periode sebelumnya, dan Top 5 Menu Terlaris', async () => {
    const startDate = new Date('2026-12-01T00:00:00.000+07:00');
    const endDate = new Date('2026-12-07T23:59:59.999+07:00');

    // Call 1: periode saat ini (3 order PAID di 2 hari berbeda pada bulan yang sama)
    mockFindMany.mockResolvedValueOnce([
      {
        id: 101,
        orderId: 1,
        status: 'PAID',
        paidAt: new Date('2026-12-01T10:00:00.000Z'),
        order: {
          id: 1,
          paymentStatus: 'PAID',
          totalAmount: 50000,
          items: [
            { menuId: 10, menuName: 'Ayam Geprek Korek', unitPrice: 20000, quantity: 2, subtotal: 40000, menu: { id: 10, imageUrl: 'https://img/10.jpg' } },
            { menuId: 11, menuName: 'Es Teh Manis', unitPrice: 5000, quantity: 2, subtotal: 10000, menu: { id: 11, imageUrl: null } },
          ],
        },
      },
      {
        id: 102,
        orderId: 2,
        status: 'PAID',
        paidAt: new Date('2026-12-01T14:30:00.000Z'),
        order: {
          id: 2,
          paymentStatus: 'PAID',
          totalAmount: 75000,
          items: [
            { menuId: 10, menuName: 'Ayam Geprek Korek', unitPrice: 20000, quantity: 3, subtotal: 60000, menu: { id: 10, imageUrl: 'https://img/10.jpg' } },
            { menuId: 12, menuName: 'Tahu Goreng', unitPrice: 5000, quantity: 3, subtotal: 15000, menu: { id: 12, imageUrl: null } },
          ],
        },
      },
      {
        id: 103,
        orderId: 3,
        status: 'PAID',
        paidAt: new Date('2026-12-02T09:15:00.000Z'),
        order: {
          id: 3,
          paymentStatus: 'PAID',
          totalAmount: 25000,
          items: [
            { menuId: 13, menuName: 'Ayam Geprek Original', unitPrice: 18000, quantity: 1, subtotal: 18000, menu: { id: 13, imageUrl: null } },
            { menuId: 14, menuName: 'Extra Sambal', unitPrice: 3500, quantity: 2, subtotal: 7000, menu: { id: 14, imageUrl: null } },
            { menuId: null, menuName: 'Menu Arsip Lama', unitPrice: 5000, quantity: 1, subtotal: 5000, menu: null },
          ],
        },
      },
    ]);

    // Call 2: periode sebelumnya (total omzet 100000, 2 order -> AOV 50000)
    mockFindMany.mockResolvedValueOnce([
      {
        id: 90,
        orderId: 90,
        status: 'PAID',
        paidAt: new Date('2026-11-25T10:00:00.000Z'),
        order: { id: 90, paymentStatus: 'PAID', totalAmount: 60000 },
      },
      {
        id: 91,
        orderId: 91,
        status: 'PAID',
        paidAt: new Date('2026-11-26T10:00:00.000Z'),
        order: { id: 91, paymentStatus: 'PAID', totalAmount: 40000 },
      },
    ]);

    const result = await getRevenueReport(startDate, endDate);

    // Pastikan query Prisma memfilter PaymentAttempt.status = PAID, paidAt, dan Order.paymentStatus = PAID
    expect(mockFindMany).toHaveBeenCalledTimes(2);
    expect(mockFindMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: {
          status: 'PAID',
          paidAt: { gte: startDate, lte: endDate },
          order: { paymentStatus: 'PAID' },
        },
      })
    );

    expect(result.totalRevenue).toBe(150000);
    expect(result.totalOrders).toBe(3);
    expect(result.averageOrderValue).toBe(50000);

    expect(result.comparison).toEqual({
      revenue: { current: 150000, previous: 100000, changePercentage: 50, isPositive: true },
      orders: { current: 3, previous: 2, changePercentage: 50, isPositive: true },
      averageOrderValue: { current: 50000, previous: 50000, changePercentage: 0, isPositive: true },
    });

    expect(result.dailyBreakdown).toEqual([
      { date: '2026-12-01', totalRevenue: 125000, orderCount: 2 },
      { date: '2026-12-02', totalRevenue: 25000, orderCount: 1 },
    ]);

    expect(result.monthlyBreakdown).toEqual([
      { month: '2026-12', totalRevenue: 150000, orderCount: 3 },
    ]);

    // Top 5 Menu Terlaris diurutkan berdasarkan jumlah terjual
    expect(result.topMenus).toHaveLength(5);
    expect(result.topMenus[0]).toEqual({
      menuId: 10,
      menuName: 'Ayam Geprek Korek',
      totalSold: 5,
      totalRevenue: 100000,
      imageUrl: 'https://img/10.jpg',
    });
    expect(result.topMenus[1].menuName).toBe('Tahu Goreng');
    expect(result.topMenus[1].totalSold).toBe(3);
  });

  it('melakukan deduplikasi jika ada duplikat PaymentAttempt PAID untuk orderId yang sama dan mengabaikan order non-PAID', async () => {
    const startDate = new Date('2026-12-01T00:00:00.000Z');
    const endDate = new Date('2026-12-02T23:59:59.999Z');

    mockFindMany.mockResolvedValueOnce([
      {
        id: 1,
        orderId: 55,
        status: 'PAID',
        paidAt: new Date('2026-12-01T08:00:00.000Z'),
        order: { id: 55, paymentStatus: 'PAID', totalAmount: 45000, items: [] },
      },
      {
        id: 2,
        orderId: 55, // duplikat orderId
        status: 'PAID',
        paidAt: new Date('2026-12-01T08:01:00.000Z'),
        order: { id: 55, paymentStatus: 'PAID', totalAmount: 45000, items: [] },
      },
      {
        id: 3,
        orderId: 56,
        status: 'PAID',
        paidAt: new Date('2026-12-01T09:00:00.000Z'),
        order: { id: 56, paymentStatus: 'PENDING', totalAmount: 99000, items: [] },
      },
    ]);
    mockFindMany.mockResolvedValueOnce([]);

    const result = await getRevenueReport(startDate, endDate);

    expect(result.totalRevenue).toBe(45000);
    expect(result.totalOrders).toBe(1);
    expect(result.comparison.revenue).toEqual({
      current: 45000,
      previous: 0,
      changePercentage: 100,
      isPositive: true,
    });
  });

  it('mengembalikan angka 0 dan array kosong jika tidak ada transaksi PAID', async () => {
    const startDate = new Date('2026-12-01T00:00:00.000Z');
    const endDate = new Date('2026-12-07T23:59:59.999Z');

    mockFindMany.mockResolvedValueOnce([]);
    mockFindMany.mockResolvedValueOnce([
      {
        id: 1,
        orderId: 10,
        status: 'PAID',
        paidAt: new Date('2026-11-26T08:00:00.000Z'),
        order: { id: 10, paymentStatus: 'PAID', totalAmount: 50000 },
      },
    ]);

    const result = await getRevenueReport(startDate, endDate);

    expect(result.totalRevenue).toBe(0);
    expect(result.totalOrders).toBe(0);
    expect(result.averageOrderValue).toBe(0);
    expect(result.dailyBreakdown).toEqual([]);
    expect(result.monthlyBreakdown).toEqual([]);
    expect(result.topMenus).toEqual([]);
    expect(result.comparison.revenue).toEqual({
      current: 0,
      previous: 50000,
      changePercentage: -100,
      isPositive: false,
    });
  });

  it('mengelompokkan breakdown bulanan lintas bulan berdasarkan waktu WIB (Asia/Jakarta)', async () => {
    const startDate = new Date('2026-11-01T00:00:00.000+07:00');
    const endDate = new Date('2026-12-31T23:59:59.999+07:00');

    mockFindMany.mockResolvedValueOnce([
      {
        id: 1,
        orderId: 1,
        status: 'PAID',
        // 2026-11-30 18:00 UTC = 2026-12-01 01:00 WIB
        paidAt: new Date('2026-11-30T18:00:00.000Z'),
        order: { id: 1, paymentStatus: 'PAID', totalAmount: 30000, items: [] },
      },
      {
        id: 2,
        orderId: 2,
        status: 'PAID',
        // 2026-11-20 05:00 UTC = 2026-11-20 12:00 WIB
        paidAt: new Date('2026-11-20T05:00:00.000Z'),
        order: { id: 2, paymentStatus: 'PAID', totalAmount: 20000, items: [] },
      },
    ]);
    mockFindMany.mockResolvedValueOnce([]);

    const result = await getRevenueReport(startDate, endDate);

    expect(result.dailyBreakdown).toEqual([
      { date: '2026-12-01', totalRevenue: 30000, orderCount: 1 },
      { date: '2026-11-20', totalRevenue: 20000, orderCount: 1 },
    ]);
    expect(result.monthlyBreakdown).toEqual([
      { month: '2026-12', totalRevenue: 30000, orderCount: 1 },
      { month: '2026-11', totalRevenue: 20000, orderCount: 1 },
    ]);
  });

  it('mengambil daftar transaksi PAID terpaginasi di getPaidTransactions', async () => {
    const startDate = new Date('2026-12-01T00:00:00.000Z');
    const endDate = new Date('2026-12-07T23:59:59.999Z');

    mockCount.mockResolvedValueOnce(1);
    mockFindMany.mockResolvedValueOnce([
      {
        id: 201,
        gatewayOrderId: 'MVR-PAY-201',
        paymentType: 'qris',
        paidAt: new Date('2026-12-03T10:00:00.000Z'),
        order: {
          id: 201,
          orderCode: 'MVR-0201',
          customerName: 'Budi',
          orderType: 'DINE_IN',
          tableNumber: 4,
          totalAmount: 42000,
          orderStatus: 'COMPLETED',
          paymentStatus: 'PAID',
          items: [{ id: 1, quantity: 2 }],
        },
      },
    ]);

    const res = await getPaidTransactions(startDate, endDate, 1, 20);
    expect(res.meta).toEqual({
      page: 1,
      limit: 20,
      total_items: 1,
      total_pages: 1,
    });
    expect(res.transactions[0]).toMatchObject({
      orderId: 201,
      orderCode: 'MVR-0201',
      totalAmount: 42000,
      paymentStatus: 'PAID',
      itemCount: 2,
    });
  });
});

describe('Owner Reports API (/api/v1/owner/reports/*) RBAC & Validation', () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('menolak akses tanpa token autentikasi (401)', async () => {
    const res = await request(app).get('/api/v1/owner/reports/summary');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('menolak akses role STAFF / kasir (403 FORBIDDEN)', async () => {
    const staffToken = signRoleToken('STAFF');
    const res = await request(app)
      .get('/api/v1/owner/reports/summary')
      .set('Authorization', `Bearer ${staffToken}`);

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('menolak akses role ADMIN (403 FORBIDDEN)', async () => {
    const adminToken = signRoleToken('ADMIN');
    const res = await request(app)
      .get('/api/v1/owner/reports/transactions')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('mengizinkan role OWNER mengakses /api/v1/owner/reports/summary', async () => {
    const ownerToken = signRoleToken('OWNER');
    mockFindMany.mockResolvedValueOnce([]);
    mockFindMany.mockResolvedValueOnce([]);

    const res = await request(app)
      .get('/api/v1/owner/reports/summary?startDate=2026-12-01&endDate=2026-12-07')
      .set('Authorization', `Bearer ${ownerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({
      totalRevenue: 0,
      totalOrders: 0,
      averageOrderValue: 0,
      dailyBreakdown: [],
      monthlyBreakdown: [],
      topMenus: [],
    });
  });

  it('mengizinkan role OWNER mengakses /api/v1/owner/reports/transactions', async () => {
    const ownerToken = signRoleToken('OWNER');
    mockCount.mockResolvedValueOnce(0);
    mockFindMany.mockResolvedValueOnce([]);

    const res = await request(app)
      .get('/api/v1/owner/reports/transactions?startDate=2026-12-01&endDate=2026-12-07')
      .set('Authorization', `Bearer ${ownerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toEqual([]);
    expect(res.body.meta).toEqual({
      page: 1,
      limit: 20,
      total_items: 0,
      total_pages: 1,
    });
  });

  it('menolak rentang tanggal tidak valid saat startDate > endDate (422)', async () => {
    const ownerToken = signRoleToken('OWNER');

    const res = await request(app)
      .get('/api/v1/owner/reports/summary?startDate=2026-12-10&endDate=2026-12-01')
      .set('Authorization', `Bearer ${ownerToken}`);

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
