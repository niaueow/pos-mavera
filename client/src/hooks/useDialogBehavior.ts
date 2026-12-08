import { RefObject, useEffect, useRef } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

// Stack of open dialogs so that only the top-most one reacts to Esc / Tab
// (e.g. "Buang perubahan?" confirm opened on top of the menu form modal).
const dialogStack: symbol[] = [];

// Body scroll lock shared by all open dialogs/drawers.
let scrollLockCount = 0;
let previousBodyOverflow = '';

function lockBodyScroll() {
  if (scrollLockCount === 0) {
    previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  scrollLockCount += 1;
}

function unlockBodyScroll() {
  scrollLockCount = Math.max(0, scrollLockCount - 1);
  if (scrollLockCount === 0) {
    document.body.style.overflow = previousBodyOverflow;
  }
}

function getFocusable(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true'
  );
}

interface DialogBehaviorOptions {
  isOpen: boolean;
  containerRef: RefObject<HTMLElement>;
  /** Called when Esc is pressed while this dialog is the top-most one. */
  onEscape: () => void;
  /** Element to focus when the dialog opens. Defaults to the first focusable element. */
  initialFocusRef?: RefObject<HTMLElement>;
  /** Element to focus when the dialog closes. Defaults to the element focused before opening. */
  returnFocusRef?: RefObject<HTMLElement>;
}

/**
 * Shared accessibility behavior for modal dialogs and drawers (no dependency):
 * - moves focus into the dialog on open and restores it on close,
 * - traps Tab / Shift+Tab inside the dialog,
 * - closes the top-most dialog on Esc,
 * - locks body scroll while at least one dialog is open.
 */
export function useDialogBehavior({
  isOpen,
  containerRef,
  onEscape,
  initialFocusRef,
  returnFocusRef,
}: DialogBehaviorOptions): void {
  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;

  useEffect(() => {
    if (!isOpen) return;

    const id = Symbol('dialog');
    dialogStack.push(id);
    lockBodyScroll();

    const previouslyFocused = document.activeElement as HTMLElement | null;
    const returnTarget = returnFocusRef?.current ?? previouslyFocused;

    const focusTimer = window.setTimeout(() => {
      const container = containerRef.current;
      if (!container) return;
      const target = initialFocusRef?.current ?? getFocusable(container)[0] ?? container;
      target.focus();
    }, 0);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (dialogStack[dialogStack.length - 1] !== id) return;
      const container = containerRef.current;
      if (!container) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onEscapeRef.current();
        return;
      }

      if (event.key === 'Tab') {
        const focusable = getFocusable(container);
        if (focusable.length === 0) {
          event.preventDefault();
          container.focus();
          return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;
        if (event.shiftKey && (active === first || !container.contains(active))) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && (active === last || !container.contains(active))) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleKeyDown);
      const index = dialogStack.indexOf(id);
      if (index !== -1) dialogStack.splice(index, 1);
      unlockBodyScroll();
      if (returnTarget && returnTarget.isConnected) {
        returnTarget.focus();
      }
    };
    // Refs are stable and onEscape is read through a ref; re-run only when the open state changes.
  }, [isOpen]);
}
