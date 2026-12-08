
import { PrismaClient, UserRole } from '@prisma/client';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const prisma = new PrismaClient();

async function main() {
  if (process.env.NODE_ENV !== 'production') {
    throw new Error(
      'Safety check: set NODE_ENV=production to run this script.',
    );
  }

  const staffEmail = process.env.INITIAL_STAFF_EMAIL;
  const staffPassword = process.env.INITIAL_STAFF_PASSWORD;
  const adminEmail = process.env.INITIAL_ADMIN_EMAIL;
  const adminPassword = process.env.INITIAL_ADMIN_PASSWORD;

  if (!staffEmail || !staffPassword || !adminEmail || !adminPassword) {
    throw new Error(
      'Set INITIAL_STAFF_EMAIL, INITIAL_STAFF_PASSWORD, ' +
      'INITIAL_ADMIN_EMAIL, and INITIAL_ADMIN_PASSWORD first.',
    );
  }

  if (staffPassword.length < 12 || adminPassword.length < 12) {
    throw new Error('Use passwords with at least 12 characters.');
  }

  if (staffEmail.toLowerCase() === adminEmail.toLowerCase()) {
    throw new Error('Staff and admin must use different email addresses.');
  }

  const accounts = [
    {
      name: 'Kitchen Staff',
      email: staffEmail.toLowerCase(),
      password: staffPassword,
      role: UserRole.STAFF,
    },
    {
      name: 'Manager Admin',
      email: adminEmail.toLowerCase(),
      password: adminPassword,
      role: UserRole.ADMIN,
    },
  ];

  for (const account of accounts) {
    const existing = await prisma.user.findUnique({
      where: { email: account.email },
    });

    if (existing) {
      throw new Error(
        `Account ${account.email} already exists. No changes were made.`,
      );
    }
  }

  for (const account of accounts) {
    await prisma.user.create({
      data: {
        name: account.name,
        email: account.email,
        passwordHash: await bcrypt.hash(account.password, 12),
        role: account.role,
        isActive: true,
      },
    });

    console.log(`Created ${account.role} account: ${account.email}`);
  }

  console.log('Initial production accounts created successfully.');
}

main()
  .catch((error) => {
    console.error('Account creation failed:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
