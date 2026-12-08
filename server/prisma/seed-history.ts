import {
  PrismaClient,
  OrderType,
  OrderStatus,
  PaymentStatus,
  UserRole,
} from '@prisma/client';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import path from 'path';
import dotenv from 'dotenv';
import {
  getWibStartOfDay,
  shiftWibDateKey,
  toWibDateKey,
} from '../src/utils/wibDate';

// Load server/.env first, then allow the monorepo root .env as a fallback.
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const prisma = new PrismaClient();

export const HISTORY_SEED_PREFIX = 'MVR-HIST-';
export const HISTORY_ORDER_COUNT = 200;

const CUSTOMER_NAMES = [
  'Nisa',
  'Fajar',
  'Rudi',
  'Maya',
  'Tono',
  'Wulan',
  'Budi Santoso',
  'Siti Rahma',
  'Dewi Lestari',
  'Andi Pratama',
  'Rizky Ramadhan',
  'Putri Aulia',
  'Dimas Saputra',
  'Ayu Kartika',
  'Hendra Wijaya',
  'Lina Marlina',
  'Bagus Setiawan',
  'Fitri Handayani',
  'Agus Salim',
  'Nadia Kusuma',
  'Yoga Permana',
  'Intan Permata',
  'Farhan Hakim',
  'Rina Oktaviani',
  'Bayu Nugroho',
  'Tari Wulandari',
  'Eko Prasetyo',
  'Salsa Bilqis',
  'Ilham Akbar',
  'Mega Puspita',
];

const PAYMENT_TYPES = ['qris', 'gopay', 'shopeepay', 'bank_transfer', 'dana'];
const ITEM_NOTES = [
  null,
  null,
  null,
  'Sambal dipisah',
  'Tanpa timun',
  'Extra lalapan',
  'Es sedikit',
  'Jangan terlalu asin',
];
const ORDER_NOTES = [
  null,
  null,
  null,
  null,
  'Minta sendok plastik',
  'Tolong bungkus rapi',
  'Pesanan makan bareng',
];

/**
 * Deterministic PRNG (Mulberry32) so seeded history data is repeatable across runs.
 */
function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickRandom<T>(rng: () => number, list: readonly T[]): T {
  return list[Math.floor(rng() * list.length)];
}

function randomInt(rng: () => number, min: number, max: number): number {
  return Math.floor(rng() * (max - min + 1)) + min;
}

function buildWibTimestamp(dateKey: string, hourWib: number, minuteWib: number): Date {
  const startOfDay = getWibStartOfDay(dateKey);
  return new Date(startOfDay.getTime() + (hourWib * 60 + minuteWib) * 60 * 1000);
}

interface MenuRecord {
  id: number;
  name: string;
  price: number;
  hasSpiceLevel: boolean;
}

export interface GeneratedOrderSeed {
  orderCode: string;
  trackingTokenHash: string;
  customerName: string;
  customerPhone: string;
  orderType: OrderType;
  tableNumber: number | null;
  totalAmount: number;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
  items: {
    menuId: number;
    menuName: string;
    unitPrice: number;
    quantity: number;
    spiceLevel: number | null;
    notes: string | null;
    subtotal: number;
    createdAt: Date;
  }[];
  paymentAttempts: {
    gatewayOrderId: string;
    transactionId: string | null;
    paymentType: string;
    grossAmount: number;
    status: PaymentStatus;
    gatewayTransactionStatus: string;
    gatewayFraudStatus: string | null;
    expiresAt: Date;
    paidAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }[];
  statusLogs: {
    previousStatus: OrderStatus | null;
    newStatus: OrderStatus;
    changedBy: string;
    reason: string | null;
    createdAt: Date;
  }[];
}

