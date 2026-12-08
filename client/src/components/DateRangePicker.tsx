import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  buildCalendarMonthGrid,
  CALENDAR_WEEKDAYS_ID,
  formatIndonesianMonthYear,
  formatIndonesianShortDate,
} from '../utils/wibDate';

interface DateRangePickerProps {
  from: string; // 'YYYY-MM-DD'
  to: string; // 'YYYY-MM-DD'
  onApply: (from: string, to: string) => void;
}

export const DateRangePicker: React.FC<DateRangePickerProps> = ({ from, to, onApply }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [draftFrom, setDraftFrom] = useState(from);
  const [draftTo, setDraftTo] = useState(to);
  const [selectingEnd, setSelectingEnd] = useState(false);

  const [viewYear, setViewYear] = useState(() => Number(from.split('-')[0]));
  const [viewMonth, setViewMonth] = useState(() => Number(from.split('-')[1]) - 1);

  // Sync draft when parent changes from/to (e.g. via quick preset)
  useEffect(() => {
    setDraftFrom(from);
    setDraftTo(to);
    setSelectingEnd(false);
    const [y, m] = from.split('-').map(Number);
    if (!Number.isNaN(y) && !Number.isNaN(m)) {
      setViewYear(y);
      setViewMonth(m - 1);
    }
  }, [from, to]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  const calendarCells = useMemo(
    () => buildCalendarMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSelectDay = (dateKey: string) => {
    if (!selectingEnd) {
      setDraftFrom(dateKey);
      setDraftTo(dateKey);
      setSelectingEnd(true);
    } else {
      if (dateKey < draftFrom) {
        setDraftTo(draftFrom);
        setDraftFrom(dateKey);
      } else {
        setDraftTo(dateKey);
      }
      setSelectingEnd(false);
    }
  };

  const handleApply = () => {
    onApply(draftFrom, draftTo);
    setIsOpen(false);
  };

  return (
    <div className="relative">
      {/* Trigger Button (matches UI mockup) */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        className="flex items-center gap-3 bg-surface border border-border hover:border-border-strong rounded-2xl px-3.5 py-2 shadow-subtle transition-smooth text-left"
      >
        <Calendar className="w-4 h-4 text-ink shrink-0" />
        <div className="flex items-center gap-2.5">
          <div className="leading-tight">
            <span className="block text-[10px] text-ink-muted font-medium">Dari Tanggal</span>
            <span className="block text-xs font-bold text-ink whitespace-nowrap">
              {formatIndonesianShortDate(from)}
            </span>
          </div>
          <span className="text-ink-light text-xs select-none">—</span>
          <div className="leading-tight">
            <span className="block text-[10px] text-ink-muted font-medium">Sampai Tanggal</span>
            <span className="block text-xs font-bold text-ink whitespace-nowrap">
              {formatIndonesianShortDate(to)}
            </span>
          </div>
        </div>
        <ChevronDown
          className={`w-4 h-4 text-ink-muted ml-1 shrink-0 transition-transform ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {/* Dim Backdrop + Calendar Popover (matches Screenshot 2) */}
      {isOpen && (
        <>
          <div
            className="fixed inset-0 z-30 bg-ink/30 backdrop-blur-[1px]"
            onClick={() => setIsOpen(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-label="Pilih rentang tanggal"
            className="absolute left-0 top-full mt-2 z-40 w-[308px] bg-surface rounded-2xl border border-border shadow-modal p-4 space-y-4"
          >
            {/* Month Navigation Header */}
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={handlePrevMonth}
                className="w-8 h-8 rounded-xl border border-border/70 flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-muted transition-smooth"
                aria-label="Bulan sebelumnya"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-sm font-extrabold text-ink">
                {formatIndonesianMonthYear(viewYear, viewMonth)}
              </span>
              <button
                type="button"
                onClick={handleNextMonth}
                className="w-8 h-8 rounded-xl border border-border/70 flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-muted transition-smooth"
                aria-label="Bulan berikutnya"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Weekday Headers */}
            <div className="grid grid-cols-7 text-center">
              {CALENDAR_WEEKDAYS_ID.map((day) => (
                <span
                  key={day}
                  className="text-[11px] font-semibold text-ink-muted py-1 select-none"
                >
                  {day}
                </span>
              ))}
            </div>

            {/* Calendar Day Grid */}
            <div className="grid grid-cols-7 gap-y-1 text-center">
              {calendarCells.map((cell, idx) => {
                if (!cell.dateKey || cell.dayNumber === null) {
                  return <div key={`blank-${idx}`} className="h-9" />;
                }

                const isStart = cell.dateKey === draftFrom;
                const isEnd = cell.dateKey === draftTo;
                const isEndpoint = isStart || isEnd;
                const isInRange = cell.dateKey > draftFrom && cell.dateKey < draftTo;

                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    onClick={() => handleSelectDay(cell.dateKey!)}
                    className={`h-9 w-9 mx-auto flex items-center justify-center text-xs transition-smooth ${
                      isEndpoint
                        ? 'bg-brand text-ink font-extrabold rounded-xl shadow-subtle'
                        : isInRange
                          ? 'bg-[#FFF6D6] text-ink font-semibold rounded-lg'
                          : 'text-ink font-medium hover:bg-surface-muted rounded-xl'
                    }`}
                  >
                    {cell.dayNumber}
                  </button>
                );
              })}
            </div>

            {/* Selection preview hint */}
            <div className="flex items-center justify-between text-[11px] text-ink-muted px-1">
              <span>
                {draftFrom === draftTo
                  ? formatIndonesianShortDate(draftFrom)
                  : `${formatIndonesianShortDate(draftFrom)} – ${formatIndonesianShortDate(draftTo)}`}
              </span>
              {selectingEnd && (
                <span className="text-[#946C00] font-semibold">Pilih tanggal akhir</span>
              )}
            </div>

            {/* Apply Button */}
            <button
              type="button"
              onClick={handleApply}
              className="w-full py-3 rounded-full bg-brand hover:bg-brand-hover text-ink text-xs font-extrabold shadow-subtle transition-smooth active:scale-[0.99]"
            >
              Terapkan Tanggal
            </button>
          </div>
        </>
      )}
    </div>
  );
};
