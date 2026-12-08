import React, { RefObject, useId, useRef } from 'react';
import { Loader } from 'lucide-react';
import { useDialogBehavior } from '../../hooks/useDialogBehavior';

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  description: React.ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  variant?: 'danger' | 'primary';
  /** Shows a spinner and blocks closing while the confirmed action runs. */
  isConfirming?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  /** Element to focus after closing. Defaults to the element focused before opening. */
  returnFocusRef?: RefObject<HTMLElement>;
}

/**
 * Focused confirmation dialog (DESIGN.md 4.5). Initial focus is on the cancel
 * button so a destructive action is never triggered by an accidental Enter.
 */
export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Batal',
  variant = 'primary',
  isConfirming = false,
  onConfirm,
  onCancel,
  returnFocusRef,
}) => {
  const titleId = useId();
  const descriptionId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  const handleCancel = () => {
    if (!isConfirming) onCancel();
  };

  useDialogBehavior({
    isOpen,
    containerRef,
    onEscape: handleCancel,
    initialFocusRef: cancelRef,
    returnFocusRef,
  });

  if (!isOpen) return null;

  const confirmClass =
    variant === 'danger'
      ? 'bg-danger hover:bg-danger/90 text-white'
      : 'bg-brand hover:bg-brand-hover text-ink';

  return (
    <div
      className="fixed inset-0 z-[55] bg-ink/50 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={handleCancel}
    >
      <div
        ref={containerRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="bg-surface rounded-2xl border border-border shadow-modal p-6 max-w-sm w-full space-y-5 focus:outline-none"
      >
        <div className="space-y-1.5">
          <h3 id={titleId} className="text-base font-extrabold text-ink break-words">
            {title}
          </h3>
          <div id={descriptionId} className="text-xs text-ink-muted leading-relaxed">
            {description}
          </div>
        </div>

        <div className="flex gap-3">
          <button
            ref={cancelRef}
            type="button"
            onClick={handleCancel}
            disabled={isConfirming}
            className="flex-1 min-h-[44px] py-2.5 rounded-xl border border-border text-ink text-sm font-bold hover:bg-surface-muted transition-smooth disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isConfirming}
            className={`flex-1 min-h-[44px] py-2.5 rounded-xl text-sm font-extrabold transition-smooth flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed ${confirmClass}`}
          >
            {isConfirming && <Loader className="w-4 h-4 animate-spin" aria-hidden="true" />}
            <span>{confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default ConfirmDialog;
