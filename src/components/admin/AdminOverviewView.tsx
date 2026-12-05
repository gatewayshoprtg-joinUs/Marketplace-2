import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Package,
  Plus,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
  Truck,
  Users,
  Wallet,
} from 'lucide-react';
import {
  AdminDashboardSummary,
  Order,
  OrderStatus,
  Product,
} from '../../types/marketplace';
import {
  ORDER_STATUS_META,
  formatRupiah,
  formatTanggalID,
  getStartOfTodayWibIso,
} from '../../lib/format';
import { getProductTotalStock, hasProductVariants } from '../../lib/variants';
import { AdminPresenceState } from '../../lib/adminPresence';

interface AdminOverviewViewProps {
  summary: AdminDashboardSummary | null;
  orders: Order[];
  products: Product[];
  accentColor: string;
  adminPresence?: AdminPresenceState;
  unreadChatsCount?: number;
  refreshing?: boolean;
  onRefreshDashboard?: () => void;
  onNavigateTab: (
    tab: 'orders' | 'chat' | 'products' | 'categories' | 'settings'
  ) => void;
  onQuickUpdateOrderStatus: (orderId: string, status: OrderStatus) => Promise<void>;
  onQuickRestock: (product: Product, addQty: number) => Promise<void>;
  onOpenNewProduct: () => void;
}

const PIPELINE_STAGES: { status: OrderStatus; label: string; barColor: string }[] = [
  { status: 'baru', label: 'Baru', barColor: '#C27A22' },
  { status: 'dikonfirmasi', label: 'Dikonfirmasi', barColor: '#356B65' },
  { status: 'diantar', label: 'Diantar Kurir', barColor: '#3F7499' },
  { status: 'selesai', label: 'Selesai COD', barColor: '#467D5C' },
  { status: 'dibatalkan', label: 'Dibatalkan', barColor: '#A64D5E' },
];

