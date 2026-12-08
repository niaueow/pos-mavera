import {
  AdminMenuItem,
  AdminMenuPayload,
  MENU_CATEGORIES,
  MenuCategoryValue,
  MenuFormValues,
} from '../types/menu';
import { ApiErrorDetail } from '../types/api';

// Same limits as the server validator (server/src/validators/adminMenu.validator.ts).
export const MENU_NAME_MIN = 3;
export const MENU_NAME_MAX = 80;
export const MENU_PRICE_MIN = 1;
export const MENU_PRICE_MAX = 10_000_000;
export const MENU_DESCRIPTION_MAX = 255;
export const MENU_IMAGE_URL_MAX = 255;

export type MenuFormField = keyof MenuFormValues;
export type MenuFormErrors = Partial<Record<MenuFormField, string>>;
export type MenuCategoryFilter = 'Semua' | MenuCategoryValue;

/** Field order used to focus the first invalid field after a failed submit. */
export const MENU_FORM_FIELD_ORDER: MenuFormField[] = [
  'name',
  'price',
  'category',
  'image_url',
  'description',
  'is_available',
  'has_spice_level',
];

const FORM_FIELDS = new Set<string>(MENU_FORM_FIELD_ORDER);

/** Trims and collapses inner whitespace, exactly like the server does. */
export function normalizeMenuName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

export function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname.length > 0;
  } catch {
    return false;
  }
}

/**
 * Parses a rupiah price typed or pasted by the user into whole rupiah.
 * `'Rp 18.000'` -> 18000, `'18000'` -> 18000. Anything after a decimal comma
 * is ignored (`'18.000,50'` -> 18000) because prices are whole rupiah.
 * Returns `null` when there are no digits at all.
 */
export function parsePriceInput(input: string): number | null {
  const integerPart = input.split(',')[0];
  const digits = integerPart.replace(/\D/g, '');
  if (digits === '') return null;
  return Number(digits);
}

