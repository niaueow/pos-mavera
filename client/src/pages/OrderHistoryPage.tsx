import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  BarChart3,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  FileText,
  History,
  Loader,
  LogOut,
  Phone,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import {
  ActiveOrder,
  formatTableLabel,
  getActiveOrders,
  getOrderById,
  getOrderHistory,
  getOrderStatusMeta,
  getPaymentStatusMeta,
  OrderHistorySummary,
} from '../services/internalOrderService';
import { ApiClientError } from '../services/apiClient';
import { formatIDR } from '../utils/currency';
import { DateRangePicker } from '../components/DateRangePicker';
import {
  detectActivePreset,
  formatIndonesianClockWib,
  formatIndonesianPeriodLabel,
  formatWibDateTimeFull,
  formatWibOrderTime,
  getHistoryPresetRange,
  HistoryDatePreset,
} from '../utils/wibDate';

const PAGE_LIMIT = 20;

const PRESET_TABS: ReadonlyArray<{ id: HistoryDatePreset; label: string }> = [
  { id: 'today', label: 'Hari Ini' },
  { id: '7d', label: '7 Hari' },
  { id: 'month', label: 'Bulan Ini' },
];

const ORDER_STATUS_OPTIONS = [
  { value: 'ALL', label: 'Semua Status' },
  { value: 'COMPLETED', label: 'Selesai' },
  { value: 'RECEIVED', label: 'Diterima' },
  { value: 'PREPARING', label: 'Sedang Dimasak' },
  { value: 'READY', label: 'Siap Diambil' },
  { value: 'PENDING_PAYMENT', label: 'Menunggu Bayar' },
  { value: 'CANCELLED', label: 'Dibatalkan' },
] as const;

const PAYMENT_STATUS_OPTIONS = [
  { value: 'ALL', label: 'Semua Pembayaran' },
  { value: 'PAID', label: 'Lunas' },
  { value: 'PENDING', label: 'Menunggu' },
  { value: 'EXPIRED', label: 'Kedaluwarsa' },
  { value: 'FAILED', label: 'Gagal' },
  { value: 'CANCELLED', label: 'Dibatalkan' },
] as const;

const ORDER_TYPE_OPTIONS = [
  { value: 'ALL', label: 'Semua Layanan' },
  { value: 'DINE_IN', label: 'Dine-in' },
  { value: 'TAKEAWAY', label: 'Takeaway' },
] as const;

function buildPaginationItems(currentPage: number, totalPages: number): (number | 'ellipsis')[] {
  if (totalPages <= 1) return [1];
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages: (number | 'ellipsis')[] = [1];
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);
  if (start > 2) pages.push('ellipsis');
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < totalPages - 1) pages.push('ellipsis');
  pages.push(totalPages);
  return pages;
}

