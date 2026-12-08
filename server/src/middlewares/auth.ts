import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { UserRole } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import { sendError } from '../utils/response';

export interface AuthenticatedUser {
  id: number;
  email: string;
  name: string;
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

/**
 * Verifies the Bearer JWT, then loads the user from the database on every request.
 *
 * `req.user` is populated from the database, NOT from the token payload
 * (AGENTS.md rule 8): a role change or deactivation takes effect immediately,
 * even while an older token is still within its 8-hour lifetime.
 */
export async function authenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    sendError(res, 401, 'UNAUTHORIZED', 'Token autentikasi tidak ditemukan atau tidak valid');
    return;
  }

  const token = authHeader.split(' ')[1];

  let userId: number;
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as Partial<AuthenticatedUser>;
    if (typeof decoded.id !== 'number' || !Number.isInteger(decoded.id) || decoded.id <= 0) {
      sendError(res, 401, 'INVALID_TOKEN', 'Token tidak valid atau rusak');
      return;
    }
    userId = decoded.id;
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      sendError(res, 401, 'TOKEN_EXPIRED', 'Sesi telah kedaluwarsa. Silakan masuk kembali');
      return;
    }
    sendError(res, 401, 'INVALID_TOKEN', 'Token tidak valid atau rusak');
    return;
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, name: true, role: true, isActive: true },
    });

    if (!user || !user.isActive) {
      sendError(res, 401, 'ACCOUNT_INACTIVE', 'Akun tidak aktif. Hubungi admin.');
      return;
    }

    req.user = { id: user.id, email: user.email, name: user.name, role: user.role };
    next();
  } catch (error) {
    next(error);
  }
}

export function authorize(allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      sendError(res, 401, 'UNAUTHORIZED', 'Autentikasi diperlukan');
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      sendError(
        res,
        403,
        'FORBIDDEN',
        `Akses ditolak: role ${req.user.role} tidak memiliki izin untuk operasi ini`
      );
      return;
    }

    next();
  };
}
