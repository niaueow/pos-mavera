import { prisma } from '../config/prisma';
import { AppError } from '../middlewares/errorHandler';

export type PaymentStatusValue = 'PENDING' | 'PAID' | 'FAILED' | 'EXPIRED' | 'CANCELLED';
const PAID_STATUS: PaymentStatusValue = 'PAID';

const JAKARTA_TIMEZONE = 'Asia/Jakarta';
const JAKARTA_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: JAKARTA_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export interface DailyRevenue {
  date: string; // Format: 'YYYY-MM-DD' (WIB)
  totalRevenue: number;
  orderCount: number;
}

export interface MonthlyRevenue {
  month: string; // Format: 'YYYY-MM' (WIB)
  totalRevenue: number;
  orderCount: number;
}

export interface TopMenuItem {
  menuId: number | null;
  menuName: string;
  totalSold: number;
  totalRevenue: number;
  imageUrl: string | null;
}

export interface PeriodComparison {
  current: number;
  previous: number;
  changePercentage: number;
  isPositive: boolean;
}

export interface ReportSummary {
  period: {
    startDate: string;
    endDate: string;
    previousStartDate: string;
    previousEndDate: string;
  };
  totalRevenue: number;
  totalOrders: number;
  averageOrderValue: number;
  comparison: {
    revenue: PeriodComparison;
    orders: PeriodComparison;
    averageOrderValue: PeriodComparison;
  };
  dailyBreakdown: DailyRevenue[];
  monthlyBreakdown: MonthlyRevenue[];
  topMenus: TopMenuItem[];
}

export interface PaidTransactionItem {
  orderId: number;
  orderCode: string;
  customerName: string;
  orderType: string;
  tableNumber: number | null;
  totalAmount: number;
  orderStatus: string;
  paymentStatus: PaymentStatusValue;
  paymentType: string | null;
  gatewayOrderId: string;
  paidAt: string;
  itemCount: number;
}

export interface PaginatedTransactionsResult {
  transactions: PaidTransactionItem[];
  meta: {
    page: number;
    limit: number;
    total_items: number;
    total_pages: number;
  };
}

interface ReportOrderItemRecord {
  menuId: number | null;
  menuName: string;
  unitPrice: number;
  quantity: number;
  subtotal: number;
  menu: {
    id: number;
    imageUrl: string | null;
  } | null;
}

interface PaidAttemptRecord {
  id: number;
  orderId: number;
  paidAt: Date | null;
  order: {
    id: number;
    totalAmount: number;
    paymentStatus: PaymentStatusValue;
    items?: ReportOrderItemRecord[];
  } | null;
}

interface PreviousPaidAttemptRecord {
  id: number;
  orderId: number;
  paidAt: Date | null;
  order: {
    id: number;
    totalAmount: number;
    paymentStatus: PaymentStatusValue;
  } | null;
}

interface TransactionOrderItemRecord {
  id: number;
  quantity: number;
}

interface TransactionOrderRecord {
  id: number;
  orderCode: string;
  customerName: string;
  orderType: string;
  tableNumber: number | null;
  totalAmount: number;
  orderStatus: string;
  paymentStatus: PaymentStatusValue;
  items: TransactionOrderItemRecord[];
}

interface PaidTransactionAttemptRecord {
  id: number;
  gatewayOrderId: string;
  paymentType: string | null;
  paidAt: Date | null;
  order: TransactionOrderRecord | null;
}

export function toJakartaDateKey(date: Date): string {
  return JAKARTA_DATE_FORMATTER.format(date);
}

export function toJakartaMonthKey(date: Date): string {
  return toJakartaDateKey(date).slice(0, 7);
}

export function parseReportDateRange(
  startDateStr?: string,
  endDateStr?: string
): { startDate: Date; endDate: Date } {
  const isDateOnly = (val: string) => /^\d{4}-\d{2}-\d{2}$/.test(val);

  const now = new Date();
  const endDate = endDateStr
    ? new Date(isDateOnly(endDateStr) ? `${endDateStr}T23:59:59.999+07:00` : endDateStr)
    : now;

  const startDate = startDateStr
    ? new Date(isDateOnly(startDateStr) ? `${startDateStr}T00:00:00.000+07:00` : startDateStr)
    : new Date(endDate.getTime() - 7 * 24 * 60 * 60 * 1000);

  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
    throw new AppError(422, 'VALIDATION_ERROR', 'Rentang tanggal laporan tidak valid');
  }

  if (startDate.getTime() > endDate.getTime()) {
    throw new AppError(
      422,
      'VALIDATION_ERROR',
      'Tanggal mulai (startDate) tidak boleh lebih besar dari tanggal akhir (endDate)'
    );
  }

  return { startDate, endDate };
}

