import { AppError } from '../middlewares/errorHandler';

export const WIB_TIMEZONE = 'Asia/Jakarta';
export const WIB_UTC_OFFSET = '+07:00';
export const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

export type WibDatePreset = 'today' | '7d' | '30d' | 'month';

export interface WibDateRange {
  start: Date;
  end: Date;
  startDateKey: string;
  endDateKey: string;
}

export interface ParsedWibDateRange {
  startDate?: Date;
  endDate?: Date;
}

/**
 * Validates whether (year, month, day) represents an actual calendar date
 * (e.g., rejects 2026-02-30 or 2026-13-01).
 */
export function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false;
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

/**
 * Formats any Date instance into a WIB (UTC+7, Asia/Jakarta) calendar date key: 'YYYY-MM-DD'.
 * Uses fixed +07:00 UTC arithmetic so the result is completely independent of host server timezone.
 */
export function toWibDateKey(date: Date = new Date()): string {
  const shifted = new Date(date.getTime() + WIB_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Formats any Date instance into a WIB month key: 'YYYY-MM'.
 */
export function toWibMonthKey(date: Date = new Date()): string {
  return toWibDateKey(date).slice(0, 7);
}

/**
 * Shifts a 'YYYY-MM-DD' date key by deltaDays (positive or negative) and returns the resulting 'YYYY-MM-DD'.
 */
export function shiftWibDateKey(dateKey: string, deltaDays: number): string {
  const match = DATE_ONLY_REGEX.exec(dateKey);
  if (!match) {
    throw new AppError(422, 'VALIDATION_ERROR', `Format tanggal tidak valid: ${dateKey}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!isValidCalendarDate(year, month, day)) {
    throw new AppError(422, 'VALIDATION_ERROR', `Tanggal kalender tidak valid: ${dateKey}`);
  }

  const shifted = new Date(Date.UTC(year, month - 1, day + deltaDays));
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function assertValidDateKey(dateKey: string): string {
  const match = DATE_ONLY_REGEX.exec(dateKey);
  if (!match) {
    throw new AppError(
      422,
      'VALIDATION_ERROR',
      'Format tanggal tidak valid. Gunakan format YYYY-MM-DD atau ISO 8601'
    );
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!isValidCalendarDate(year, month, day)) {
    throw new AppError(422, 'VALIDATION_ERROR', `Tanggal kalender tidak valid: ${dateKey}`);
  }
  return dateKey;
}

/**
 * Returns the exact UTC instant corresponding to 00:00:00.000 WIB for the given Date or 'YYYY-MM-DD' key.
 */
export function getWibStartOfDay(dateOrKey: Date | string = new Date()): Date {
  const key = typeof dateOrKey === 'string' ? assertValidDateKey(dateOrKey) : toWibDateKey(dateOrKey);
  return new Date(`${key}T00:00:00.000${WIB_UTC_OFFSET}`);
}

/**
 * Returns the exact UTC instant corresponding to 23:59:59.999 WIB for the given Date or 'YYYY-MM-DD' key.
 */
export function getWibEndOfDay(dateOrKey: Date | string = new Date()): Date {
  const key = typeof dateOrKey === 'string' ? assertValidDateKey(dateOrKey) : toWibDateKey(dateOrKey);
  return new Date(`${key}T23:59:59.999${WIB_UTC_OFFSET}`);
}

/**
 * Returns the start and end UTC Date bounds for "today" in WIB (Asia/Jakarta).
 * Fixes the UTC server bug where setHours(0, 0, 0, 0) starts a new day at 07:00 WIB.
 */
export function getWibTodayRange(now: Date = new Date()): WibDateRange {
  const dateKey = toWibDateKey(now);
  return {
    start: getWibStartOfDay(dateKey),
    end: getWibEndOfDay(dateKey),
    startDateKey: dateKey,
    endDateKey: dateKey,
  };
}

/**
 * Returns WIB start and end Date bounds for standard dashboard presets:
 * - 'today': today WIB
 * - '7d': last 7 inclusive WIB calendar days (today - 6 days .. today)
 * - '30d': last 30 inclusive WIB calendar days (today - 29 days .. today)
 * - 'month': from the 1st of the current WIB month .. today
 */
export function getWibPresetRange(preset: WibDatePreset, now: Date = new Date()): WibDateRange {
  const endDateKey = toWibDateKey(now);
  let startDateKey: string;

  switch (preset) {
    case 'today':
      startDateKey = endDateKey;
      break;
    case '7d':
      startDateKey = shiftWibDateKey(endDateKey, -6);
      break;
    case '30d':
      startDateKey = shiftWibDateKey(endDateKey, -29);
      break;
    case 'month':
      startDateKey = `${endDateKey.slice(0, 7)}-01`;
      break;
  }

  return {
    start: getWibStartOfDay(startDateKey),
    end: getWibEndOfDay(endDateKey),
    startDateKey,
    endDateKey,
  };
}

/**
 * Parses a single date query parameter ('YYYY-MM-DD' or ISO 8601 datetime) as a WIB range bound.
 */
export function parseWibDateBound(raw: string, bound: 'start' | 'end'): Date {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new AppError(422, 'VALIDATION_ERROR', 'Parameter tanggal tidak boleh kosong');
  }

  if (DATE_ONLY_REGEX.test(trimmed)) {
    return bound === 'start' ? getWibStartOfDay(trimmed) : getWibEndOfDay(trimmed);
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError(
      422,
      'VALIDATION_ERROR',
      `Format tanggal tidak valid: "${raw}". Gunakan YYYY-MM-DD atau ISO 8601`
    );
  }
  return parsed;
}

/**
 * Parses optional `from` and `to` query parameters into WIB UTC Date bounds and validates start <= end.
 */
export function parseWibDateRange(from?: string, to?: string): ParsedWibDateRange {
  const startDate = from ? parseWibDateBound(from, 'start') : undefined;
  const endDate = to ? parseWibDateBound(to, 'end') : undefined;

  if (startDate && endDate && startDate.getTime() > endDate.getTime()) {
    throw new AppError(
      422,
      'VALIDATION_ERROR',
      'Tanggal mulai (from) tidak boleh lebih besar dari tanggal akhir (to)'
    );
  }

  return { startDate, endDate };
}
