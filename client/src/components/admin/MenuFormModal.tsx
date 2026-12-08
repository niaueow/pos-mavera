import React, { RefObject, useId, useMemo, useRef, useState } from 'react';
import { AlertCircle, Loader, X } from 'lucide-react';
import { AdminMenuItem, AdminMenuPayload, MENU_CATEGORIES, MenuCategoryValue, MenuFormValues } from '../../types/menu';
import { ApiClientError } from '../../services/apiClient';
import { useDialogBehavior } from '../../hooks/useDialogBehavior';
import { useSessionGuard } from '../../hooks/useSessionGuard';
import {
  MENU_DESCRIPTION_MAX,
  MENU_FORM_FIELD_ORDER,
  MenuFormErrors,
  MenuFormField,
  createEmptyMenuForm,
  formatPriceInput,
  getChangedMenuFields,
  getDefaultSpiceLevel,
  isHttpsUrl,
  mapApiErrorsToForm,
  menuToFormValues,
  parsePriceInput,
  toMenuPayload,
  validateMenuForm,
} from '../../utils/menuForm';
import { Switch } from '../ui/Switch';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { MenuThumbnail } from './MenuThumbnail';

/** Largest number of digits accepted while typing a price (prevents float/exponent issues). */
const MAX_PRICE_DIGITS = 12;

/**
 * Add/edit menu dialog. Render it only while open (and give it a fresh `key`
 * per opening): its state is initialised from props on mount.
 */
interface MenuFormModalProps {
  /** `null` = create a new menu, otherwise edit this menu. */
  menu: AdminMenuItem | null;
  /** Element that opened the modal; focus returns there on close. */
  returnFocusRef: RefObject<HTMLElement>;
  onClose: () => void;
  /**
   * Persists the form. Receives the full payload (create) and only the changed
   * fields (edit). Must throw `ApiClientError` on failure so errors can be mapped.
   */
  onSubmit: (payload: AdminMenuPayload, changes: Partial<AdminMenuPayload>) => Promise<void>;
}

function hasErrors(errors: MenuFormErrors): boolean {
  return Object.values(errors).some(Boolean);
}

