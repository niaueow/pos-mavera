import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { Application } from 'express';
import { createApp } from '../src/app';
import { prisma } from '../src/config/prisma';
import { buildDeletedMenuName } from '../src/services/adminMenu.service';

const VALID_STAFF_EMAIL = process.env.INITIAL_STAFF_EMAIL || 'staff@mavera.local';
const VALID_STAFF_PASSWORD = process.env.INITIAL_STAFF_PASSWORD || 'StaffMavera123!';
const VALID_ADMIN_EMAIL = process.env.INITIAL_ADMIN_EMAIL || 'admin@mavera.local';
const VALID_ADMIN_PASSWORD = process.env.INITIAL_ADMIN_PASSWORD || 'AdminMavera123!';

// Unique prefix for every menu created here; cleaned up in afterAll even if a test fails midway.
const PREFIX = `Test AdminMenu ${Date.now()}`;
const ADMIN_MENUS = '/api/v1/admin/menus';

interface AdminMenuBody {
  id: number;
  name: string;
  category: string;
  price: number;
  description: string | null;
  image_url: string | null;
  is_available: boolean;
  has_spice_level: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

describe('Admin Menu API (/api/v1/admin/menus)', () => {
  let app: Application;
  let adminToken: string;
  let staffToken: string;
  const createdOrderIds: number[] = [];
  let nameCounter = 0;

  const uniqueName = (label: string) => `${PREFIX} ${label} ${++nameCounter}`;
  const asAdmin = (req: request.Test) => req.set('Authorization', `Bearer ${adminToken}`);

  async function createMenuViaApi(overrides: Record<string, unknown> = {}): Promise<AdminMenuBody> {
    const res = await asAdmin(request(app).post(ADMIN_MENUS)).send({
      name: uniqueName('Menu'),
      category: 'Ala Carte',
      price: 12000,
      ...overrides,
    });
    expect(res.status).toBe(201);
    return res.body.data as AdminMenuBody;
  }

  async function createOrderWithMenu(menuId: number) {
    return request(app)
      .post('/api/v1/orders')
      .send({
        customer_name: 'Pelanggan Test AdminMenu',
        customer_phone: '081234567890',
        order_type: 'TAKEAWAY',
        items: [{ menu_id: menuId, quantity: 2 }],
      });
  }

  beforeAll(async () => {
    app = createApp();

    const staffLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: VALID_STAFF_EMAIL, password: VALID_STAFF_PASSWORD });
    staffToken = staffLogin.body.data.access_token;

    const adminLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: VALID_ADMIN_EMAIL, password: VALID_ADMIN_PASSWORD });
    adminToken = adminLogin.body.data.access_token;
  });

  afterAll(async () => {
    if (createdOrderIds.length > 0) {
      await prisma.order.deleteMany({ where: { id: { in: createdOrderIds } } }).catch(() => {});
    }
    // Soft-deleted menus keep the prefix at the start of their name, so this removes them too.
    await prisma.menu.deleteMany({ where: { name: { startsWith: PREFIX } } }).catch(() => {});
    await prisma.$disconnect();
  });

  // 1. Access control
  describe('access control', () => {
    it('returns 401 without a token', async () => {
      const res = await request(app).get(ADMIN_MENUS);
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('returns 403 for a STAFF user on every endpoint', async () => {
      const auth = { Authorization: `Bearer ${staffToken}` };
      expect((await request(app).get(ADMIN_MENUS).set(auth)).status).toBe(403);
      expect((await request(app).post(ADMIN_MENUS).set(auth).send({})).status).toBe(403);
      expect((await request(app).patch(`${ADMIN_MENUS}/1`).set(auth).send({ price: 1 })).status).toBe(403);
      const del = await request(app).delete(`${ADMIN_MENUS}/1`).set(auth);
      expect(del.status).toBe(403);
      expect(del.body.error.code).toBe('FORBIDDEN');
    });

    it('returns 200 for an ADMIN user', async () => {
      const res = await asAdmin(request(app).get(ADMIN_MENUS));
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
    });
  });

  // 2. Listing
  describe('GET', () => {
    it('includes unavailable menus, excludes deleted ones, and supports category/search filters', async () => {
      const available = await createMenuViaApi({ name: uniqueName('Avail'), category: 'Minuman' });
      const soldOut = await createMenuViaApi({
        name: uniqueName('SoldOut'),
        category: 'Ala Carte',
        is_available: false,
      });
      const toDelete = await createMenuViaApi({ name: uniqueName('Gone') });
      expect((await asAdmin(request(app).delete(`${ADMIN_MENUS}/${toDelete.id}`))).status).toBe(200);

      const all = await asAdmin(request(app).get(ADMIN_MENUS));
      const ids = all.body.data.map((m: AdminMenuBody) => m.id);
      expect(ids).toContain(available.id);
      expect(ids).toContain(soldOut.id);
      expect(ids).not.toContain(toDelete.id);
      expect(all.body.data.find((m: AdminMenuBody) => m.id === soldOut.id).is_available).toBe(false);

      const byCategory = await asAdmin(
        request(app).get(ADMIN_MENUS).query({ category: 'Minuman', search: PREFIX })
      );
      expect(byCategory.status).toBe(200);
      expect(byCategory.body.data.map((m: AdminMenuBody) => m.id)).toEqual([available.id]);

      const bySearch = await asAdmin(
        request(app).get(ADMIN_MENUS).query({ search: `${PREFIX} soldout`.toUpperCase() })
      );
      expect(bySearch.body.data.map((m: AdminMenuBody) => m.id)).toEqual([soldOut.id]);
    });

    it('returns 422 for an unknown category filter or a too-long search', async () => {
      const badCategory = await asAdmin(request(app).get(ADMIN_MENUS).query({ category: 'Makanan' }));
      expect(badCategory.status).toBe(422);
      expect(badCategory.body.error.code).toBe('VALIDATION_ERROR');

      const longSearch = await asAdmin(request(app).get(ADMIN_MENUS).query({ search: 'a'.repeat(101) }));
      expect(longSearch.status).toBe(422);
    });
  });

  // 3–5. Create
  describe('POST', () => {
    it('creates a menu (201) with a full DTO, normalized fields, and the highest sort_order', async () => {
      const name = uniqueName('Created');
      const res = await asAdmin(request(app).post(ADMIN_MENUS)).send({
        name: `  ${name.replace(/ /g, '   ')}  `,
        category: 'Ayam Geprek',
        price: 18000,
        description: '   ',
        image_url: '',
        has_spice_level: true,
      });

      expect(res.status).toBe(201);
      const menu = res.body.data as AdminMenuBody;
      expect(menu).toMatchObject({
        name,
        category: 'Ayam Geprek',
        price: 18000,
        description: null,
        image_url: null,
        is_available: true,
        has_spice_level: true,
      });
      expect(Object.keys(menu).sort()).toEqual(
        [
          'id',
          'name',
          'category',
          'price',
          'description',
          'image_url',
          'is_available',
          'has_spice_level',
          'sort_order',
          'created_at',
          'updated_at',
        ].sort()
      );
      expect(new Date(menu.created_at).toString()).not.toBe('Invalid Date');

      const list = await asAdmin(request(app).get(ADMIN_MENUS));
      const maxSort = Math.max(...list.body.data.map((m: AdminMenuBody) => m.sort_order));
      expect(menu.sort_order).toBe(maxSort);
    });

    it.each([
      ['name too short', { name: 'ab' }, 'name'],
      ['name only spaces', { name: '     ' }, 'name'],
      ['category outside the list', { category: 'Makanan' }, 'category'],
      ['decimal price', { price: 18000.5 }, 'price'],
      ['zero price', { price: 0 }, 'price'],
      ['price as string', { price: '18000' }, 'price'],
      ['price above the maximum', { price: 10_000_001 }, 'price'],
      ['http image_url', { image_url: 'http://example.com/a.jpg' }, 'image_url'],
      ['non-URL image_url', { image_url: 'bukan url' }, 'image_url'],
      ['description over 255 chars', { description: 'x'.repeat(256) }, 'description'],
    ])('returns 422 for %s', async (_label, override, field) => {
      const res = await asAdmin(request(app).post(ADMIN_MENUS)).send({
        name: uniqueName('Invalid'),
        category: 'Minuman',
        price: 5000,
        ...override,
      });
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.details.some((d: { field: string }) => d.field === field)).toBe(true);
    });

    it('returns 422 for unknown fields such as is_deleted or sort_order', async () => {
      for (const extra of [{ is_deleted: true }, { sort_order: 1 }, { id: 1 }]) {
        const res = await asAdmin(request(app).post(ADMIN_MENUS)).send({
          name: uniqueName('Strict'),
          category: 'Minuman',
          price: 5000,
          ...extra,
        });
        expect(res.status).toBe(422);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
      }
    });

    it('returns 409 MENU_NAME_TAKEN for a duplicate name with different casing', async () => {
      const existing = await createMenuViaApi({ name: uniqueName('Duplicate') });
      const res = await asAdmin(request(app).post(ADMIN_MENUS)).send({
        name: existing.name.toUpperCase(),
        category: 'Minuman',
        price: 5000,
      });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('MENU_NAME_TAKEN');
      expect(res.body.error.details[0].field).toBe('name');
    });
  });

  // 6–8. Update
  describe('PATCH', () => {
    it('toggles availability; the menu then shows as sold out publicly and cannot be ordered', async () => {
      const menu = await createMenuViaApi({ name: uniqueName('Toggle') });

      const res = await asAdmin(request(app).patch(`${ADMIN_MENUS}/${menu.id}`)).send({
        is_available: false,
      });
      expect(res.status).toBe(200);
      expect(res.body.data.is_available).toBe(false);
      expect(res.body.data.name).toBe(menu.name);

      const publicList = await request(app).get('/api/v1/menus').query({ search: menu.name });
      const publicItem = publicList.body.data.find((m: { id: number }) => m.id === menu.id);
      expect(publicItem).toBeDefined();
      expect(publicItem.is_available).toBe(false);

      const order = await createOrderWithMenu(menu.id);
      if (order.body?.data?.id) createdOrderIds.push(order.body.data.id);
      expect(order.status).toBe(422);
    });

    it('returns 422 for an empty body and 404 for a missing or deleted id', async () => {
      const menu = await createMenuViaApi({ name: uniqueName('PatchEdge') });

      const empty = await asAdmin(request(app).patch(`${ADMIN_MENUS}/${menu.id}`)).send({});
      expect(empty.status).toBe(422);
      expect(empty.body.error.code).toBe('VALIDATION_ERROR');

      const missing = await asAdmin(request(app).patch(`${ADMIN_MENUS}/999999999`)).send({ price: 1000 });
      expect(missing.status).toBe(404);
      expect(missing.body.error.code).toBe('NOT_FOUND');

      await asAdmin(request(app).delete(`${ADMIN_MENUS}/${menu.id}`));
      const deleted = await asAdmin(request(app).patch(`${ADMIN_MENUS}/${menu.id}`)).send({ price: 1000 });
      expect(deleted.status).toBe(404);
    });

    it('returns 409 when renaming to another menu name (case-insensitive) but allows keeping its own name', async () => {
      const first = await createMenuViaApi({ name: uniqueName('RenameA') });
      const second = await createMenuViaApi({ name: uniqueName('RenameB') });

      const conflict = await asAdmin(request(app).patch(`${ADMIN_MENUS}/${second.id}`)).send({
        name: first.name.toLowerCase(),
      });
      expect(conflict.status).toBe(409);
      expect(conflict.body.error.code).toBe('MENU_NAME_TAKEN');

      const same = await asAdmin(request(app).patch(`${ADMIN_MENUS}/${second.id}`)).send({
        name: second.name,
        description: 'Deskripsi baru',
      });
      expect(same.status).toBe(200);
      expect(same.body.data.description).toBe('Deskripsi baru');
    });

    it('keeps the OrderItem price and name snapshot after the menu price and name change', async () => {
      const menu = await createMenuViaApi({ name: uniqueName('Snapshot'), price: 15000 });

      const order = await createOrderWithMenu(menu.id);
      expect(order.status).toBe(201);
      const orderId = order.body.data.id as number;
      createdOrderIds.push(orderId);

      const patch = await asAdmin(request(app).patch(`${ADMIN_MENUS}/${menu.id}`)).send({
        price: 99000,
        name: uniqueName('Snapshot Renamed'),
      });
      expect(patch.status).toBe(200);
      expect(patch.body.data.price).toBe(99000);

      const items = await prisma.orderItem.findMany({ where: { orderId } });
      expect(items).toHaveLength(1);
      expect(items[0].unitPrice).toBe(15000);
      expect(items[0].menuName).toBe(menu.name);
      expect(items[0].subtotal).toBe(30000);

      const storedOrder = await prisma.order.findUnique({ where: { id: orderId } });
      expect(storedOrder?.totalAmount).toBe(30000);
    });
  });

  // 9–10. Delete
  describe('DELETE', () => {
    it('soft deletes: renames, hides from admin and public lists, frees the name, and is not repeatable', async () => {
      const menu = await createMenuViaApi({ name: uniqueName('Delete') });

      const res = await asAdmin(request(app).delete(`${ADMIN_MENUS}/${menu.id}`));
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({ id: menu.id, deleted: true });

      const stored = await prisma.menu.findUnique({ where: { id: menu.id } });
      expect(stored?.isDeleted).toBe(true);
      expect(stored?.isAvailable).toBe(false);
      expect(stored?.name).toBe(`${menu.name} [dihapus #${menu.id}]`);

      const adminList = await asAdmin(request(app).get(ADMIN_MENUS));
      expect(adminList.body.data.map((m: AdminMenuBody) => m.id)).not.toContain(menu.id);
      const publicList = await request(app).get('/api/v1/menus');
      expect(publicList.body.data.map((m: { id: number }) => m.id)).not.toContain(menu.id);
      expect((await request(app).get(`/api/v1/menus/${menu.id}`)).status).toBe(404);

      const reuse = await asAdmin(request(app).post(ADMIN_MENUS)).send({
        name: menu.name,
        category: 'Ala Carte',
        price: 12000,
      });
      expect(reuse.status).toBe(201);
      expect(reuse.body.data.name).toBe(menu.name);

      const again = await asAdmin(request(app).delete(`${ADMIN_MENUS}/${menu.id}`));
      expect(again.status).toBe(404);
      expect(again.body.error.code).toBe('NOT_FOUND');
    });

    it('keeps the deleted name within 100 characters for a 95-character name, with the suffix intact', async () => {
      // Legacy data can have names longer than the 80-char API limit, so insert directly.
      const longName = `${PREFIX} Long `.padEnd(95, 'x');
      expect(longName).toHaveLength(95);
      const menu = await prisma.menu.create({
        data: { name: longName, category: 'Minuman', price: 5000 },
      });

      const res = await asAdmin(request(app).delete(`${ADMIN_MENUS}/${menu.id}`));
      expect(res.status).toBe(200);

      const stored = await prisma.menu.findUnique({ where: { id: menu.id } });
      const suffix = ` [dihapus #${menu.id}]`;
      expect(stored?.name.length).toBeLessThanOrEqual(100);
      expect(stored?.name.endsWith(suffix)).toBe(true);
      expect(stored?.name.startsWith(PREFIX)).toBe(true);
    });

    it('buildDeletedMenuName truncates only the original name', () => {
      expect(buildDeletedMenuName('Es Teh', 7)).toBe('Es Teh [dihapus #7]');
      const result = buildDeletedMenuName('a'.repeat(100), 123456);
      expect(result).toHaveLength(100);
      expect(result.endsWith(' [dihapus #123456]')).toBe(true);
    });
  });
});
