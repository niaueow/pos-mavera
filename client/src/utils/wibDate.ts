export const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

export type HistoryDatePreset = 'today' | '7d' | 'month';

const DAYS_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'] as const;
const MONTHS_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;
const MONTHS_FULL_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

export const CALENDAR_WEEKDAYS_ID = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] as const;

function toShiftedWibDate(date: Date): Date {
  return new Date(date.getTime() + WIB_OFFSET_MS);
}

/**
 * Formats any Date to a WIB 'YYYY-MM-DD' key regardless of the user's browser timezone.
 */
export function toWibDateKey(date: Date = new Date()): string {
  const shifted = toShiftedWibDate(date);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Shifts a 'YYYY-MM-DD' date key by deltaDays.
 */
export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const shifted = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Computes WIB date range ('YYYY-MM-DD') for quick presets: Hari Ini, 7 Hari, Bulan Ini.
 */
export function getHistoryPresetRange(
  preset: HistoryDatePreset,
  now: Date = new Date()
): { from: string; to: string } {
  const today = toWibDateKey(now);
  if (preset === 'today') {
    return { from: today, to: today };
  }
  if (preset === '7d') {
    return { from: shiftDateKey(today, -6), to: today };
  }
  return { from: `${today.slice(0, 7)}-01`, to: today };
}

/**
 * Detects whether a (from, to) pair matches one of the standard quick presets.
 */
export function detectActivePreset(
  from: string,
  to: string,
  now: Date = new Date()
): HistoryDatePreset | null {
  const presets: HistoryDatePreset[] = ['today', '7d', 'month'];
  for (const preset of presets) {
    const range = getHistoryPresetRange(preset, now);
    if (range.from === from && range.to === to) {
      return preset;
    }
  }
  return null;
}

/**
 * Formats 'YYYY-MM-DD' as '17 Okt 2026'.
 */
export function formatIndonesianShortDate(dateKey: string): string {
  const [yearStr, monthStr, dayStr] = dateKey.split('-');
  const monthIdx = Number(monthStr) - 1;
  const dayNum = Number(dayStr);
  if (!yearStr || Number.isNaN(monthIdx) || Number.isNaN(dayNum)) {
    return dateKey;
  }
  return `${dayNum} ${MONTHS_SHORT_ID[monthIdx] ?? monthStr} ${yearStr}`;
}

/**
 * Formats a date range into a compact Indonesian period label, e.g.
 * 'Periode 17 Okt 2026' or 'Periode 11 Okt – 17 Okt 2026'.
 */
export function formatIndonesianPeriodLabel(from: string, to: string): string {
  if (from === to) {
    return `Periode ${formatIndonesianShortDate(from)}`;
  }
  const [fromY, fromM, fromD] = from.split('-');
  const [toY, toM, toD] = to.split('-');
  if (fromY === toY && fromM === toM) {
    return `Periode ${Number(fromD)}–${Number(toD)} ${MONTHS_SHORT_ID[Number(toM) - 1]} ${toY}`;
  }
  if (fromY === toY) {
    return `Periode ${Number(fromD)} ${MONTHS_SHORT_ID[Number(fromM) - 1]} – ${Number(toD)} ${MONTHS_SHORT_ID[Number(toM) - 1]} ${toY}`;
  }
  return `Periode ${formatIndonesianShortDate(from)} – ${formatIndonesianShortDate(to)}`;
}

/**
 * Formats header clock in WIB: 'Sab, 17 Okt 2026 · 14.32'.
 */
export function formatIndonesianClockWib(date: Date = new Date()): string {
  const shifted = toShiftedWibDate(date);
  const dayName = DAYS_ID[shifted.getUTCDay()];
  const dayNum = shifted.getUTCDate();
  const monthName = MONTHS_SHORT_ID[shifted.getUTCMonth()];
  const year = shifted.getUTCFullYear();
  const hours = String(shifted.getUTCHours()).padStart(2, '0');
  const minutes = String(shifted.getUTCMinutes()).padStart(2, '0');
  return `${dayName}, ${dayNum} ${monthName} ${year} · ${hours}.${minutes}`;
}

/**
 * Formats an ISO timestamp for the history table column in WIB.
 * Single-day view: '14:28'. Multi-day view: '17 Okt, 14:28'.
 */
export function formatWibOrderTime(isoString: string, includeDate = false): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '-';
  const shifted = toShiftedWibDate(date);
  const hours = String(shifted.getUTCHours()).padStart(2, '0');
  const minutes = String(shifted.getUTCMinutes()).padStart(2, '0');
  if (!includeDate) {
    return `${hours}:${minutes}`;
  }
  const day = shifted.getUTCDate();
  const month = MONTHS_SHORT_ID[shifted.getUTCMonth()];
  return `${day} ${month}, ${hours}:${minutes}`;
}

/**
 * Formats an ISO timestamp as full Indonesian date + time in WIB: '17 Okt 2026, 14:28 WIB'.
 */
export function formatWibDateTimeFull(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '-';
  const shifted = toShiftedWibDate(date);
  const day = shifted.getUTCDate();
  const month = MONTHS_SHORT_ID[shifted.getUTCMonth()];
  const year = shifted.getUTCFullYear();
  const hours = String(shifted.getUTCHours()).padStart(2, '0');
  const minutes = String(shifted.getUTCMinutes()).padStart(2, '0');
  return `${day} ${month} ${year}, ${hours}:${minutes} WIB`;
}

/**
 * Formats calendar month header: 'Oktober 2026'.
 */
export function formatIndonesianMonthYear(year: number, monthIndex: number): string {
  return `${MONTHS_FULL_ID[monthIndex] ?? ''} ${year}`;
}

export interface CalendarCell {
  dateKey: string | null;
  dayNumber: number | null;
}

/**
 * Builds a Monday-first calendar grid for (year, monthIndex [0..11]).
 */
export function buildCalendarMonthGrid(year: number, monthIndex: number): CalendarCell[] {
  const firstDay = new Date(Date.UTC(year, monthIndex, 1));
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  // Convert JS Sunday=0..Saturday=6 into Monday=0..Sunday=6
  const leadingBlanks = (firstDay.getUTCDay() + 6) % 7;

  const cells: CalendarCell[] = [];
  for (let i = 0; i < leadingBlanks; i++) {
    cells.push({ dateKey: null, dayNumber: null });
  }

  const mm = String(monthIndex + 1).padStart(2, '0');
  for (let day = 1; day <= daysInMonth; day++) {
    const dd = String(day).padStart(2, '0');
    cells.push({
      dateKey: `${year}-${mm}-${dd}`,
      dayNumber: day,
    });
  }

  return cells;
}