export function generateHistoryOrders(
  menus: MenuRecord[],
  count: number = HISTORY_ORDER_COUNT,
  referenceNow: Date = new Date()
): GeneratedOrderSeed[] {
  const rng = createSeededRandom(20261017);
  const todayWibKey = toWibDateKey(referenceNow);
  const generated: GeneratedOrderSeed[] = [];

  for (let i = 1; i <= count; i++) {
    const orderCode = `${HISTORY_SEED_PREFIX}${String(i).padStart(4, '0')}`;
    const rawToken = `hist-token-${orderCode}-${Math.floor(rng() * 1e9)}`;
    const trackingTokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    // Determine day offset relative to today (WIB)
    let daysAgo: number;
    if (i <= 18) {
      daysAgo = 0; // Today WIB
    } else if (i <= 68) {
      daysAgo = randomInt(rng, 1, 6); // Last 7 days
    } else if (i <= 140) {
      daysAgo = randomInt(rng, 7, 30); // Last 30 days / current month
    } else {
      daysAgo = randomInt(rng, 31, 59); // Previous month for comparison reports
    }

    const dateKey = shiftWibDateKey(todayWibKey, -daysAgo);

    // Pick WIB operating hour + deliberate midnight/early-morning boundary cases
    let hourWib: number;
    let minuteWib: number;
    const isEarlyMorningBoundary = i === 1 || i === 2 || i === 19;
    const isCrossMidnightPayment = i === 20 || i === 21 || i === 22;

    if (isEarlyMorningBoundary) {
      // 00:15 - 02:45 WIB (= 17:15 - 19:45 UTC previous day)
      hourWib = randomInt(rng, 0, 2);
      minuteWib = randomInt(rng, 15, 45);
    } else if (isCrossMidnightPayment) {
      // Created at 23:50-23:55 WIB, paid after 00:00 WIB next day
      hourWib = 23;
      minuteWib = randomInt(rng, 50, 55);
    } else {
      hourWib = randomInt(rng, 10, 21);
      minuteWib = randomInt(rng, 0, 59);
    }

    let createdAt = buildWibTimestamp(dateKey, hourWib, minuteWib);
    // Avoid creating "today" orders in the future relative to referenceNow
    if (daysAgo === 0 && createdAt.getTime() > referenceNow.getTime() - 5 * 60 * 1000) {
      const minutesBack = randomInt(rng, 5, 180);
      createdAt = new Date(
        Math.max(
          getWibStartOfDay(todayWibKey).getTime() + 60 * 1000,
          referenceNow.getTime() - minutesBack * 60 * 1000
        )
      );
    }

    // Customer & order type
    const customerName = pickRandom(rng, CUSTOMER_NAMES);
    const phoneSuffix = String(10000000 + ((i * 7919) % 89999999));
    const phonePrefix = pickRandom(rng, ['0812', '0813', '0857', '0878', '0821']);
    const customerPhone = `${phonePrefix}${phoneSuffix}`;

    const orderType = rng() < 0.6 ? OrderType.DINE_IN : OrderType.TAKEAWAY;
    const tableNumber = orderType === OrderType.DINE_IN ? randomInt(rng, 1, 10) : null;
    const notes = pickRandom(rng, ORDER_NOTES);

    // Order items (1 to 4 distinct menu entries)
    const itemCount = randomInt(rng, 1, Math.min(4, menus.length));
    const usedMenuIds = new Set<number>();
    const items: GeneratedOrderSeed['items'] = [];

    for (let j = 0; j < itemCount; j++) {
      let chosen = pickRandom(rng, menus);
      let guard = 0;
      while (usedMenuIds.has(chosen.id) && guard < 10) {
        chosen = pickRandom(rng, menus);
        guard++;
      }
      if (usedMenuIds.has(chosen.id)) continue;
      usedMenuIds.add(chosen.id);

      const quantity = randomInt(rng, 1, 3);
      const spiceLevel = chosen.hasSpiceLevel ? randomInt(rng, 0, 5) : null;
      const subtotal = chosen.price * quantity;

      items.push({
        menuId: chosen.id,
        menuName: chosen.name,
        unitPrice: chosen.price,
        quantity,
        spiceLevel,
        notes: pickRandom(rng, ITEM_NOTES),
        subtotal,
        createdAt,
      });
    }

    const totalAmount = items.reduce((sum, item) => sum + item.subtotal, 0);

    // Determine orderStatus & paymentStatus distribution
    let orderStatus: OrderStatus;
    let paymentStatus: PaymentStatus;

    if (isCrossMidnightPayment) {
      orderStatus = OrderStatus.COMPLETED;
      paymentStatus = PaymentStatus.PAID;
    } else if (daysAgo === 0 && i >= 14 && i <= 16) {
      // A few live active orders for today
      const activePool: OrderStatus[] = [
        OrderStatus.RECEIVED,
        OrderStatus.PREPARING,
        OrderStatus.READY,
      ];
      orderStatus = activePool[i - 14];
      paymentStatus = PaymentStatus.PAID;
    } else {
      const roll = rng();
      if (roll < 0.76) {
        orderStatus = OrderStatus.COMPLETED;
        paymentStatus = PaymentStatus.PAID;
      } else if (roll < 0.84) {
        orderStatus = OrderStatus.PENDING_PAYMENT;
        paymentStatus = PaymentStatus.PENDING;
      } else if (roll < 0.92) {
        orderStatus = OrderStatus.PENDING_PAYMENT;
        paymentStatus = PaymentStatus.EXPIRED;
      } else {
        orderStatus = OrderStatus.CANCELLED;
        paymentStatus = rng() < 0.5 ? PaymentStatus.FAILED : PaymentStatus.CANCELLED;
      }
    }

    // Build chronological statusLogs & paymentAttempts
    const statusLogs: GeneratedOrderSeed['statusLogs'] = [
      {
        previousStatus: null,
        newStatus: OrderStatus.PENDING_PAYMENT,
        changedBy: 'CUSTOMER',
        reason: 'Pesanan dibuat oleh pelanggan',
        createdAt,
      },
    ];

    const paymentType = pickRandom(rng, PAYMENT_TYPES);
    const expiresAt = new Date(createdAt.getTime() + 15 * 60 * 1000);
    let paidAt: Date | null = null;
    let updatedAt = createdAt;
    let gatewayTransactionStatus = 'pending';

    if (paymentStatus === PaymentStatus.PAID) {
      // If cross-midnight, paid 12 minutes after createdAt (so after 00:00 WIB next day)
      const payDelayMinutes = isCrossMidnightPayment ? 12 : randomInt(rng, 1, 6);
      paidAt = new Date(createdAt.getTime() + payDelayMinutes * 60 * 1000);
      gatewayTransactionStatus = 'settlement';

      statusLogs.push({
        previousStatus: OrderStatus.PENDING_PAYMENT,
        newStatus: OrderStatus.RECEIVED,
        changedBy: 'SYSTEM',
        reason: 'Pembayaran terverifikasi Midtrans',
        createdAt: paidAt,
      });
      updatedAt = paidAt;

      if (
        orderStatus === OrderStatus.PREPARING ||
        orderStatus === OrderStatus.READY ||
        orderStatus === OrderStatus.COMPLETED
      ) {
        const prepAt = new Date(paidAt.getTime() + randomInt(rng, 2, 6) * 60 * 1000);
        statusLogs.push({
          previousStatus: OrderStatus.RECEIVED,
          newStatus: OrderStatus.PREPARING,
          changedBy: 'staff@mavera.local',
          reason: 'Pesanan mulai dimasak',
          createdAt: prepAt,
        });
        updatedAt = prepAt;

        if (orderStatus === OrderStatus.READY || orderStatus === OrderStatus.COMPLETED) {
          const readyAt = new Date(prepAt.getTime() + randomInt(rng, 8, 16) * 60 * 1000);
          statusLogs.push({
            previousStatus: OrderStatus.PREPARING,
            newStatus: OrderStatus.READY,
            changedBy: 'staff@mavera.local',
            reason: 'Pesanan siap disajikan/diambil',
            createdAt: readyAt,
          });
          updatedAt = readyAt;

          if (orderStatus === OrderStatus.COMPLETED) {
            const doneAt = new Date(readyAt.getTime() + randomInt(rng, 3, 10) * 60 * 1000);
            statusLogs.push({
              previousStatus: OrderStatus.READY,
              newStatus: OrderStatus.COMPLETED,
              changedBy: 'admin@mavera.local',
              reason: 'Pesanan telah diterima pelanggan',
              createdAt: doneAt,
            });
            updatedAt = doneAt;
          }
        }
      }
    } else if (paymentStatus === PaymentStatus.EXPIRED) {
      gatewayTransactionStatus = 'expire';
      updatedAt = expiresAt;
    } else if (paymentStatus === PaymentStatus.FAILED || paymentStatus === PaymentStatus.CANCELLED) {
      gatewayTransactionStatus = paymentStatus === PaymentStatus.FAILED ? 'deny' : 'cancel';
      const cancelAt = new Date(createdAt.getTime() + randomInt(rng, 3, 12) * 60 * 1000);
      if (orderStatus === OrderStatus.CANCELLED) {
        statusLogs.push({
          previousStatus: OrderStatus.PENDING_PAYMENT,
          newStatus: OrderStatus.CANCELLED,
          changedBy: 'SYSTEM',
          reason: 'Pembayaran gagal atau dibatalkan',
          createdAt: cancelAt,
        });
      }
      updatedAt = cancelAt;
    }

    const paymentAttempts: GeneratedOrderSeed['paymentAttempts'] = [
      {
        gatewayOrderId: `${orderCode}-A1`,
        transactionId:
          paymentStatus === PaymentStatus.PAID ? `tx-hist-${String(i).padStart(4, '0')}` : null,
        paymentType,
        grossAmount: totalAmount,
        status: paymentStatus,
        gatewayTransactionStatus,
        gatewayFraudStatus: paymentStatus === PaymentStatus.PAID ? 'accept' : null,
        expiresAt,
        paidAt,
        createdAt,
        updatedAt: paidAt ?? updatedAt,
      },
    ];

    generated.push({
      orderCode,
      trackingTokenHash,
      customerName,
      customerPhone,
      orderType,
      tableNumber,
      totalAmount,
      orderStatus,
      paymentStatus,
      notes,
      createdAt,
      updatedAt,
      items,
      paymentAttempts,
      statusLogs,
    });
  }

  return generated;
}