export const OrderHistoryPage: React.FC = () => {
  const { user, token, logout } = useAuth();
  const navigate = useNavigate();

  const initialRange = useMemo(() => getHistoryPresetRange('today'), []);

  // Filter states
  const [fromDate, setFromDate] = useState<string>(initialRange.from);
  const [toDate, setToDate] = useState<string>(initialRange.to);
  const [orderStatus, setOrderStatus] = useState<string>('ALL');
  const [paymentStatus, setPaymentStatus] = useState<string>('ALL');
  const [orderType, setOrderType] = useState<string>('ALL');
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [page, setPage] = useState<number>(1);

  // Data states
  const [orders, setOrders] = useState<ActiveOrder[]>([]);
  const [summary, setSummary] = useState<OrderHistorySummary>({
    total_transactions: 0,
    total_amount: 0,
  });
  const [totalItems, setTotalItems] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(0);
  const [activeOrderCount, setActiveOrderCount] = useState<number>(0);

  // UI states
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState<Date>(() => new Date());

  // Detail modal state (GET /api/v1/staff/orders/:id)
  const [selectedOrder, setSelectedOrder] = useState<ActiveOrder | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState<boolean>(false);

  const activePreset = useMemo(
    () => detectActivePreset(fromDate, toDate),
    [fromDate, toDate]
  );

  const isMultiDay = fromDate !== toDate;
  const hasSecondaryFilters =
    orderStatus !== 'ALL' || paymentStatus !== 'ALL' || orderType !== 'ALL' || debouncedSearch !== '';

  // Live WIB clock (updates every 30s)
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  // Debounce search query (300ms) and reset to page 1
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Fetch active order count for sidebar badge
  useEffect(() => {
    if (!token) return;
    let isMounted = true;
    const loadActiveBadge = async () => {
      try {
        const res = await getActiveOrders(token);
        if (isMounted) setActiveOrderCount(res.data.length);
      } catch {
        // Non-critical sidebar badge
      }
    };
    loadActiveBadge();
    const interval = setInterval(loadActiveBadge, 30000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [token]);

  const loadHistory = useCallback(
    async (silent = false) => {
      if (!token) return;
      if (!silent) setIsRefreshing(true);
      setError(null);

      try {
        const res = await getOrderHistory(token, {
          from: fromDate,
          to: toDate,
          order_status: orderStatus,
          payment_status: paymentStatus,
          order_type: orderType,
          search: debouncedSearch,
          page,
          limit: PAGE_LIMIT,
        });

        setOrders(res.data.orders);
        setSummary(res.data.summary);
        setTotalItems(res.meta?.total_items ?? res.data.summary.total_transactions);
        setTotalPages(res.meta?.total_pages ?? 0);
      } catch (err) {
        if (err instanceof ApiClientError && err.statusCode === 401) {
          logout();
          navigate('/staff/login', { replace: true });
          return;
        }
        const message =
          err instanceof ApiClientError
            ? err.message
            : 'Gagal memuat riwayat transaksi. Silakan coba lagi.';
        setError(message);
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [token, fromDate, toDate, orderStatus, paymentStatus, orderType, debouncedSearch, page, logout, navigate]
  );

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleSelectPreset = (preset: HistoryDatePreset) => {
    const range = getHistoryPresetRange(preset);
    setFromDate(range.from);
    setToDate(range.to);
    setPage(1);
  };

  const handleApplyDateRange = (newFrom: string, newTo: string) => {
    setFromDate(newFrom);
    setToDate(newTo);
    setPage(1);
  };

  const handleResetFilters = () => {
    setOrderStatus('ALL');
    setPaymentStatus('ALL');
    setOrderType('ALL');
    setSearchInput('');
    setDebouncedSearch('');
    setPage(1);
  };

  const handleOpenDetail = async (order: ActiveOrder) => {
    setSelectedOrder(order);
    if (!token) return;
    setIsLoadingDetail(true);
    try {
      const res = await getOrderById(token, order.id);
      setSelectedOrder(res.data);
    } catch {
      // Keep already loaded summary data if detail request fails
    } finally {
      setIsLoadingDetail(false);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/staff/login', { replace: true });
  };

  // Role-based sidebar display (Admin & Owner, plus Staff)
  const canManageMenu = user?.role === 'ADMIN' || user?.role === 'OWNER';
  const canViewReports = user?.role === 'OWNER';
  const roleBadgeLabel =
    user?.role === 'OWNER' ? 'OWNER' : user?.role === 'ADMIN' ? 'ADMIN' : 'STAFF';
  const roleDisplay =
    user?.role === 'OWNER' ? 'Owner' : user?.role === 'ADMIN' ? 'Admin' : 'Kasir / Dapur';

  const userInitials = user?.name
    ? user.name
        .split(' ')
        .map((part) => part[0])
        .join('')
        .substring(0, 2)
        .toUpperCase()
    : 'MV';

  const startItemIndex = totalItems === 0 ? 0 : (page - 1) * PAGE_LIMIT + 1;
  const endItemIndex = Math.min(page * PAGE_LIMIT, totalItems);
  const paginationItems = buildPaginationItems(page, totalPages);

  return (
    <div className="min-h-screen bg-[#FAF9F5] flex font-sans text-ink">
      {/* ── Left Sidebar (matches UI mockup, role-aware for Admin & Owner) ── */}
      <aside className="hidden md:flex md:w-60 lg:w-64 bg-surface border-r border-border flex-col justify-between shrink-0 select-none">
        <div className="p-4 space-y-6">
          {/* Brand Header */}
          <div className="flex items-center gap-3 px-2 pt-1">
            <div className="w-10 h-10 rounded-xl bg-brand flex items-center justify-center text-ink font-extrabold text-sm shadow-subtle">
              MG
            </div>
            <div className="leading-tight">
              <span className="block text-base font-extrabold text-ink">Mavera</span>
              <span className="block text-[10px] font-bold text-ink-muted uppercase tracking-wider">
                {roleBadgeLabel}
              </span>
            </div>
          </div>

          {/* Navigation Menu */}
          <nav className="space-y-1" aria-label="Menu navigasi utama">
            <button
              type="button"
              onClick={() => navigate('/staff/orders')}
              className="w-full flex items-center justify-between px-3.5 py-3 rounded-2xl text-ink-muted hover:text-ink hover:bg-surface-muted font-medium text-sm transition-smooth"
            >
              <span className="flex items-center gap-3">
                <Receipt className="w-4 h-4" />
                <span>Pesanan</span>
              </span>
              {activeOrderCount > 0 && (
                <span className="min-w-[24px] h-6 px-1.5 rounded-full bg-brand text-ink text-xs font-extrabold flex items-center justify-center">
                  {activeOrderCount}
                </span>
              )}
            </button>

            {canManageMenu && (
              <div
                className="w-full flex items-center gap-3 px-3.5 py-3 rounded-2xl text-ink-muted text-sm font-medium opacity-70 cursor-default"
                title="Kelola Menu (Phase 2)"
              >
                <SlidersHorizontal className="w-4 h-4" />
                <span>Kelola Menu</span>
              </div>
            )}

            {/* Active Riwayat Item with left yellow accent bar */}
            <div className="relative">
              <span
                className="absolute -left-4 top-2 bottom-2 w-1 rounded-r-full bg-brand"
                aria-hidden="true"
              />
              <button
                type="button"
                aria-current="page"
                onClick={() => loadHistory()}
                className="w-full flex items-center gap-3 px-3.5 py-3 rounded-2xl bg-[#FFF6D6] text-ink font-bold text-sm transition-smooth"
              >
                <History className="w-4 h-4 text-ink" />
                <span>Riwayat</span>
              </button>
            </div>

            {canViewReports && (
              <button
                type="button"
                onClick={() => navigate('/owner/reports')}
                className="w-full flex items-center gap-3 px-3.5 py-3 rounded-2xl text-ink-muted hover:text-ink hover:bg-surface-muted font-medium text-sm transition-smooth"
              >
                <BarChart3 className="w-4 h-4" />
                <span>Laporan</span>
              </button>
            )}
          </nav>
        </div>

        {/* Bottom User Profile & Logout */}
        <div className="p-4 border-t border-border space-y-2">
          <div className="flex items-center justify-between p-2.5 rounded-2xl bg-surface-muted border border-border/60">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-brand text-ink font-extrabold text-xs flex items-center justify-center shrink-0">
                {userInitials}
              </div>
              <div className="min-w-0 leading-tight">
                <p className="text-xs font-bold text-ink truncate">
                  {user?.name || 'Staf Mavera'}
                </p>
                <p className="text-[11px] text-ink-muted truncate">{roleDisplay}</p>
              </div>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-ink-muted shrink-0" />
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-ink-muted hover:text-danger hover:bg-danger-surface/50 transition-smooth"
          >
            <LogOut className="w-4 h-4" />
            <span>Keluar</span>
          </button>
        </div>
      </aside>

      {/* ── Main Content Area ─────────────────────────────────────────── */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-20 bg-surface border-b border-border px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="md:hidden w-8 h-8 rounded-lg bg-brand flex items-center justify-center text-ink font-extrabold text-xs">
              MG
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-ink">Riwayat Transaksi</h1>
          </div>

          <div className="flex items-center gap-3 sm:gap-4">
            <span className="hidden sm:inline-block text-xs text-ink-muted font-medium">
              {formatIndonesianClockWib(currentTime)}
            </span>

            {/* Live Badge */}
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E3F7EC] text-[#007A4C] text-xs font-bold">
              <span className="w-2 h-2 rounded-full bg-[#007A4C] animate-pulse" />
              Live
            </span>

            {/* Mobile Logout Button */}
            <button
              type="button"
              onClick={handleLogout}
              className="md:hidden p-2 rounded-lg text-ink-muted hover:text-danger transition-colors"
              aria-label="Keluar"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Mobile Quick Navigation Bar */}
        <div className="md:hidden bg-surface border-b border-border px-4 py-2 flex items-center gap-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => navigate('/staff/orders')}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold text-ink-muted bg-surface-muted whitespace-nowrap flex items-center gap-1.5"
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>Pesanan</span>
            {activeOrderCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-brand text-ink text-[10px] font-extrabold">
                {activeOrderCount}
              </span>
            )}
          </button>
          <button
            type="button"
            aria-current="page"
            className="px-3 py-1.5 rounded-xl text-xs font-bold text-ink bg-[#FFF6D6] whitespace-nowrap flex items-center gap-1.5"
          >
            <History className="w-3.5 h-3.5" />
            <span>Riwayat</span>
          </button>
          {canViewReports && (
            <button
              type="button"
              onClick={() => navigate('/owner/reports')}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold text-ink-muted bg-surface-muted whitespace-nowrap flex items-center gap-1.5"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Laporan</span>
            </button>
          )}
        </div>

        <main className="flex-1 p-4 sm:p-6 space-y-4 max-w-[1400px] w-full mx-auto">
          {/* ── Filter Row 1: Date Range Picker, Quick Presets, Search Input ── */}
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <DateRangePicker
                from={fromDate}
                to={toDate}
                onApply={handleApplyDateRange}
              />

              {/* Quick Preset Segmented Pills (Hari Ini | 7 Hari | Bulan Ini) */}
              <div
                className="inline-flex items-center bg-[#EFEDE8] p-1 rounded-2xl border border-border/60"
                role="group"
                aria-label="Preset rentang waktu"
              >
                {PRESET_TABS.map((preset) => {
                  const isActive = activePreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectPreset(preset.id)}
                      className={`px-3.5 py-2 rounded-xl text-xs transition-smooth whitespace-nowrap ${
                        isActive
                          ? 'bg-brand text-ink font-extrabold shadow-subtle'
                          : 'text-ink-muted font-semibold hover:text-ink'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Search Input */}
            <div className="relative w-full lg:w-72">
              <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Cari kode, nama, atau HP..."
                aria-label="Cari kode pesanan, nama pemesan, atau nomor HP"
                className="w-full pl-10 pr-9 py-2.5 rounded-2xl bg-surface border border-border text-xs font-medium text-ink placeholder:text-ink-light shadow-subtle focus:outline-none focus:ring-2 focus:ring-brand focus:border-brand transition-smooth"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink transition-colors"
                  aria-label="Hapus pencarian"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* ── Filter Row 2: Order Status, Payment Status, Order Type ── */}
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Filter status pesanan"
              value={orderStatus}
              onChange={(e) => {
                setOrderStatus(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 rounded-xl bg-surface border border-border text-xs font-semibold text-ink shadow-subtle focus:outline-none focus:ring-2 focus:ring-brand cursor-pointer"
            >
              {ORDER_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter status pembayaran"
              value={paymentStatus}
              onChange={(e) => {
                setPaymentStatus(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 rounded-xl bg-surface border border-border text-xs font-semibold text-ink shadow-subtle focus:outline-none focus:ring-2 focus:ring-brand cursor-pointer"
            >
              {PAYMENT_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter jenis layanan"
              value={orderType}
              onChange={(e) => {
                setOrderType(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 rounded-xl bg-surface border border-border text-xs font-semibold text-ink shadow-subtle focus:outline-none focus:ring-2 focus:ring-brand cursor-pointer"
            >
              {ORDER_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            {hasSecondaryFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-ink-muted hover:text-ink hover:bg-surface border border-transparent hover:border-border transition-smooth"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Filter</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => loadHistory()}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-ink-muted hover:text-ink hover:bg-surface border border-transparent hover:border-border transition-smooth ml-auto"
              aria-label="Muat ulang riwayat"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-ink' : ''}`} />
              <span>Segarkan</span>
            </button>
          </div>

          {/* ── Yellow Summary Banner (matches Screenshot 1) ── */}
          <div className="bg-[#FFF9DC] border border-[#E8BA00] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 shadow-subtle">
            <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm text-ink">
              <span className="inline-flex items-center gap-2">
                <History className="w-4 h-4 text-[#946C00] shrink-0" />
                <span className="text-ink-muted font-medium">Total transaksi:</span>
                <strong className="font-extrabold text-ink">
                  {summary.total_transactions.toLocaleString('id-ID')}
                </strong>
              </span>
              <span className="text-[#D4A800]/60 select-none" aria-hidden="true">
                |
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="text-ink-muted font-medium">Total:</span>
                <strong className="font-extrabold text-ink">
                  {formatIDR(summary.total_amount)}
                </strong>
              </span>
            </div>

            <span className="text-[11px] font-medium text-[#8A6D1B]">
              {formatIndonesianPeriodLabel(fromDate, toDate)}
            </span>
          </div>

          {/* ── Error Alert ── */}
          {error && (
            <div
              role="alert"
              className="flex items-center gap-2.5 p-3.5 rounded-2xl bg-danger-surface border border-danger/20 text-xs sm:text-sm text-danger font-semibold"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
              <button
                type="button"
                onClick={() => loadHistory()}
                className="ml-auto px-3 py-1 rounded-lg bg-surface border border-danger/20 text-xs font-bold hover:bg-danger-surface transition-colors"
              >
                Coba Lagi
              </button>
            </div>
          )}

          {/* ── Riwayat Transaksi Table Card ── */}
          <section
            aria-label="Daftar riwayat transaksi"
            className="bg-surface rounded-2xl border border-border shadow-subtle overflow-hidden"
          >
            {/* Card Header */}
            <div className="px-5 py-4 border-b border-border flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-ink">Riwayat Transaksi</h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  {orderStatus === 'COMPLETED'
                    ? 'Semua pesanan yang telah selesai'
                    : 'Semua pesanan pada periode terpilih (berdasarkan waktu pembuatan WIB)'}
                </p>
              </div>
              {isRefreshing && !isLoading && (
                <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
                  <Loader className="w-3.5 h-3.5 animate-spin" />
                  Memperbarui...
                </span>
              )}
            </div>

            {/* Body: Loading / Empty / Table */}
            {isLoading ? (
              <div className="py-24 flex flex-col items-center justify-center gap-3 text-ink-muted">
                <Loader className="w-6 h-6 animate-spin text-brand" />
                <span className="text-xs sm:text-sm font-medium">Memuat riwayat transaksi...</span>
              </div>
            ) : orders.length === 0 ? (
              /* ── Empty State (matches Screenshot 3) ── */
              <div className="py-24 px-6 text-center space-y-3">
                <div className="w-14 h-14 rounded-2xl bg-[#FFF6D6] flex items-center justify-center mx-auto">
                  <History className="w-6 h-6 text-[#946C00]" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm sm:text-base font-bold text-ink">
                    Tidak ada transaksi pada periode ini
                  </h3>
                  <p className="text-xs text-ink-muted">
                    Coba ubah rentang tanggal atau kata pencarian.
                  </p>
                </div>
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#FAF9F5] border-b border-border text-[10px] sm:text-[11px] font-bold text-ink-muted uppercase tracking-wider">
                        <th className="py-3.5 px-5 whitespace-nowrap">
                          {orderStatus === 'COMPLETED' ? 'Waktu Selesai' : 'Waktu'}
                        </th>
                        <th className="py-3.5 px-4 whitespace-nowrap">Kode Pesanan</th>
                        <th className="py-3.5 px-4 whitespace-nowrap">Nama Pemesan</th>
                        <th className="py-3.5 px-4 whitespace-nowrap">Jenis Layanan</th>
                        <th className="py-3.5 px-4 whitespace-nowrap text-right">Total Bayar</th>
                        <th className="py-3.5 px-5 whitespace-nowrap text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/80 text-xs sm:text-sm">
                      {orders.map((order) => {
                        const orderMeta = getOrderStatusMeta(order.order_status);
                        const paymentMeta = getPaymentStatusMeta(order.payment_status);
                        const displayTimestamp =
                          orderStatus === 'COMPLETED' && order.completed_at
                            ? order.completed_at
                            : order.created_at;

                        return (
                          <tr
                            key={order.id}
                            onClick={() => handleOpenDetail(order)}
                            className="hover:bg-[#FAF9F5] cursor-pointer transition-colors"
                          >
                            <td
                              className="py-3.5 px-5 whitespace-nowrap text-ink-muted"
                              title={`Dibuat: ${formatWibDateTimeFull(order.created_at)}`}
                            >
                              <span className="inline-flex items-center gap-2 text-xs font-medium">
                                <Clock className="w-3.5 h-3.5 text-ink-light shrink-0" />
                                {formatWibOrderTime(displayTimestamp, isMultiDay)}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap font-extrabold text-ink text-xs sm:text-sm">
                              {order.order_code}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <div className="leading-tight">
                                <span className="block font-medium text-ink text-xs sm:text-sm">
                                  {order.customer_name}
                                </span>
                                <span className="block text-[11px] text-ink-light">
                                  {order.customer_phone}
                                </span>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#F3F2EE] text-ink text-[11px] font-bold">
                                {order.order_type === 'DINE_IN'
                                  ? order.table_number
                                    ? `Dine-in · Meja ${String(order.table_number).padStart(2, '0')}`
                                    : 'Dine-in'
                                  : 'Takeaway'}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap text-right font-extrabold text-ink text-xs sm:text-sm">
                              {formatIDR(order.total_amount)}
                            </td>
                            <td className="py-3.5 px-5 whitespace-nowrap text-right">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <span
                                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${orderMeta.badgeClass}`}
                                >
                                  {orderMeta.label}
                                </span>
                                <span
                                  className={`px-2 py-1 rounded-full text-[10px] font-bold border ${paymentMeta.badgeClass}`}
                                >
                                  {paymentMeta.label}
                                </span>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Pagination Footer (matches Screenshot 1) */}
                <div className="px-5 py-3.5 border-t border-border bg-surface flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-ink-muted font-medium">
                    {startItemIndex}–{endItemIndex} dari {totalItems.toLocaleString('id-ID')}{' '}
                    transaksi
                  </span>

                  <div className="flex items-center gap-1.5" role="navigation" aria-label="Pagination">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="w-8 h-8 rounded-xl border border-border flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-muted disabled:opacity-40 disabled:cursor-not-allowed transition-smooth"
                      aria-label="Halaman sebelumnya"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>

                    {paginationItems.map((item, idx) =>
                      item === 'ellipsis' ? (
                        <span
                          key={`ellipsis-${idx}`}
                          className="px-1.5 text-xs text-ink-muted select-none"
                        >
                          …
                        </span>
                      ) : (
                        <button
                          key={item}
                          type="button"
                          onClick={() => setPage(item)}
                          aria-current={page === item ? 'page' : undefined}
                          className={`min-w-[32px] h-8 px-2 rounded-xl text-xs transition-smooth ${
                            page === item
                              ? 'bg-brand text-ink font-extrabold shadow-subtle'
                              : 'border border-border text-ink-muted font-semibold hover:text-ink hover:bg-surface-muted'
                          }`}
                        >
                          {item}
                        </button>
                      )
                    )}

                    <button
                      type="button"
                      disabled={totalPages === 0 || page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="w-8 h-8 rounded-xl border border-border flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-muted disabled:opacity-40 disabled:cursor-not-allowed transition-smooth"
                      aria-label="Halaman berikutnya"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>
        </main>
      </div>

      {/* ── Order Detail Modal (GET /api/v1/staff/orders/:id) ─────────── */}
      {selectedOrder && (
        <div
          className="fixed inset-0 z-40 bg-ink/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setSelectedOrder(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="history-detail-title"
            onClick={(e) => e.stopPropagation()}
            className="bg-surface rounded-2xl border border-border shadow-modal max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden"
          >
            {/* Modal Header */}
            <div className="p-4 sm:p-5 border-b border-border flex items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 id="history-detail-title" className="text-base font-extrabold text-ink">
                    {selectedOrder.order_code}
                  </h2>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                      getOrderStatusMeta(selectedOrder.order_status).badgeClass
                    }`}
                  >
                    {getOrderStatusMeta(selectedOrder.order_status).label}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                      getPaymentStatusMeta(selectedOrder.payment_status).badgeClass
                    }`}
                  >
                    {getPaymentStatusMeta(selectedOrder.payment_status).label}
                  </span>
                </div>
                <p className="text-xs text-ink-muted mt-1">
                  Dibuat {formatWibDateTimeFull(selectedOrder.created_at)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="p-1.5 rounded-xl text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors"
                aria-label="Tutup detail pesanan"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
              {/* Customer & Order Info */}
              <div className="grid grid-cols-2 gap-3 bg-surface-muted rounded-xl p-3.5 border border-border/60 text-xs">
                <div className="space-y-1">
                  <span className="text-ink-muted flex items-center gap-1">
                    <UserIcon className="w-3.5 h-3.5" /> Pemesan
                  </span>
                  <p className="font-bold text-ink text-sm">{selectedOrder.customer_name}</p>
                </div>
                <div className="space-y-1">
                  <span className="text-ink-muted flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5" /> No. Telepon
                  </span>
                  <p className="font-bold text-ink text-sm">{selectedOrder.customer_phone}</p>
                </div>
                <div className="space-y-1">
                  <span className="text-ink-muted">Jenis Layanan</span>
                  <p className="font-bold text-ink">
                    {selectedOrder.order_type === 'DINE_IN'
                      ? 'Dine-in (Makan di Tempat)'
                      : 'Takeaway (Bawa Pulang)'}
                  </p>
                </div>
                <div className="space-y-1">
                  <span className="text-ink-muted">Nomor Meja</span>
                  <p className="font-bold text-ink">
                    {formatTableLabel(selectedOrder.order_type, selectedOrder.table_number)}
                  </p>
                </div>
              </div>

              {selectedOrder.notes && (
                <div className="p-3 rounded-xl bg-brand-subtle/60 border border-brand/30 text-xs">
                  <span className="font-bold text-ink block mb-0.5">Catatan Pesanan:</span>
                  <span className="text-ink-muted">{selectedOrder.notes}</span>
                </div>
              )}

              {/* Order Items */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-extrabold text-ink uppercase tracking-wider">
                    Rincian Menu ({selectedOrder.items.length} Item)
                  </h3>
                  {isLoadingDetail && (
                    <span className="text-[11px] text-ink-muted flex items-center gap-1">
                      <Loader className="w-3 h-3 animate-spin" /> Memuat detail...
                    </span>
                  )}
                </div>

                <div className="divide-y divide-border border border-border rounded-xl overflow-hidden">
                  {selectedOrder.items.map((item) => (
                    <div
                      key={item.id}
                      className="p-3 bg-surface flex items-start justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-extrabold text-ink">{item.quantity}x</span>
                          <span className="text-xs font-bold text-ink">
                            {item.menu_name || item.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap pl-5">
                          <span className="text-[11px] text-ink-muted">
                            @ {formatIDR(item.unit_price)}
                          </span>
                          {item.spice_level !== null && item.spice_level !== undefined && (
                            <span className="px-2 py-0.5 rounded bg-[#FFF3C4] text-[#7A5800] text-[10px] font-bold">
                              Level {item.spice_level}
                            </span>
                          )}
                          {item.notes && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-danger italic font-semibold">
                              <FileText className="w-3 h-3" />
                              &ldquo;{item.notes}&rdquo;
                            </span>
                          )}
                        </div>
                      </div>
                      <span className="text-xs font-bold text-ink whitespace-nowrap">
                        {formatIDR(item.subtotal)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Payment Attempts */}
              {selectedOrder.payment_attempts && selectedOrder.payment_attempts.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-extrabold text-ink uppercase tracking-wider flex items-center gap-1.5">
                    <CreditCard className="w-3.5 h-3.5" /> Informasi Pembayaran
                  </h3>
                  <div className="bg-surface-muted rounded-xl p-3 space-y-2 border border-border/60">
                    {selectedOrder.payment_attempts.map((attempt) => {
                      const payMeta = getPaymentStatusMeta(attempt.status);
                      return (
                        <div
                          key={attempt.id}
                          className="flex flex-wrap items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="space-y-0.5">
                            <span className="font-bold text-ink block">
                              {attempt.gateway_order_id}
                            </span>
                            <span className="text-ink-muted uppercase">
                              {attempt.payment_type || 'Midtrans Snap'}
                              {attempt.paid_at
                                ? ` · Dibayar ${formatWibDateTimeFull(attempt.paid_at)}`
                                : ''}
                            </span>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${payMeta.badgeClass}`}
                          >
                            {payMeta.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Status History Logs */}
              {selectedOrder.status_logs && selectedOrder.status_logs.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-extrabold text-ink uppercase tracking-wider flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" /> Riwayat Status
                  </h3>
                  <div className="bg-surface-muted rounded-xl p-3 space-y-2 border border-border/60">
                    {selectedOrder.status_logs.map((log) => (
                      <div key={log.id} className="flex items-start justify-between gap-3 text-[11px]">
                        <div>
                          <span className="font-semibold text-ink">
                            {getOrderStatusMeta(log.new_status).label}
                            <span className="text-ink-muted font-normal">
                              {' '}
                              oleh {log.changed_by}
                            </span>
                          </span>
                          {log.reason && (
                            <span className="block text-[10px] text-ink-muted">{log.reason}</span>
                          )}
                        </div>
                        <span className="text-ink-muted whitespace-nowrap">
                          {formatWibDateTimeFull(log.created_at)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 sm:p-5 border-t border-border bg-surface flex items-center justify-between gap-4">
              <div>
                <span className="block text-[11px] text-ink-muted">Total Bayar</span>
                <span className="text-base font-extrabold text-ink">
                  {formatIDR(selectedOrder.total_amount)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="px-5 py-2.5 rounded-xl bg-surface-muted hover:bg-border/60 text-ink text-xs font-bold transition-smooth"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
