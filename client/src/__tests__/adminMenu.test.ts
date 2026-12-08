import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  createEmptyMenuForm,
  filterMenus,
  formatPriceInput,
  formatRelativeUpdated,
  getChangedMenuFields,
  getDefaultSpiceLevel,
  mapApiErrorsToForm,
  menuToFormValues,
  parsePriceInput,
  toMenuPayload,
  validateMenuForm,
} from '../utils/menuForm';
import { createMenu, deleteMenu, getAdminMenus, updateMenu } from '../services/adminMenuService';
import * as apiClient from '../services/apiClient';
import { AdminMenuItem, MENU_CATEGORIES, MenuFormValues } from '../types/menu';

const validForm = (overrides: Partial<MenuFormValues> = {}): MenuFormValues => ({
  name: 'Ayam Geprek Keju',
  price: '18.000',
  category: 'Ayam Geprek',
  image_url: '',
  description: '',
  is_available: true,
  has_spice_level: true,
  ...overrides,
});

const sampleMenu = (overrides: Partial<AdminMenuItem> = {}): AdminMenuItem => ({
  id: 7,
  name: 'Ayam Geprek Original',
  category: 'Ayam Geprek',
  price: 16000,
  description: null,
  image_url: null,
  is_available: true,
  has_spice_level: true,
  sort_order: 1,
  created_at: '2026-12-01T00:00:00.000Z',
  updated_at: '2026-12-01T00:00:00.000Z',
  ...overrides,
});

describe('MENU_CATEGORIES', () => {
  it('is the fixed list agreed by the team', () => {
    expect(MENU_CATEGORIES).toEqual(['Ayam Geprek', 'Ala Carte', 'Minuman']);
  });
});

describe('parsePriceInput', () => {
  it('parses formatted and pasted rupiah text', () => {
    expect(parsePriceInput('Rp 18.000')).toBe(18000);
    expect(parsePriceInput('18.000')).toBe(18000);
    expect(parsePriceInput('18000')).toBe(18000);
    expect(parsePriceInput('Rp18.000')).toBe(18000);
  });

  it('returns null for empty or digit-free input', () => {
    expect(parsePriceInput('')).toBeNull();
    expect(parsePriceInput('   ')).toBeNull();
    expect(parsePriceInput('abc')).toBeNull();
    expect(parsePriceInput('Rp ')).toBeNull();
  });

  it('keeps "0" as 0 so validation can reject it', () => {
    expect(parsePriceInput('0')).toBe(0);
  });

  it('ignores the decimal part after a comma', () => {
    expect(parsePriceInput('18.000,50')).toBe(18000);
    expect(parsePriceInput('Rp 18.000,00')).toBe(18000);
  });

  it('strips non-digit characters mixed in', () => {
    expect(parsePriceInput('1a2b3')).toBe(123);
    expect(parsePriceInput('-5000')).toBe(5000);
  });
});

describe('formatPriceInput', () => {
  it('adds dot thousand separators', () => {
    expect(formatPriceInput(18000)).toBe('18.000');
    expect(formatPriceInput(1500000)).toBe('1.500.000');
    expect(formatPriceInput(999)).toBe('999');
    expect(formatPriceInput(0)).toBe('0');
  });

  it('returns an empty string for null', () => {
    expect(formatPriceInput(null)).toBe('');
  });

  it('round-trips with parsePriceInput', () => {
    expect(formatPriceInput(parsePriceInput('Rp 18.000'))).toBe('18.000');
  });
});

