import { Order, OrderStatus, OrderType, PaymentStatus, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { AppError } from '../middlewares/errorHandler';
import { getWibTodayRange, parseWibDateRange } from '../utils/wibDate';

export const VALID_STAFF_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  RECEIVED: [OrderStatus.PREPARING], // Pesanan Diterima -> Sedang Dimasak
  PREPARING: [OrderStatus.READY], // Sedang Dimasak -> Pesanan Siap Diambil
  READY: [OrderStatus.COMPLETED], // Pesanan Siap Diambil -> Selesai
  PENDING_PAYMENT: [], // Cannot be moved by staff directly
  COMPLETED: [], // Terminal state
  CANCELLED: [], // Terminal state
};

export interface GetActiveOrdersOptions {
  status?: OrderStatus;
  today?: boolean;
  order_type?: OrderType;
}

export interface GetOrderHistoryOptions {
  from?: string;
  to?: string;
  order_status?: OrderStatus;
  payment_status?: PaymentStatus;
  order_type?: OrderType;
  search?: string;
  page?: number;
  limit?: number;
}

/**
 * Validates whether an order can transition from its current status to targetStatus.
 * Enforces payment status check, terminal state guard, duplicate status check,
 * and strict forward-only single-step transition rules.
 */
export function assertValidOrderStatusTransition(
  order: Pick<Order, 'id' | 'orderStatus' | 'paymentStatus'>,
  targetStatus: OrderStatus
): void {
  // Rule 1: Cannot move unpaid orders into preparation/fulfillment
  if (order.paymentStatus !== 'PAID') {
    throw new AppError(
      422,
      'UNPAID_ORDER',
      'Pesanan belum dibayar dan tidak dapat diproses ke dapur'
    );
  }

  // Rule 2: Cannot advance from terminal state
  if (
    order.orderStatus === OrderStatus.COMPLETED ||
    order.orderStatus === OrderStatus.CANCELLED
  ) {
    throw new AppError(
      409,
      'TERMINAL_STATE',
      `Pesanan sudah berstatus terminal (${order.orderStatus}) dan tidak dapat diubah lagi`
    );
  }

  // Rule 3: Duplicate status transition produces conflict
  if (order.orderStatus === targetStatus) {
    throw new AppError(
      409,
      'DUPLICATE_STATUS',
      `Pesanan sudah berada pada status ${targetStatus}`
    );
  }

  // Rule 4: Validate sequential forward-only one-step transition (no backward or skipped steps)
  const allowedTargets = VALID_STAFF_TRANSITIONS[order.orderStatus] || [];
  if (!allowedTargets.includes(targetStatus)) {
    throw new AppError(
      409,
      'INVALID_STATE_TRANSITION',
      `Transisi status dari ${order.orderStatus} ke ${targetStatus} tidak diizinkan`
    );
  }
}

export class OrderStatusService {
  /**
   * Get active orders for internal kitchen / staff dashboard
   */
  async getActiveOrders(filter?: OrderStatus | GetActiveOrdersOptions) {
    const options: GetActiveOrdersOptions =
      typeof filter === 'string' ? { status: filter } : filter || {};

    const where: Prisma.OrderWhereInput = {};

    if (options.status) {
      where.orderStatus = options.status;
    } else {
      // By default, return orders currently in the active kitchen pipeline (unfinished)
      where.orderStatus = {
        in: [OrderStatus.RECEIVED, OrderStatus.PREPARING, OrderStatus.READY],
      };
    }

    if (options.order_type) {
      where.orderType = options.order_type;
    }

    if (options.today) {
      const { start, end } = getWibTodayRange();

      where.createdAt = {
        gte: start,
        lte: end,
      };
    }

    const orders = await prisma.order.findMany({
      where,
      include: {
        items: true,
      },
      orderBy: {
        createdAt: 'asc', // FIFO (First In First Out)
      },
    });

    return orders.map((order) => ({
      id: order.id,
      order_id: order.id,
      order_code: order.orderCode,
      customer_name: order.customerName,
      customer_phone: order.customerPhone,
      order_type: order.orderType,
      table_number: order.tableNumber,
      total: order.totalAmount,
      total_amount: order.totalAmount,
      order_status: order.orderStatus,
      payment_status: order.paymentStatus,
      notes: order.notes,
      created_at: order.createdAt.toISOString(),
      updated_at: order.updatedAt.toISOString(),
      items: order.items.map((item) => ({
        id: item.id,
        menu_id: item.menuId,
        name: item.menuName,
        menu_name: item.menuName,
        unit_price: item.unitPrice,
        quantity: item.quantity,
        spice_level: item.spiceLevel,
        notes: item.notes,
        subtotal: item.subtotal,
      })),
    }));
  }