export const MenuFormModal: React.FC<MenuFormModalProps> = ({
  menu,
  returnFocusRef,
  onClose,
  onSubmit,
}) => {
  const isEdit = menu !== null;
  const baseId = useId();
  const fieldId = (field: MenuFormField) => `${baseId}-${field}`;
  const errorId = (field: MenuFormField) => `${baseId}-${field}-error`;
  const titleId = `${baseId}-title`;

  const containerRef = useRef<HTMLDivElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const [initialValues] = useState<MenuFormValues>(() =>
    menu ? menuToFormValues(menu) : createEmptyMenuForm()
  );
  const [values, setValues] = useState<MenuFormValues>(initialValues);
  const [errors, setErrors] = useState<MenuFormErrors>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [spiceTouched, setSpiceTouched] = useState(false);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  const handleSessionError = useSessionGuard();

  const isDirty = useMemo(
    () => JSON.stringify(values) !== JSON.stringify(initialValues),
    [values, initialValues]
  );

  // Edit mode: only changed fields are sent; nothing changed -> save disabled.
  const changedFields = useMemo(
    () => (menu ? getChangedMenuFields(menu, toMenuPayload(values)) : {}),
    [menu, values]
  );
  const hasChanges = !isEdit || Object.keys(changedFields).length > 0;

  const requestClose = () => {
    if (isSaving) return;
    if (isDirty) {
      setShowDiscardConfirm(true);
      return;
    }
    onClose();
  };

  useDialogBehavior({
    isOpen: true,
    containerRef,
    onEscape: requestClose,
    initialFocusRef: nameInputRef,
    returnFocusRef,
  });

  const focusFirstError = (fieldErrors: MenuFormErrors) => {
    const first = MENU_FORM_FIELD_ORDER.find((field) => fieldErrors[field]);
    if (!first) return;
    window.setTimeout(() => document.getElementById(fieldId(first))?.focus(), 0);
  };

  const setField = <K extends MenuFormField>(field: K, value: MenuFormValues[K]) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const handlePriceChange = (raw: string) => {
    const parsed = parsePriceInput(raw);
    if (parsed !== null && String(parsed).length > MAX_PRICE_DIGITS) return;
    setField('price', formatPriceInput(parsed));
  };

  const handleCategoryChange = (category: MenuCategoryValue) => {
    setValues((prev) => ({
      ...prev,
      category,
      // Spice default follows the category only for a new menu, until the admin touches it.
      has_spice_level:
        !isEdit && !spiceTouched ? getDefaultSpiceLevel(category) : prev.has_spice_level,
    }));
    if (errors.category) setErrors((prev) => ({ ...prev, category: undefined }));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSaving || !hasChanges) return;

    const clientErrors = validateMenuForm(values);
    setGeneralError(null);
    if (hasErrors(clientErrors)) {
      setErrors(clientErrors);
      focusFirstError(clientErrors);
      return;
    }

    setErrors({});
    setIsSaving(true);
    try {
      await onSubmit(toMenuPayload(values), changedFields);
    } catch (err) {
      if (handleSessionError(err)) return;
      if (err instanceof ApiClientError) {
        const { fieldErrors, generalErrors } = mapApiErrorsToForm(err.details);
        setErrors(fieldErrors);
        const banner = generalErrors.length > 0 ? generalErrors.join(' ') : null;
        setGeneralError(banner ?? (hasErrors(fieldErrors) ? null : err.message));
        focusFirstError(fieldErrors);
      } else {
        setGeneralError('Terjadi kesalahan saat menyimpan menu. Silakan coba lagi.');
      }
      setIsSaving(false);
    }
  };

  const describedBy = (field: MenuFormField, helperId?: string) =>
    [errors[field] ? errorId(field) : null, helperId].filter(Boolean).join(' ') || undefined;

  const inputClass = (field: MenuFormField) =>
    `w-full h-12 px-4 rounded-xl border bg-surface text-sm text-ink placeholder:text-ink-light transition-smooth focus:outline-none focus:ring-2 focus:ring-brand/40 ${
      errors[field] ? 'border-danger' : 'border-border focus:border-brand'
    }`;

  const renderFieldError = (field: MenuFormField) =>
    errors[field] ? (
      <p id={errorId(field)} className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-danger">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{errors[field]}</span>
      </p>
    ) : null;

  const trimmedImageUrl = values.image_url.trim();
  const showImagePreview = trimmedImageUrl !== '' && isHttpsUrl(trimmedImageUrl);
  const descriptionLength = values.description.trim().length;
  const imageHelperId = `${baseId}-image-helper`;
  const descriptionCounterId = `${baseId}-description-counter`;
  const availabilityHelperId = `${baseId}-availability-helper`;
  const spiceHelperId = `${baseId}-spice-helper`;

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-ink/50 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
        onClick={requestClose}
      >
        <div
          ref={containerRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          onClick={(e) => e.stopPropagation()}
          className="bg-surface w-full sm:max-w-[560px] max-h-[92vh] rounded-t-2xl sm:rounded-2xl border border-border shadow-modal flex flex-col overflow-hidden focus:outline-none"
        >
          {/* Header */}
          <div className="px-5 sm:px-6 py-4 border-b border-border flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-brand-strong">
                {isEdit ? 'Edit Menu' : 'Menu Baru'}
              </p>
              <h2 id={titleId} className="text-lg font-bold text-ink mt-0.5">
                {isEdit ? 'Edit Menu' : 'Tambah Menu Baru'}
              </h2>
            </div>
            <button
              type="button"
              onClick={requestClose}
              disabled={isSaving}
              className="w-11 h-11 shrink-0 rounded-full bg-surface-muted text-ink flex items-center justify-center hover:bg-border transition-smooth disabled:opacity-50"
              aria-label="Tutup"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form noValidate onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1">
            {/* Body */}
            <div className="px-5 sm:px-6 py-5 space-y-5 overflow-y-auto">
              {/* 1. Nama Menu */}
              <div>
                <label htmlFor={fieldId('name')} className="block text-xs font-bold text-ink mb-1.5">
                  Nama Menu <span className="text-danger" aria-hidden="true">*</span>
                </label>
                <input
                  ref={nameInputRef}
                  id={fieldId('name')}
                  type="text"
                  value={values.name}
                  onChange={(e) => setField('name', e.target.value)}
                  placeholder="Contoh: Ayam Geprek Keju"
                  autoComplete="off"
                  aria-required="true"
                  aria-invalid={!!errors.name}
                  aria-describedby={describedBy('name')}
                  className={inputClass('name')}
                />
                {renderFieldError('name')}
              </div>

              {/* 2–3. Harga + Kategori */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor={fieldId('price')} className="block text-xs font-bold text-ink mb-1.5">
                    Harga <span className="text-danger" aria-hidden="true">*</span>
                  </label>
                  <div
                    className={`flex h-12 rounded-xl border overflow-hidden bg-surface transition-smooth focus-within:ring-2 focus-within:ring-brand/40 ${
                      errors.price ? 'border-danger' : 'border-border focus-within:border-brand'
                    }`}
                  >
                    <span className="px-3.5 flex items-center bg-surface-muted border-r border-border text-sm font-bold text-ink">
                      Rp
                    </span>
                    <input
                      id={fieldId('price')}
                      type="text"
                      inputMode="numeric"
                      value={values.price}
                      onChange={(e) => handlePriceChange(e.target.value)}
                      placeholder="18.000"
                      autoComplete="off"
                      aria-required="true"
                      aria-invalid={!!errors.price}
                      aria-describedby={describedBy('price')}
                      className="flex-1 min-w-0 px-3 text-sm text-ink placeholder:text-ink-light bg-transparent focus:outline-none"
                    />
                  </div>
                  {renderFieldError('price')}
                </div>

                <div>
                  <label htmlFor={fieldId('category')} className="block text-xs font-bold text-ink mb-1.5">
                    Kategori
                  </label>
                  <select
                    id={fieldId('category')}
                    value={values.category}
                    onChange={(e) => handleCategoryChange(e.target.value as MenuCategoryValue)}
                    aria-invalid={!!errors.category}
                    aria-describedby={describedBy('category')}
                    className={`${inputClass('category')} font-semibold`}
                  >
                    {MENU_CATEGORIES.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </select>
                  {renderFieldError('category')}
                </div>
              </div>

              {/* 4. Foto URL */}
              <div>
                <label htmlFor={fieldId('image_url')} className="block text-xs font-bold text-ink mb-1.5">
                  Foto URL
                </label>
                <div className="flex items-center gap-3">
                  <input
                    id={fieldId('image_url')}
                    type="url"
                    inputMode="url"
                    value={values.image_url}
                    onChange={(e) => setField('image_url', e.target.value)}
                    placeholder="https://..."
                    autoComplete="off"
                    aria-invalid={!!errors.image_url}
                    aria-describedby={describedBy('image_url', imageHelperId)}
                    className={inputClass('image_url')}
                  />
                  {showImagePreview && (
                    <MenuThumbnail
                      url={trimmedImageUrl}
                      alt={`Pratinjau ${values.name.trim() || 'menu'}`}
                      sizeClass="w-12 h-12"
                    />
                  )}
                </div>
                {renderFieldError('image_url')}
                <p id={imageHelperId} className="mt-1.5 text-[11px] text-ink-muted">
                  Gunakan foto persegi agar hasil terbaik.
                </p>
              </div>

              {/* 5. Deskripsi */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor={fieldId('description')} className="block text-xs font-bold text-ink">
                    Deskripsi <span className="font-medium text-ink-muted">(opsional)</span>
                  </label>
                  <span
                    id={descriptionCounterId}
                    className={`text-[11px] font-semibold ${
                      descriptionLength > MENU_DESCRIPTION_MAX ? 'text-danger' : 'text-ink-muted'
                    }`}
                  >
                    {descriptionLength}/{MENU_DESCRIPTION_MAX}
                  </span>
                </div>
                <textarea
                  id={fieldId('description')}
                  rows={3}
                  value={values.description}
                  onChange={(e) => setField('description', e.target.value)}
                  placeholder="Contoh: Ayam crispy dengan sambal bawang dan keju leleh"
                  aria-invalid={!!errors.description}
                  aria-describedby={describedBy('description', descriptionCounterId)}
                  className={`w-full px-4 py-3 rounded-xl border bg-surface text-sm text-ink placeholder:text-ink-light resize-y transition-smooth focus:outline-none focus:ring-2 focus:ring-brand/40 ${
                    errors.description ? 'border-danger' : 'border-border focus:border-brand'
                  }`}
                />
                {renderFieldError('description')}
              </div>

              {/* 6. Status ketersediaan */}
              <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-surface-muted">
                <div className="min-w-0">
                  <p id={`${baseId}-availability-title`} className="text-sm font-bold text-ink">
                    Status ketersediaan
                  </p>
                  <p id={availabilityHelperId} className="text-[11px] text-ink-muted mt-0.5">
                    {values.is_available
                      ? 'Menu langsung tampil di katalog pelanggan'
                      : 'Menu tampil sebagai Habis dan tidak bisa dipesan'}
                  </p>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <Switch
                    id={fieldId('is_available')}
                    checked={values.is_available}
                    onChange={(next) => setField('is_available', next)}
                    aria-labelledby={`${baseId}-availability-title`}
                    aria-describedby={availabilityHelperId}
                  />
                  <span className="text-xs font-semibold text-ink-muted w-14">
                    {values.is_available ? 'Tersedia' : 'Habis'}
                  </span>
                </div>
              </div>

              {/* 7. Level pedas */}
              <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-surface-muted">
                <div className="min-w-0">
                  <p id={`${baseId}-spice-title`} className="text-sm font-bold text-ink">
                    Level pedas
                  </p>
                  <p id={spiceHelperId} className="text-[11px] text-ink-muted mt-0.5">
                    Pelanggan bisa memilih level pedas 0–5
                  </p>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <Switch
                    id={fieldId('has_spice_level')}
                    checked={values.has_spice_level}
                    onChange={(next) => {
                      setSpiceTouched(true);
                      setField('has_spice_level', next);
                    }}
                    aria-labelledby={`${baseId}-spice-title`}
                    aria-describedby={spiceHelperId}
                  />
                  <span className="text-xs font-semibold text-ink-muted w-14">
                    {values.has_spice_level ? 'Aktif' : 'Nonaktif'}
                  </span>
                </div>
              </div>
            </div>

            {/* General (non-field) error banner */}
            {generalError && (
              <div
                role="alert"
                className="mx-5 sm:mx-6 mb-3 flex items-start gap-2 p-3 rounded-xl bg-danger-surface border border-danger/20 text-xs font-semibold text-danger"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-px" aria-hidden="true" />
                <span>{generalError}</span>
              </div>
            )}

            {/* Footer */}
            <div className="px-5 sm:px-6 py-4 border-t border-border flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={requestClose}
                disabled={isSaving}
                className="min-h-[44px] px-5 rounded-xl border border-border bg-surface text-sm font-bold text-ink hover:bg-surface-muted transition-smooth disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSaving || !hasChanges}
                aria-busy={isSaving}
                className="min-h-[44px] px-5 rounded-xl bg-brand hover:bg-brand-hover text-ink text-sm font-extrabold transition-smooth flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSaving && <Loader className="w-4 h-4 animate-spin" aria-hidden="true" />}
                <span>{isEdit ? 'Simpan Perubahan' : 'Simpan Menu'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      <ConfirmDialog
        isOpen={showDiscardConfirm}
        title="Buang perubahan?"
        description="Perubahan yang belum disimpan akan hilang."
        confirmLabel="Buang"
        cancelLabel="Lanjut mengedit"
        variant="danger"
        onCancel={() => setShowDiscardConfirm(false)}
        onConfirm={() => {
          setShowDiscardConfirm(false);
          onClose();
        }}
      />
    </>
  );
};

export default MenuFormModal;