/** Formats whole rupiah with dot thousand separators: 18000 -> `'18.000'`. */
export function formatPriceInput(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '';
  return String(Math.trunc(value)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** Default "Level pedas" for a new menu: on only for the Ayam Geprek category. */
export function getDefaultSpiceLevel(category: string): boolean {
  return category === 'Ayam Geprek';
}

export function createEmptyMenuForm(): MenuFormValues {
  return {
    name: '',
    price: '',
    category: 'Ayam Geprek',
    image_url: '',
    description: '',
    is_available: true,
    has_spice_level: getDefaultSpiceLevel('Ayam Geprek'),
  };
}

function toCategoryValue(category: string): MenuCategoryValue {
  return (MENU_CATEGORIES as readonly string[]).includes(category)
    ? (category as MenuCategoryValue)
    : MENU_CATEGORIES[0];
}

export function menuToFormValues(menu: AdminMenuItem): MenuFormValues {
  return {
    name: menu.name,
    price: formatPriceInput(menu.price),
    category: toCategoryValue(menu.category),
    image_url: menu.image_url ?? '',
    description: menu.description ?? '',
    is_available: menu.is_available,
    has_spice_level: menu.has_spice_level,
  };
}

/** Client-side validation with the same rules and messages as the server. */
export function validateMenuForm(values: MenuFormValues): MenuFormErrors {
  const errors: MenuFormErrors = {};

  const name = normalizeMenuName(values.name);
  if (name === '') {
    errors.name = 'Nama menu wajib diisi';
  } else if (name.length < MENU_NAME_MIN) {
    errors.name = `Nama menu minimal ${MENU_NAME_MIN} karakter`;
  } else if (name.length > MENU_NAME_MAX) {
    errors.name = `Nama menu maksimal ${MENU_NAME_MAX} karakter`;
  }

  const price = parsePriceInput(values.price);
  if (price === null) {
    errors.price = 'Harga wajib diisi';
  } else if (price < MENU_PRICE_MIN) {
    errors.price = 'Harga minimal Rp 1';
  } else if (price > MENU_PRICE_MAX) {
    errors.price = 'Harga maksimal Rp 10.000.000';
  }

  if (!(MENU_CATEGORIES as readonly string[]).includes(values.category)) {
    errors.category = 'Pilih kategori yang tersedia';
  }

  const imageUrl = values.image_url.trim();
  if (imageUrl.length > MENU_IMAGE_URL_MAX) {
    errors.image_url = `URL foto maksimal ${MENU_IMAGE_URL_MAX} karakter`;
  } else if (imageUrl !== '' && !isHttpsUrl(imageUrl)) {
    errors.image_url = 'URL foto harus berupa URL valid yang diawali https://';
  }

  if (values.description.trim().length > MENU_DESCRIPTION_MAX) {
    errors.description = `Deskripsi maksimal ${MENU_DESCRIPTION_MAX} karakter`;
  }

  return errors;
}

/** Builds the API body from form values. Empty optional strings become `null`. */
export function toMenuPayload(values: MenuFormValues): AdminMenuPayload {
  const description = values.description.trim();
  const imageUrl = values.image_url.trim();
  return {
    name: normalizeMenuName(values.name),
    category: values.category,
    price: parsePriceInput(values.price) ?? 0,
    description: description === '' ? null : description,
    image_url: imageUrl === '' ? null : imageUrl,
    is_available: values.is_available,
    has_spice_level: values.has_spice_level,
  };
}

/** Only the fields that differ from the stored menu (the body for PATCH). */
export function getChangedMenuFields(
  original: AdminMenuItem,
  payload: AdminMenuPayload
): Partial<AdminMenuPayload> {
  const changes: Partial<AdminMenuPayload> = {};
  if (payload.name !== original.name) changes.name = payload.name;
  if (payload.category !== original.category) changes.category = payload.category;
  if (payload.price !== original.price) changes.price = payload.price;
  if (payload.description !== original.description) changes.description = payload.description;
  if (payload.image_url !== original.image_url) changes.image_url = payload.image_url;
  if (payload.is_available !== original.is_available) changes.is_available = payload.is_available;
  if (payload.has_spice_level !== original.has_spice_level) {
    changes.has_spice_level = payload.has_spice_level;
  }
  return changes;
}

/**
 * Maps API error details (422 / 409) to form fields. Details without a known
 * field are returned as general messages to show in a banner.
 */
export function mapApiErrorsToForm(details: ApiErrorDetail[] | undefined): {
  fieldErrors: MenuFormErrors;
  generalErrors: string[];
} {
  const fieldErrors: MenuFormErrors = {};
  const generalErrors: string[] = [];

  for (const detail of details ?? []) {
    const field = detail.field ?? '';
    if (FORM_FIELDS.has(field)) {
      const key = field as MenuFormField;
      if (!fieldErrors[key]) fieldErrors[key] = detail.message;
    } else {
      generalErrors.push(detail.message);
    }
  }

  return { fieldErrors, generalErrors };
}

/** Client-side search (case-insensitive, by name) and category filter. */
export function filterMenus<T extends { name: string; category: string }>(
  list: T[],
  search: string,
  category: MenuCategoryFilter
): T[] {
  const query = search.trim().toLowerCase();
  return list.filter((menu) => {
    if (category !== 'Semua' && menu.category !== category) return false;
    if (query && !menu.name.toLowerCase().includes(query)) return false;
    return true;
  });
}

/** "baru saja", "1 menit lalu", "2 jam lalu", "3 hari lalu". */
export function formatRelativeUpdated(date: Date, now: Date): string {
  const diffSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);
  if (diffSeconds < 60) return 'baru saja';
  const minutes = Math.floor(diffSeconds / 60);
  if (minutes < 60) return `${minutes} menit lalu`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} jam lalu`;
  const days = Math.floor(hours / 24);
  return `${days} hari lalu`;
}