export async function seedHistory(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    console.error('⛔ Refusing to run history seed in production environment!');
    process.exit(1);
  }

  console.log('🌱 Starting POS Mavera history data seeding (~200 orders)...');

  // Ensure OWNER account exists alongside STAFF & ADMIN for Phase 2 testing
  const ownerEmail = process.env.INITIAL_OWNER_EMAIL || 'owner@mavera.local';
  const ownerPassword = process.env.INITIAL_OWNER_PASSWORD || 'OwnerMavera123!';
  const ownerPasswordHash = await bcrypt.hash(ownerPassword, 10);

  await prisma.user.upsert({
    where: { email: ownerEmail },
    update: {
      isActive: true,
      role: UserRole.OWNER,
    },
    create: {
      name: 'Owner Mavera',
      email: ownerEmail,
      passwordHash: ownerPasswordHash,
      role: UserRole.OWNER,
      isActive: true,
    },
  });
  console.log(`✅ Owner user ensured: ${ownerEmail}`);

  const menus = await prisma.menu.findMany({
    where: { isDeleted: false },
    select: {
      id: true,
      name: true,
      price: true,
      hasSpiceLevel: true,
    },
    orderBy: { sortOrder: 'asc' },
  });

  if (menus.length === 0) {
    console.error('❌ No menus found in database. Run `npm run prisma:seed --workspace=server` first.');
    process.exit(1);
  }

  // Idempotent cleanup: only remove previously seeded MVR-HIST-* records
  const deleted = await prisma.order.deleteMany({
    where: {
      orderCode: {
        startsWith: HISTORY_SEED_PREFIX,
      },
    },
  });
  if (deleted.count > 0) {
    console.log(`🧹 Cleaned up ${deleted.count} previous history seed orders.`);
  }

  const ordersToInsert = generateHistoryOrders(menus, HISTORY_ORDER_COUNT);

  // Insert in chunks of 20 to stay friendly to Neon serverless connection pool
  const CHUNK_SIZE = 20;
  let inserted = 0;

  for (let start = 0; start < ordersToInsert.length; start += CHUNK_SIZE) {
    const chunk = ordersToInsert.slice(start, start + CHUNK_SIZE);
    await prisma.$transaction(
      chunk.map((order) =>
        prisma.order.create({
          data: {
            orderCode: order.orderCode,
            trackingTokenHash: order.trackingTokenHash,
            customerName: order.customerName,
            customerPhone: order.customerPhone,
            orderType: order.orderType,
            tableNumber: order.tableNumber,
            totalAmount: order.totalAmount,
            orderStatus: order.orderStatus,
            paymentStatus: order.paymentStatus,
            notes: order.notes,
            createdAt: order.createdAt,
            updatedAt: order.updatedAt,
            items: {
              create: order.items,
            },
            paymentAttempts: {
              create: order.paymentAttempts,
            },
            statusLogs: {
              create: order.statusLogs,
            },
          },
        })
      )
    );
    inserted += chunk.length;
  }

  const statusCounts = ordersToInsert.reduce<Record<string, number>>((acc, o) => {
    acc[o.orderStatus] = (acc[o.orderStatus] || 0) + 1;
    return acc;
  }, {});
  const paidCount = ordersToInsert.filter((o) => o.paymentStatus === PaymentStatus.PAID).length;

  console.log(`✅ Seeded ${inserted} history orders (${HISTORY_SEED_PREFIX}0001 .. ${HISTORY_SEED_PREFIX}${String(inserted).padStart(4, '0')})`);
  console.log(`   - Paid orders: ${paidCount} / ${inserted}`);
  console.log(`   - Status distribution:`, statusCounts);
  console.log('🎉 History seeding completed successfully!');
}

if (require.main === module) {
  seedHistory()
    .catch((e) => {
      console.error('❌ History seeding failed:', e);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
