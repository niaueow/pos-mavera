export interface MenuItem {
  id: number;
  name: string;
  category: string;
  price: number;
  description: string | null;
  image_url: string | null;
  photo_url?: string | null;
  is_available: boolean;
  available?: boolean;
  has_spice_level: boolean;
  sort_order?: number;
}

export type MenuCategory = 'Semua' | 'Ayam Geprek' | 'Ala Carte' | 'Minuman';

export interface MenuQueryFilter {
  search?: string;
  category?: string;
  page?: number;
  limit?: number;
}

/**
 * Fixed menu categories (team decision). Keep in sync with the server copy in
 * `server/src/constants/menu.ts`.
 */
export const MENU_CATEGORIES = ['Ayam Geprek', 'Ala Carte', 'Minuman'] as const;

export type MenuCategoryValue = (typeof MENU_CATEGORIES)[number];

/** Menu as returned by the admin API (`/api/v1/admin/menus`). */
export interface AdminMenuItem {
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

/** Raw values held by the add/edit menu form (price is the formatted input text). */
export interface MenuFormValues {
  name: string;
  price: string;
  category: MenuCategoryValue;
  image_url: string;
  description: string;
  is_available: boolean;
  has_spice_level: boolean;
}

/** Body sent to POST /admin/menus (PATCH sends a subset of it). */
export interface AdminMenuPayload {
  name: string;
  category: MenuCategoryValue;
  price: number;
  description: string | null;
  image_url: string | null;
  is_available: boolean;
  has_spice_level: boolean;
}
