import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ChevronDown, Filter, Plus, Search, ShieldAlert, UtensilsCrossed, X } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useSessionGuard } from '../../hooks/useSessionGuard';
import { ApiClientError } from '../../services/apiClient';
import { createMenu, deleteMenu, getAdminMenus, updateMenu } from '../../services/adminMenuService';
import { AdminMenuItem, AdminMenuPayload, MENU_CATEGORIES } from '../../types/menu';
import { MenuCategoryFilter, filterMenus, formatRelativeUpdated } from '../../utils/menuForm';
import { MenuTable, MenuTableSkeleton } from '../../components/admin/MenuTable';
import { MenuFormModal } from '../../components/admin/MenuFormModal';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { ToastViewport, useToasts } from '../../components/ui/Toast';

type LoadStatus = 'loading' | 'ready' | 'error' | 'forbidden';

const RELATIVE_TIME_REFRESH_MS = 30_000;

function sortMenus(list: AdminMenuItem[]): AdminMenuItem[] {
  return [...list].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'id'));
}

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof ApiClientError ? err.message : fallback;
}

/** /admin/menus: menu management for ADMIN and OWNER. */
export const AdminMenuPage: React.FC = () => {
  const { token } = useAuth();
  const handleSessionError = useSessionGuard();
  const { toasts, showToast, dismissToast } = useToasts();

  const [menus, setMenus] = useState<AdminMenuItem[]>([]);
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lastFetchedAt, setLastFetchedAt] = useState<Date | null>(null);
  const [now, setNow] = useState<Date>(new Date());

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<MenuCategoryFilter>('Semua');

  const [togglingIds, setTogglingIds] = useState<ReadonlySet<number>>(new Set());
  // `key` gives the modal a fresh mount (and fresh form state) on every opening.
  const [formState, setFormState] = useState<{ key: number; menu: AdminMenuItem | null } | null>(
    null
  );
  const [deleteTarget, setDeleteTarget] = useState<AdminMenuItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Element that opened the modal/dialog, so focus can return to it on close.
  const returnFocusRef = useRef<HTMLElement | null>(null);

  const loadMenus = useCallback(async () => {
    if (!token) return;
    setStatus('loading');
    setLoadError(null);
    try {
      const res = await getAdminMenus(token);
      setMenus(sortMenus(res.data));
      setLastFetchedAt(new Date());
      setNow(new Date());
      setStatus('ready');
    } catch (err) {
      if (handleSessionError(err)) return;
      if (err instanceof ApiClientError && err.statusCode === 403) {
        setStatus('forbidden');
        return;
      }
      setLoadError(errorMessage(err, 'Gagal memuat daftar menu.'));
      setStatus('error');
    }
  }, [token, handleSessionError]);

  useEffect(() => {
    loadMenus();
  }, [loadMenus]);

  // Refresh the "Diperbarui ..." label.
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), RELATIVE_TIME_REFRESH_MS);
    return () => clearInterval(timer);
  }, []);

  const filteredMenus = useMemo(() => filterMenus(menus, search, category), [menus, search, category]);

  const clearFilters = () => {
    setSearch('');
    setCategory('Semua');
  };

  // ── Availability toggle (optimistic) ─────────────────────────────────────
  const handleToggleAvailability = async (menu: AdminMenuItem, next: boolean) => {
    if (!token || togglingIds.has(menu.id)) return;

    const previous = menu.is_available;
    setMenus((prev) => prev.map((m) => (m.id === menu.id ? { ...m, is_available: next } : m)));
    setTogglingIds((prev) => new Set(prev).add(menu.id));

    try {
      const res = await updateMenu(token, menu.id, { is_available: next });
      setMenus((prev) => prev.map((m) => (m.id === menu.id ? res.data : m)));
      showToast(`'${res.data.name}' ditandai ${res.data.is_available ? 'Tersedia' : 'Habis'}`);
    } catch (err) {
      if (handleSessionError(err)) return;
      setMenus((prev) => prev.map((m) => (m.id === menu.id ? { ...m, is_available: previous } : m)));
      showToast(
        `Gagal mengubah stok '${menu.name}'. ${errorMessage(err, 'Silakan coba lagi.')}`,
        'error'
      );
    } finally {
      setTogglingIds((prev) => {
        const nextSet = new Set(prev);
        nextSet.delete(menu.id);
        return nextSet;
      });
    }
  };

  // ── Create / edit ────────────────────────────────────────────────────────
  const openCreateForm = (trigger: HTMLElement) => {
    returnFocusRef.current = trigger;
    setFormState({ key: Date.now(), menu: null });
  };

  const openEditForm = (menu: AdminMenuItem, trigger: HTMLElement) => {
    returnFocusRef.current = trigger;
    setFormState({ key: Date.now(), menu });
  };

  const closeForm = () => setFormState(null);

  /** Errors are re-thrown so the modal can map them to fields. */
  const handleFormSubmit = async (payload: AdminMenuPayload, changes: Partial<AdminMenuPayload>) => {
    if (!token) return;
    const editing = formState?.menu ?? null;

    if (editing) {
      const res = await updateMenu(token, editing.id, changes);
      setMenus((prev) => sortMenus(prev.map((m) => (m.id === editing.id ? res.data : m))));
      closeForm();
      showToast('Perubahan disimpan');
    } else {
      const res = await createMenu(token, payload);
      setMenus((prev) => sortMenus([...prev, res.data]));
      closeForm();
      showToast('Menu ditambahkan');
    }
  };

  // ── Delete ───────────────────────────────────────────────────────────────
  const openDeleteConfirm = (menu: AdminMenuItem, trigger: HTMLElement) => {
    returnFocusRef.current = trigger;
    setDeleteTarget(menu);
  };

  const handleConfirmDelete = async () => {
    if (!token || !deleteTarget) return;
    const target = deleteTarget;
    setIsDeleting(true);
    try {
      await deleteMenu(token, target.id);
      setMenus((prev) => prev.filter((m) => m.id !== target.id));
      showToast(`'${target.name}' dihapus`);
    } catch (err) {
      if (handleSessionError(err)) return;
      showToast(`Gagal menghapus '${target.name}'. ${errorMessage(err, 'Silakan coba lagi.')}`, 'error');
    } finally {
      setIsDeleting(false);
      setDeleteTarget(null);
    }
  };

  // ── Render helpers ───────────────────────────────────────────────────────
  const renderListBody = () => {
    if (status === 'loading') return <MenuTableSkeleton />;

    if (status === 'forbidden') {
      return (
        <div className="p-10 text-center space-y-2" role="alert">
          <ShieldAlert className="w-8 h-8 text-danger mx-auto" aria-hidden="true" />
          <p className="text-sm font-extrabold text-ink">Akses ditolak</p>
          <p className="text-xs text-ink-muted">Halaman ini hanya untuk Admin dan Owner.</p>
        </div>
      );
    }

    if (status === 'error') {
      return (
        <div className="p-10 text-center space-y-3" role="alert">
          <AlertCircle className="w-8 h-8 text-danger mx-auto" aria-hidden="true" />
          <p className="text-sm font-bold text-ink">{loadError}</p>
          <button
            type="button"
            onClick={loadMenus}
            className="min-h-[44px] px-5 rounded-xl border border-border bg-surface text-sm font-bold text-ink hover:bg-surface-muted transition-smooth"
          >
            Coba lagi
          </button>
        </div>
      );
    }

    if (menus.length === 0) {
      return (
        <div className="p-10 text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-brand-subtle flex items-center justify-center mx-auto">
            <UtensilsCrossed className="w-6 h-6 text-ink" aria-hidden="true" />
          </div>
          <p className="text-sm font-extrabold text-ink">Belum ada menu</p>
          <p className="text-xs text-ink-muted">Tambahkan menu pertama agar tampil di katalog pelanggan.</p>
          <button
            type="button"
            onClick={(e) => openCreateForm(e.currentTarget)}
            className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-brand hover:bg-brand-hover text-ink text-sm font-extrabold transition-smooth"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Tambah Menu Baru
          </button>
        </div>
      );
    }

    if (filteredMenus.length === 0) {
      const query = search.trim();
      return (
        <div className="p-10 text-center space-y-3">
          <p className="text-sm font-bold text-ink break-words">
            {query
              ? `Tidak ada menu yang cocok dengan '${query}'`
              : `Tidak ada menu di kategori '${category}'`}
          </p>
          <button
            type="button"
            onClick={clearFilters}
            className="min-h-[44px] px-5 rounded-xl border border-border bg-surface text-sm font-bold text-ink hover:bg-surface-muted transition-smooth"
          >
            {query ? 'Hapus pencarian' : 'Tampilkan semua'}
          </button>
        </div>
      );
    }

    return (
      <MenuTable
        menus={filteredMenus}
        togglingIds={togglingIds}
        onToggleAvailability={handleToggleAvailability}
        onEdit={openEditForm}
        onDelete={openDeleteConfirm}
      />
    );
  };

  return (
    <main className="flex-1 p-4 sm:p-6 space-y-5 max-w-[1400px] w-full mx-auto">
      {/* Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center gap-3">
        <div className="flex flex-col sm:flex-row gap-3 flex-1">
          <div className="relative flex-1 md:max-w-sm">
            <Search
              className="w-4 h-4 text-ink-muted absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama menu..."
              aria-label="Cari nama menu"
              className="w-full h-12 pl-11 pr-10 rounded-xl border-2 border-border bg-surface text-sm text-ink placeholder:text-ink-light focus:outline-none focus:border-brand transition-smooth [&::-webkit-search-cancel-button]:hidden"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-ink-muted hover:text-ink"
                aria-label="Hapus pencarian"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="relative sm:w-48">
            <Filter
              className="w-4 h-4 text-ink absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as MenuCategoryFilter)}
              aria-label="Filter kategori"
              className="w-full h-12 pl-10 pr-10 rounded-xl border-2 border-border bg-surface text-sm font-medium text-ink appearance-none cursor-pointer focus:outline-none focus:border-brand transition-smooth"
            >
              <option value="Semua">Semua</option>
              {MENU_CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
            <ChevronDown
              className="w-4 h-4 text-ink absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={(e) => openCreateForm(e.currentTarget)}
          disabled={status === 'forbidden'}
          className="w-full md:w-auto md:ml-auto h-12 px-5 rounded-xl bg-brand hover:bg-brand-hover text-ink text-sm font-extrabold flex items-center justify-center gap-2 shadow-subtle transition-smooth active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Tambah Menu Baru
        </button>
      </div>

      {/* Daftar Menu card */}
      <section
        aria-labelledby="daftar-menu-title"
        className="bg-surface rounded-2xl border-2 border-border overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-border flex items-start justify-between gap-4">
          <div>
            <h2 id="daftar-menu-title" className="text-base font-bold text-ink">
              Daftar Menu
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              {status === 'ready' ? `${menus.length} menu terdaftar` : ' '}
            </p>
          </div>
          {lastFetchedAt && status === 'ready' && (
            <p className="text-[11px] text-ink-muted mt-1 whitespace-nowrap">
              Diperbarui {formatRelativeUpdated(lastFetchedAt, now)}
            </p>
          )}
        </div>

        {renderListBody()}
      </section>

      {formState && (
        <MenuFormModal
          key={formState.key}
          menu={formState.menu}
          returnFocusRef={returnFocusRef}
          onClose={closeForm}
          onSubmit={handleFormSubmit}
        />
      )}

      <ConfirmDialog
        isOpen={deleteTarget !== null}
        title={deleteTarget ? `Hapus '${deleteTarget.name}'?` : ''}
        description="Menu tidak akan tampil lagi di katalog pelanggan. Riwayat pesanan yang memuat menu ini tetap tersimpan."
        confirmLabel="Hapus"
        cancelLabel="Batal"
        variant="danger"
        isConfirming={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
        returnFocusRef={returnFocusRef}
      />

      <ToastViewport toasts={toasts} onDismiss={dismissToast} />
    </main>
  );
};

export default AdminMenuPage;