describe('validateMenuForm', () => {
  it('accepts a valid form', () => {
    expect(validateMenuForm(validForm())).toEqual({});
    expect(validateMenuForm(validForm({ image_url: 'https://cdn.example.com/a.jpg' }))).toEqual({});
  });

  it('requires a name and rejects a name made only of spaces', () => {
    expect(validateMenuForm(validForm({ name: '' })).name).toBe('Nama menu wajib diisi');
    expect(validateMenuForm(validForm({ name: '     ' })).name).toBe('Nama menu wajib diisi');
  });

  it('enforces 3–80 characters after normalizing whitespace', () => {
    expect(validateMenuForm(validForm({ name: 'ab' })).name).toBe('Nama menu minimal 3 karakter');
    // '  a     b  ' normalizes to 'a b' (3 chars) -> valid; '  ab  ' -> 'ab' -> too short
    expect(validateMenuForm(validForm({ name: '  a     b  ' })).name).toBeUndefined();
    expect(validateMenuForm(validForm({ name: '  ab  ' })).name).toBe('Nama menu minimal 3 karakter');
    expect(validateMenuForm(validForm({ name: 'x'.repeat(81) })).name).toBe('Nama menu maksimal 80 karakter');
    expect(validateMenuForm(validForm({ name: 'x'.repeat(80) })).name).toBeUndefined();
  });

  it('validates price: empty, zero, above the maximum', () => {
    expect(validateMenuForm(validForm({ price: '' })).price).toBe('Harga wajib diisi');
    expect(validateMenuForm(validForm({ price: 'abc' })).price).toBe('Harga wajib diisi');
    expect(validateMenuForm(validForm({ price: '0' })).price).toBe('Harga minimal Rp 1');
    expect(validateMenuForm(validForm({ price: '10.000.001' })).price).toBe('Harga maksimal Rp 10.000.000');
    expect(validateMenuForm(validForm({ price: '10.000.000' })).price).toBeUndefined();
  });

  it('rejects http:// and non-URL photo addresses', () => {
    const message = 'URL foto harus berupa URL valid yang diawali https://';
    expect(validateMenuForm(validForm({ image_url: 'http://example.com/a.jpg' })).image_url).toBe(message);
    expect(validateMenuForm(validForm({ image_url: 'bukan url' })).image_url).toBe(message);
    expect(validateMenuForm(validForm({ image_url: 'https://' + 'a'.repeat(250) })).image_url).toBe(
      'URL foto maksimal 255 karakter'
    );
  });

  it('limits the description to 255 characters', () => {
    expect(validateMenuForm(validForm({ description: 'x'.repeat(256) })).description).toBe(
      'Deskripsi maksimal 255 karakter'
    );
    expect(validateMenuForm(validForm({ description: 'x'.repeat(255) })).description).toBeUndefined();
  });

  it('rejects a category outside the fixed list', () => {
    const values = validForm({ category: 'Makanan' as MenuFormValues['category'] });
    expect(validateMenuForm(values).category).toBe('Pilih kategori yang tersedia');
  });
});

describe('toMenuPayload', () => {
  it('normalizes values and converts empty optional strings to null', () => {
    expect(
      toMenuPayload(validForm({ name: '  Ayam   Geprek  Keju ', description: '   ', image_url: '  ' }))
    ).toEqual({
      name: 'Ayam Geprek Keju',
      category: 'Ayam Geprek',
      price: 18000,
      description: null,
      image_url: null,
      is_available: true,
      has_spice_level: true,
    });
  });

  it('keeps trimmed optional strings', () => {
    const payload = toMenuPayload(
      validForm({ description: ' Pedas mantap ', image_url: ' https://cdn.example.com/a.jpg ' })
    );
    expect(payload.description).toBe('Pedas mantap');
    expect(payload.image_url).toBe('https://cdn.example.com/a.jpg');
  });
});

describe('form defaults and edit helpers', () => {
  it('defaults to Ayam Geprek with spice level on', () => {
    const empty = createEmptyMenuForm();
    expect(empty.category).toBe('Ayam Geprek');
    expect(empty.has_spice_level).toBe(true);
    expect(empty.is_available).toBe(true);
  });

  it('enables the spice level by default only for Ayam Geprek', () => {
    expect(getDefaultSpiceLevel('Ayam Geprek')).toBe(true);
    expect(getDefaultSpiceLevel('Ala Carte')).toBe(false);
    expect(getDefaultSpiceLevel('Minuman')).toBe(false);
  });

  it('menuToFormValues formats the price and maps nulls to empty strings', () => {
    expect(menuToFormValues(sampleMenu())).toEqual({
      name: 'Ayam Geprek Original',
      price: '16.000',
      category: 'Ayam Geprek',
      image_url: '',
      description: '',
      is_available: true,
      has_spice_level: true,
    });
  });

  it('getChangedMenuFields returns only the changed fields', () => {
    const menu = sampleMenu();
    const unchanged = toMenuPayload(menuToFormValues(menu));
    expect(getChangedMenuFields(menu, unchanged)).toEqual({});

    const changed = toMenuPayload(
      menuToFormValues(sampleMenu({ price: 17000, is_available: false, description: 'Baru' }))
    );
    expect(getChangedMenuFields(menu, changed)).toEqual({
      price: 17000,
      is_available: false,
      description: 'Baru',
    });
  });
});

