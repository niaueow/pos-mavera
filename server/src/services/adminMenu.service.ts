import { Menu, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { AppError } from '../middlewares/errorHandler';
import { MENU_NAME_DB_MAX_LENGTH } from '../constants/menu';
import {
  CreateAdminMenuInput,
  GetAdminMenusQuery,
  UpdateAdminMenuInput,
} from '../validators/adminMenu.validator';

export interface AdminMenuDto {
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

export function mapToAdminMenuDto(menu: Menu): AdminMenuDto {
  return {
    id: menu.id,
    name: menu.name,
    category: menu.category,
    price: menu.price,
    description: menu.description,
    image_url: menu.imageUrl,
    is_available: menu.isAvailable,
    has_spice_level: menu.hasSpiceLevel,
    sort_order: menu.sortOrder,
    created_at: menu.createdAt.toISOString(),
    updated_at: menu.updatedAt.toISOString(),
  };
}

/**
 * Name given to a soft-deleted menu: `"<name> [dihapus #<id>]"`, so the
 * original name can be reused. If the result would exceed the DB column limit
 * (100 characters), the ORIGINAL NAME is truncated; the suffix stays intact.
 * Lengths are counted in Unicode code points, matching PostgreSQL VARCHAR.
 */
export function buildDeletedMenuName(name: string, id: number): string {
  const suffix = ` [dihapus #${id}]`;
  const maxBaseLength = Math.max(0, MENU_NAME_DB_MAX_LENGTH - Array.from(suffix).length);
  const chars = Array.from(name);
  const base = chars.length > maxBaseLength ? chars.slice(0, maxBaseLength).join('').trimEnd() : name;
  return `${base}${suffix}`;
}

function menuNameTakenError(): AppError {
  return new AppError(409, 'MENU_NAME_TAKEN', 'Nama menu sudah dipakai', [
    { field: 'name', message: 'Nama menu sudah dipakai' },
  ]);
}

function menuNotFoundError(): AppError {
  return new AppError(404, 'NOT_FOUND', 'Menu tidak ditemukan atau sudah dihapus');
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

export class AdminMenuService {
  /** All non-deleted menus, including unavailable ones. */
  async listMenus(query: GetAdminMenusQuery): Promise<AdminMenuDto[]> {
    const where: Prisma.MenuWhereInput = { isDeleted: false };

    if (query.category) {
      where.category = query.category;
    }
    if (query.search) {
      where.name = { contains: query.search, mode: 'insensitive' };
    }

    const menus = await prisma.menu.findMany({
      where,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    return menus.map(mapToAdminMenuDto);
  }

  async createMenu(input: CreateAdminMenuInput): Promise<AdminMenuDto> {
    await this.assertNameAvailable(input.name);

    const { _max } = await prisma.menu.aggregate({
      where: { isDeleted: false },
      _max: { sortOrder: true },
    });

    try {
      const menu = await prisma.menu.create({
        data: {
          name: input.name,
          category: input.category,
          price: input.price,
          description: input.description ?? null,
          imageUrl: input.image_url ?? null,
          isAvailable: input.is_available,
          hasSpiceLevel: input.has_spice_level,
          sortOrder: (_max.sortOrder ?? 0) + 1,
        },
      });
      return mapToAdminMenuDto(menu);
    } catch (error) {
      // Last line of defence against a concurrent request taking the same name.
      if (isUniqueViolation(error)) throw menuNameTakenError();
      throw error;
    }
  }

  async updateMenu(id: number, input: UpdateAdminMenuInput): Promise<AdminMenuDto> {
    await this.findActiveMenuOrThrow(id);

    if (input.name !== undefined) {
      await this.assertNameAvailable(input.name, id);
    }

    const data: Prisma.MenuUpdateInput = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.category !== undefined) data.category = input.category;
    if (input.price !== undefined) data.price = input.price;
    if (input.description !== undefined) data.description = input.description;
    if (input.image_url !== undefined) data.imageUrl = input.image_url;
    if (input.is_available !== undefined) data.isAvailable = input.is_available;
    if (input.has_spice_level !== undefined) data.hasSpiceLevel = input.has_spice_level;

    try {
      const menu = await prisma.menu.update({ where: { id }, data });
      return mapToAdminMenuDto(menu);
    } catch (error) {
      if (isUniqueViolation(error)) throw menuNameTakenError();
      throw error;
    }
  }

  /**
   * Soft delete in a single UPDATE: hide the menu, mark it unavailable, and
   * rename it so the original name can be reused. Order history is untouched
   * because OrderItem keeps its own name/price snapshot.
   */
  async softDeleteMenu(id: number): Promise<{ id: number; deleted: true }> {
    const menu = await this.findActiveMenuOrThrow(id);

    // `isDeleted: false` in the WHERE makes a concurrent second delete a no-op (-> 404).
    const result = await prisma.menu.updateMany({
      where: { id, isDeleted: false },
      data: {
        isDeleted: true,
        isAvailable: false,
        name: buildDeletedMenuName(menu.name, menu.id),
      },
    });

    if (result.count === 0) throw menuNotFoundError();
    return { id, deleted: true };
  }

  private async findActiveMenuOrThrow(id: number): Promise<Menu> {
    const menu = await prisma.menu.findFirst({ where: { id, isDeleted: false } });
    if (!menu) throw menuNotFoundError();
    return menu;
  }

  /** Case-insensitive duplicate check among non-deleted menus. */
  private async assertNameAvailable(name: string, excludeId?: number): Promise<void> {
    const duplicate = await prisma.menu.findFirst({
      where: {
        isDeleted: false,
        name: { equals: name, mode: 'insensitive' },
        ...(excludeId !== undefined ? { id: { not: excludeId } } : {}),
      },
      select: { id: true },
    });
    if (duplicate) throw menuNameTakenError();
  }
}

export const adminMenuService = new AdminMenuService();
