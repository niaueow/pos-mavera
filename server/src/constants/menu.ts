/**
 * Fixed menu categories (team decision). Keep in sync with the client copy in
 * `client/src/types/menu.ts`.
 */
export const MENU_CATEGORIES = ['Ayam Geprek', 'Ala Carte', 'Minuman'] as const;

export type MenuCategoryValue = (typeof MENU_CATEGORIES)[number];

export const MENU_NAME_MIN_LENGTH = 3;
export const MENU_NAME_MAX_LENGTH = 80;
export const MENU_PRICE_MIN = 1;
export const MENU_PRICE_MAX = 10_000_000;
export const MENU_DESCRIPTION_MAX_LENGTH = 255;
export const MENU_IMAGE_URL_MAX_LENGTH = 255;

/** Database column limit for `Menu.name` (VarChar(100)). */
export const MENU_NAME_DB_MAX_LENGTH = 100;