function getPreviousPeriodRange(startDate: Date, endDate: Date): { prevStart: Date; prevEnd: Date } {
  const durationMs = Math.max(1, endDate.getTime() - startDate.getTime());
  const prevEnd = new Date(startDate.getTime() - 1);
  const prevStart = new Date(prevEnd.getTime() - durationMs);
  return { prevStart, prevEnd };
}

function buildComparison(current: number, previous: number): PeriodComparison {
  if (previous === 0) {
    return {
      current,
      previous,
      changePercentage: current > 0 ? 100 : 0,
      isPositive: true,
    };
  }

  const rawChange = ((current - previous) / previous) * 100;
  const roundedChange = Math.round(rawChange * 10) / 10;

  return {
    current,
    previous,
    changePercentage: roundedChange,
    isPositive: roundedChange >= 0,
  };
}

export const getRevenueReport = async (
  startDate: Date,
  endDate: Date
): Promise<ReportSummary> => {
  if (startDate.getTime() > endDate.getTime()) {
    throw new AppError(
      422,
      'VALIDATION_ERROR',
      'Tanggal mulai (startDate) tidak boleh lebih besar dari tanggal akhir (endDate)'
    );
  }

  const { prevStart, prevEnd } = getPreviousPeriodRange(startDate, endDate);

  // 1. Ambil PaymentAttempt berstatus PAID berdasarkan rentang PaymentAttempt.paidAt
  //    dan join ke tabel Order dengan paymentStatus = 'PAID'
  const paidAttempts: PaidAttemptRecord[] = await prisma.paymentAttempt.findMany({
    where: {
      status: PAID_STATUS,
      paidAt: {
        gte: startDate,
        lte: endDate,
      },
      order: {
        paymentStatus: PAID_STATUS,
      },
    },
    include: {
      order: {
        include: {
          items: {
            include: {
              menu: {
                select: {
                  id: true,
                  imageUrl: true,
                },
              },
            },
          },
        },
      },
    },
    orderBy: {
      paidAt: 'asc',
    },
  });

  // 2. Ambil data periode sebelumnya untuk perbandingan
  const previousPaidAttempts: PreviousPaidAttemptRecord[] = await prisma.paymentAttempt.findMany({
    where: {
      status: PAID_STATUS,
      paidAt: {
        gte: prevStart,
        lte: prevEnd,
      },
      order: {
        paymentStatus: PAID_STATUS,
      },
    },
    include: {
      order: {
        select: {
          id: true,
          totalAmount: true,
          paymentStatus: true,
        },
      },
    },
  });

  // 3. Hitung metrik periode saat ini (deduplikasi per order.id agar aman)
  let totalRevenue = 0;
  let totalOrders = 0;
  const seenOrderIds = new Set<number>();
  const groupedByDate = new Map<string, { totalRevenue: number; orderCount: number }>();
  const groupedByMonth = new Map<string, { totalRevenue: number; orderCount: number }>();
  const menuTotals = new Map<string, TopMenuItem>();

  for (const attempt of paidAttempts) {
    if (!attempt.paidAt || !attempt.order) continue;
    if (attempt.order.paymentStatus !== PAID_STATUS) continue;
    if (seenOrderIds.has(attempt.order.id)) continue;

    seenOrderIds.add(attempt.order.id);

    const amount = Number(attempt.order.totalAmount || 0);
    totalRevenue += amount;
    totalOrders += 1;

    const dateKey = toJakartaDateKey(attempt.paidAt);
    const existingDate = groupedByDate.get(dateKey) ?? { totalRevenue: 0, orderCount: 0 };
    existingDate.totalRevenue += amount;
    existingDate.orderCount += 1;
    groupedByDate.set(dateKey, existingDate);

    const monthKey = toJakartaMonthKey(attempt.paidAt);
    const existingMonth = groupedByMonth.get(monthKey) ?? { totalRevenue: 0, orderCount: 0 };
    existingMonth.totalRevenue += amount;
    existingMonth.orderCount += 1;
    groupedByMonth.set(monthKey, existingMonth);

    const items: ReportOrderItemRecord[] = attempt.order.items ?? [];
    for (const item of items) {
      const menuKey =
        item.menuId !== null && item.menuId !== undefined
          ? `id:${item.menuId}`
          : `name:${item.menuName}`;
      const itemQty = Number(item.quantity || 0);
      const itemSubtotal = Number(item.subtotal ?? Number(item.unitPrice || 0) * itemQty);

      const existingMenu = menuTotals.get(menuKey) ?? {
        menuId: item.menuId ?? null,
        menuName: item.menuName,
        totalSold: 0,
        totalRevenue: 0,
        imageUrl: item.menu?.imageUrl ?? null,
      };
      existingMenu.totalSold += itemQty;
      existingMenu.totalRevenue += itemSubtotal;
      if (!existingMenu.imageUrl && item.menu?.imageUrl) {
        existingMenu.imageUrl = item.menu.imageUrl;
      }
      menuTotals.set(menuKey, existingMenu);
    }
  }

  const dailyBreakdown: DailyRevenue[] = Array.from(groupedByDate.entries()).map(
    ([date, data]) => ({
      date,
      totalRevenue: data.totalRevenue,
      orderCount: data.orderCount,
    })
  );

  const monthlyBreakdown: MonthlyRevenue[] = Array.from(groupedByMonth.entries()).map(
    ([month, data]) => ({
      month,
      totalRevenue: data.totalRevenue,
      orderCount: data.orderCount,
    })
  );

  const topMenus: TopMenuItem[] = Array.from(menuTotals.values())
    .sort(
      (a: TopMenuItem, b: TopMenuItem) =>
        b.totalSold - a.totalSold ||
        b.totalRevenue - a.totalRevenue ||
        a.menuName.localeCompare(b.menuName)
    )
    .slice(0, 5);

  const averageOrderValue = totalOrders > 0 ? Math.round(totalRevenue / totalOrders) : 0;

  // 4. Hitung metrik periode sebelumnya
  let prevRevenue = 0;
  let prevOrders = 0;
  const seenPrevOrderIds = new Set<number>();

  for (const attempt of previousPaidAttempts) {
    if (!attempt.paidAt || !attempt.order) continue;
    if (attempt.order.paymentStatus !== PAID_STATUS) continue;
    if (seenPrevOrderIds.has(attempt.order.id)) continue;

    seenPrevOrderIds.add(attempt.order.id);
    prevRevenue += Number(attempt.order.totalAmount || 0);
    prevOrders += 1;
  }

  const prevAverageOrderValue = prevOrders > 0 ? Math.round(prevRevenue / prevOrders) : 0;

  return {
    period: {
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString(),
      previousStartDate: prevStart.toISOString(),
      previousEndDate: prevEnd.toISOString(),
    },
    totalRevenue,
    totalOrders,
    averageOrderValue,
    comparison: {
      revenue: buildComparison(totalRevenue, prevRevenue),
      orders: buildComparison(totalOrders, prevOrders),
      averageOrderValue: buildComparison(averageOrderValue, prevAverageOrderValue),
    },
    dailyBreakdown,
    monthlyBreakdown,
    topMenus,
  };
};