  /**
   * Get paginated order history across all statuses with WIB createdAt date-range filtering,
   * order_status / payment_status / order_type filters, and search by code / customer name / phone.
   */
  async getOrderHistory(options: GetOrderHistoryOptions = {}) {
    const page = options.page ?? 1;
    const limit = options.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.OrderWhereInput = {};

    const { startDate, endDate } = parseWibDateRange(options.from, options.to);
    if (startDate || endDate) {
      where.createdAt = {
        ...(startDate ? { gte: startDate } : {}),
        ...(endDate ? { lte: endDate } : {}),
      };
    }

    if (options.order_status) {
      where.orderStatus = options.order_status;
    }

    if (options.payment_status) {
      where.paymentStatus = options.payment_status;
    }

    if (options.order_type) {
      where.orderType = options.order_type;
    }

    const trimmedSearch = options.search?.trim();
    if (trimmedSearch) {
      where.OR = [
        { orderCode: { contains: trimmedSearch, mode: 'insensitive' } },
        { customerName: { contains: trimmedSearch, mode: 'insensitive' } },
        { customerPhone: { contains: trimmedSearch, mode: 'insensitive' } },
      ];
    }

    const [aggregateResult, orders] = await Promise.all([
      prisma.order.aggregate({
        where,
        _count: { _all: true },
        _sum: { totalAmount: true },
      }),
      prisma.order.findMany({
        where,
        include: {
          items: true,
          statusLogs: {
            where: { newStatus: OrderStatus.COMPLETED },
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
        skip,
        take: limit,
      }),
    ]);

    const totalItems = aggregateResult._count._all;
    const totalAmount = aggregateResult._sum.totalAmount ?? 0;

    return {
      orders: orders.map((order) => {
        const completedLog = order.statusLogs?.[0];
        const completedAt = completedLog
          ? completedLog.createdAt.toISOString()
          : order.orderStatus === OrderStatus.COMPLETED
            ? order.updatedAt.toISOString()
            : null;

        return {
          id: order.id,
          order_id: order.id,
          order_code: order.orderCode,
          customer_name: order.customerName,
          customer_phone: order.customerPhone,
          order_type: order.orderType,
          table_number: order.tableNumber,
          total: order.totalAmount,
          total_amount: order.totalAmount,
          order_status: order.orderStatus,
          payment_status: order.paymentStatus,
          notes: order.notes,
          item_count: order.items.reduce((sum, item) => sum + item.quantity, 0),
          created_at: order.createdAt.toISOString(),
          updated_at: order.updatedAt.toISOString(),
          completed_at: completedAt,
          items: order.items.map((item) => ({
            id: item.id,
            menu_id: item.menuId,
            name: item.menuName,
            menu_name: item.menuName,
            unit_price: item.unitPrice,
            quantity: item.quantity,
            spice_level: item.spiceLevel,
            notes: item.notes,
            subtotal: item.subtotal,
          })),
        };
      }),
      summary: {
        total_transactions: totalItems,
        total_amount: totalAmount,
      },
      meta: {
        page,
        limit,
        total_items: totalItems,
        total_pages: totalItems === 0 ? 0 : Math.ceil(totalItems / limit),
      },
    };
  }

  /**
   * Get detailed order information including items, payment attempts, and status logs by order ID
   */
  async getOrderById(orderId: number) {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        items: true,
        paymentAttempts: {
          orderBy: { createdAt: 'desc' },
        },
        statusLogs: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!order) {
      throw new AppError(404, 'NOT_FOUND', `Pesanan dengan ID ${orderId} tidak ditemukan`);
    }

    return {
      id: order.id,
      order_id: order.id,
      order_code: order.orderCode,
      customer_name: order.customerName,
      customer_phone: order.customerPhone,
      order_type: order.orderType,
      table_number: order.tableNumber,
      total: order.totalAmount,
      total_amount: order.totalAmount,
      order_status: order.orderStatus,
      payment_status: order.paymentStatus,
      notes: order.notes,
      created_at: order.createdAt.toISOString(),
      updated_at: order.updatedAt.toISOString(),
      items: order.items.map((item) => ({
        id: item.id,
        menu_id: item.menuId,
        name: item.menuName,
        menu_name: item.menuName,
        unit_price: item.unitPrice,
        quantity: item.quantity,
        spice_level: item.spiceLevel,
        notes: item.notes,
        subtotal: item.subtotal,
      })),
      payment_attempts: (order.paymentAttempts ?? []).map((attempt) => ({
        id: attempt.id,
        gateway_order_id: attempt.gatewayOrderId,
        payment_type: attempt.paymentType,
        gross_amount: attempt.grossAmount,
        status: attempt.status,
        paid_at: attempt.paidAt ? attempt.paidAt.toISOString() : null,
        created_at: attempt.createdAt.toISOString(),
      })),
      status_logs: order.statusLogs.map((log) => ({
        id: log.id,
        previous_status: log.previousStatus,
        new_status: log.newStatus,
        changed_by: log.changedBy,
        reason: log.reason,
        created_at: log.createdAt.toISOString(),
      })),
    };
  }

  /**
   * Advance order status using strictly validated state transitions
   */
  async updateOrderStatus(
    orderId: number,
    targetStatus: OrderStatus,
    changedBy: string,
    reason?: string
  ) {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
    });

    if (!order) {
      throw new AppError(404, 'NOT_FOUND', `Pesanan dengan ID ${orderId} tidak ditemukan`);
    }

    assertValidOrderStatusTransition(order, targetStatus);

    // Transactionally update Order and insert OrderStatusLog
    const updated = await prisma.$transaction(async (tx) => {
      const updatedOrder = await tx.order.update({
        where: { id: orderId },
        data: {
          orderStatus: targetStatus,
        },
      });

      await tx.orderStatusLog.create({
        data: {
          orderId,
          previousStatus: order.orderStatus,
          newStatus: targetStatus,
          changedBy,
          reason,
        },
      });

      return updatedOrder;
    });

    return {
      order_id: updated.id,
      order_code: updated.orderCode,
      order_status: updated.orderStatus,
      updated_at: updated.updatedAt.toISOString(),
    };
  }
}

export const orderStatusService = new OrderStatusService();

