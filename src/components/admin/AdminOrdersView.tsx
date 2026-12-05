import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Hash,
  History,
  Loader2,
  MessageCircle,
  Package,
  Search,
  Truck,
  XCircle,
} from 'lucide-react';
import { Order, OrderStatus, Product } from '../../types/marketplace';
import { useIncrementalBatch } from '../../hooks/useIncrementalBatch';
import {
  ORDER_STATUS_META,
  formatRupiah,
  formatTanggalID,
  getOrderStatusCardTheme,
} from '../../lib/format';

interface AdminOrdersViewProps {
  orders: Order[];
  products?: Product[];
  orderUnreadCounts?: Record<string, number>;
  openingChatOrderId?: string | null;
  totalServerCount?: number;
  hasMoreServer?: boolean;
  loadingMoreServer?: boolean;
  onLoadMoreServer?: () => void;
  onQueryChange?: (query: { status: 'all' | OrderStatus; search: string }) => void;
  accentColor: string;
  onUpdateOrderStatus: (
    orderId: string,
    status: OrderStatus,
    trackingNumber?: string | null
  ) => Promise<void>;
  onOpenOrderChat?: (order: Order) => void;
}

const OrderProductThumb: React.FC<{
  src?: string | null;
  alt: string;
  sizeClass?: string;
}> = ({ src, alt, sizeClass = 'h-11 w-11' }) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);

  return (
    <div
      className={`${sizeClass} shrink-0 overflow-hidden rounded-lg border border-zinc-200 bg-stone-100 flex items-center justify-center text-zinc-400`}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <Package className="w-4 h-4" />
      )}
    </div>
  );
};

const STATUS_FILTERS: { id: 'all' | OrderStatus; label: string }[] = [
  { id: 'all', label: 'Semua' },
  { id: 'baru', label: 'Baru' },
  { id: 'dikonfirmasi', label: 'Dikonfirmasi' },
  { id: 'diantar', label: 'Diantar' },
  { id: 'selesai', label: 'Selesai' },
  { id: 'dibatalkan', label: 'Dibatalkan' },
];

// Alur berurutan: baru -> dikonfirmasi -> diantar -> selesai
const NEXT_STAGE_CTA: Partial<
  Record<OrderStatus, { next: OrderStatus; label: string }>
> = {
  baru: { next: 'dikonfirmasi', label: 'Konfirmasi Pesanan' },
  dikonfirmasi: { next: 'diantar', label: 'Kirim / Diantar Kurir' },
  diantar: { next: 'selesai', label: 'Selesaikan (COD Lunas)' },
};