export const getPaidTransactions = async (
  startDate: Date,
  endDate: Date,
  page = 1,
  limit = 20
): Promise<PaginatedTransactionsResult> => {
  if (startDate.getTime() > endDate.getTime()) {
    throw new AppError(
      422,
      'VALIDATION_ERROR',
      'Tanggal mulai (startDate) tidak boleh lebih besar dari tanggal akhir (endDate)'
    );
  }

  const whereClause = {
    status: PAID_STATUS,
    paidAt: {
      gte: startDate,
      lte: endDate,
    },
    order: {
      paymentStatus: PAID_STATUS,
    },
  };

  const skip = (page - 1) * limit;

  const [totalItems, attempts]: [number, PaidTransactionAttemptRecord[]] = await Promise.all([
    prisma.paymentAttempt.count({ where: whereClause }),
    prisma.paymentAttempt.findMany({
      where: whereClause,
      include: {
        order: {
          include: {
            items: {
              select: {
                id: true,
                quantity: true,
              },
            },
          },
        },
      },
      orderBy: {
        paidAt: 'desc',
      },
      skip,
      take: limit,
    }),
  ]);

  const transactions: PaidTransactionItem[] = attempts
    .filter(
      (
        attempt: PaidTransactionAttemptRecord
      ): attempt is PaidTransactionAttemptRecord & {
        paidAt: Date;
        order: TransactionOrderRecord;
      } => Boolean(attempt.paidAt && attempt.order)
    )
    .map(
      (
        attempt: PaidTransactionAttemptRecord & {
          paidAt: Date;
          order: TransactionOrderRecord;
        }
      ) => ({
        orderId: attempt.order.id,
        orderCode: attempt.order.orderCode,
        customerName: attempt.order.customerName,
        orderType: attempt.order.orderType,
        tableNumber: attempt.order.tableNumber,
        totalAmount: Number(attempt.order.totalAmount),
        orderStatus: attempt.order.orderStatus,
        paymentStatus: attempt.order.paymentStatus,
        paymentType: attempt.paymentType,
        gatewayOrderId: attempt.gatewayOrderId,
        paidAt: attempt.paidAt.toISOString(),
        itemCount: attempt.order.items.reduce(
          (sum: number, item: TransactionOrderItemRecord) => sum + Number(item.quantity || 0),
          0
        ),
      })
    );

  return {
    transactions,
    meta: {
      page,
      limit,
      total_items: totalItems,
      total_pages: Math.max(1, Math.ceil(totalItems / limit)),
    },
  };
};

export { getPaidTransactions as getTransactionsReport };