const SHORT_DAY_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const AdminOverviewView: React.FC<AdminOverviewViewProps> = ({
  summary,
  orders,
  products,
  accentColor,
  adminPresence,
  unreadChatsCount = 0,
  refreshing = false,
  onRefreshDashboard,
  onNavigateTab,
  onQuickUpdateOrderStatus,
  onQuickRestock,
  onOpenNewProduct,
}) => {
  const brand = accentColor || '#356B65';
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [busyProductId, setBusyProductId] = useState<string | null>(null);
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);

  const metrics = useMemo(() => {
    const productCostMap: Record<string, number> = {};
    products.forEach((p) => {
      productCostMap[p.id] = p.cost_price_idr ?? 0;
    });

    const completedOrders = orders.filter((o) => o.status === 'selesai');
    const totalSales =
      summary?.completed_sales_idr ??
      completedOrders.reduce((acc, o) => acc + o.total_cod_idr, 0);
    const completedProductRev = completedOrders.reduce(
      (acc, o) => acc + o.subtotal_idr,
      0
    );
    const completedProductCost = completedOrders.reduce((acc, ord) => {
      const ordCost = (ord.items || []).reduce((itemAcc, it) => {
        const unitCost =
          it.cost_price_idr_snapshot ?? productCostMap[it.product_id] ?? 0;
        return itemAcc + unitCost * it.quantity;
      }, 0);
      return acc + ordCost;
    }, 0);
    const computedProfit = completedProductRev - completedProductCost;
    const completedProfit =
      summary?.completed_profit_idr !== undefined
        ? summary.completed_profit_idr
        : computedProfit;
    const profitMarginPct =
      completedProductRev > 0
        ? Math.round((completedProfit / completedProductRev) * 1000) / 10
        : 0;
    const completedShippingRev = completedOrders.reduce(
      (acc, o) => acc + o.shipping_fee_idr,
      0
    );
    const avgTicket =
      completedOrders.length > 0
        ? Math.round(totalSales / completedOrders.length)
        : 0;

    // Bangun seri 7 hari terakhir untuk diagram tren Omset vs Profit
    const dailyBuckets: {
      key: string;
      shortLabel: string;
      fullLabel: string;
      revenue: number;
      profit: number;
      cost: number;
      ordersCount: number;
    }[] = [];
    const bucketMap: Record<string, (typeof dailyBuckets)[number]> = {};
    const now = new Date();
    for (let offset = 6; offset >= 0; offset -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
      const key = toLocalDateKey(d);
      const shortLabel = offset === 0 ? 'Hari ini' : SHORT_DAY_ID[d.getDay()];
      const fullLabel = d.toLocaleDateString('id-ID', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      });
      const entry = {
        key,
        shortLabel,
        fullLabel,
        revenue: 0,
        profit: 0,
        cost: 0,
        ordersCount: 0,
      };
      dailyBuckets.push(entry);
      bucketMap[key] = entry;
    }

    completedOrders.forEach((ord) => {
      const created = new Date(ord.created_at);
      if (Number.isNaN(created.getTime())) return;
      const key = toLocalDateKey(created);
      const bucket = bucketMap[key];
      if (!bucket) return;
      const ordCost = (ord.items || []).reduce((itemAcc, it) => {
        const unitCost =
          it.cost_price_idr_snapshot ?? productCostMap[it.product_id] ?? 0;
        return itemAcc + unitCost * it.quantity;
      }, 0);
      const ordProfit = ord.subtotal_idr - ordCost;
      bucket.revenue += ord.total_cod_idr;
      bucket.cost += ordCost;
      bucket.profit += ordProfit;
      bucket.ordersCount += 1;
    });

    const maxDailyBar = Math.max(
      1,
      ...dailyBuckets.map((b) => Math.max(b.revenue, Math.max(0, b.profit)))
    );

    const pendingOrders = orders.filter((o) => o.status === 'baru');
    const pendingValue = pendingOrders.reduce(
      (acc, o) => acc + o.total_cod_idr,
      0
    );

    const activeDeliveries = orders.filter((o) =>
      ['dikonfirmasi', 'diantar'].includes(o.status)
    );

    const activeProducts = products.filter((p) => p.is_active);
    const lowStockProducts = products
      .filter((p) => p.is_active && getProductTotalStock(p) <= 5)
      .sort((a, b) => getProductTotalStock(a) - getProductTotalStock(b));

    const stageStats = PIPELINE_STAGES.map((st) => {
      const matched = orders.filter((o) => o.status === st.status);
      return {
        ...st,
        count: matched.length,
        totalIdr: matched.reduce((acc, o) => acc + o.total_cod_idr, 0),
      };
    });

    const maxStageCount = Math.max(1, ...stageStats.map((s) => s.count));

    const topProducts = [...products]
      .sort((a, b) => (b.sold_count || 0) - (a.sold_count || 0))
      .slice(0, 5);
    const maxSold = Math.max(1, ...topProducts.map((p) => p.sold_count || 0));

    const recentOrders = [...orders]
      .sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      )
      .slice(0, 5);

    return {
      totalSales,
      completedCount: completedOrders.length,
      completedProductRev,
      completedProductCost,
      completedProfit,
      profitMarginPct,
      completedShippingRev,
      avgTicket,
      dailyBuckets,
      maxDailyBar,
      pendingOrders,
      pendingValue,
      activeDeliveries,
      activeProductsCount: activeProducts.length,
      totalProductsCount: products.length,
      lowStockProducts,
      stageStats,
      maxStageCount,
      topProducts,
      maxSold,
      recentOrders,
    };
  }, [orders, products, summary]);

  // Data cincin (Donut Chart) Komposisi Arus COD Selesai
  const donutSegments = useMemo(() => {
    const positiveProfit = Math.max(0, metrics.completedProfit);
    const costSeg = Math.max(0, metrics.completedProductCost);
    const shipSeg = Math.max(0, metrics.completedShippingRev);
    const total = positiveProfit + costSeg + shipSeg;

    const r = 54;
    const circumference = 2 * Math.PI * r;

    const items = [
      {
        id: 'profit',
        label: 'Profit Bersih',
        amount: metrics.completedProfit,
        positiveAmount: positiveProfit,
        color: brand,
      },
      {
        id: 'cost',
        label: 'Modal (HPP)',
        amount: metrics.completedProductCost,
        positiveAmount: costSeg,
        color: '#CBD5E1',
      },
      {
        id: 'shipping',
        label: 'Ongkir Kurir',
        amount: metrics.completedShippingRev,
        positiveAmount: shipSeg,
        color: '#5B7B99',
      },
    ];

    let offset = 0;
    const arcs = items.map((item) => {
      const ratio = total > 0 ? item.positiveAmount / total : 0;
      const length = ratio * circumference;
      const arc = {
        ...item,
        pct: total > 0 ? Math.round(ratio * 100) : 0,
        dashArray: `${length} ${Math.max(0, circumference - length)}`,
        dashOffset: -offset,
      };
      offset += length;
      return arc;
    });

    return { r, circumference, total, arcs };
  }, [
    metrics.completedProfit,
    metrics.completedProductCost,
    metrics.completedShippingRev,
    brand,
  ]);

  const inspectedDay = useMemo(() => {
    if (selectedDayKey) {
      const found = metrics.dailyBuckets.find((b) => b.key === selectedDayKey);
      if (found) return found;
    }
    const latestWithData = [...metrics.dailyBuckets]
      .reverse()
      .find((b) => b.ordersCount > 0);
    return latestWithData || metrics.dailyBuckets[metrics.dailyBuckets.length - 1];
  }, [metrics.dailyBuckets, selectedDayKey]);

  const handleConfirmPending = async (orderId: string) => {
    setBusyOrderId(orderId);
    try {
      await onQuickUpdateOrderStatus(orderId, 'dikonfirmasi');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleRestock = async (product: Product, addQty: number) => {
    setBusyProductId(product.id);
    try {
      await onQuickRestock(product, addQty);
    } finally {
      setBusyProductId(null);
    }
  };

  const todayWibStartMs = useMemo(
    () => new Date(getStartOfTodayWibIso()).getTime(),
    [orders, summary]
  );
  const todayOrdersFallback = useMemo(
    () =>
      orders.filter((o) => {
        const ms = new Date(o.created_at).getTime();
        return Number.isFinite(ms) && ms >= todayWibStartMs;
      }).length,
    [orders, todayWibStartMs]
  );

  const todayOrdersCount = summary?.today_orders_count ?? todayOrdersFallback;
  const unreadMessagesCount =
    unreadChatsCount > 0 ? unreadChatsCount : (summary?.unread_chats_count ?? 0);
  const pendingOrdersCount =
    summary?.pending_orders_count ?? metrics.pendingOrders.length;

  const isPresenceUnavailable = adminPresence?.status === 'unavailable';
  const isPresenceConnected = Boolean(adminPresence?.connected);
  const otherAdminsCount = adminPresence?.otherAdminsCount ?? 0;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* 1. Ringkasan Aktivitas Database & Presence Khusus Admin */}
      <section
        aria-label="Ringkasan aktivitas toko dan status admin"
        className="rounded-xl bg-white border border-zinc-200/90 p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                isPresenceUnavailable
                  ? 'border-zinc-200 bg-stone-50 text-zinc-500'
                  : isPresenceConnected
                  ? 'border-emerald-200/80 bg-emerald-50/70 text-emerald-700'
                  : 'border-amber-200/80 bg-amber-50/70 text-amber-700'
              }`}
            >
              <Users className="w-5 h-5" />
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-800">
                  <span
                    aria-hidden="true"
                    className={`inline-block h-2 w-2 rounded-full ${
                      isPresenceUnavailable
                        ? 'bg-zinc-400'
                        : isPresenceConnected
                        ? 'bg-emerald-500'
                        : 'bg-amber-400'
                    }`}
                  />
                  <span>
                    {isPresenceUnavailable
                      ? 'Presence tidak tersedia'
                      : isPresenceConnected
                      ? otherAdminsCount > 0
                        ? `${otherAdminsCount} admin lain sedang online`
                        : 'Admin online · Hanya Anda'
                      : 'Menghubungkan presence admin...'}
                  </span>
                </span>
                {isPresenceConnected && otherAdminsCount > 0 && (
                  <span className="text-[11px] text-zinc-500 truncate">
                    ({adminPresence?.otherAdmins.map((a) => a.adminName).join(', ')})
                  </span>
                )}
              </div>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                Metrik di bawah diambil langsung dari database (WIB).
              </p>
            </div>
          </div>

          {onRefreshDashboard && (
            <button
              type="button"
              onClick={onRefreshDashboard}
              disabled={refreshing}
              aria-busy={refreshing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-stone-50 disabled:opacity-60 disabled:cursor-wait min-h-[38px]"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
                style={refreshing ? { animationDuration: '650ms' } : undefined}
              />
              <span>{refreshing ? 'Memperbarui...' : 'Refresh Data'}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => onNavigateTab('orders')}
            className="text-left rounded-xl border border-zinc-200/80 bg-stone-50/70 hover:bg-stone-100/80 p-3.5 transition-colors"
          >
            <p className="text-[11px] font-semibold text-zinc-500">
              Pesanan Hari Ini (WIB)
            </p>
            <p className="mt-1 font-display text-2xl font-bold text-zinc-900 tabular-nums">
              {todayOrdersCount}
            </p>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              Masuk sejak 00:00 WIB
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('chat')}
            className="text-left rounded-xl border border-zinc-200/80 bg-stone-50/70 hover:bg-stone-100/80 p-3.5 transition-colors"
          >
            <p className="text-[11px] font-semibold text-zinc-500">
              Pesan Belum Dibaca
            </p>
            <p className="mt-1 font-display text-2xl font-bold text-zinc-900 tabular-nums">
              {unreadMessagesCount}
            </p>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              Klik untuk buka Chat &amp; Inbox
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('orders')}
            className={`text-left rounded-xl border p-3.5 transition-colors ${
              pendingOrdersCount > 0
                ? 'border-amber-200 bg-amber-50/70 hover:bg-amber-50'
                : 'border-zinc-200/80 bg-stone-50/70 hover:bg-stone-100/80'
            }`}
          >
            <p className="text-[11px] font-semibold text-zinc-600">
              Menunggu Konfirmasi
            </p>
            <p className="mt-1 font-display text-2xl font-bold text-zinc-900 tabular-nums">
              {pendingOrdersCount}
            </p>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              Pesanan berstatus Baru
            </p>
          </button>
        </div>
      </section>

      {/* 2. Ringkasan 4 Metrik Utama (Rapi 1 -> 2 -> 4 kolom) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 sm:gap-4">
        <div className="rounded-xl bg-white border border-zinc-200/90 p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-zinc-500">
              Total Omset COD
            </span>
            <TrendingUp className="w-4 h-4 shrink-0" style={{ color: brand }} />
          </div>
          <div>
            <p className="font-display text-xl sm:text-2xl font-bold text-zinc-900 tabular-nums tracking-tight">
              {formatRupiah(metrics.totalSales)}
            </p>
            <p className="text-xs text-zinc-500 mt-1 tabular-nums">
              {metrics.completedCount} selesai · Rata-rata{' '}
              {formatRupiah(metrics.avgTicket)}
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-white border border-zinc-200/90 p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-zinc-500">
              Profit Bersih Produk
            </span>
            <Wallet className="w-4 h-4 shrink-0" style={{ color: brand }} />
          </div>
          <div>
            <p
              className={`font-display text-xl sm:text-2xl font-bold tabular-nums tracking-tight ${
                metrics.completedProfit >= 0 ? 'text-zinc-900' : 'text-rose-700'
              }`}
            >
              {metrics.completedProfit >= 0 ? '+' : ''}
              {formatRupiah(metrics.completedProfit)}
            </p>
            <p className="text-xs text-zinc-500 mt-1 tabular-nums">
              Margin <strong className="text-zinc-800">{metrics.profitMarginPct}%</strong>{' '}
              · HPP {formatRupiah(metrics.completedProductCost)}
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-white border border-zinc-200/90 p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-zinc-500">
              Perlu Konfirmasi
            </span>
            <Clock className="w-4 h-4 text-amber-600 shrink-0" />
          </div>
          <div>
            <p className="font-display text-xl sm:text-2xl font-bold text-zinc-900 tabular-nums tracking-tight">
              {summary?.pending_orders_count ?? metrics.pendingOrders.length}{' '}
              <span className="text-sm font-medium text-zinc-500">pesanan</span>
            </p>
            <p className="text-xs text-zinc-500 mt-1 tabular-nums">
              Potensi COD {formatRupiah(metrics.pendingValue)}
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-white border border-zinc-200/90 p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-zinc-500">
              Kurir &amp; Katalog Stok
            </span>
            <Truck
              className={`w-4 h-4 shrink-0 ${
                metrics.lowStockProducts.length > 0
                  ? 'text-rose-700'
                  : 'text-sky-700'
              }`}
            />
          </div>
          <div>
            <p className="font-display text-xl sm:text-2xl font-bold text-zinc-900 tabular-nums tracking-tight">
              {summary?.active_orders_count ?? metrics.activeDeliveries.length}{' '}
              <span className="text-sm font-medium text-zinc-500">diantar</span>
            </p>
            <p className="text-xs text-zinc-500 mt-1 tabular-nums">
              {metrics.activeProductsCount}/{metrics.totalProductsCount} aktif ·{' '}
              <span
                className={
                  metrics.lowStockProducts.length > 0
                    ? 'font-semibold text-rose-700'
                    : 'text-zinc-600'
                }
              >
                {metrics.lowStockProducts.length > 0
                  ? `${metrics.lowStockProducts.length} stok tipis`
                  : 'Stok aman'}
              </span>
            </p>
          </div>
        </div>
      </div>

      {/* 3. Diagram Profit & Arus Pendapatan (7 kol) + Alur Status Pesanan (5 kol) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
        {/* Kiri (7 kol): Widget Diagram Profit & Tren Laba */}
        <section
          aria-label="Diagram profit dan pendapatan"
          className="lg:col-span-7 rounded-xl bg-white border border-zinc-200/90 p-4 sm:p-5 flex flex-col justify-between gap-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-zinc-900">
                Diagram Profit &amp; Komposisi COD
              </h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                Perbandingan laba bersih, modal barang (HPP), ongkir &amp; tren 7 hari
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('orders')}
              className="inline-flex items-center gap-1 text-xs font-semibold hover:underline self-start sm:self-auto whitespace-nowrap"
              style={{ color: brand }}
            >
              <span>Rincian Pesanan</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Strip 3 Angka Kunci dengan Pembatas Hairline */}
          <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-zinc-200/80 border-y border-zinc-200/80 py-3 gap-y-2.5 sm:gap-y-0">
            <div className="sm:pr-4">
              <p className="text-[11px] font-medium text-zinc-500">Laba Bersih</p>
              <p
                className={`font-mono text-base sm:text-lg font-bold tabular-nums mt-0.5 ${
                  metrics.completedProfit >= 0 ? 'text-zinc-900' : 'text-rose-700'
                }`}
              >
                {metrics.completedProfit >= 0 ? '+' : ''}
                {formatRupiah(metrics.completedProfit)}
              </p>
            </div>
            <div className="pt-2.5 sm:pt-0 sm:px-4">
              <p className="text-[11px] font-medium text-zinc-500">
                Penjualan Barang
              </p>
              <p className="font-mono text-base sm:text-lg font-bold text-zinc-900 tabular-nums mt-0.5">
                {formatRupiah(metrics.completedProductRev)}
              </p>
            </div>
            <div className="pt-2.5 sm:pt-0 sm:pl-4">
              <p className="text-[11px] font-medium text-zinc-500">
                Modal HPP · Ongkir
              </p>
              <p className="font-mono text-xs sm:text-[13px] font-semibold text-zinc-700 tabular-nums mt-1">
                {formatRupiah(metrics.completedProductCost)} ·{' '}
                {formatRupiah(metrics.completedShippingRev)}
              </p>
            </div>
          </div>

          {/* Dua Diagram Berdampingan di Desktop, Bertumpuk Rapi di Ponsel */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center pt-1">
            {/* Diagram 1: Donut Komposisi Profit */}
            <div className="md:col-span-5 flex flex-col items-center gap-3.5">
              <div className="relative flex items-center justify-center w-[144px] h-[144px]">
                <svg
                  viewBox="0 0 140 140"
                  className="w-full h-full -rotate-90"
                  role="img"
                  aria-label="Diagram komposisi profit, modal barang, dan ongkir"
                >
                  <circle
                    cx="70"
                    cy="70"
                    r={donutSegments.r}
                    fill="none"
                    stroke="#F1F5F9"
                    strokeWidth="16"
                  />
                  {donutSegments.total > 0 &&
                    donutSegments.arcs.map((arc) =>
                      arc.positiveAmount > 0 ? (
                        <circle
                          key={arc.id}
                          cx="70"
                          cy="70"
                          r={donutSegments.r}
                          fill="none"
                          stroke={arc.color}
                          strokeWidth="16"
                          strokeDasharray={arc.dashArray}
                          strokeDashoffset={arc.dashOffset}
                        />
                      ) : null
                    )}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3">
                  <span className="text-[10px] font-semibold text-zinc-500 uppercase tracking-wider">
                    Margin
                  </span>
                  <span className="font-display text-lg font-bold text-zinc-900 tabular-nums leading-tight">
                    {metrics.profitMarginPct}%
                  </span>
                </div>
              </div>

              <div className="w-full space-y-1.5 text-xs">
                {donutSegments.arcs.map((arc) => (
                  <div
                    key={arc.id}
                    className="flex items-center justify-between gap-2"
                  >
                    <span className="inline-flex items-center gap-2 text-zinc-600 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: arc.color }}
                      />
                      <span className="truncate">{arc.label}</span>
                    </span>
                    <span className="font-mono font-semibold text-zinc-900 tabular-nums shrink-0">
                      {arc.pct}%
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Diagram 2: Grafik Batang Tren Profit 7 Hari */}
            <div className="md:col-span-7 md:border-l md:border-zinc-100 md:pl-5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-700">
                  Tren 7 Hari Terakhir
                </span>
                <div className="flex items-center gap-3 text-[11px] text-zinc-500">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-zinc-200 inline-block" />
                    Omset
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-xs inline-block"
                      style={{ backgroundColor: brand }}
                    />
                    Profit
                  </span>
                </div>
              </div>

              {inspectedDay && (
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg bg-stone-50/90 px-3 py-2 text-xs">
                  <span className="font-semibold text-zinc-800">
                    {inspectedDay.fullLabel}
                  </span>
                  <span className="font-mono tabular-nums text-zinc-600">
                    Omset <strong className="text-zinc-900">{formatRupiah(inspectedDay.revenue)}</strong>
                    {' · '}
                    Profit{' '}
                    <strong
                      className={
                        inspectedDay.profit >= 0 ? 'text-teal-800' : 'text-rose-700'
                      }
                    >
                      {inspectedDay.profit >= 0 ? '+' : ''}
                      {formatRupiah(inspectedDay.profit)}
                    </strong>
                  </span>
                </div>
              )}

              <div className="w-full pt-1">
                <svg
                  viewBox="0 0 350 142"
                  className="w-full h-[142px] overflow-visible"
                  role="img"
                  aria-label="Grafik batang omset dan profit 7 hari terakhir"
                >
                  {[24, 62, 100].map((yPos) => (
                    <line
                      key={yPos}
                      x1="0"
                      y1={yPos}
                      x2="350"
                      y2={yPos}
                      stroke="#E4E4E7"
                      strokeDasharray="3 3"
                      strokeWidth="1"
                    />
                  ))}

                  {metrics.dailyBuckets.map((day, idx) => {
                    const slotW = 50;
                    const xCenter = idx * slotW + slotW / 2;
                    const chartBottom = 114;
                    const maxBarH = 92;
                    const revH =
                      day.revenue > 0
                        ? Math.max(6, Math.round((day.revenue / metrics.maxDailyBar) * maxBarH))
                        : 3;
                    const profVal = Math.max(0, day.profit);
                    const profH =
                      profVal > 0
                        ? Math.max(6, Math.round((profVal / metrics.maxDailyBar) * maxBarH))
                        : day.ordersCount > 0
                        ? 3
                        : 0;
                    const isSelected = inspectedDay?.key === day.key;

                    return (
                      <g
                        key={day.key}
                        className="cursor-pointer"
                        onClick={() => setSelectedDayKey(day.key)}
                        onMouseEnter={() => setSelectedDayKey(day.key)}
                      >
                        <rect
                          x={idx * slotW + 2}
                          y={8}
                          width={slotW - 4}
                          height={128}
                          rx="6"
                          fill={isSelected ? '#F4F4F5' : 'transparent'}
                        />
                        {/* Batang Omset */}
                        <rect
                          x={xCenter - 13}
                          y={chartBottom - revH}
                          width="11"
                          height={revH}
                          rx="3"
                          fill={day.revenue > 0 ? '#D4D4D8' : '#F4F4F5'}
                        />
                        {/* Batang Profit */}
                        <rect
                          x={xCenter + 2}
                          y={chartBottom - (profH || 3)}
                          width="11"
                          height={profH || 3}
                          rx="3"
                          fill={
                            day.profit < 0
                              ? '#BE123C'
                              : profH > 0
                              ? brand
                              : '#E4E4E7'
                          }
                        />
                        <text
                          x={xCenter}
                          y="132"
                          textAnchor="middle"
                          fontSize="10"
                          fontWeight={isSelected ? '700' : '500'}
                          fill={isSelected ? '#18181B' : '#71717A'}
                        >
                          {day.shortLabel}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>
          </div>
        </section>

        {/* Kanan (5 kol): Status Pesanan (Pipeline COD) */}
        <section
          aria-label="Alur status pesanan"
          className="lg:col-span-5 rounded-xl bg-white border border-zinc-200/90 p-4 sm:p-5 flex flex-col justify-between gap-4"
        >
          <div className="space-y-4">
            <div className="border-b border-zinc-100 pb-3">
              <h2 className="font-display text-base font-bold text-zinc-900">
                Alur Status Pesanan
              </h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                Distribusi transaksi aktif hingga selesai COD
              </p>
            </div>

            <div className="space-y-3">
              {metrics.stageStats.map((st) => {
                const widthPct =
                  st.count === 0
                    ? 0
                    : Math.max(8, Math.round((st.count / metrics.maxStageCount) * 100));
                return (
                  <div key={st.status} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-medium text-zinc-700 truncate">
                        {st.label}
                      </span>
                      <span className="font-mono tabular-nums text-zinc-600 shrink-0">
                        <strong className="text-zinc-900">{st.count}</strong> ·{' '}
                        {formatRupiah(st.totalIdr)}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-stone-100 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${widthPct}%`,
                          backgroundColor: st.barColor,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-zinc-100 flex items-center justify-between text-xs gap-2">
            <span className="text-zinc-500 tabular-nums">
              Total tercatat: <strong className="text-zinc-800">{orders.length}</strong> pesanan
            </span>
            <button
              type="button"
              onClick={() => onNavigateTab('orders')}
              className="inline-flex items-center gap-1 font-semibold hover:underline whitespace-nowrap shrink-0"
              style={{ color: brand }}
            >
              <span>Kelola Pesanan</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>
      </div>

      {/* 4. Tindakan Prioritas Penjual (6 kol) + Produk Terlaris (6 kol) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
        <section className="lg:col-span-6 rounded-xl bg-white border border-zinc-200/90 p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="border-b border-zinc-100 pb-3">
              <h2 className="font-display text-base font-bold text-zinc-900">
                Tindakan Prioritas Penjual
              </h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                Konfirmasi pesanan masuk &amp; isi ulang stok kritis
              </p>
            </div>

            {/* Antrean Pesanan Menunggu */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-700">
                  Pesanan Menunggu ({metrics.pendingOrders.length})
                </span>
                {metrics.pendingOrders.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab('orders')}
                    className="text-xs font-semibold hover:underline whitespace-nowrap"
                    style={{ color: brand }}
                  >
                    Lihat semua
                  </button>
                )}
              </div>

              {metrics.pendingOrders.length === 0 ? (
                <div className="flex items-center gap-2 py-2.5 text-xs text-zinc-600 border-y border-zinc-100">
                  <CheckCircle2 className="w-4 h-4 text-teal-800 shrink-0" />
                  <span>Semua pesanan masuk sudah dikonfirmasi.</span>
                </div>
              ) : (
                <div className="divide-y divide-zinc-100 border-y border-zinc-100">
                  {metrics.pendingOrders.slice(0, 3).map((ord) => (
                    <div
                      key={ord.id}
                      className="py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-mono text-xs font-bold text-zinc-900 truncate">
                          {ord.order_number}
                        </p>
                        <p className="text-xs text-zinc-500 truncate">
                          {ord.recipient_name} ·{' '}
                          <span className="font-mono font-semibold text-zinc-800 tabular-nums">
                            {formatRupiah(ord.total_cod_idr)}
                          </span>
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busyOrderId === ord.id}
                        onClick={() => handleConfirmPending(ord.id)}
                        style={{ backgroundColor: brand }}
                        className="rounded-lg px-3 py-1.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[36px]"
                      >
                        {busyOrderId === ord.id ? 'Memproses...' : 'Konfirmasi'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Antrean Stok Menipis */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="font-semibold text-zinc-700 inline-flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-700 shrink-0" />
                  <span>Stok Menipis ≤ 5 ({metrics.lowStockProducts.length})</span>
                </span>
                <button
                  type="button"
                  onClick={onOpenNewProduct}
                  className="inline-flex items-center gap-1 text-xs font-semibold hover:underline whitespace-nowrap shrink-0"
                  style={{ color: brand }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Produk Baru</span>
                </button>
              </div>

              {metrics.lowStockProducts.length === 0 ? (
                <div className="py-2.5 text-xs text-zinc-600 border-y border-zinc-100">
                  Tidak ada produk dengan stok kritis saat ini.
                </div>
              ) : (
                <div className="divide-y divide-zinc-100 border-y border-zinc-100">
                  {metrics.lowStockProducts.slice(0, 3).map((prod) => {
                    const isVarProd = hasProductVariants(prod);
                    const totalStock = getProductTotalStock(prod);
                    return (
                      <div
                        key={prod.id}
                        className="py-2.5 flex items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-zinc-900 truncate">
                            {prod.name}
                          </p>
                          <p className="text-xs text-rose-700 font-mono tabular-nums">
                            Sisa {totalStock} {prod.unit}
                            {isVarProd ? ' · Multi varian' : ''}
                          </p>
                        </div>
                        {isVarProd ? (
                          <button
                            type="button"
                            onClick={() => onNavigateTab('products')}
                            className="rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-xs font-semibold text-teal-900 hover:bg-teal-100 whitespace-nowrap shrink-0 min-h-[36px]"
                          >
                            Atur Varian
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busyProductId === prod.id}
                            onClick={() => handleRestock(prod, 10)}
                            className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-stone-50 disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[36px] font-mono tabular-nums"
                          >
                            {busyProductId === prod.id ? '...' : '+10 Stok'}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-zinc-100 flex items-center justify-between text-xs gap-2">
            <span className="text-zinc-500 truncate">
              Kelola harga, foto, atau varian produk
            </span>
            <button
              type="button"
              onClick={() => onNavigateTab('products')}
              className="inline-flex items-center gap-1 font-semibold hover:underline whitespace-nowrap shrink-0"
              style={{ color: brand }}
            >
              <span>Buka Inventaris</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>

        <section className="lg:col-span-6 rounded-xl bg-white border border-zinc-200/90 overflow-hidden flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-zinc-100">
              <div className="min-w-0">
                <h2 className="font-display text-base font-bold text-zinc-900">
                  Produk Terlaris
                </h2>
                <p className="text-xs text-zinc-500">
                  5 produk dengan penjualan tertinggi
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('products')}
                className="text-xs font-semibold hover:underline whitespace-nowrap shrink-0"
                style={{ color: brand }}
              >
                Kelola Stok
              </button>
            </div>

            {metrics.topProducts.length === 0 ? (
              <div className="p-8 text-center text-xs text-zinc-500">
                Belum ada produk di katalog toko.
              </div>
            ) : (
              <div className="divide-y divide-zinc-100">
                {metrics.topProducts.map((p) => {
                  const sold = p.sold_count || 0;
                  const barPct = Math.max(6, Math.round((sold / metrics.maxSold) * 100));
                  return (
                    <div key={p.id} className="px-4 sm:px-5 py-3 flex items-center gap-3">
                      <div className="h-10 w-10 rounded-lg border border-zinc-200 bg-stone-50 overflow-hidden shrink-0 flex items-center justify-center">
                        {p.image_url ? (
                          <img
                            src={p.image_url}
                            alt={p.name}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <Package className="w-4 h-4 text-zinc-400" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-zinc-900 truncate">
                            {p.name}
                          </span>
                          <span className="font-mono font-semibold text-zinc-700 tabular-nums shrink-0">
                            {sold} terjual
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-1.5 rounded-full bg-stone-100 overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${barPct}%`,
                                backgroundColor: brand,
                              }}
                            />
                          </div>
                          <span className="text-[11px] font-mono text-zinc-500 tabular-nums shrink-0">
                            Stok {getProductTotalStock(p)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* 5. Transaksi COD Terbaru (Lebar Penuh agar Tabel Desktop & Kartu Mobile Lega) */}
      <section className="rounded-xl bg-white border border-zinc-200/90 overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-zinc-200/80">
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-zinc-900">
              Transaksi COD Terbaru
            </h2>
            <p className="text-xs text-zinc-500">
              5 pesanan terakhir yang masuk ke toko
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('orders')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-stone-50 whitespace-nowrap shrink-0 min-h-[38px]"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Semua Pesanan</span>
            <span className="sm:hidden">Semua</span>
          </button>
        </div>

        {metrics.recentOrders.length === 0 ? (
          <div className="p-8 text-center text-xs text-zinc-500">
            Belum ada pesanan masuk. Pesanan baru akan langsung tampil di sini.
          </div>
        ) : (
          <>
            {/* Daftar Kartu Mobile */}
            <div className="md:hidden divide-y divide-zinc-100">
              {metrics.recentOrders.map((ord) => {
                const meta = ORDER_STATUS_META[ord.status] || {
                  label: ord.status,
                  colorClass: 'text-zinc-700 bg-stone-100 border-zinc-200',
                };
                return (
                  <button
                    key={ord.id}
                    type="button"
                    onClick={() => onNavigateTab('orders')}
                    className="w-full text-left px-4 py-3.5 hover:bg-stone-50 transition-colors space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-zinc-900 truncate">
                        {ord.order_number}
                      </span>
                      <span
                        className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-semibold shrink-0 ${meta.colorClass}`}
                      >
                        {meta.label}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-zinc-800 truncate">
                        {ord.recipient_name} · Kec. {ord.district}
                      </span>
                      <span className="font-mono font-bold text-zinc-900 tabular-nums shrink-0">
                        {formatRupiah(ord.total_cod_idr)}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400">
                      {formatTanggalID(ord.created_at)}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Tabel Desktop */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 bg-stone-50/80 text-[11px] font-semibold text-zinc-500">
                    <th className="py-2.5 px-5">No. Pesanan</th>
                    <th className="py-2.5 px-5">Pembeli &amp; Wilayah</th>
                    <th className="py-2.5 px-5">Status</th>
                    <th className="py-2.5 px-5 text-right">Total COD</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 text-xs">
                  {metrics.recentOrders.map((ord) => {
                    const meta = ORDER_STATUS_META[ord.status] || {
                      label: ord.status,
                      colorClass: 'text-zinc-700 bg-stone-100 border-zinc-200',
                    };
                    return (
                      <tr
                        key={ord.id}
                        onClick={() => onNavigateTab('orders')}
                        className="hover:bg-stone-50 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-5 font-mono font-semibold text-zinc-900 whitespace-nowrap">
                          <div>{ord.order_number}</div>
                          <div className="text-[11px] font-sans font-normal text-zinc-400">
                            {formatTanggalID(ord.created_at)}
                          </div>
                        </td>
                        <td className="py-3 px-5">
                          <div className="font-semibold text-zinc-900 truncate max-w-[260px]">
                            {ord.recipient_name}
                          </div>
                          <div className="text-[11px] text-zinc-500 truncate max-w-[260px]">
                            Kec. {ord.district}
                          </div>
                        </td>
                        <td className="py-3 px-5 whitespace-nowrap">
                          <span
                            className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-semibold ${meta.colorClass}`}
                          >
                            {meta.label}
                          </span>
                        </td>
                        <td className="py-3 px-5 text-right font-mono font-bold text-zinc-900 tabular-nums whitespace-nowrap">
                          {formatRupiah(ord.total_cod_idr)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
};
