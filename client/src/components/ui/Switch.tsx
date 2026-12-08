import React from 'react';

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  id?: string;
  /** Accessible name when there is no visible label linked via `aria-labelledby`. */
  'aria-label'?: string;
  'aria-labelledby'?: string;
  'aria-describedby'?: string;
}

/**
 * Accessible on/off switch (`role="switch"` + `aria-checked`).
 * Activates with click, Space and Enter (native button behavior).
 */
export const Switch: React.FC<SwitchProps> = ({
  checked,
  onChange,
  disabled = false,
  id,
  ...aria
}) => {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 border-transparent transition-smooth disabled:cursor-not-allowed disabled:opacity-60 ${
        checked ? 'bg-success' : 'bg-border-strong'
      }`}
      {...aria}
    >
      <span
        aria-hidden="true"
        className={`inline-block h-6 w-6 rounded-full bg-surface shadow-subtle transition-transform duration-150 ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );
};

export default Switch;
