import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  History,
  Loader2,
  MapPin,
  MessageCircle,
  Package,
  Search,
  Truck,
  XCircle,
} from 'lucide-react';
import { Order, OrderStatus, Product } from '../../types/marketplace';
import { useIncrementalBatch } from '../../hooks/useIncrementalBatch';
import {
  getOrderThreadUnreadCount,
  subscribeChatUpdates,
} from '../../lib/chatStore';
import {
  ORDER_STATUS_META,
  SHIPPING_STATUS_META,
  formatRupiah,
  formatTanggalID,
  getOrderStatusCardTheme,
} from '../../lib/format';

interface AdminOrdersViewProps {
  orders: Order[];
  products?: Product[];
  accentColor: string;
  onUpdateOrderStatus: (
    orderId: string,
    status: OrderStatus,
    note?: string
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
  { id: 'menunggu_konfirmasi', label: 'Menunggu' },
  { id: 'dikonfirmasi', label: 'Dikonfirmasi' },
  { id: 'disiapkan', label: 'Disiapkan' },
  { id: 'dalam_pengantaran', label: 'Diantar Kurir' },
  { id: 'selesai', label: 'Selesai' },
  { id: 'dibatalkan', label: 'Dibatalkan' },
];

const NEXT_STAGE_CTA: Partial<
  Record<OrderStatus, { next: OrderStatus; label: string }>
> = {
  menunggu_konfirmasi: { next: 'dikonfirmasi', label: 'Konfirmasi Pesanan' },
  dikonfirmasi: { next: 'disiapkan', label: 'Mulai Siapkan Barang' },
  disiapkan: { next: 'dalam_pengantaran', label: 'Kirim dengan Kurir' },
  dalam_pengantaran: { next: 'selesai', label: 'Selesaikan (COD Lunas)' },
};

export const AdminOrdersView: React.FC<AdminOrdersViewProps> = ({
  orders,
  products = [],
  accentColor,
  onUpdateOrderStatus,
  onOpenOrderChat,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<
    Record<string, boolean>
  >({});
  const [cancelingOrderId, setCancelingOrderId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [, setChatRevision] = useState(0);

  useEffect(() => {
    return subscribeChatUpdates(() => setChatRevision((n) => n + 1));
  }, []);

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
        ord.order_number.toLowerCase().includes(q) ||
        ord.recipient_name.toLowerCase().includes(q) ||
        ord.recipient_phone.toLowerCase().includes(q) ||
        ord.district.toLowerCase().includes(q) ||
        ord.village.toLowerCase().includes(q)
      );
    });
  }, [orders, statusFilter, searchQuery]);

  const {
    visibleCount,
    hasMore,
    remainingCount,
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

  const visibleOrders = useMemo(
    () => filteredOrders.slice(0, visibleCount),
    [filteredOrders, visibleCount]
  );

  const handleStatusChange = async (
    orderId: string,
    status: OrderStatus,
    note?: string
  ) => {
    setBusyOrderId(orderId);
    try {
      await onUpdateOrderStatus(orderId, status, note);
      if (status === 'dibatalkan') {
        setCancelingOrderId(null);
        setCancelReason('');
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
              placeholder="Cari no. pesanan, nama pembeli, HP, atau kecamatan..."
              className="w-full h-10 rounded-lg border border-zinc-200 bg-stone-50 pl-9 pr-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:border-teal-800 focus:outline-none"
            />
          </div>
          <p className="text-xs text-zinc-500 tabular-nums">
            Menampilkan <strong className="text-zinc-900">{filteredOrders.length}</strong> dari{' '}
            {orders.length} pesanan
          </p>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar p-1 rounded-lg bg-stone-200/70">
          {STATUS_FILTERS.map((f) => {
            const active = statusFilter === f.id;
            const count = statusCounts[f.id] || 0;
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
            const shipMeta = SHIPPING_STATUS_META[ord.shipping_status] || {
              label: ord.shipping_status,
              colorClass: 'text-zinc-700 bg-stone-100 border-zinc-200',
            };
            const nextCta = NEXT_STAGE_CTA[ord.status];
            const orderUnread = getOrderThreadUnreadCount(ord.id, 'admin');
            const hasValidCoords =
              Number.isFinite(ord.latitude) && Number.isFinite(ord.longitude);
            const mapsUrl = hasValidCoords
              ? `https://www.google.com/maps/search/?api=1&query=${ord.latitude},${ord.longitude}`
              : '';
            const cardTheme = getOrderStatusCardTheme(ord.status);
            const showHistory = Boolean(expandedHistoryIds[ord.id]);
            const isBusy = busyOrderId === ord.id;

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
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${shipMeta.colorClass}`}
                      >
                        {shipMeta.label}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-500 break-words">
                      {formatTanggalID(ord.created_at)} · Pembeli:{' '}
                      <strong className="text-zinc-800">{ord.recipient_name}</strong>{' '}
                      <span className="font-mono">({ord.recipient_phone})</span>
                    </p>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 w-full sm:w-auto pt-2 sm:pt-0 border-t border-zinc-200/70 sm:border-t-0">
                    {onOpenOrderChat && (
                      <button
                        type="button"
                        onClick={() => onOpenOrderChat(ord)}
                        className="relative inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-900 hover:bg-teal-100 whitespace-nowrap shrink-0 min-h-[40px]"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>Chat Pembeli</span>
                        {orderUnread > 0 && (
                          <span className="flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                            {orderUnread > 99 ? '99+' : orderUnread}
                          </span>
                        )}
                      </button>
                    )}
                    <div className="text-right ml-auto sm:ml-0">
                      <p className="text-[11px] text-zinc-500">Total Tagihan COD</p>
                      <p
                        className="font-display text-base sm:text-lg font-bold font-mono tabular-nums"
                        style={{ color: accentColor || '#0F4C46' }}
                      >
                        {formatRupiah(ord.total_cod_idr)}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Isi Detail 2 Kolom: Alamat + Rute/Ongkir */}
                <div className="p-4 sm:p-5 space-y-4 sm:space-y-5">
                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                    {/* Kolom Kiri: Alamat & Item */}
                    <div className="xl:col-span-7 space-y-4 min-w-0">
                      <div className="space-y-1.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-zinc-900">
                            Tujuan Pengantaran Kurir
                          </span>
                          {mapsUrl && (
                            <a
                              href={mapsUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-semibold text-teal-800 hover:underline whitespace-nowrap shrink-0"
                            >
                              <MapPin className="w-3.5 h-3.5" />
                              <span>Buka Google Maps</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                        <p className="text-zinc-700 leading-relaxed">
                          {ord.street_address}
                          {ord.house_number ? ` No. ${ord.house_number}` : ''}, Kel/Desa{' '}
                          {ord.village}, Kec. {ord.district}, {ord.regency},{' '}
                          {ord.province}
                        </p>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-zinc-500">
                          {ord.landmark && <span>Patokan: {ord.landmark}</span>}
                          <span className="font-mono">
                            {hasValidCoords
                              ? `Koordinat: ${ord.latitude.toFixed(5)}, ${ord.longitude.toFixed(5)}`
                              : 'Koordinat belum tersedia'}
                          </span>
                        </div>
                        {ord.courier_note && (
                          <p className="text-zinc-600 bg-stone-50 border border-zinc-200/80 rounded-lg px-3 py-2">
                            Catatan Pembeli: &ldquo;{ord.courier_note}&rdquo;
                          </p>
                        )}
                      </div>

                      {/* Daftar Item Mobile */}
                      <div className="sm:hidden rounded-lg border border-zinc-200 divide-y divide-zinc-100 overflow-hidden bg-white">
                        {(ord.items || []).map((it) => {
                          const itemImage =
                            it.product_image_snapshot || productImageMap.get(it.product_id) || '';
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
                            {(ord.items || []).map((it) => {
                              const itemImage =
                                it.product_image_snapshot || productImageMap.get(it.product_id) || '';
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

                    {/* Kolom Kanan: Rincian Penagihan COD */}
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
                        {ord.shipping_note && (
                          <p className="text-[11px] text-zinc-500 leading-relaxed pt-1">
                            {ord.shipping_note}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Toolbar Aksi Status & Riwayat */}
                  <div className="pt-4 border-t border-zinc-100 flex flex-col gap-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {nextCta && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleStatusChange(ord.id, nextCta.next)}
                            style={{ backgroundColor: accentColor || '#0F4C46' }}
                            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[42px] sm:min-h-[38px]"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{nextCta.label}</span>
                          </button>
                        )}

                        {ord.status !== 'selesai' && ord.status !== 'dibatalkan' && (
                          <div className="flex items-center gap-1.5 flex-wrap w-full sm:w-auto">
                            {(
                              [
                                'dikonfirmasi',
                                'disiapkan',
                                'dalam_pengantaran',
                                'selesai',
                              ] as OrderStatus[]
                            )
                              .filter((st) => st !== ord.status && st !== nextCta?.next)
                              .map((st) => (
                                <button
                                  key={st}
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleStatusChange(ord.id, st)}
                                  className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-stone-50 disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[38px]"
                                >
                                  {ORDER_STATUS_META[st].label}
                                </button>
                              ))}

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                setCancelingOrderId(
                                  cancelingOrderId === ord.id ? null : ord.id
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 whitespace-nowrap shrink-0 min-h-[38px]"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Batalkan</span>
                            </button>
                          </div>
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

                    {cancelingOrderId === ord.id && (
                      <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 flex flex-col sm:flex-row sm:items-center gap-2.5">
                        <input
                          type="text"
                          value={cancelReason}
                          onChange={(e) => setCancelReason(e.target.value)}
                          placeholder="Alasan pembatalan (stok kosong / di luar jangkauan)..."
                          className="flex-1 h-10 rounded-lg border border-rose-200 bg-white px-3 text-sm text-zinc-900 focus:border-rose-500 focus:outline-none"
                        />
                        <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleStatusChange(
                                ord.id,
                                'dibatalkan',
                                cancelReason.trim() || 'Dibatalkan oleh penjual'
                              )
                            }
                            className="rounded-lg bg-rose-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-800 min-h-[40px]"
                          >
                            Konfirmasi Batal
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCancelingOrderId(null);
                              setCancelReason('');
                            }}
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
                                {ORDER_STATUS_META[h.new_status as OrderStatus]?.label ||
                                  h.new_status}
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
                Menampilkan <strong className="text-zinc-900">{visibleOrders.length}</strong> dari{' '}
                <strong className="text-zinc-900">{filteredOrders.length}</strong> pesanan
              </span>
              {hasMore ? (
                <button
                  type="button"
                  onClick={loadMore}
                  disabled={isStepping}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-800 hover:bg-stone-50 disabled:opacity-70 min-h-[38px]"
                >
                  {isStepping ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-800" />
                      <span>Memuat {nextBatchCount} pesanan...</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5 text-teal-800" />
                      <span>
                        Muat {nextBatchCount} Pesanan Berikutnya (sisa {remainingCount})
                      </span>
                    </>
                  )}
                </button>
              ) : (
                filteredOrders.length > 15 && (
                  <span className="text-[11px] text-zinc-400">
                    Semua {filteredOrders.length} pesanan telah dimuat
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
