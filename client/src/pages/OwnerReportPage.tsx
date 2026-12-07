import { useState, useEffect, useMemo } from 'react';
import {
    ResponsiveContainer,
    BarChart,
    Bar,
    XAxis,
    YAxis,
    Tooltip,
    CartesianGrid,
    Cell,
} from 'recharts';
import { Calendar, Upload, ChevronDown } from 'lucide-react';
import { apiRequest, ApiClientError } from '../services/apiClient';
import { useAuth } from '../hooks/useAuth';

type PeriodPreset = '7D' | '30D' | 'MONTH';

interface TooltipPayloadEntry {
    value?: number;
}

interface CustomBarTooltipProps {
    active?: boolean;
    payload?: TooltipPayloadEntry[];
}

const PERIOD_PRESETS: ReadonlyArray<{ id: PeriodPreset; label: string }> = [
    { id: '7D', label: '7 Hari' },
    { id: '30D', label: '30 Hari' },
    { id: 'MONTH', label: 'Bulan Ini' },
];

// Tipe data sesuai response GET /api/v1/owner/reports/summary
interface PeriodComparison {
    current: number;
    previous: number;
    changePercentage: number;
    isPositive: boolean;
}

interface DailyRevenue {
    date: string; // 'YYYY-MM-DD'
    totalRevenue: number;
    orderCount: number;
}

interface MonthlyRevenue {
    month: string; // 'YYYY-MM'
    totalRevenue: number;
    orderCount: number;
}

interface TopMenuItem {
    menuId: number | null;
    menuName: string;
    totalSold: number;
    totalRevenue: number;
    imageUrl: string | null;
}

interface ApiReportSummary {
    period: {
        startDate: string;
        endDate: string;
        previousStartDate: string;
        previousEndDate: string;
    };
    totalRevenue: number;
    totalOrders: number;
    averageOrderValue: number;
    comparison: {
        revenue: PeriodComparison;
        orders: PeriodComparison;
        averageOrderValue: PeriodComparison;
    };
    dailyBreakdown: DailyRevenue[];
    monthlyBreakdown: MonthlyRevenue[];
    topMenus: TopMenuItem[];
}

const FALLBACK_MENU_IMAGE =
    'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=100&q=80';

function toYYYYMMDD(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function getDateRangeForPreset(preset: PeriodPreset): { startDate: string; endDate: string } {
    const end = new Date();
    const start = new Date();

    if (preset === '7D') {
        start.setDate(end.getDate() - 6);
    } else if (preset === '30D') {
        start.setDate(end.getDate() - 29);
    } else {
        start.setDate(1);
    }

    return {
        startDate: toYYYYMMDD(start),
        endDate: toYYYYMMDD(end),
    };
}

function formatDateRangeLabel(startStr: string, endStr: string): string {
    const start = new Date(`${startStr}T00:00:00`);
    const end = new Date(`${endStr}T00:00:00`);
    const fmtStart = start.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
    const fmtEnd = end.toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    });
    return `${fmtStart} — ${fmtEnd}`;
}

function formatDailyLabel(dateStr: string): string {
    const date = new Date(`${dateStr}T00:00:00`);
    return date.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric' });
}

function formatMonthlyLabel(monthStr: string): string {
    const [year, month] = monthStr.split('-');
    const date = new Date(Number(year), Number(month) - 1, 1);
    return date.toLocaleDateString('id-ID', { month: 'short', year: '2-digit' });
}

const CustomBarTooltip = ({ active, payload }: CustomBarTooltipProps) => {
    if (active && payload && payload.length && typeof payload[0].value === 'number') {
        const val = payload[0].value;
        const formatted =
            val >= 1000000
                ? `Rp ${(val / 1000000).toFixed(2).replace('.', ',')} jt`
                : val >= 1000
                    ? `Rp ${(val / 1000).toFixed(0)} rb`
                    : `Rp ${val.toLocaleString('id-ID')}`;

        return (
            <div className="bg-[#1E1E1E] text-white px-3.5 py-2 rounded-xl shadow-lg text-center">
                <p className="text-[10px] text-gray-400">Omzet</p>
                <p className="text-xs font-bold mt-0.5">{formatted}</p>
            </div>
        );
    }
    return null;
};

