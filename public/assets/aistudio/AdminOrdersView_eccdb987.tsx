import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  History,
  MapPin,
  MessageCircle,
  Search,
  Truck,
  XCircle,
} from 'lucide-react';
import { Order, OrderStatus } from '../../types/marketplace';
import {
  ORDER_STATUS_META,
  SHIPPING_STATUS_META,
  buildWhatsAppLink,
  formatRupiah,
  formatTanggalID,
} from '../../lib/format';

interface AdminOrdersViewProps {
  orders: Order[];
  accentColor: string;
  shippingInputs: Record<string, number>;
  onChangeShippingInput: (orderId: string, value: number) => void;
  onSetFinalShipping: (orderId: string, note: string) => Promise<void>;
  onUpdateOrderStatus: (
    orderId: string,
    status: OrderStatus,
    note?: string
  ) => Promise<void>;
}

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
  accentColor,
  shippingInputs,
  onChangeShippingInput,
  onSetFinalShipping,
  onUpdateOrderStatus,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<
    Record<string, boolean>
  >({});
  const [cancelingOrderId, setCancelingOrderId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [shippingNotes, setShippingNotes] = useState<Record<string, string>>({});
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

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

  const handleShippingSave = async (orderId: string) => {
    setBusyOrderId(orderId);
    try {
      await onSetFinalShipping(
        orderId,
        shippingNotes[orderId]?.trim() || 'Ongkir final dikonfirmasi penjual'
      );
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
              className="w-full h-10 rounded-lg border border-zinc-200 bg-stone-50 pl-9 pr-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:border-teal-800 focus:outline-none"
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
          {filteredOrders.map((ord) => {
            const meta = ORDER_STATUS_META[ord.status] || {
              label: ord.status,
              colorClass: 'text-zinc-800 bg-stone-100 border-zinc-200',
            };
            const shipMeta = SHIPPING_STATUS_META[ord.shipping_status] || {
              label: ord.shipping_status,
              colorClass: 'text-zinc-700 bg-stone-100 border-zinc-200',
            };
            const nextCta = NEXT_STAGE_CTA[ord.status];
            const waUrl = buildWhatsAppLink(
              ord.recipient_phone,
              `Halo ${ord.recipient_name}, ini admin toko terkait pesanan ${ord.order_number} (Total COD ${formatRupiah(
                ord.total_cod_idr
              )}).`
            );
            const hasValidCoords =
              Number.isFinite(ord.latitude) && Number.isFinite(ord.longitude);
            const mapsUrl = hasValidCoords
              ? `https://www.google.com/maps/search/?api=1&query=${ord.latitude},${ord.longitude}`
              : '';
            const showHistory = Boolean(expandedHistoryIds[ord.id]);
            const isBusy = busyOrderId === ord.id;

            return (
              <article
                key={ord.id}
                className="rounded-xl bg-white border border-zinc-200 overflow-hidden"
              >
                {/* Header Pesanan */}
                <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-zinc-100 bg-stone-50/70">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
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
                    <p className="text-xs text-zinc-500">
                      {formatTanggalID(ord.created_at)} · Pembeli:{' '}
                      <strong className="text-zinc-800">{ord.recipient_name}</strong>{' '}
                      <span className="font-mono">({ord.recipient_phone})</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-4">
                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap shrink-0"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>Chat Pembeli</span>
                      </a>
                    )}
                    <div className="text-right">
                      <p className="text-[11px] text-zinc-500">Total Tagihan COD</p>
                      <p
                        className="font-display text-lg font-bold font-mono tabular-nums"
                        style={{ color: accentColor || '#0F4C46' }}
                      >
                        {formatRupiah(ord.total_cod_idr)}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Isi Detail 2 Kolom: Alamat + Rute/Ongkir */}
                <div className="p-5 space-y-5">
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                    {/* Kolom Kiri: Alamat & Item */}
                    <div className="lg:col-span-7 space-y-4">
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

                      {/* Tabel Item */}
                      <div className="rounded-lg border border-zinc-200 overflow-hidden">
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
                            {(ord.items || []).map((it) => (
                              <tr key={it.id}>
                                <td className="py-2.5 px-3 font-medium text-zinc-900">
                                  {it.product_name_snapshot}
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
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Kolom Kanan: Rincian COD & Penetapan Ongkir */}
                    <div className="lg:col-span-5 rounded-lg bg-stone-50 border border-zinc-200/80 p-4 flex flex-col justify-between gap-4 text-xs">
                      <div className="space-y-2">
                        <p className="font-semibold text-zinc-900">
                          Rincian Jarak &amp; Penagihan COD
                        </p>
                        <div className="space-y-1.5 pt-1">
                          <div className="flex items-center justify-between text-zinc-600">
                            <span>Jarak Rute Jalan</span>
                            <span className="font-mono font-semibold text-zinc-900 tabular-nums">
                              {ord.route_distance_km !== null
                                ? `${ord.route_distance_km} km`
                                : 'Menunggu hitung'}
                            </span>
                          </div>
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

                      {ord.status !== 'selesai' && ord.status !== 'dibatalkan' && (
                        <div className="space-y-2 pt-3 border-t border-zinc-200">
                          <label className="block text-[11px] font-semibold text-zinc-700">
                            Sesuaikan Ongkir Final (Rp)
                          </label>
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              min="0"
                              step="500"
                              value={shippingInputs[ord.id] ?? ord.shipping_fee_idr}
                              onChange={(e) =>
                                onChangeShippingInput(ord.id, Number(e.target.value))
                              }
                              className="w-28 h-9 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs font-mono tabular-nums focus:border-teal-800 focus:outline-none"
                            />
                            <input
                              type="text"
                              value={shippingNotes[ord.id] || ''}
                              onChange={(e) =>
                                setShippingNotes((prev) => ({
                                  ...prev,
                                  [ord.id]: e.target.value,
                                }))
                              }
                              placeholder="Catatan ongkir (opsional)"
                              className="flex-1 min-w-0 h-9 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs focus:border-teal-800 focus:outline-none"
                            />
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleShippingSave(ord.id)}
                              className="rounded-lg bg-zinc-900 px-3 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[36px]"
                            >
                              Simpan
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Toolbar Aksi Status & Riwayat */}
                  <div className="pt-4 border-t border-zinc-100 flex flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {nextCta && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleStatusChange(ord.id, nextCta.next)}
                            style={{ backgroundColor: accentColor || '#0F4C46' }}
                            className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[38px]"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{nextCta.label}</span>
                          </button>
                        )}

                        {ord.status !== 'selesai' && ord.status !== 'dibatalkan' && (
                          <div className="flex items-center gap-1.5 flex-wrap">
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
                                  className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-stone-50 disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[36px]"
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
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 whitespace-nowrap shrink-0 min-h-[36px]"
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
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-900 whitespace-nowrap shrink-0"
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
                      <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 flex flex-col sm:flex-row sm:items-center gap-2">
                        <input
                          type="text"
                          value={cancelReason}
                          onChange={(e) => setCancelReason(e.target.value)}
                          placeholder="Alasan pembatalan (stok kosong / di luar jangkauan)..."
                          className="flex-1 h-9 rounded-lg border border-rose-200 bg-white px-3 text-xs text-zinc-900 focus:border-rose-500 focus:outline-none"
                        />
                        <div className="flex items-center gap-2 shrink-0">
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
                            className="rounded-lg bg-rose-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-800 min-h-[36px]"
                          >
                            Konfirmasi Batal
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCancelingOrderId(null);
                              setCancelReason('');
                            }}
                            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-700 min-h-[36px]"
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
        </div>
      )}
    </div>
  );
};
