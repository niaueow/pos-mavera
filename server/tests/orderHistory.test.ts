import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { OrderStatus, OrderType, PaymentStatus } from '@prisma/client';

// Each role gets its own user id so the mocked DB lookup in `authenticate`
// (which loads the user by id on every request) returns the matching active user.
// CUSTOMER is mapped too, so the 403 check still reaches `authorize`.
const { mockAggregate, mockFindMany, mockFindUnique, mockUserFindUnique, ROLE_USER_IDS } =
  vi.hoisted(() => {
    const ROLE_USER_IDS: Record<string, number> = { STAFF: 1, ADMIN: 2, OWNER: 3, CUSTOMER: 4 };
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
      mockAggregate: vi.fn(),
      mockFindMany: vi.fn(),
      mockFindUnique: vi.fn(),
      mockUserFindUnique,
      ROLE_USER_IDS,
    };
  });

vi.mock('../src/config/prisma', () => ({
  prisma: {
    order: {
      aggregate: mockAggregate,
      findMany: mockFindMany,
      findUnique: mockFindUnique,
    },
    user: {
      findUnique: mockUserFindUnique,
    },
  },
}));

import { createApp } from '../src/app';
import { env } from '../src/config/env';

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

describe('Order History API (GET /api/v1/staff/orders/history) & WIB today filter', () => {
  const app = createApp();
  const staffToken = signRoleToken('STAFF');
  const adminToken = signRoleToken('ADMIN');
  const ownerToken = signRoleToken('OWNER');
  const customerToken = signRoleToken('CUSTOMER');

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unauthenticated requests (401) and unauthorized roles (403)', async () => {
    const noAuth = await request(app).get('/api/v1/staff/orders/history');
    expect(noAuth.status).toBe(401);

    const customerRes = await request(app)
      .get('/api/v1/staff/orders/history')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(customerRes.status).toBe(403);
    expect(customerRes.body.error.code).toBe('FORBIDDEN');
  });

  it('matches /orders/history before /orders/:id and allows STAFF, ADMIN, and OWNER', async () => {
    mockAggregate.mockResolvedValue({
      _count: { _all: 0 },
      _sum: { totalAmount: null },
    });
    mockFindMany.mockResolvedValue([]);

    for (const token of [staffToken, adminToken, ownerToken]) {
      const res = await request(app)
        .get('/api/v1/staff/orders/history')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.orders).toEqual([]);
      expect(res.body.data.summary).toEqual({
        total_transactions: 0,
        total_amount: 0,
      });
      expect(res.body.meta).toEqual({
        page: 1,
        limit: 20,
        total_items: 0,
        total_pages: 0,
      });
    }

    // Must never hit findUnique (which belongs to /orders/:id)
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  it('applies WIB createdAt range, order_status, payment_status, order_type, search, and pagination', async () => {
    const createdAt = new Date('2026-10-17T07:28:00.000Z'); // 14:28 WIB
    const completedAt = new Date('2026-10-17T07:45:00.000Z'); // 14:45 WIB

    mockAggregate.mockResolvedValueOnce({
      _count: { _all: 134 },
      _sum: { totalAmount: 3420000 },
    });

    mockFindMany.mockResolvedValueOnce([
      {
        id: 501,
        orderCode: 'MVR-2026-0995',
        customerName: 'Nisa',
        customerPhone: '081234567890',
        orderType: OrderType.DINE_IN,
        tableNumber: 3,
        totalAmount: 41000,
        orderStatus: OrderStatus.COMPLETED,
        paymentStatus: PaymentStatus.PAID,
        notes: null,
        createdAt,
        updatedAt: completedAt,
        items: [
          {
            id: 1,
            menuId: 10,
            menuName: 'Ayam Geprek Original',
            unitPrice: 18000,
            quantity: 2,
            spiceLevel: 3,
            notes: null,
            subtotal: 36000,
          },
          {
            id: 2,
            menuId: 11,
            menuName: 'Es Teh Manis',
            unitPrice: 5000,
            quantity: 1,
            spiceLevel: null,
            notes: null,
            subtotal: 5000,
          },
        ],
        statusLogs: [
          {
            createdAt: completedAt,
          },
        ],
      },
    ]);

    const res = await request(app)
      .get(
        '/api/v1/staff/orders/history?from=2026-10-17&to=2026-10-17&order_status=COMPLETED&payment_status=PAID&order_type=DINE_IN&search=Nisa&page=2&limit=20'
      )
      .set('Authorization', `Bearer ${ownerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.summary).toEqual({
      total_transactions: 134,
      total_amount: 3420000,
    });
    expect(res.body.meta).toEqual({
      page: 2,
      limit: 20,
      total_items: 134,
      total_pages: 7,
    });
    expect(res.body.data.orders).toHaveLength(1);
    expect(res.body.data.orders[0]).toMatchObject({
      id: 501,
      order_code: 'MVR-2026-0995',
      customer_name: 'Nisa',
      order_type: 'DINE_IN',
      table_number: 3,
      total_amount: 41000,
      order_status: 'COMPLETED',
      payment_status: 'PAID',
      item_count: 3,
      created_at: createdAt.toISOString(),
      completed_at: completedAt.toISOString(),
    });

    // Verify exact WIB bounds passed into Prisma query
    const findManyCall = mockFindMany.mock.calls[0][0];
    expect(findManyCall.where.createdAt.gte.toISOString()).toBe('2026-10-16T17:00:00.000Z');
    expect(findManyCall.where.createdAt.lte.toISOString()).toBe('2026-10-17T16:59:59.999Z');
    expect(findManyCall.where.orderStatus).toBe(OrderStatus.COMPLETED);
    expect(findManyCall.where.paymentStatus).toBe(PaymentStatus.PAID);
    expect(findManyCall.where.orderType).toBe(OrderType.DINE_IN);
    expect(findManyCall.where.OR).toEqual([
      { orderCode: { contains: 'Nisa', mode: 'insensitive' } },
      { customerName: { contains: 'Nisa', mode: 'insensitive' } },
      { customerPhone: { contains: 'Nisa', mode: 'insensitive' } },
    ]);
    expect(findManyCall.skip).toBe(20);
    expect(findManyCall.take).toBe(20);
    expect(findManyCall.orderBy).toEqual({ createdAt: 'desc' });
  });

  it('returns 422 VALIDATION_ERROR for inverted date range, invalid date, or invalid filters', async () => {
    const invertedRes = await request(app)
      .get('/api/v1/staff/orders/history?from=2026-10-18&to=2026-10-17')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(invertedRes.status).toBe(422);
    expect(invertedRes.body.error.code).toBe('VALIDATION_ERROR');

    const badDateRes = await request(app)
      .get('/api/v1/staff/orders/history?from=2026-02-30')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(badDateRes.status).toBe(422);

    const badPaymentRes = await request(app)
      .get('/api/v1/staff/orders/history?payment_status=INVALID_PAY')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(badPaymentRes.status).toBe(422);

    const badLimitRes = await request(app)
      .get('/api/v1/staff/orders/history?limit=500')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(badLimitRes.status).toBe(422);
  });

  it('uses WIB day boundaries for GET /api/v1/staff/orders?today=true', async () => {
    vi.useFakeTimers();
    // 2026-10-17T18:30:00.000Z === 2026-10-18 01:30 WIB (between 00:00 and 07:00 WIB)
    vi.setSystemTime(new Date('2026-10-17T18:30:00.000Z'));

    try {
      mockFindMany.mockResolvedValueOnce([]);

      const res = await request(app)
        .get('/api/v1/staff/orders?today=true')
        .set('Authorization', `Bearer ${staffToken}`);

      expect(res.status).toBe(200);
      const findManyCall = mockFindMany.mock.calls[0][0];
      expect(findManyCall.where.createdAt.gte.toISOString()).toBe('2026-10-17T17:00:00.000Z');
      expect(findManyCall.where.createdAt.lte.toISOString()).toBe('2026-10-18T16:59:59.999Z');
    } finally {
      vi.useRealTimers();
    }
  });

  it('returns payment_attempts and status_logs in GET /api/v1/staff/orders/:id', async () => {
    const createdAt = new Date('2026-10-17T07:00:00.000Z');
    const paidAt = new Date('2026-10-17T07:02:00.000Z');

    mockFindUnique.mockResolvedValueOnce({
      id: 42,
      orderCode: 'MVR-HIST-0042',
      customerName: 'Fajar',
      customerPhone: '081299998888',
      orderType: OrderType.TAKEAWAY,
      tableNumber: null,
      totalAmount: 25000,
      orderStatus: OrderStatus.COMPLETED,
      paymentStatus: PaymentStatus.PAID,
      notes: 'Bungkus rapi',
      createdAt,
      updatedAt: paidAt,
      items: [],
      paymentAttempts: [
        {
          id: 99,
          gatewayOrderId: 'MVR-HIST-0042-A1',
          paymentType: 'qris',
          grossAmount: 25000,
          status: PaymentStatus.PAID,
          paidAt,
          createdAt,
        },
      ],
      statusLogs: [
        {
          id: 1,
          previousStatus: null,
          newStatus: OrderStatus.PENDING_PAYMENT,
          changedBy: 'CUSTOMER',
          reason: null,
          createdAt,
        },
      ],
    });

    const res = await request(app)
      .get('/api/v1/staff/orders/42')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.payment_attempts).toHaveLength(1);
    expect(res.body.data.payment_attempts[0]).toMatchObject({
      gateway_order_id: 'MVR-HIST-0042-A1',
      payment_type: 'qris',
      gross_amount: 25000,
      status: 'PAID',
      paid_at: paidAt.toISOString(),
    });
  });
});