export default function OwnerReportPage() {
    const { token } = useAuth();
    const [periodPreset, setPeriodPreset] = useState<PeriodPreset>('7D');
    const [chartMode, setChartMode] = useState<'DAILY' | 'MONTHLY'>('DAILY');
    const [activeIndex, setActiveIndex] = useState<number>(0);

    const [report, setReport] = useState<ApiReportSummary | null>(null);
    const [isLoading, setIsLoading] = useState<boolean>(true);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    const { startDate, endDate } = useMemo(
        () => getDateRangeForPreset(periodPreset),
        [periodPreset]
    );

    useEffect(() => {
        let isMounted = true;

        async function loadSummary() {
            setIsLoading(true);
            setErrorMsg(null);

            try {
                const query = new URLSearchParams({ startDate, endDate }).toString();
                const response = await apiRequest<ApiReportSummary>(
                    `owner/reports/summary?${query}`,
                    {
                        headers: token ? { Authorization: `Bearer ${token}` } : {},
                    }
                );

                if (isMounted) {
                    setReport(response.data);
                    setActiveIndex(Math.max(0, (response.data.dailyBreakdown?.length ?? 1) - 1));
                }
            } catch (err) {
                if (isMounted) {
                    const message =
                        err instanceof ApiClientError
                            ? err.message
                            : 'Gagal memuat data laporan penjualan.';
                    setErrorMsg(message);
                }
            } finally {
                if (isMounted) {
                    setIsLoading(false);
                }
            }
        }

        loadSummary();

        return () => {
            isMounted = false;
        };
    }, [startDate, endDate, token]);

    const chartData = useMemo(() => {
        if (!report) return [];
        if (chartMode === 'DAILY') {
            return report.dailyBreakdown.map((item) => ({
                label: formatDailyLabel(item.date),
                revenue: item.totalRevenue,
            }));
        }
        return report.monthlyBreakdown.map((item) => ({
            label: formatMonthlyLabel(item.month),
            revenue: item.totalRevenue,
        }));
    }, [report, chartMode]);

    const topMenus = report?.topMenus ?? [];
    const maxSold = Math.max(...topMenus.map((m) => m.totalSold), 1);

    const nowFormatted = useMemo(() => {
        const now = new Date();
        const datePart = now.toLocaleDateString('id-ID', {
            weekday: 'short',
            day: '2-digit',
            month: 'short',
            year: 'numeric',
        });
        const timePart = now.toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
        });
        return `${datePart} • ${timePart}`;
    }, []);

    const renderChangeBadge = (change: number, isPositive: boolean) => (
        <span
            className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full ${isPositive ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-500'
                }`}
        >
            {isPositive ? '▲' : '▼'} {Math.abs(change)}%
        </span>
    );

    const formatRupiahFull = (num: number) =>
        new Intl.NumberFormat('id-ID', {
            style: 'currency',
            currency: 'IDR',
            maximumFractionDigits: 0,
        })
            .format(num)
            .replace('Rp', 'Rp ');

    const formatYAxis = (val: number) => {
        if (val === 0) return '0';
        if (val >= 1000000) return `${(val / 1000000).toString().replace('.', ',')} jt`;
        if (val >= 1000) return `${val / 1000} rb`;
        return `${val}`;
    };

    const handleExportCSV = () => {
        if (!report) return;
        const headers = ['Menu', 'Terjual (Porsi)', 'Total Pendapatan (Rp)'];
        const rows = report.topMenus.map((m) => [
            `"${m.menuName.replace(/"/g, '""')}"`,
            m.totalSold,
            m.totalRevenue,
        ]);
        const csvContent =
            'data:text/csv;charset=utf-8,' +
            [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
        const encodedUri = encodeURI(csvContent);
        const link = document.createElement('a');
        link.setAttribute('href', encodedUri);
        link.setAttribute('download', `laporan-penjualan-mavera-${startDate}-sd-${endDate}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    const netRevenue = report?.totalRevenue ?? 0;
    const completedOrders = report?.totalOrders ?? 0;
    const averageOrderValue = report?.averageOrderValue ?? 0;

    const revComp = report?.comparison.revenue ?? { changePercentage: 0, isPositive: true };
    const ordComp = report?.comparison.orders ?? { changePercentage: 0, isPositive: true };
    const aovComp = report?.comparison.averageOrderValue ?? {
        changePercentage: 0,
        isPositive: true,
    };

    return (
        <div className="min-h-screen bg-[#FAFAFA] text-[#1E1E1E] p-6 md:p-8 space-y-6">
            {/* Header Atas */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <h1 className="text-2xl font-semibold tracking-tight text-gray-900">
                    Laporan Penjualan
                </h1>

                <div className="flex items-center gap-3 text-sm text-gray-500">
                    <span>{nowFormatted}</span>
                    <span className="inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-600 font-medium px-3 py-1 rounded-full text-xs">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                        Live
                    </span>
                </div>
            </div>

            {/* Baris Filter & Tombol Ekspor */}
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3">
                    {/* Date Range Indicator */}
                    <div className="flex items-center gap-3 bg-white border border-gray-200 rounded-xl px-4 py-2 text-left">
                        <Calendar className="w-4 h-4 text-gray-500" />
                        <div>
                            <p className="text-[10px] text-gray-400 leading-none">Periode laporan</p>
                            <p className="text-xs font-semibold text-gray-800 mt-1">
                                {formatDateRangeLabel(startDate, endDate)}
                            </p>
                        </div>
                        <ChevronDown className="w-4 h-4 text-gray-400 ml-2" />
                    </div>

                    {/* Toggle Preset Hari */}
                    <div className="inline-flex items-center bg-gray-100 p-1 rounded-xl">
                        {PERIOD_PRESETS.map((tab) => (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setPeriodPreset(tab.id)}
                                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition ${periodPreset === tab.id
                                    ? 'bg-[#E5B800] text-gray-900 font-semibold shadow-sm'
                                    : 'text-gray-600 hover:text-gray-900'
                                    }`}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Tombol Ekspor */}
                <button
                    type="button"
                    onClick={handleExportCSV}
                    disabled={!report || isLoading}
                    className="inline-flex items-center gap-2 bg-white border border-gray-200 hover:bg-gray-50 disabled:opacity-50 text-gray-800 text-xs font-semibold px-4 py-2.5 rounded-xl shadow-sm transition"
                >
                    <Upload className="w-4 h-4 text-gray-600" />
                    Ekspor
                </button>
            </div>

            {/* Banner Error jika gagal fetch */}
            {errorMsg && (
                <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs px-4 py-3 rounded-xl">
                    {errorMsg}
                </div>
            )}

            {/* 3 Kartu KPI Ringkasan */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Card 1: Total Omzet Bersih */}
                <div className="bg-white border border-gray-200/80 rounded-2xl p-5 shadow-sm">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-gray-500">Total Omzet Bersih</span>
                        {renderChangeBadge(revComp.changePercentage, revComp.isPositive)}
                    </div>
                    <p className="text-2xl md:text-3xl font-bold text-gray-900 mt-3 tracking-tight">
                        {isLoading ? '...' : formatRupiahFull(netRevenue)}
                    </p>
                    <p className="text-[11px] text-gray-400 mt-2">vs. periode sebelumnya</p>
                </div>

                {/* Card 2: Total Pesanan Selesai */}
                <div className="bg-white border border-gray-200/80 rounded-2xl p-5 shadow-sm">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-gray-500">Total Pesanan Selesai</span>
                        {renderChangeBadge(ordComp.changePercentage, ordComp.isPositive)}
                    </div>
                    <p className="text-2xl md:text-3xl font-bold text-gray-900 mt-3 tracking-tight">
                        {isLoading ? '...' : completedOrders}
                    </p>
                    <p className="text-[11px] text-gray-400 mt-2">vs. periode sebelumnya</p>
                </div>

                {/* Card 3: Rata-Rata Nilai Transaksi */}
                <div className="bg-white border border-gray-200/80 rounded-2xl p-5 shadow-sm">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-gray-500">
                            Rata-Rata Nilai Transaksi
                        </span>
                        {renderChangeBadge(aovComp.changePercentage, aovComp.isPositive)}
                    </div>
                    <p className="text-2xl md:text-3xl font-bold text-gray-900 mt-3 tracking-tight">
                        {isLoading ? '...' : formatRupiahFull(averageOrderValue)}
                    </p>
                    <p className="text-[11px] text-gray-400 mt-2">vs. periode sebelumnya</p>
                </div>
            </div>

            {/* Grafik Omzet Penjualan */}
            <div className="bg-white border border-gray-200/80 rounded-2xl p-6 shadow-sm">
                <div className="flex items-center justify-between mb-6">
                    <div>
                        <h2 className="text-base font-semibold text-gray-900">Omzet Penjualan</h2>
                        <p className="text-xs text-gray-400 mt-0.5">
                            {chartMode === 'DAILY' ? 'Total pendapatan per hari' : 'Total pendapatan per bulan'}
                        </p>
                    </div>

                    <div className="inline-flex items-center bg-gray-100 p-1 rounded-xl">
                        <button
                            type="button"
                            onClick={() => setChartMode('DAILY')}
                            className={`px-3 py-1 rounded-lg text-xs font-medium transition ${chartMode === 'DAILY'
                                ? 'bg-white text-gray-900 font-semibold shadow-sm'
                                : 'text-gray-500 hover:text-gray-800'
                                }`}
                        >
                            Harian
                        </button>
                        <button
                            type="button"
                            onClick={() => setChartMode('MONTHLY')}
                            className={`px-3 py-1 rounded-lg text-xs font-medium transition ${chartMode === 'MONTHLY'
                                ? 'bg-white text-gray-900 font-semibold shadow-sm'
                                : 'text-gray-500 hover:text-gray-800'
                                }`}
                        >
                            Bulanan
                        </button>
                    </div>
                </div>

                <div className="w-full h-72">
                    {isLoading ? (
                        <div className="w-full h-full flex items-center justify-center text-xs text-gray-400">
                            Memuat grafik omzet...
                        </div>
                    ) : chartData.length === 0 ? (
                        <div className="w-full h-full flex items-center justify-center text-xs text-gray-400">
                            Belum ada data transaksi pada periode ini
                        </div>
                    ) : (
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart
                                data={chartData}
                                margin={{ top: 20, right: 16, left: -12, bottom: 0 }}
                                onMouseMove={(state) => {
                                    const rawIdx = state?.activeTooltipIndex;
                                    if (rawIdx !== undefined && rawIdx !== null) {
                                        const parsed = typeof rawIdx === 'number' ? rawIdx : Number(rawIdx);
                                        if (!Number.isNaN(parsed)) {
                                            setActiveIndex(parsed);
                                        }
                                    }
                                }}
                            >
                                <CartesianGrid vertical={false} stroke="#F3F4F6" />
                                <XAxis
                                    dataKey="label"
                                    axisLine={false}
                                    tickLine={false}
                                    tick={{ fill: '#9CA3AF', fontSize: 12 }}
                                    dy={8}
                                />
                                <YAxis
                                    axisLine={false}
                                    tickLine={false}
                                    tickFormatter={formatYAxis}
                                    tick={{ fill: '#9CA3AF', fontSize: 11 }}
                                />
                                <Tooltip content={<CustomBarTooltip />} cursor={{ fill: 'transparent' }} />
                                <Bar dataKey="revenue" radius={[8, 8, 8, 8]} maxBarSize={36}>
                                    {chartData.map((_, index) => (
                                        <Cell
                                            key={`cell-${index}`}
                                            fill={index === activeIndex ? '#E5B800' : '#F4D862'}
                                            className="transition-colors duration-200 cursor-pointer"
                                        />
                                    ))}
                                </Bar>
                            </BarChart>
                        </ResponsiveContainer>
                    )}
                </div>
            </div>

            {/* Menu Terlaris (TOP 5) */}
            <div className="bg-white border border-gray-200/80 rounded-2xl p-6 shadow-sm">
                <div className="flex items-center justify-between mb-5">
                    <div>
                        <h2 className="text-base font-semibold text-gray-900">Menu Terlaris</h2>
                        <p className="text-xs text-gray-400 mt-0.5">
                            Berdasarkan jumlah porsi terjual
                        </p>
                    </div>
                    <span className="bg-[#FDF6D8] text-[#B89000] text-[11px] font-bold px-3 py-1 rounded-full">
                        TOP 5
                    </span>
                </div>

                {isLoading ? (
                    <p className="text-xs text-gray-400 py-4 text-center">Memuat daftar menu terlaris...</p>
                ) : topMenus.length === 0 ? (
                    <p className="text-xs text-gray-400 py-4 text-center">
                        Belum ada penjualan menu pada periode ini
                    </p>
                ) : (
                    <div className="divide-y divide-gray-100">
                        {topMenus.map((menu, index) => {
                            const percentage = Math.round((menu.totalSold / maxSold) * 100);
                            return (
                                <div
                                    key={`${menu.menuId ?? menu.menuName}-${index}`}
                                    className="py-3.5 first:pt-1 last:pb-1 flex items-center gap-4"
                                >
                                    {/* Nomor Urut */}
                                    <span className="w-5 text-sm font-semibold text-gray-400 text-center">
                                        {index + 1}
                                    </span>

                                    {/* Thumbnail Menu */}
                                    <img
                                        src={menu.imageUrl || FALLBACK_MENU_IMAGE}
                                        alt={menu.menuName}
                                        className="w-11 h-11 rounded-xl object-cover bg-gray-100 shrink-0"
                                    />

                                    {/* Nama Menu & Jumlah Porsi */}
                                    <div className="w-48 sm:w-64 shrink-0">
                                        <p className="text-xs sm:text-sm font-semibold text-gray-800 truncate">
                                            {menu.menuName}
                                        </p>
                                        <p className="text-[11px] text-gray-400 mt-0.5">{menu.totalSold} porsi</p>
                                    </div>

                                    {/* Progress Bar Kuning */}
                                    <div className="flex-1 bg-gray-100 h-2 rounded-full overflow-hidden">
                                        <div
                                            className="bg-[#E5B800] h-full rounded-full transition-all duration-500"
                                            style={{ width: `${percentage}%` }}
                                        />
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}