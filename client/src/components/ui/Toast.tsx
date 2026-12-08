import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';

export type ToastVariant = 'success' | 'error';

export interface ToastMessage {
  id: number;
  message: string;
  variant: ToastVariant;
}

const TOAST_DURATION_MS = 3000;

/**
 * Lightweight toast state (no dependency). Each toast disappears by itself
 * after 3 seconds. Render the returned `toasts` with <ToastViewport />.
 */
export function useToasts() {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, number>());

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
    const timer = timers.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const showToast = useCallback(
    (message: string, variant: ToastVariant = 'success') => {
      const id = nextId.current++;
      setToasts((prev) => [...prev, { id, message, variant }]);
      timers.current.set(
        id,
        window.setTimeout(() => dismissToast(id), TOAST_DURATION_MS)
      );
    },
    [dismissToast]
  );

  useEffect(() => {
    const activeTimers = timers.current;
    return () => {
      activeTimers.forEach((timer) => window.clearTimeout(timer));
      activeTimers.clear();
    };
  }, []);

  return { toasts, showToast, dismissToast };
}

interface ToastViewportProps {
  toasts: ToastMessage[];
  onDismiss: (id: number) => void;
}

/** Fixed corner stack. The live region is always mounted so screen readers announce new toasts. */
export const ToastViewport: React.FC<ToastViewportProps> = ({ toasts, onDismiss }) => {
  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="fixed z-[60] bottom-4 right-4 left-4 sm:left-auto flex flex-col items-stretch sm:items-end gap-2 pointer-events-none"
    >
      {toasts.map((toast) => {
        const isError = toast.variant === 'error';
        const Icon = isError ? AlertCircle : CheckCircle2;
        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-start gap-2.5 w-full sm:w-auto sm:max-w-sm px-4 py-3 rounded-xl border shadow-elevated text-sm font-semibold ${
              isError
                ? 'bg-danger-surface border-danger/30 text-danger'
                : 'bg-surface border-border text-ink'
            }`}
          >
            <Icon
              className={`w-4 h-4 mt-0.5 shrink-0 ${isError ? 'text-danger' : 'text-success'}`}
              aria-hidden="true"
            />
            <span className="flex-1 min-w-0 break-words">{toast.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="shrink-0 -mr-1 p-0.5 rounded text-ink-muted hover:text-ink"
              aria-label="Tutup notifikasi"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
