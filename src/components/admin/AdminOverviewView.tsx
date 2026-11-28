import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Package,
  Plus,
  ShoppingBag,
  TrendingUp,
  Truck,
} from 'lucide-react';
import {
  AdminDashboardSummary,
  Order,
  OrderStatus,
  Product,
} from '../../types/marketplace';
import { ORDER_STATUS_META, formatRupiah, formatTanggalID } from '../../lib/format';

interface AdminOverviewViewProps {
  summary: AdminDashboardSummary | null;
  orders: Order[];
  products: Product[];
  accentColor: string;
  onNavigateTab: (tab: 'orders' | 'products' | 'categories' | 'settings') => void;
  onQuickUpdateOrderStatus: (orderId: string, status: OrderStatus) => Promise<void>;
  onQuickRestock: (product: Product, addQty: number) => Promise<void>;
  onOpenNewProduct: () => void;
}

const PIPELINE_STAGES: { status: OrderStatus; label: string; barColor: string }[] = [
  { status: 'menunggu_konfirmasi', label: 'Menunggu', barColor: '#D97706' },
  { status: 'dikonfirmasi', label: 'Dikonfirmasi', barColor: '#EA580C' },
  { status: 'disiapkan', label: 'Disiapkan', barColor: '#4F46E5' },
  { status: 'dalam_pengantaran', label: 'Diantar Kurir', barColor: '#0284C7' },
  { status: 'selesai', label: 'Selesai COD', barColor: '#16A34A' },
  { status: 'dibatalkan', label: 'Dibatalkan', barColor: '#DC2626' },
];

