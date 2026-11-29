import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Clock,
  MapPin,
  MessageCircle,
  Receipt,
  Star,
  XCircle,
} from 'lucide-react';
import { Order, Profile, PublicStoreConfig } from '../types/marketplace';
import { ApiError, apiClient } from '../lib/apiClient';
import {
  ORDER_STATUS_META,
  buildWhatsAppLink,
  formatRupiah,
  formatTanggalID,
} from '../lib/format';

interface OrdersPageProps {
  profile: Profile | null;
  accessToken: string | null;
  storeConfig: PublicStoreConfig;
  initialSelectedOrderId?: string | null;
  onRequireLogin: () => void;
  onProductsChanged?: () => void;
  onOrdersUpdated?: (orders: Order[]) => void;
  onReviewProduct?: (productId: string) => void;
}

export const OrdersPage: React.FC<OrdersPageProps> = ({
  profile,
  accessToken,
  storeConfig,
  initialSelectedOrderId,
  onRequireLogin,
  onProductsChanged,
  onOrdersUpdated,
  onReviewProduct,
}) => {
  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelTargetId, setCancelTargetId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);

  const loadOrders = async () => {
    if (!profile) return;
    setLoading(true);
    setError(null);
    try {
      const list = await apiClient.listMyOrders(accessToken);
      setOrders(list);
      onOrdersUpdated?.(list);
      if (initialSelectedOrderId) {
        const detail = await apiClient
          .getMyOrder(initialSelectedOrderId, accessToken)
          .catch(() => null);
        if (detail) setSelectedOrder(detail);
      } else if (list.length > 0) {
        const targetId = selectedOrder
          ? list.find((o) => o.id === selectedOrder.id)?.id || list[0].id
          : list[0].id;
        const detail = await apiClient
          .getMyOrder(targetId, accessToken)
          .catch(() => list.find((o) => o.id === targetId) || list[0]);
        setSelectedOrder(detail);
      } else {
        setSelectedOrder(null);
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Gagal memuat riwayat pesanan.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id, initialSelectedOrderId]);

  const handleSelectOrder = async (orderId: string) => {
    setActionErr(null);
    setActionMsg(null);
    try {
      const detail = await apiClient.getMyOrder(orderId, accessToken);
      setSelectedOrder(detail);
    } catch (err) {
      setActionErr(
        err instanceof ApiError ? err.message : 'Gagal memuat detail pesanan.'
      );
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    setActionErr(null);
    setActionMsg(null);
    try {
      const updated = await apiClient.cancelMyOrder(
        orderId,
        cancelReason.trim() || 'Dibatalkan oleh pembeli',
        accessToken
      );
      setSelectedOrder(updated);
      setOrders((prev) => {
        const next = prev.map((o) => (o.id === updated.id ? updated : o));
        onOrdersUpdated?.(next);
        return next;
      });
      setCancelTargetId(null);
      setCancelReason('');
      setActionMsg('Pesanan berhasil dibatalkan dan stok dikembalikan.');
      onProductsChanged?.();
    } catch (err) {
      setActionErr(
        err instanceof ApiError
          ? err.message
          : 'Pesanan tidak dapat dibatalkan.'
      );
    }
  };

  if (!profile) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 pb-28 text-center">
        <div className="rounded-2xl bg-white border border-zinc-200 p-8 space-y-4">
          <Receipt className="w-10 h-10 text-teal-800 mx-auto" />
          <h1 className="font-display text-xl font-bold text-zinc-900">
            Riwayat Pesanan COD
          </h1>
          <p className="text-sm text-zinc-500">
            Masuk dengan Google untuk melihat daftar pesanan dan status pengiriman Anda.
          </p>
          <button
            type="button"
            onClick={onRequireLogin}
            style={{ backgroundColor: storeConfig.primary_color || '#0F4C46' }}
            className="rounded-xl px-6 py-3 text-sm font-semibold text-white min-h-[44px]"
          >
            Masuk dengan Google
          </button>
        </div>
      </div>
    );
  }

  const canBuyerCancel = (status: Order['status']) =>
    status === 'menunggu_konfirmasi' || status === 'dikonfirmasi';

  return (
    <div className="mx-auto max-w-6xl px-4 md:px-6 py-6 pb-28 md:pb-12 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-xl font-bold text-zinc-900">Pesanan Saya</h1>
          <p className="text-xs text-zinc-500">
            Pantau status pesanan COD Anda secara langsung.
          </p>
        </div>
        <button
          type="button"
          onClick={loadOrders}
          className="rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 hover:bg-stone-50 min-h-[40px]"
        >
          Muat Ulang
        </button>
      </div>

      {loading ? (
        <div className="rounded-2xl bg-white border border-zinc-200 p-8 text-center text-sm text-zinc-500">
          Memuat riwayat pesanan...
        </div>
      ) : error ? (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 p-5 text-sm text-rose-800">
          {error}
        </div>
      ) : orders.length === 0 ? (
        <div className="rounded-2xl bg-white border border-zinc-200 p-8 text-center">
          <p className="text-base font-bold text-zinc-900">Belum ada pesanan</p>
          <p className="mt-1 text-sm text-zinc-500">
            Pesanan COD yang Anda buat akan tampil di halaman ini.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {/* Daftar Pesanan */}
          <div className="space-y-3">
            {orders.map((ord) => {
              const meta = ORDER_STATUS_META[ord.status];
              const active = selectedOrder?.id === ord.id;
              return (
                <button
                  key={ord.id}
                  type="button"
                  onClick={() => handleSelectOrder(ord.id)}
                  className={`w-full text-left rounded-xl border p-4 transition-colors ${
                    active
                      ? 'bg-teal-50/70 border-teal-800'
                      : 'bg-white border-zinc-200 hover:bg-stone-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-zinc-900">
                      {ord.order_number}
                    </span>
                    <span className="text-xs font-semibold text-zinc-600">
                      {meta.label}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm font-bold text-zinc-900 font-mono tabular-nums">
                    {formatRupiah(ord.total_cod_idr)}
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-500">
                    {formatTanggalID(ord.created_at)}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Detail Pesanan */}
          {selectedOrder && (
            <div className="lg:col-span-2 rounded-2xl bg-white border border-zinc-200 p-4 sm:p-6 space-y-5 min-w-0">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 border-b border-zinc-100 pb-4">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-zinc-500">
                    Nomor Pesanan
                  </p>
                  <h2 className="font-mono text-base sm:text-lg font-bold text-zinc-900 break-all">
                    {selectedOrder.order_number}
                  </h2>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Dibuat {formatTanggalID(selectedOrder.created_at)}
                  </p>
                </div>
                <div className="text-left sm:text-right">
                  <span
                    className={`inline-block rounded-lg border px-3 py-1 text-xs font-semibold ${
                      ORDER_STATUS_META[selectedOrder.status].colorClass
                    }`}
                  >
                    {ORDER_STATUS_META[selectedOrder.status].label}
                  </span>
                  <p className="mt-1 text-xs text-zinc-500 leading-snug">
                    {ORDER_STATUS_META[selectedOrder.status].description}
                  </p>
                </div>
              </div>

              {actionMsg && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs font-medium text-emerald-800">
                  {actionMsg}
                </div>
              )}
              {actionErr && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-medium text-rose-800">
                  {actionErr}
                </div>
              )}

              {/* Rincian Produk */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                  Barang Pesanan
                </h3>
                <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200">
                  {(selectedOrder.items || []).map((it) => (
                    <div
                      key={it.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-zinc-900 break-words">
                          {it.product_name_snapshot}
                        </p>
                        <p className="text-xs text-zinc-500 font-mono tabular-nums">
                          {it.quantity} {it.unit_snapshot} ×{' '}
                          {formatRupiah(it.price_idr_snapshot)}
                        </p>
                      </div>
                      <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                        <span className="font-bold text-zinc-900 font-mono tabular-nums">
                          {formatRupiah(it.subtotal_idr)}
                        </span>
                        {selectedOrder.status === 'selesai' && onReviewProduct && (
                          <button
                            type="button"
                            onClick={() => onReviewProduct(it.product_id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-teal-800/30 bg-teal-50 px-2.5 py-1.5 text-[11px] font-semibold text-teal-900 hover:bg-teal-800 hover:text-white transition-colors min-h-[36px]"
                          >
                            <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                            <span>Beri Rating &amp; Ulasan</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Total & Ongkir */}
              <div className="rounded-xl bg-stone-50 border border-zinc-200 p-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-zinc-600">Subtotal Barang</span>
                  <span className="font-semibold font-mono tabular-nums text-zinc-900">
                    {formatRupiah(selectedOrder.subtotal_idr)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-600">
                    Ongkir{' '}
                    {selectedOrder.route_distance_km !== null
                      ? `(${selectedOrder.route_distance_km} km)`
                      : selectedOrder.shipping_status === 'pending_confirmation'
                      ? '(Sementara — menunggu konfirmasi admin)'
                      : '(Ditetapkan admin)'}
                  </span>
                  <span className="font-semibold font-mono tabular-nums text-zinc-900">
                    {formatRupiah(selectedOrder.shipping_fee_idr)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-zinc-200 pt-2 text-base font-bold text-zinc-900">
                  <span>Total COD (Bayar Tunai)</span>
                  <span className="font-mono tabular-nums text-teal-800">
                    {formatRupiah(selectedOrder.total_cod_idr)}
                  </span>
                </div>
                {selectedOrder.shipping_note && (
                  <p className="text-xs text-zinc-500 pt-1">
                    {selectedOrder.shipping_note}
                  </p>
                )}
              </div>

              {/* Alamat Pengiriman */}
              <div className="rounded-xl border border-zinc-200 p-4 text-xs text-zinc-700 space-y-1 break-words">
                <div className="flex items-center gap-1.5 font-bold text-zinc-900 text-sm">
                  <MapPin className="w-4 h-4 text-teal-800 shrink-0" />
                  <span>Alamat Pengantaran</span>
                </div>
                <p className="font-semibold text-zinc-900">
                  {selectedOrder.recipient_name} · {selectedOrder.recipient_phone}
                </p>
                <p>
                  {selectedOrder.street_address}{' '}
                  {selectedOrder.house_number ? `No. ${selectedOrder.house_number}` : ''},{' '}
                  {selectedOrder.village}, {selectedOrder.district},{' '}
                  {selectedOrder.regency}, {selectedOrder.province}
                </p>
                <p className="text-zinc-500">Patokan: {selectedOrder.landmark}</p>
                {selectedOrder.courier_note && (
                  <p className="text-zinc-500">
                    Catatan kurir: {selectedOrder.courier_note}
                  </p>
                )}
                <p className="font-mono text-[11px] text-zinc-400 break-all">
                  Koordinat: {selectedOrder.latitude.toFixed(6)},{' '}
                  {selectedOrder.longitude.toFixed(6)}
                </p>
              </div>

              {/* Aksi Pembeli: WhatsApp & Pembatalan */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                {(() => {
                  const waUrl = buildWhatsAppLink(
                    storeConfig.whatsapp_number,
                    `Halo ${storeConfig.store_name}, saya ingin menanyakan pesanan COD ${selectedOrder.order_number} (Total ${formatRupiah(selectedOrder.total_cod_idr)}).`
                  );
                  return waUrl ? (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 rounded-lg bg-teal-800 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-900 min-h-[42px] transition-colors"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>Hubungi Toko via WhatsApp</span>
                    </a>
                  ) : (
                    <span className="text-xs text-zinc-500">
                      Nomor WhatsApp toko belum diatur admin.
                    </span>
                  );
                })()}

                {canBuyerCancel(selectedOrder.status) ? (
                  <button
                    type="button"
                    onClick={() => setCancelTargetId(selectedOrder.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 min-h-[42px]"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>Batalkan Pesanan</span>
                  </button>
                ) : selectedOrder.status !== 'dibatalkan' &&
                  selectedOrder.status !== 'selesai' ? (
                  <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500">
                    <AlertCircle className="w-4 h-4 text-zinc-400" />
                    <span>
                      Tidak dapat dibatalkan karena barang sudah berstatus{' '}
                      <strong>{ORDER_STATUS_META[selectedOrder.status].label}</strong>.
                    </span>
                  </span>
                ) : null}
              </div>

              {cancelTargetId === selectedOrder.id && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 space-y-3">
                  <p className="text-xs font-bold text-rose-900">
                    Konfirmasi Pembatalan Pesanan
                  </p>
                  <input
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder="Alasan pembatalan (opsional)"
                    className="w-full h-10 rounded-lg border border-rose-200 bg-white px-3 text-xs focus:border-rose-500 focus:outline-none"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleCancelOrder(selectedOrder.id)}
                      className="rounded-lg bg-rose-700 hover:bg-rose-800 px-4 py-2 text-xs font-semibold text-white min-h-[40px]"
                    >
                      Ya, Batalkan Pesanan
                    </button>
                    <button
                      type="button"
                      onClick={() => setCancelTargetId(null)}
                      className="rounded-lg bg-white border border-zinc-300 px-4 py-2 text-xs font-semibold text-zinc-700 min-h-[40px]"
                    >
                      Batal
                    </button>
                  </div>
                </div>
              )}

              {/* Riwayat Perubahan Status */}
              {(selectedOrder.history || []).length > 0 && (
                <div className="border-t border-zinc-100 pt-4 space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                    Riwayat Status
                  </h3>
                  <div className="space-y-2">
                    {(selectedOrder.history || []).map((h) => (
                      <div
                        key={h.id}
                        className="flex items-start gap-2.5 text-xs text-zinc-600"
                      >
                        <Clock className="w-3.5 h-3.5 text-zinc-400 shrink-0 mt-0.5" />
                        <div>
                          <span className="font-semibold text-zinc-900">
                            {ORDER_STATUS_META[h.new_status as Order['status']]
                              ?.label || h.new_status}
                          </span>
                          <span className="text-zinc-400">
                            {' '}
                            · {formatTanggalID(h.created_at)} ({h.actor_role})
                          </span>
                          {h.note && <p className="text-zinc-500">{h.note}</p>}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