export const AdminOrdersView: React.FC<AdminOrdersViewProps> = ({
  orders,
  products = [],
  orderUnreadCounts = {},
  openingChatOrderId = null,
  totalServerCount,
  hasMoreServer = false,
  loadingMoreServer = false,
  onLoadMoreServer,
  onQueryChange,
  accentColor,
  onUpdateOrderStatus,
  onOpenOrderChat,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<
    Record<string, boolean>
  >({});
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [trackingDrafts, setTrackingDrafts] = useState<Record<string, string>>(
    {}
  );
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  const didMountQueryRef = useRef(false);
  const onQueryChangeRef = useRef(onQueryChange);
  onQueryChangeRef.current = onQueryChange;

  useEffect(() => {
    if (!didMountQueryRef.current) {
      didMountQueryRef.current = true;
      return;
    }
    const timer = window.setTimeout(() => {
      onQueryChangeRef.current?.({
        status: statusFilter,
        search: searchQuery.trim(),
      });
    }, searchQuery.trim() ? 280 : 0);
    return () => window.clearTimeout(timer);
  }, [statusFilter, searchQuery]);

  const productImageMap = useMemo(() => {
    const map = new Map<string, string>();
    products.forEach((p) => {
      if (p.image_url) map.set(p.id, p.image_url);
    });
    return map;
  }, [products]);

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = { all: orders.length };
    orders.forEach((o) => {
      counts[o.status] = (counts[o.status] || 0) + 1;
    });
    return counts;
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((ord) => {
      if (statusFilter !== 'all' && ord.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (ord.order_number || '').toLowerCase().includes(q) ||
        (ord.recipient_name || '').toLowerCase().includes(q) ||
        (ord.recipient_phone || '').toLowerCase().includes(q) ||
        (ord.district || '').toLowerCase().includes(q) ||
        (ord.city || ord.regency || '').toLowerCase().includes(q) ||
        (ord.tracking_number || '').toLowerCase().includes(q)
      );
    });
  }, [orders, statusFilter, searchQuery]);

  const {
    visibleCount,
    hasMore,
    nextBatchCount,
    isStepping,
    loadMore,
    sentinelRef,
  } = useIncrementalBatch({
    totalItems: filteredOrders.length,
    initialCount: 15,
    stepCount: 15,
    resetKey: `${statusFilter}|${searchQuery}`,
  });

  const wasLoadingMoreRef = useRef(false);
  useEffect(() => {
    if (loadingMoreServer) {
      wasLoadingMoreRef.current = true;
      return;
    }
    if (wasLoadingMoreRef.current) {
      wasLoadingMoreRef.current = false;
      if (visibleCount < filteredOrders.length) {
        loadMore();
      }
    }
  }, [loadingMoreServer, visibleCount, filteredOrders.length, loadMore]);

  const visibleOrders = useMemo(
    () => filteredOrders.slice(0, visibleCount),
    [filteredOrders, visibleCount]
  );

  const effectiveTotalCount =
    totalServerCount !== undefined
      ? Math.max(filteredOrders.length, totalServerCount)
      : filteredOrders.length;
  const combinedHasMore = hasMore || Boolean(hasMoreServer);
  const combinedRemainingCount = Math.max(
    0,
    effectiveTotalCount - visibleOrders.length
  );
  const combinedNextBatchCount = hasMore
    ? nextBatchCount
    : Math.min(25, Math.max(1, combinedRemainingCount));
  const handleCombinedLoadMore = () => {
    if (hasMore) {
      loadMore();
    } else if (hasMoreServer && onLoadMoreServer && !loadingMoreServer) {
      onLoadMoreServer();
    }
  };

  const handleStatusChange = async (
    orderId: string,
    status: OrderStatus,
    trackingNumber?: string | null
  ) => {
    setBusyOrderId(orderId);
    try {
      await onUpdateOrderStatus(orderId, status, trackingNumber);
      if (status === 'dibatalkan') {
        setConfirmCancelId(null);
      }
    } finally {
      setBusyOrderId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar Pencarian & Filter Segmented */}
      <div className="rounded-xl bg-white border border-zinc-200 p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari no. pesanan, nama pembeli, HP, kota, atau resi..."
              className="w-full h-10 rounded-lg border border-zinc-200 bg-stone-50 pl-9 pr-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:border-teal-800 focus:outline-none"
            />
          </div>
          <p className="text-xs text-zinc-500 tabular-nums">
            Menampilkan <strong className="text-zinc-900">{visibleOrders.length}</strong>{' '}
            dari {effectiveTotalCount} pesanan
          </p>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar p-1 rounded-lg bg-stone-200/70">
          {STATUS_FILTERS.map((f) => {
            const active = statusFilter === f.id;
            const count =
              f.id === 'all' && statusFilter === 'all' && !searchQuery.trim()
                ? effectiveTotalCount
                : statusCounts[f.id] || 0;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                  active
                    ? 'bg-white text-zinc-900 shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                <span>{f.label}</span>
                <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                  ({count})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Daftar Pesanan */}
      {filteredOrders.length === 0 ? (
        <div className="rounded-xl bg-white border border-zinc-200 p-10 text-center space-y-2">
          <Truck className="w-8 h-8 text-zinc-300 mx-auto" />
          <p className="text-sm font-bold text-zinc-900">
            Tidak ada pesanan yang cocok
          </p>
          <p className="text-xs text-zinc-500">
            Ubah filter status atau kata kunci pencarian untuk melihat pesanan lain.
          </p>
          {(statusFilter !== 'all' || searchQuery) && (
            <button
              type="button"
              onClick={() => {
                setStatusFilter('all');
                setSearchQuery('');
              }}
              className="mt-2 rounded-lg border border-zinc-300 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-stone-50"
            >
              Reset Filter
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {visibleOrders.map((ord) => {
            const meta = ORDER_STATUS_META[ord.status] || {
              label: ord.status,
              colorClass: 'text-zinc-800 bg-stone-100 border-zinc-200',
            };
            const nextCta = NEXT_STAGE_CTA[ord.status];
            const orderUnread = orderUnreadCounts[ord.id] || 0;
            const isOpeningChat = openingChatOrderId === ord.id;
            const cardTheme = getOrderStatusCardTheme(ord.status);
            const showHistory = Boolean(expandedHistoryIds[ord.id]);
            const isBusy = busyOrderId === ord.id;
            const ordItems = ord.items || ord.order_items || [];
            const detailAddress = ord.address_detail || ord.street_address || '';
            const cityName = ord.city || ord.regency || '';
            const buyerNotes = ord.notes || ord.courier_note || '';
            const trackingValue =
              trackingDrafts[ord.id] !== undefined
                ? trackingDrafts[ord.id]
                : ord.tracking_number || '';
            const hasTrackingDraftChange =
              trackingDrafts[ord.id] !== undefined &&
              trackingDrafts[ord.id].trim() !== (ord.tracking_number || '');
            const canEditStatus =
              ord.status !== 'selesai' && ord.status !== 'dibatalkan';

            return (
              <article
                key={ord.id}
                className={`relative rounded-xl bg-white border overflow-hidden pl-1.5 shadow-sm ${cardTheme.borderClass}`}
              >
                <span
                  aria-hidden
                  className={`absolute inset-y-0 left-0 w-1.5 ${cardTheme.accentBarClass}`}
                />
                {/* Header Pesanan */}
                <div
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 py-3.5 sm:py-4 border-b ${cardTheme.headerBgClass}`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-zinc-900">
                        {ord.order_number}
                      </span>
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${meta.colorClass}`}
                      >
                        {meta.label}
                      </span>
                      {ord.tracking_number && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-zinc-700">
                          <Hash className="w-3 h-3 text-zinc-500" />
                          <span>{ord.tracking_number}</span>
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-500 break-words">
                      {formatTanggalID(ord.created_at)} · Pembeli:{' '}
                      <strong className="text-zinc-800">
                        {ord.recipient_name}
                      </strong>{' '}
                      <span className="font-mono">({ord.recipient_phone})</span>
                    </p>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 w-full sm:w-auto pt-2 sm:pt-0 border-t border-zinc-200/70 sm:border-t-0">
                    {onOpenOrderChat && (
                      <button
                        type="button"
                        disabled={isOpeningChat}
                        onClick={() => onOpenOrderChat(ord)}
                        className="relative inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-900 hover:bg-teal-100 whitespace-nowrap shrink-0 min-h-[40px] disabled:opacity-60"
                      >
                        {isOpeningChat ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <MessageCircle className="w-3.5 h-3.5" />
                        )}
                        <span>{isOpeningChat ? 'Membuka...' : 'Chat Pembeli'}</span>
                        {orderUnread > 0 && (
                          <span className="flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                            {orderUnread > 99 ? '99+' : orderUnread}
                          </span>
                        )}
                      </button>
                    )}
                    <div className="text-right ml-auto sm:ml-0">
                      <p className="text-[11px] text-zinc-500">Total Tagihan COD</p>
                      <p
                        className="font-display text-base sm:text-lg font-bold font-mono tabular-nums"
                        style={{ color: accentColor || '#356B65' }}
                      >
                        {formatRupiah(ord.total_cod_idr)}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Isi Detail 2 Kolom: Alamat + Item & Penagihan */}
                <div className="p-4 sm:p-5 space-y-4 sm:space-y-5">
                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                    {/* Kolom Kiri: Alamat & Item */}
                    <div className="xl:col-span-7 space-y-4 min-w-0">
                      <div className="space-y-1.5 text-xs">
                        <span className="font-semibold text-zinc-900">
                          Tujuan Pengantaran Kurir
                        </span>
                        <p className="text-zinc-700 leading-relaxed">
                          {detailAddress}
                        </p>
                        <p className="text-zinc-500">
                          Kec. {ord.district}
                          {cityName ? `, ${cityName}` : ''}
                          {ord.province ? `, ${ord.province}` : ''}
                          {ord.postal_code ? ` ${ord.postal_code}` : ''}
                        </p>
                        {buyerNotes && (
                          <p className="text-zinc-600 bg-stone-50 border border-zinc-200/80 rounded-lg px-3 py-2">
                            Catatan Pembeli: &ldquo;{buyerNotes}&rdquo;
                          </p>
                        )}
                      </div>

                      {/* Daftar Item Mobile */}
                      <div className="sm:hidden rounded-lg border border-zinc-200 divide-y divide-zinc-100 overflow-hidden bg-white">
                        {ordItems.map((it) => {
                          const itemImage =
                            it.product_image_snapshot ||
                            productImageMap.get(it.product_id) ||
                            '';
                          return (
                            <div
                              key={it.id}
                              className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <OrderProductThumb
                                  src={itemImage}
                                  alt={it.product_name_snapshot}
                                  sizeClass="h-12 w-12"
                                />
                                <div className="min-w-0">
                                  <p className="font-semibold text-zinc-900 truncate">
                                    {it.product_name_snapshot}
                                  </p>
                                  {it.variant_name_snapshot && (
                                    <p className="text-[11px] font-semibold text-teal-800 truncate">
                                      Varian: {it.variant_name_snapshot}
                                    </p>
                                  )}
                                  <p className="text-[11px] font-mono tabular-nums text-zinc-500">
                                    {it.quantity} {it.unit_snapshot} ×{' '}
                                    {formatRupiah(it.price_idr_snapshot)}
                                  </p>
                                </div>
                              </div>
                              <span className="font-mono font-bold text-zinc-900 tabular-nums shrink-0">
                                {formatRupiah(it.subtotal_idr)}
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      {/* Tabel Item Desktop */}
                      <div className="hidden sm:block rounded-lg border border-zinc-200 overflow-hidden">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-stone-50 border-b border-zinc-200 text-[11px] font-semibold text-zinc-500">
                              <th className="py-2 px-3">Produk</th>
                              <th className="py-2 px-3 text-right">Qty</th>
                              <th className="py-2 px-3 text-right">Harga</th>
                              <th className="py-2 px-3 text-right">Subtotal</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-zinc-100">
                            {ordItems.map((it) => {
                              const itemImage =
                                it.product_image_snapshot ||
                                productImageMap.get(it.product_id) ||
                                '';
                              return (
                                <tr key={it.id}>
                                  <td className="py-2.5 px-3 font-medium text-zinc-900">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      <OrderProductThumb
                                        src={itemImage}
                                        alt={it.product_name_snapshot}
                                        sizeClass="h-10 w-10"
                                      />
                                      <div className="min-w-0">
                                        <span className="block break-words">
                                          {it.product_name_snapshot}
                                        </span>
                                        {it.variant_name_snapshot && (
                                          <span className="inline-block mt-0.5 rounded bg-teal-50 border border-teal-200/80 px-1.5 py-0.5 text-[10px] font-semibold text-teal-800">
                                            {it.variant_name_snapshot}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-600 whitespace-nowrap">
                                    {it.quantity} {it.unit_snapshot}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-600 whitespace-nowrap">
                                    {formatRupiah(it.price_idr_snapshot)}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono font-semibold text-zinc-900 tabular-nums whitespace-nowrap">
                                    {formatRupiah(it.subtotal_idr)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Kolom Kanan: Rincian COD & Nomor Resi */}
                    <div className="xl:col-span-5 rounded-lg bg-stone-50 border border-zinc-200/80 p-4 flex flex-col justify-between gap-4 text-xs">
                      <div className="space-y-2">
                        <p className="font-semibold text-zinc-900">
                          Rincian Penagihan COD
                        </p>
                        <div className="space-y-1.5 pt-1">
                          <div className="flex items-center justify-between text-zinc-600">
                            <span>Subtotal Produk</span>
                            <span className="font-mono font-semibold text-zinc-900 tabular-nums">
                              {formatRupiah(ord.subtotal_idr)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-zinc-600">
                            <span>Ongkos Kirim</span>
                            <span className="font-mono font-semibold text-zinc-900 tabular-nums">
                              {formatRupiah(ord.shipping_fee_idr)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between pt-2 border-t border-zinc-200 font-bold text-zinc-900">
                            <span>Total COD Dibayar</span>
                            <span className="font-mono tabular-nums text-sm">
                              {formatRupiah(ord.total_cod_idr)}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Input Nomor Resi / Kode Pengantaran */}
                      <div className="pt-3 border-t border-zinc-200/80 space-y-2">
                        <label className="block font-semibold text-zinc-800">
                          Nomor Resi / Kode Pengantaran
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            maxLength={80}
                            disabled={isBusy}
                            value={trackingValue}
                            onChange={(e) =>
                              setTrackingDrafts((prev) => ({
                                ...prev,
                                [ord.id]: e.target.value,
                              }))
                            }
                            placeholder="Contoh: COD-KURIR-01"
                            className="flex-1 min-w-0 h-9 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs font-mono text-zinc-900 placeholder:font-sans focus:border-teal-800 focus:outline-none disabled:bg-stone-100"
                          />
                          <button
                            type="button"
                            disabled={isBusy || !hasTrackingDraftChange}
                            onClick={() =>
                              void handleStatusChange(
                                ord.id,
                                ord.status,
                                trackingValue.trim() || null
                              )
                            }
                            className="h-9 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-800 hover:bg-stone-100 disabled:opacity-45 whitespace-nowrap shrink-0"
                          >
                            Simpan Resi
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Toolbar Aksi Status Berurutan & Riwayat */}
                  <div className="pt-4 border-t border-zinc-100 flex flex-col gap-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {nextCta && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleStatusChange(
                                ord.id,
                                nextCta.next,
                                trackingDrafts[ord.id] !== undefined
                                  ? trackingDrafts[ord.id].trim() || null
                                  : undefined
                              )
                            }
                            style={{ backgroundColor: accentColor || '#356B65' }}
                            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[42px] sm:min-h-[38px]"
                          >
                            {isBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
                            <span>{isBusy ? 'Memproses...' : nextCta.label}</span>
                          </button>
                        )}

                        {canEditStatus && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              setConfirmCancelId(
                                confirmCancelId === ord.id ? null : ord.id
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 whitespace-nowrap shrink-0 min-h-[38px] disabled:opacity-50"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Batalkan</span>
                          </button>
                        )}
                      </div>

                      {ord.history && ord.history.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedHistoryIds((prev) => ({
                              ...prev,
                              [ord.id]: !prev[ord.id],
                            }))
                          }
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-900 whitespace-nowrap shrink-0 min-h-[36px] self-start sm:self-auto"
                        >
                          <History className="w-3.5 h-3.5" />
                          <span>Riwayat ({ord.history.length})</span>
                          {showHistory ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                    </div>

                    {confirmCancelId === ord.id && (
                      <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <p className="text-xs font-semibold text-rose-900">
                          Yakin ingin membatalkan pesanan {ord.order_number}?
                        </p>
                        <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleStatusChange(ord.id, 'dibatalkan')
                            }
                            className="rounded-lg bg-rose-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-800 min-h-[40px] disabled:opacity-50"
                          >
                            {isBusy ? 'Membatalkan...' : 'Konfirmasi Batal'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmCancelId(null)}
                            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-700 min-h-[40px]"
                          >
                            Tutup
                          </button>
                        </div>
                      </div>
                    )}

                    {showHistory && ord.history && (
                      <div className="rounded-lg bg-stone-50 border border-zinc-200/80 p-3 space-y-2 text-xs">
                        {ord.history.map((h) => (
                          <div
                            key={h.id}
                            className="flex flex-wrap items-center justify-between gap-2 text-zinc-600"
                          >
                            <div>
                              <span className="font-semibold text-zinc-900">
                                {ORDER_STATUS_META[h.new_status as OrderStatus]
                                  ?.label || h.new_status}
                              </span>
                              {h.note && <span className="ml-1.5">· {h.note}</span>}
                            </div>
                            <span className="font-mono text-[11px] text-zinc-400">
                              {formatTanggalID(h.created_at)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}

          {filteredOrders.length > 0 && (
            <div
              ref={sentinelRef}
              className="flex flex-col sm:flex-row items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 text-xs text-zinc-600"
            >
              <span className="tabular-nums">
                Menampilkan{' '}
                <strong className="text-zinc-900">{visibleOrders.length}</strong>{' '}
                dari <strong className="text-zinc-900">{effectiveTotalCount}</strong>{' '}
                pesanan
              </span>
              {combinedHasMore ? (
                <button
                  type="button"
                  onClick={handleCombinedLoadMore}
                  disabled={isStepping || loadingMoreServer}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-800 hover:bg-stone-50 disabled:opacity-70 min-h-[38px]"
                >
                  {isStepping || loadingMoreServer ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-800" />
                      <span>Memuat {combinedNextBatchCount} pesanan...</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5 text-teal-800" />
                      <span>
                        Muat {combinedNextBatchCount} Pesanan Berikutnya (sisa{' '}
                        {combinedRemainingCount})
                      </span>
                    </>
                  )}
                </button>
              ) : (
                effectiveTotalCount > 15 && (
                  <span className="text-[11px] text-zinc-400">
                    Semua {effectiveTotalCount} pesanan telah dimuat
                  </span>
                )
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
