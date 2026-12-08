import { Request, Response, NextFunction } from 'express';
import { adminMenuService } from '../services/adminMenu.service';
import { sendSuccess } from '../utils/response';
import {
  AdminMenuIdParams,
  CreateAdminMenuInput,
  GetAdminMenusQuery,
  UpdateAdminMenuInput,
} from '../validators/adminMenu.validator';

export class AdminMenuController {
  async listMenus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = req.query as unknown as GetAdminMenusQuery;
      const menus = await adminMenuService.listMenus(query);
      sendSuccess(res, menus, 'Daftar menu berhasil dimuat');
    } catch (error) {
      next(error);
    }
  }

  async createMenu(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const menu = await adminMenuService.createMenu(req.body as CreateAdminMenuInput);
      sendSuccess(res, menu, 'Menu berhasil ditambahkan', 201);
    } catch (error) {
      next(error);
    }
  }

  async updateMenu(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params as unknown as AdminMenuIdParams;
      const menu = await adminMenuService.updateMenu(id, req.body as UpdateAdminMenuInput);
      sendSuccess(res, menu, 'Menu berhasil diperbarui');
    } catch (error) {
      next(error);
    }
  }

  async deleteMenu(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params as unknown as AdminMenuIdParams;
      const result = await adminMenuService.softDeleteMenu(id);
      sendSuccess(res, result, 'Menu berhasil dihapus');
    } catch (error) {
      next(error);
    }
  }
}

export const adminMenuController = new AdminMenuController();