export const AdminOverviewView: React.FC<AdminOverviewViewProps> = ({
  summary,
  orders,
  products,
  accentColor,
  onNavigateTab,
  onQuickUpdateOrderStatus,
  onQuickRestock,
  onOpenNewProduct,
}) => {
  const [chartMode, setChartMode] = useState<'pipeline' | 'revenue'>('pipeline');
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [busyProductId, setBusyProductId] = useState<string | null>(null);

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

    const pendingOrders = orders.filter(
      (o) =>
        o.status === 'menunggu_konfirmasi' ||
        o.shipping_status === 'pending_confirmation'
    );
    const pendingValue = pendingOrders.reduce(
      (acc, o) => acc + o.total_cod_idr,
      0
    );

    const activeDeliveries = orders.filter((o) =>
      ['dikonfirmasi', 'disiapkan', 'dalam_pengantaran'].includes(o.status)
    );

    const activeProducts = products.filter((p) => p.is_active);
    const lowStockProducts = products
      .filter((p) => p.is_active && p.stock <= 5)
      .sort((a, b) => a.stock - b.stock);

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

  return (
    <div className="space-y-6">
      {/* Baris 1: Strip 4 KPI Utama */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl bg-white border border-slate-200 p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500">
              Omset &amp; Profit COD Selesai
            </span>
            <TrendingUp className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          <div>
            <p className="font-display text-2xl font-bold text-slate-900 tabular-nums tracking-tight">
              {formatRupiah(metrics.totalSales)}
            </p>
            <p className="text-xs font-semibold text-emerald-700 mt-1 font-mono tabular-nums">
              Profit: {metrics.completedProfit >= 0 ? '+' : ''}
              {formatRupiah(metrics.completedProfit)} ({metrics.profitMarginPct}%)
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
              {metrics.completedCount} transaksi · Rata-rata{' '}
              {formatRupiah(metrics.avgTicket)}
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-white border border-slate-200 p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500">
              Perlu Konfirmasi Toko
            </span>
            <Clock className="w-4 h-4 text-amber-600 shrink-0" />
          </div>
          <div>
            <p className="font-display text-2xl font-bold text-slate-900 tabular-nums tracking-tight">
              {summary?.pending_orders_count ?? metrics.pendingOrders.length}{' '}
              <span className="text-sm font-medium text-slate-500">pesanan</span>
            </p>
            <p className="text-xs text-slate-500 mt-1 tabular-nums">
              Potensi COD {formatRupiah(metrics.pendingValue)}
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-white border border-slate-200 p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500">
              Pengantaran Aktif
            </span>
            <Truck className="w-4 h-4 text-sky-600 shrink-0" />
          </div>
          <div>
            <p className="font-display text-2xl font-bold text-slate-900 tabular-nums tracking-tight">
              {summary?.active_orders_count ?? metrics.activeDeliveries.length}{' '}
              <span className="text-sm font-medium text-slate-500">berjalan</span>
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Dikonfirmasi, disiapkan &amp; kurir
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-white border border-slate-200 p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500">
              Katalog &amp; Stok Menipis
            </span>
            <Package
              className={`w-4 h-4 shrink-0 ${
                metrics.lowStockProducts.length > 0
                  ? 'text-rose-600'
                  : 'text-slate-500'
              }`}
            />
          </div>
          <div>
            <p className="font-display text-2xl font-bold text-slate-900 tabular-nums tracking-tight">
              {metrics.activeProductsCount}{' '}
              <span className="text-sm font-medium text-slate-500">
                / {metrics.totalProductsCount} produk aktif
              </span>
            </p>
            <p
              className={`text-xs mt-1 font-medium tabular-nums ${
                metrics.lowStockProducts.length > 0
                  ? 'text-rose-600'
                  : 'text-emerald-700'
              }`}
            >
              {metrics.lowStockProducts.length > 0
                ? `${metrics.lowStockProducts.length} produk stok ≤ 5`
                : 'Semua stok aman (> 5)'}
            </p>
          </div>
        </div>
      </div>

      {/* Baris 2: Grafik Analitik + Antrean Tindakan Prioritas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Kiri (7 kol): Grafik Distribusi Pesanan & Komposisi Pendapatan */}
        <section className="lg:col-span-7 rounded-xl bg-white border border-slate-200 p-5 flex flex-col justify-between gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Analitik Alur Pesanan &amp; Pendapatan COD
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Ringkasan volume transaksi dan nilai barang vs ongkir rute
              </p>
            </div>
            <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setChartMode('pipeline')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  chartMode === 'pipeline'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Status Pesanan
              </button>
              <button
                type="button"
                onClick={() => setChartMode('revenue')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  chartMode === 'revenue'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Produk vs Ongkir
              </button>
            </div>
          </div>

          {chartMode === 'pipeline' ? (
            <div className="space-y-3.5 flex-1 flex flex-col justify-center">
              {metrics.stageStats.map((st) => {
                const widthPct =
                  st.count === 0
                    ? 0
                    : Math.max(8, Math.round((st.count / metrics.maxStageCount) * 100));
                return (
                  <div key={st.status} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-medium text-slate-700">
                        {st.label}
                      </span>
                      <span className="font-mono tabular-nums text-slate-600">
                        <strong className="text-slate-900">{st.count}</strong>{' '}
                        pesanan · {formatRupiah(st.totalIdr)}
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-md bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-md transition-all duration-300"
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
          ) : (
            <div className="space-y-5 flex-1 flex flex-col justify-center">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3.5 space-y-1">
                  <p className="text-xs font-medium text-slate-500">
                    Nilai Barang Terjual (Selesai)
                  </p>
                  <p className="font-display text-lg font-bold text-slate-900 font-mono tabular-nums">
                    {formatRupiah(metrics.completedProductRev)}
                  </p>
                  <p className="text-xs text-slate-500 tabular-nums">
                    Modal (HPP): {formatRupiah(metrics.completedProductCost)}
                  </p>
                </div>
                <div className="rounded-lg bg-emerald-50/70 border border-emerald-200/80 p-3.5 space-y-1">
                  <p className="text-xs font-medium text-emerald-800">
                    Profit Bersih Produk (Laba)
                  </p>
                  <p
                    className={`font-display text-lg font-bold font-mono tabular-nums ${
                      metrics.completedProfit >= 0
                        ? 'text-emerald-700'
                        : 'text-rose-700'
                    }`}
                  >
                    {metrics.completedProfit >= 0 ? '+' : ''}
                    {formatRupiah(metrics.completedProfit)}
                  </p>
                  <p className="text-xs text-emerald-700 tabular-nums">
                    Margin laba {metrics.profitMarginPct}% dari penjualan produk
                  </p>
                </div>
              </div>

              <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3.5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    Pendapatan Ongkir Kurir (Selesai)
                  </p>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    {metrics.totalSales > 0
                      ? `${Math.round(
                          (metrics.completedShippingRev / metrics.totalSales) * 100
                        )}% dari total COD`
                      : 'Belum ada transaksi selesai'}
                  </p>
                </div>
                <p className="font-display text-lg font-bold text-slate-900 font-mono tabular-nums">
                  {formatRupiah(metrics.completedShippingRev)}
                </p>
              </div>

              {/* SVG Komposisi Horizontal */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span>Proporsi Pendapatan COD Selesai</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {formatRupiah(metrics.totalSales)}
                  </span>
                </div>
                <svg
                  viewBox="0 0 400 20"
                  className="w-full h-5 rounded-md overflow-hidden bg-slate-100"
                  role="img"
                  aria-label="Komposisi pendapatan barang dan ongkir"
                >
                  {metrics.totalSales > 0 && (
                    <>
                      <rect
                        x="0"
                        y="0"
                        width={
                          (metrics.completedProductRev / metrics.totalSales) * 400
                        }
                        height="20"
                        fill={accentColor}
                      />
                      <rect
                        x={
                          (metrics.completedProductRev / metrics.totalSales) * 400
                        }
                        y="0"
                        width={
                          (metrics.completedShippingRev / metrics.totalSales) * 400
                        }
                        height="20"
                        fill="#0F172A"
                      />
                    </>
                  )}
                </svg>
                <div className="flex items-center gap-5 text-xs text-slate-600 pt-1">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-xs inline-block"
                      style={{ backgroundColor: accentColor }}
                    />
                    Penjualan Produk
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs inline-block bg-slate-900" />
                    Ongkir Pengantaran
                  </span>
                </div>
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500">
              Total pesanan tercatat: <strong className="text-slate-800 tabular-nums">{orders.length}</strong>
            </span>
            <button
              type="button"
              onClick={() => onNavigateTab('orders')}
              className="inline-flex items-center gap-1 font-semibold text-slate-900 hover:underline whitespace-nowrap shrink-0"
            >
              <span>Kelola Semua Pesanan</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>

        {/* Kanan (5 kol): Antrean Tindakan Cepat (Pesanan Menunggu & Restok Stok Menipis) */}
        <section className="lg:col-span-5 rounded-xl bg-white border border-slate-200 p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Tindakan Prioritas Penjual
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Konfirmasi pesanan masuk &amp; isi ulang stok kritis
                </p>
              </div>
            </div>

            {/* Bagian 1: Pesanan Perlu Konfirmasi */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">
                  Pesanan Menunggu ({metrics.pendingOrders.length})
                </span>
                {metrics.pendingOrders.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab('orders')}
                    className="text-xs font-semibold hover:underline"
                    style={{ color: accentColor }}
                  >
                    Lihat semua
                  </button>
                )}
              </div>

              {metrics.pendingOrders.length === 0 ? (
                <div className="rounded-lg bg-slate-50 border border-slate-200/70 px-3.5 py-3 flex items-center gap-2.5 text-xs text-slate-600">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Semua pesanan masuk sudah dikonfirmasi.</span>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {metrics.pendingOrders.slice(0, 3).map((ord) => (
                    <div
                      key={ord.id}
                      className="p-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="font-mono text-xs font-bold text-slate-900 truncate">
                          {ord.order_number}
                        </p>
                        <p className="text-xs text-slate-500 truncate">
                          {ord.recipient_name} ·{' '}
                          <span className="font-mono font-semibold text-slate-800 tabular-nums">
                            {formatRupiah(ord.total_cod_idr)}
                          </span>
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busyOrderId === ord.id}
                        onClick={() => handleConfirmPending(ord.id)}
                        style={{ backgroundColor: accentColor }}
                        className="rounded-lg px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[34px]"
                      >
                        {busyOrderId === ord.id ? 'Memproses...' : 'Konfirmasi'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Bagian 2: Stok Menipis & Restok Kilat */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700 inline-flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                  <span>Stok Menipis ≤ 5 ({metrics.lowStockProducts.length})</span>
                </span>
                <button
                  type="button"
                  onClick={onOpenNewProduct}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-slate-900"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Produk Baru</span>
                </button>
              </div>

              {metrics.lowStockProducts.length === 0 ? (
                <div className="rounded-lg bg-slate-50 border border-slate-200/70 px-3.5 py-3 text-xs text-slate-600">
                  Tidak ada produk dengan stok kritis saat ini.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {metrics.lowStockProducts.slice(0, 3).map((prod) => (
                    <div
                      key={prod.id}
                      className="p-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 truncate">
                          {prod.name}
                        </p>
                        <p className="text-xs text-rose-600 font-mono tabular-nums">
                          Sisa {prod.stock} {prod.unit}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busyProductId === prod.id}
                        onClick={() => handleRestock(prod, 10)}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[34px] font-mono tabular-nums"
                      >
                        {busyProductId === prod.id ? '...' : '+10 Stok'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500">Perlu ubah harga atau foto produk?</span>
            <button
              type="button"
              onClick={() => onNavigateTab('products')}
              className="inline-flex items-center gap-1 font-semibold text-slate-900 hover:underline whitespace-nowrap shrink-0"
            >
              <span>Buka Inventaris</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>
      </div>

      {/* Baris 3: Tabel Pesanan Terbaru + Produk Terlaris */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-7 rounded-xl bg-white border border-slate-200 overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Transaksi COD Terbaru
              </h2>
              <p className="text-xs text-slate-500">
                5 pesanan terakhir dari pembeli kabupaten
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('orders')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Semua Pesanan</span>
            </button>
          </div>

          {metrics.recentOrders.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Belum ada pesanan masuk. Pesanan baru akan langsung tampil di tabel ini.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">No. Pesanan</th>
                    <th className="py-2.5 px-4">Pembeli &amp; Wilayah</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Total COD</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {metrics.recentOrders.map((ord) => {
                    const meta = ORDER_STATUS_META[ord.status] || {
                      label: ord.status,
                      colorClass: 'text-slate-700 bg-slate-100 border-slate-200',
                    };
                    return (
                      <tr
                        key={ord.id}
                        onClick={() => onNavigateTab('orders')}
                        className="hover:bg-slate-50 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                          <div>{ord.order_number}</div>
                          <div className="text-[11px] font-sans font-normal text-slate-400">
                            {formatTanggalID(ord.created_at)}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900 truncate max-w-[180px]">
                            {ord.recipient_name}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[180px]">
                            Kec. {ord.district}
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-semibold ${meta.colorClass}`}
                          >
                            {meta.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                          {formatRupiah(ord.total_cod_idr)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="lg:col-span-5 rounded-xl bg-white border border-slate-200 overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Produk Terlaris
              </h2>
              <p className="text-xs text-slate-500">
                Berdasarkan jumlah unit terjual
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('products')}
              className="text-xs font-semibold text-slate-700 hover:text-slate-900 hover:underline whitespace-nowrap shrink-0"
            >
              Kelola Stok
            </button>
          </div>

          {metrics.topProducts.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Belum ada produk di katalog toko.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {metrics.topProducts.map((p) => {
                const sold = p.sold_count || 0;
                const barPct = Math.max(6, Math.round((sold / metrics.maxSold) * 100));
                return (
                  <div key={p.id} className="px-5 py-3 flex items-center gap-3">
                    <div className="h-10 w-10 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden shrink-0 flex items-center justify-center">
                      {p.image_url ? (
                        <img
                          src={p.image_url}
                          alt={p.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Package className="w-4 h-4 text-slate-400" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900 truncate">
                          {p.name}
                        </span>
                        <span className="font-mono font-semibold text-slate-700 tabular-nums shrink-0">
                          {sold} terjual
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${barPct}%`,
                              backgroundColor: accentColor,
                            }}
                          />
                        </div>
                        <span className="text-[11px] font-mono text-slate-500 tabular-nums shrink-0">
                          Stok {p.stock}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
