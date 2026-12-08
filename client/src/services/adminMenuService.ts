import { apiRequest } from './apiClient';
import { ApiSuccessResponse } from '../types/api';
import { AdminMenuItem, AdminMenuPayload } from '../types/menu';

/**
 * GET /api/v1/admin/menus: every non-deleted menu, including sold-out ones.
 * Search and category filtering happen on the client (the list is small).
 */
export async function getAdminMenus(token: string): Promise<ApiSuccessResponse<AdminMenuItem[]>> {
  return apiRequest<AdminMenuItem[]>('admin/menus', {
    headers: { Authorization: `Bearer ${token}` },
  });
}

/** POST /api/v1/admin/menus */
export async function createMenu(
  token: string,
  payload: AdminMenuPayload
): Promise<ApiSuccessResponse<AdminMenuItem>> {
  return apiRequest<AdminMenuItem>('admin/menus', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
}

/** PATCH /api/v1/admin/menus/:id: send only the fields that changed. */
export async function updateMenu(
  token: string,
  menuId: number,
  changes: Partial<AdminMenuPayload>
): Promise<ApiSuccessResponse<AdminMenuItem>> {
  return apiRequest<AdminMenuItem>(`admin/menus/${menuId}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(changes),
  });
}

/** DELETE /api/v1/admin/menus/:id (soft delete). */
export async function deleteMenu(
  token: string,
  menuId: number
): Promise<ApiSuccessResponse<{ id: number; deleted: true }>> {
  return apiRequest<{ id: number; deleted: true }>(`admin/menus/${menuId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
}
