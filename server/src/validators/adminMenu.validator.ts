import { z } from 'zod';
import {
  MENU_CATEGORIES,
  MENU_DESCRIPTION_MAX_LENGTH,
  MENU_IMAGE_URL_MAX_LENGTH,
  MENU_NAME_MAX_LENGTH,
  MENU_NAME_MIN_LENGTH,
  MENU_PRICE_MAX,
  MENU_PRICE_MIN,
} from '../constants/menu';

function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname.length > 0;
  } catch {
    return false;
  }
}

/** Trimmed, internal whitespace collapsed to single spaces, 3–80 characters. */
const nameSchema = z
  .string({ required_error: 'Nama menu wajib diisi', invalid_type_error: 'Nama menu harus berupa teks' })
  .transform((value) => value.trim().replace(/\s+/g, ' '))
  .pipe(
    z
      .string()
      .min(MENU_NAME_MIN_LENGTH, `Nama menu minimal ${MENU_NAME_MIN_LENGTH} karakter`)
      .max(MENU_NAME_MAX_LENGTH, `Nama menu maksimal ${MENU_NAME_MAX_LENGTH} karakter`)
  );

const categorySchema = z.enum(MENU_CATEGORIES, {
  errorMap: () => ({ message: `Kategori harus salah satu dari: ${MENU_CATEGORIES.join(', ')}` }),
});

/** Whole rupiah only: strings and decimals are rejected. */
const priceSchema = z
  .number({ required_error: 'Harga wajib diisi', invalid_type_error: 'Harga harus berupa angka' })
  .int('Harga harus bilangan bulat (tanpa desimal)')
  .min(MENU_PRICE_MIN, 'Harga minimal Rp 1')
  .max(MENU_PRICE_MAX, 'Harga maksimal Rp 10.000.000');

/** Optional text: trimmed; empty string or null is stored as null. */
const descriptionSchema = z
  .string({ invalid_type_error: 'Deskripsi harus berupa teks' })
  .trim()
  .max(MENU_DESCRIPTION_MAX_LENGTH, `Deskripsi maksimal ${MENU_DESCRIPTION_MAX_LENGTH} karakter`)
  .nullable()
  .transform((value) => (value ? value : null));

/** Optional https:// URL: trimmed; empty string or null is stored as null. */
const imageUrlSchema = z
  .string({ invalid_type_error: 'URL foto harus berupa teks' })
  .trim()
  .max(MENU_IMAGE_URL_MAX_LENGTH, `URL foto maksimal ${MENU_IMAGE_URL_MAX_LENGTH} karakter`)
  .nullable()
  .transform((value) => (value ? value : null))
  .refine((value) => value === null || isHttpsUrl(value), {
    message: 'URL foto harus berupa URL valid yang diawali https://',
  });

const booleanSchema = (label: string) =>
  z.boolean({ invalid_type_error: `${label} harus bernilai true atau false` });

/**
 * POST /api/v1/admin/menus
 * `.strict()` rejects any unknown field (e.g. `id`, `sort_order`, `is_deleted`).
 */
export const createAdminMenuSchema = z
  .object({
    name: nameSchema,
    category: categorySchema,
    price: priceSchema,
    description: descriptionSchema.optional(),
    image_url: imageUrlSchema.optional(),
    is_available: booleanSchema('Status ketersediaan').default(true),
    has_spice_level: booleanSchema('Level pedas').default(false),
  })
  .strict();

/**
 * PATCH /api/v1/admin/menus/:id
 * Same rules as create, every field optional, at least one field required.
 */
export const updateAdminMenuSchema = z
  .object({
    name: nameSchema.optional(),
    category: categorySchema.optional(),
    price: priceSchema.optional(),
    description: descriptionSchema.optional(),
    image_url: imageUrlSchema.optional(),
    is_available: booleanSchema('Status ketersediaan').optional(),
    has_spice_level: booleanSchema('Level pedas').optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, {
    message: 'Minimal satu field harus dikirim untuk diperbarui',
  });

export const getAdminMenusQuerySchema = z.object({
  search: z
    .string()
    .trim()
    .max(100, 'Kata kunci pencarian maksimal 100 karakter')
    .optional(),
  category: z.preprocess(
    (value) => (value === '' ? undefined : value),
    categorySchema.optional()
  ),
});

export const adminMenuIdParamSchema = z.object({
  id: z.coerce
    .number({ invalid_type_error: 'ID menu harus berupa angka' })
    .int('ID menu harus bilangan bulat')
    .positive('ID menu harus lebih dari 0'),
});

export type CreateAdminMenuInput = z.infer<typeof createAdminMenuSchema>;
export type UpdateAdminMenuInput = z.infer<typeof updateAdminMenuSchema>;
export type GetAdminMenusQuery = z.infer<typeof getAdminMenusQuerySchema>;
export type AdminMenuIdParams = z.infer<typeof adminMenuIdParamSchema>;
