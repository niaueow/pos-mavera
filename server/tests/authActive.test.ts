import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { Application } from 'express';
import { createApp } from '../src/app';
import { prisma } from '../src/config/prisma';

describe('authenticate middleware: active user check (ACCOUNT_INACTIVE)', () => {
  let app: Application;
  let tempUserId: number | undefined;
  let tokenOfDeactivatedUser: string;
  const email = `test-inactive-${Date.now()}@mavera.local`;
  const password = 'InactiveUser123!';

  beforeAll(async () => {
    app = createApp();

    const user = await prisma.user.create({
      data: {
        name: 'Test Inactive User',
        email,
        passwordHash: await bcrypt.hash(password, 10),
        role: 'ADMIN',
        isActive: true,
      },
    });
    tempUserId = user.id;

    // Obtain a genuinely valid token while the account is still active...
    const login = await request(app).post('/api/v1/auth/login').send({ email, password });
    tokenOfDeactivatedUser = login.body.data.access_token;

    // ...then deactivate the account. The token itself remains cryptographically valid.
    await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });
  });

  afterAll(async () => {
    if (tempUserId) {
      await prisma.user.delete({ where: { id: tempUserId } }).catch(() => {});
    }
    await prisma.$disconnect();
  });

  it('rejects a valid token of a deactivated user with 401 ACCOUNT_INACTIVE', async () => {
    expect(tokenOfDeactivatedUser).toBeTruthy();

    const resMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${tokenOfDeactivatedUser}`);
    expect(resMe.status).toBe(401);
    expect(resMe.body.success).toBe(false);
    expect(resMe.body.error.code).toBe('ACCOUNT_INACTIVE');
    expect(resMe.body.error.message).toBe('Akun tidak aktif. Hubungi admin.');

    const resAdmin = await request(app)
      .get('/api/v1/admin/menus')
      .set('Authorization', `Bearer ${tokenOfDeactivatedUser}`);
    expect(resAdmin.status).toBe(401);
    expect(resAdmin.body.error.code).toBe('ACCOUNT_INACTIVE');
  });

  it('uses the role stored in the database, not the one inside the token', async () => {
    // Re-activate as STAFF: the token still says ADMIN, but the DB now says STAFF.
    await prisma.user.update({
      where: { id: tempUserId },
      data: { isActive: true, role: 'STAFF' },
    });

    const res = await request(app)
      .get('/api/v1/admin/menus')
      .set('Authorization', `Bearer ${tokenOfDeactivatedUser}`);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });
});