describe('mapApiErrorsToForm', () => {
  it('maps known fields and collects the rest as general errors', () => {
    expect(
      mapApiErrorsToForm([
        { field: 'name', message: 'Nama menu sudah dipakai' },
        { field: 'price', message: 'Harga minimal Rp 1' },
        { field: '', message: "Unrecognized key(s) in object: 'is_deleted'" },
        { message: 'Tanpa field' },
        { field: 'name', message: 'Pesan kedua diabaikan' },
      ])
    ).toEqual({
      fieldErrors: { name: 'Nama menu sudah dipakai', price: 'Harga minimal Rp 1' },
      generalErrors: ["Unrecognized key(s) in object: 'is_deleted'", 'Tanpa field'],
    });
  });

  it('handles missing details', () => {
    expect(mapApiErrorsToForm(undefined)).toEqual({ fieldErrors: {}, generalErrors: [] });
  });
});

describe('filterMenus', () => {
  const list = [
    sampleMenu({ id: 1, name: 'Ayam Geprek Original', category: 'Ayam Geprek' }),
    sampleMenu({ id: 2, name: 'Es Teh Manis', category: 'Minuman' }),
    sampleMenu({ id: 3, name: 'Tahu Goreng', category: 'Ala Carte' }),
  ];
  const ids = (items: AdminMenuItem[]) => items.map((m) => m.id);

  it('returns everything for an empty search and "Semua"', () => {
    expect(ids(filterMenus(list, '', 'Semua'))).toEqual([1, 2, 3]);
    expect(ids(filterMenus(list, '   ', 'Semua'))).toEqual([1, 2, 3]);
  });

  it('searches names case-insensitively and trims the query', () => {
    expect(ids(filterMenus(list, '  TEH ', 'Semua'))).toEqual([2]);
  });

  it('filters by category and combines with search', () => {
    expect(ids(filterMenus(list, '', 'Ala Carte'))).toEqual([3]);
    expect(ids(filterMenus(list, 'teh', 'Ala Carte'))).toEqual([]);
  });
});

describe('formatRelativeUpdated', () => {
  const now = new Date('2026-12-08T10:00:00.000Z');
  const ago = (ms: number) => new Date(now.getTime() - ms);

  it('formats recent times', () => {
    expect(formatRelativeUpdated(now, now)).toBe('baru saja');
    expect(formatRelativeUpdated(ago(59_000), now)).toBe('baru saja');
    expect(formatRelativeUpdated(ago(60_000), now)).toBe('1 menit lalu');
    expect(formatRelativeUpdated(ago(59 * 60_000), now)).toBe('59 menit lalu');
    expect(formatRelativeUpdated(ago(2 * 3_600_000), now)).toBe('2 jam lalu');
    expect(formatRelativeUpdated(ago(3 * 86_400_000), now)).toBe('3 hari lalu');
  });

  it('treats a future date (clock skew) as "baru saja"', () => {
    expect(formatRelativeUpdated(new Date(now.getTime() + 5000), now)).toBe('baru saja');
  });
});

describe('adminMenuService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  const mockApi = () =>
    vi.spyOn(apiClient, 'apiRequest').mockResolvedValue({ success: true, message: 'ok', data: {} });

  it('getAdminMenus calls GET admin/menus with the bearer token', async () => {
    const spy = mockApi();
    await getAdminMenus('tok-123');
    expect(spy).toHaveBeenCalledWith('admin/menus', {
      headers: { Authorization: 'Bearer tok-123' },
    });
  });

  it('createMenu POSTs the full payload', async () => {
    const spy = mockApi();
    const payload = toMenuPayload(validForm());
    await createMenu('tok-123', payload);
    expect(spy).toHaveBeenCalledWith('admin/menus', {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-123' },
      body: JSON.stringify(payload),
    });
  });

  it('updateMenu PATCHes only the given fields', async () => {
    const spy = mockApi();
    await updateMenu('tok-123', 7, { is_available: false });
    expect(spy).toHaveBeenCalledWith('admin/menus/7', {
      method: 'PATCH',
      headers: { Authorization: 'Bearer tok-123' },
      body: JSON.stringify({ is_available: false }),
    });
  });

  it('deleteMenu sends DELETE without a body', async () => {
    const spy = mockApi();
    await deleteMenu('tok-123', 7);
    expect(spy).toHaveBeenCalledWith('admin/menus/7', {
      method: 'DELETE',
      headers: { Authorization: 'Bearer tok-123' },
    });
  });

  it('propagates API errors to the caller', async () => {
    vi.spyOn(apiClient, 'apiRequest').mockRejectedValue(
      new apiClient.ApiClientError(409, 'MENU_NAME_TAKEN', 'Nama menu sudah dipakai', [
        { field: 'name', message: 'Nama menu sudah dipakai' },
      ])
    );
    await expect(createMenu('tok', toMenuPayload(validForm()))).rejects.toMatchObject({
      code: 'MENU_NAME_TAKEN',
      statusCode: 409,
    });
  });
});
