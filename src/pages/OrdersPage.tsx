import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  ExternalLink,
  Inbox,
  Loader2,
  MapPin,
  MessageCircle,
  Package,
  PackageOpen,
  Receipt,
  RefreshCw,
  Star,
  X,
  XCircle,
} from 'lucide-react';
import {
  Order,
  OrderItem,
  Profile,
  PublicStoreConfig,
  ReviewEligibilityResponse,
} from '../types/marketplace';
import { IS_DEMO_MODE } from '../config/storeConfig';
import { useIncrementalBatch } from '../hooks/useIncrementalBatch';
import { ApiError, apiClient } from '../lib/apiClient';
import { uploadReviewImage } from '../services/imageUploadService';
import { supabase } from '../lib/supabase';
import {
  getOrderThreadUnreadCount,
  subscribeChatUpdates,
} from '../lib/chatStore';
import {
  ORDER_STATUS_META,
  formatRupiah,
  formatTanggalID,
  getOrderStatusCardTheme,
} from '../lib/format';
import { NotificationPermissionControl } from '../components/NotificationPermissionControl';

interface OrdersPageProps {
  profile: Profile | null;
  accessToken: string | null;
  storeConfig: PublicStoreConfig;
  initialSelectedOrderId?: string | null;
  unreadChatCount?: number;
  onRequireLogin: () => void;
  onProductsChanged?: () => void;
  onOrdersUpdated?: (orders: Order[]) => void;
  onReviewProduct?: (productId: string) => void;
  onOpenOrderChat?: (order: Order) => void;
  onOpenInbox?: () => void;
  /** Opsional: ambil URL gambar produk dari daftar produk di aplikasi Anda. */
  getProductImage?: (productId: string) => string | null | undefined;
}

/* ---------- Helpers ---------- */

// Terangkan (amt > 0) atau gelapkan (amt < 0) warna hex 6 digit.
const shade = (hex: string, amt: number) => {
  const m = /^#?([0-9a-f]{6})$/i.exec((hex || '').trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) =>
    Math.max(0, Math.min(255, Math.round(amt >= 0 ? c + (255 - c) * amt : c * (1 + amt))))
  );
  return `#${ch.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
};

type StatusMeta = (typeof ORDER_STATUS_META)[Order['status']];

// Aman bila backend mengirim status yang belum terdaftar di ORDER_STATUS_META.
const getMeta = (status: string): StatusMeta =>
  (ORDER_STATUS_META as Record<string, StatusMeta>)[status] ??
  ({
    label: status,
    description: '',
    colorClass: 'bg-zinc-100 text-zinc-700 border-zinc-200',
  } as StatusMeta);

const buildAddress = (o: Order) =>
  [
    [o.street_address, o.house_number ? `No. ${o.house_number}` : '']
      .filter(Boolean)
      .join(' '),
    o.village,
    o.district,
    o.regency,
    o.province,
  ]
    .filter(Boolean)
    .join(', ');

// Cari URL gambar dari berbagai kemungkinan nama field pada item pesanan.
const pickImage = (v: unknown): string | null => {
  if (typeof v === 'string' && v.trim()) return v.trim();
  if (Array.isArray(v)) return pickImage(v[0]);
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return pickImage(o.url ?? o.src ?? o.image_url);
  }
  return null;
};

const resolveItemImage = (
  it: unknown,
  getProductImage?: (productId: string) => string | null | undefined
): string | null => {
  const r = it as Record<string, any>;
  const product = (r?.product ?? {}) as Record<string, unknown>;
  return (
    pickImage(r?.product_image_snapshot) ||
    pickImage(r?.image_url_snapshot) ||
    pickImage(r?.product_image_url) ||
    pickImage(r?.product_image) ||
    pickImage(r?.image_url) ||
    pickImage(r?.image) ||
    pickImage(r?.images) ||
    pickImage(product.image_url) ||
    pickImage(product.images) ||
    pickImage(r?.product_id && getProductImage?.(r.product_id)) ||
    null
  );
};

const ProductThumb: React.FC<{
  src: string | null;
  alt: string;
  className?: string;
}> = ({ src, alt, className = 'h-16 w-16' }) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  return (
    <div
      className={`${className} shrink-0 overflow-hidden rounded-xl bg-gradient-to-br from-zinc-100 to-zinc-200 ring-1 ring-black/5 shadow-sm flex items-center justify-center text-zinc-400`}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <Package className="w-1/2 h-1/2" />
      )}
    </div>
  );
};

const canBuyerCancel = (status: Order['status']) =>
  status === 'menunggu_konfirmasi' || status === 'dikonfirmasi';

const SectionTitle: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <h3 className="text-sm font-bold text-zinc-900">{children}</h3>
);

const REVIEW_RATING_LABELS: Record<number, string> = {
  1: 'Sangat Kurang',
  2: 'Kurang Memuaskan',
  3: 'Cukup Baik',
  4: 'Bagus',
  5: 'Sangat Puas',
};

/* ---------- Component ---------- */

export const OrdersPage: React.FC<OrdersPageProps> = ({
  profile,
  accessToken,
  storeConfig,
  initialSelectedOrderId,
  unreadChatCount = 0,
  onRequireLogin,
  onProductsChanged,
  onOrdersUpdated,
  onReviewProduct: _onReviewProduct,
  onOpenOrderChat,
  onOpenInbox,
  getProductImage,
}) => {
  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelTargetId, setCancelTargetId] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);
  const [reloadNotice, setReloadNotice] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [reviewedProductIds, setReviewedProductIds] = useState<string[]>([]);
  const [, setChatRevision] = useState(0);

  const [reviewTarget, setReviewTarget] = useState<{
    order: Order;
    item: OrderItem;
  } | null>(null);
  const [reviewEligibility, setReviewEligibility] =
    useState<ReviewEligibilityResponse | null>(null);
  const [reviewEligibilityLoading, setReviewEligibilityLoading] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewHoverRating, setReviewHoverRating] = useState(0);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewPhotos, setReviewPhotos] = useState<string[]>([]);
  const [compressingReviewPhoto, setCompressingReviewPhoto] = useState(false);
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewModalError, setReviewModalError] = useState<string | null>(null);

  useEffect(() => {
    return subscribeChatUpdates(() => setChatRevision((n) => n + 1));
  }, []);

  const {
    visibleCount,
    hasMore,
    remainingCount,
    nextBatchCount,
    isStepping,
    loadMore,
    sentinelRef,
  } = useIncrementalBatch({
    totalItems: orders.length,
    initialCount: 15,
    stepCount: 15,
    resetKey: profile?.id || 'guest',
  });

  // Mencegah respons lama menimpa respons baru (race condition).
  const listSeq = useRef(0);
  const detailSeq = useRef(0);
  const selectedIdRef = useRef<string | null>(null);
  const detailRef = useRef<HTMLDivElement | null>(null);
  const onOrdersUpdatedRef = useRef(onOrdersUpdated);
  onOrdersUpdatedRef.current = onOrdersUpdated;

  const primary = storeConfig.primary_color || '#0F4C46';
  const gradient = `linear-gradient(135deg, ${shade(primary, 0.14)} 0%, ${primary} 45%, ${shade(primary, -0.3)} 100%)`;

  const applySelected = (o: Order | null) => {
    selectedIdRef.current = o?.id ?? null;
    setSelectedOrder(o);
  };

  const resolveActiveToken = useCallback(async () => {
    if (!IS_DEMO_MODE && supabase) {
      const { data } = await supabase.auth.getSession();
      if (data.session?.access_token) {
        return data.session.access_token;
      }
    }
    return accessToken;
  }, [accessToken]);

  const loadOrders = useCallback(
    async (preferId?: string | null, manual = false) => {
      if (!profile) return;
      const seq = ++listSeq.current;
      setLoading(true);
      setError(null);
      if (manual) {
        setActionErr(null);
        setActionMsg(null);
        setReloadNotice(null);
      }
      try {
        const minSpinPromise = manual
          ? new Promise<void>((resolve) => window.setTimeout(resolve, 650))
          : Promise.resolve();
        const activeToken = await resolveActiveToken();
        const list = await apiClient.listMyOrders(activeToken);
        if (seq !== listSeq.current) return;
        setOrders(list);
        onOrdersUpdatedRef.current?.(list);

        const keepId =
          selectedIdRef.current && list.some((o) => o.id === selectedIdRef.current)
            ? selectedIdRef.current
            : null;
        const targetId = preferId || keepId || list[0]?.id || null;

        if (!targetId) {
          await minSpinPromise;
          if (seq !== listSeq.current) return;
          applySelected(null);
          setLastUpdated(new Date());
          if (manual) {
            setReloadNotice('Data pesanan sudah diperbarui.');
          }
          return;
        }
        const fallback = list.find((o) => o.id === targetId) || list[0] || null;
        let detailFailed = false;
        const [detail] = await Promise.all([
          apiClient.getMyOrder(targetId, activeToken).catch(() => {
            detailFailed = true;
            return null;
          }),
          minSpinPromise,
        ]);
        if (seq !== listSeq.current) return;

        if (detail) {
          applySelected(detail);
        } else if (fallback) {
          setSelectedOrder((prev) => {
            const next =
              prev && prev.id === fallback.id
                ? {
                    ...prev,
                    ...fallback,
                    items: fallback.items?.length ? fallback.items : prev.items,
                    history: fallback.history?.length ? fallback.history : prev.history,
                  }
                : fallback;
            selectedIdRef.current = next?.id ?? null;
            return next;
          });
        }

        setLastUpdated(new Date());
        if (detailFailed) {
          setActionErr('Detail pesanan belum lengkap. Tekan Muat Ulang untuk mencoba lagi.');
        } else if (manual) {
          setReloadNotice('Data pesanan sudah diperbarui.');
        }
      } catch (err) {
        if (seq !== listSeq.current) return;
        setError(
          err instanceof ApiError ? err.message : 'Gagal memuat riwayat pesanan.'
        );
      } finally {
        if (seq === listSeq.current) setLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [profile?.id, resolveActiveToken]
  );

  useEffect(() => {
    void loadOrders(initialSelectedOrderId);
    return () => {
      listSeq.current++;
      detailSeq.current++;
    };
  }, [loadOrders, initialSelectedOrderId]);

  useEffect(() => {
    let cancelled = false;
    if (!selectedOrder || selectedOrder.status !== 'selesai' || !profile) {
      setReviewedProductIds([]);
      return;
    }
    void (async () => {
      try {
        const activeToken = await resolveActiveToken();
        const reviewed = await apiClient.getOrderReviewedProductIds(
          selectedOrder,
          activeToken
        );
        if (!cancelled) setReviewedProductIds(reviewed);
      } catch {
        if (!cancelled) setReviewedProductIds([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedOrder, profile, resolveActiveToken]);

  const openReviewModal = async (order: Order, item: OrderItem) => {
    setActionErr(null);
    setActionMsg(null);
    setReviewTarget({ order, item });
    setReviewEligibility(null);
    setReviewEligibilityLoading(true);
    setReviewRating(5);
    setReviewHoverRating(0);
    setReviewComment('');
    setReviewPhotos([]);
    setReviewModalError(null);
    try {
      const activeToken = await resolveActiveToken();
      const elig = await apiClient.getProductReviewEligibility(
        item.product_id,
        activeToken
      );
      setReviewEligibility(elig);
    } catch (err) {
      setReviewModalError(
        err instanceof ApiError
          ? err.message
          : 'Gagal memeriksa kelayakan ulasan produk.'
      );
    } finally {
      setReviewEligibilityLoading(false);
    }
  };

  const closeReviewModal = () => {
    if (submittingReview) return;
    setReviewTarget(null);
    setReviewEligibility(null);
    setReviewModalError(null);
  };

  const handleSubmitOrderItemReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;
    setReviewModalError(null);

    const trimmed = reviewComment.trim();
    if (reviewRating < 1 || reviewRating > 5) {
      setReviewModalError('Pilih rating 1 hingga 5 bintang terlebih dahulu.');
      return;
    }
    if (trimmed.length < 5) {
      setReviewModalError('Tulis ulasan singkat minimal 5 karakter.');
      return;
    }

    setSubmittingReview(true);
    try {
      const activeToken = await resolveActiveToken();
      await apiClient.submitProductReview(
        reviewTarget.item.product_id,
        {
          rating: reviewRating,
          comment: trimmed,
          photos: reviewPhotos.length > 0 ? reviewPhotos : undefined,
          order_id: reviewTarget.order.id,
        },
        activeToken
      );
      const reviewedIds = await apiClient.getOrderReviewedProductIds(
        reviewTarget.order,
        activeToken
      );
      setReviewedProductIds(reviewedIds);
      setActionMsg(
        `Terima kasih! Ulasan untuk "${reviewTarget.item.product_name_snapshot}" berhasil dikirim.`
      );
      setReviewTarget(null);
      setReviewEligibility(null);
      onProductsChanged?.();
    } catch (err) {
      setReviewModalError(
        err instanceof ApiError
          ? err.message
          : 'Gagal mengirim ulasan. Pastikan pesanan berstatus Selesai.'
      );
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleSelectOrder = async (orderId: string) => {
    setActionErr(null);
    setActionMsg(null);
    setReloadNotice(null);
    setCancelTargetId(null);
    setCancelReason('');
    const seq = ++detailSeq.current;
    selectedIdRef.current = orderId;

    // Tampilkan data ringkas dulu agar terasa instan, lalu lengkapi dengan detail.
    const quick = orders.find((o) => o.id === orderId);
    if (quick) setSelectedOrder(quick);
    if (window.matchMedia?.('(max-width: 1023px)').matches) {
      requestAnimationFrame(() =>
        detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      );
    }

    try {
      const activeToken = await resolveActiveToken();
      const detail = await apiClient.getMyOrder(orderId, activeToken);
      if (seq === detailSeq.current) setSelectedOrder(detail);
    } catch (err) {
      if (seq !== detailSeq.current) return;
      setActionErr(
        err instanceof ApiError ? err.message : 'Gagal memuat detail pesanan.'
      );
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    if (cancelling) return;
    setActionErr(null);
    setActionMsg(null);
    setReloadNotice(null);
    setCancelling(true);
    try {
      const activeToken = await resolveActiveToken();
      const updated = await apiClient.cancelMyOrder(
        orderId,
        cancelReason.trim() || 'Dibatalkan oleh pembeli',
        activeToken
      );
      applySelected(updated);
      // Side effect ke parent dijalankan di luar updater state.
      const next = orders.map((o) => (o.id === updated.id ? updated : o));
      setOrders(next);
      onOrdersUpdatedRef.current?.(next);
      setCancelTargetId(null);
      setCancelReason('');
      setActionMsg('Pesanan berhasil dibatalkan dan stok dikembalikan.');
      onProductsChanged?.();
    } catch (err) {
      setActionErr(
        err instanceof ApiError ? err.message : 'Pesanan tidak dapat dibatalkan.'
      );
    } finally {
      setCancelling(false);
    }
  };

  /* ---------- Belum login ---------- */
  if (!profile) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 pb-28 md:pb-14 text-center">
        <div className="relative overflow-hidden rounded-3xl bg-white border border-zinc-200/70 p-10 space-y-5 shadow-[0_20px_50px_-20px_rgba(15,76,70,0.35)]">
          <div
            aria-hidden
            className="pointer-events-none absolute -top-24 left-1/2 h-48 w-96 -translate-x-1/2 rounded-full opacity-20 blur-3xl"
            style={{ background: gradient }}
          />
          <div
            className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-2xl text-white shadow-lg"
            style={{ background: gradient }}
          >
            <Receipt className="w-8 h-8" />
          </div>
          <h1 className="relative font-display text-2xl font-bold text-zinc-900">
            Riwayat Pesanan COD
          </h1>
          <p className="relative text-sm text-zinc-500 max-w-sm mx-auto">
            Masuk dengan Google untuk melihat daftar pesanan dan status pengiriman Anda.
          </p>
          <button
            type="button"
            onClick={onRequireLogin}
            style={{ background: gradient }}
            className="relative rounded-xl px-7 py-3 text-sm font-semibold text-white min-h-[46px] shadow-lg shadow-black/20 transition hover:brightness-110 hover:shadow-xl active:scale-[0.98] motion-reduce:transition-none"
          >
            Masuk dengan Google
          </button>
        </div>
      </div>
    );
  }

  const selMeta = selectedOrder ? getMeta(selectedOrder.status) : null;
  const selTheme = selectedOrder
    ? getOrderStatusCardTheme(selectedOrder.status)
    : null;
  const lat = selectedOrder ? Number(selectedOrder.latitude) : NaN;
  const lng = selectedOrder ? Number(selectedOrder.longitude) : NaN;
  const hasCoords =
    selectedOrder?.latitude != null &&
    selectedOrder?.longitude != null &&
    Number.isFinite(lat) &&
    Number.isFinite(lng);

  return (
    <div className="mx-auto max-w-7xl px-3.5 sm:px-4 md:px-6 pt-[max(1rem,env(safe-area-inset-top))] md:pt-7 pb-28 md:pb-12 space-y-5 sm:space-y-6">
      <NotificationPermissionControl
        role="buyer"
        variant="banner"
        storeName={storeConfig.store_name}
        accentColor={primary}
      />

      {/* Hero */}
      <div
        className="relative overflow-hidden rounded-3xl p-4 sm:p-7 text-white shadow-[0_20px_40px_-18px_rgba(0,0,0,0.45)]"
        style={{ background: gradient }}
      >
        <div
          aria-hidden
          className="pointer-events-none absolute -right-10 -top-16 h-52 w-52 rounded-full bg-white/10 blur-2xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-20 left-1/3 h-44 w-44 rounded-full bg-black/10 blur-2xl"
        />
        <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-bold">Pesanan Saya</h1>
            <p className="mt-1 text-xs sm:text-sm text-white/75">
              Pantau status pesanan COD Anda secara langsung.
              {lastUpdated && (
                <span className="block text-[11px] sm:text-xs text-white/60 mt-0.5 tabular-nums">
                  Diperbarui{' '}
                  {lastUpdated.toLocaleTimeString('id-ID', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </span>
              )}
            </p>
            {orders.length > 0 && (
              <span className="mt-2.5 sm:mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur ring-1 ring-white/20">
                <PackageOpen className="w-3.5 h-3.5" />
                {orders.length} pesanan
              </span>
            )}
          </div>
          <div
            className={`w-full sm:w-auto shrink-0 gap-2 ${
              onOpenInbox ? 'grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center sm:justify-end' : 'flex sm:justify-end'
            }`}
          >
            {onOpenInbox && (
              <button
                type="button"
                onClick={onOpenInbox}
                className="relative inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-white/15 px-3.5 py-2.5 text-xs font-semibold backdrop-blur ring-1 ring-white/25 transition hover:bg-white/25 min-h-[44px] whitespace-nowrap"
              >
                <Inbox className="w-4 h-4 shrink-0" />
                <span>Inbox Pesan</span>
                {unreadChatCount > 0 && (
                  <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                    {unreadChatCount > 99 ? '99+' : unreadChatCount}
                  </span>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadOrders(null, true)}
              disabled={loading}
              aria-busy={loading}
              className="flex-1 sm:flex-initial inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-white/15 px-4 py-2.5 text-xs font-semibold backdrop-blur ring-1 ring-white/25 transition hover:bg-white/25 disabled:opacity-60 disabled:cursor-wait min-h-[44px] whitespace-nowrap motion-reduce:transition-none"
            >
              <RefreshCw
                className={`w-4 h-4 shrink-0 ${loading ? 'animate-spin' : ''}`}
                style={loading ? { animationDuration: '650ms' } : undefined}
              />
              <span>{loading ? 'Memuat...' : 'Muat Ulang'}</span>
            </button>
          </div>
        </div>
      </div>

      {reloadNotice && !error && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 to-white px-4 py-3 text-xs font-medium text-emerald-800 shadow-sm"
        >
          <span>{reloadNotice}</span>
          <button
            type="button"
            onClick={() => setReloadNotice(null)}
            className="shrink-0 rounded-lg px-2 py-1 text-emerald-700 hover:bg-emerald-100"
          >
            Tutup
          </button>
        </div>
      )}

      {error && orders.length > 0 && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-gradient-to-r from-rose-50 to-white p-3.5 text-xs text-rose-800 shadow-sm"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadOrders(null, true)}
            className="shrink-0 rounded-lg bg-rose-700 px-3 py-1.5 font-semibold text-white hover:bg-rose-800"
          >
            Coba lagi
          </button>
        </div>
      )}

      {loading && orders.length === 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6" aria-busy="true">
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-24 animate-pulse rounded-2xl bg-zinc-200/70" />
            ))}
          </div>
          <div className="lg:col-span-2 h-80 animate-pulse rounded-3xl bg-zinc-200/70" />
        </div>
      ) : error && orders.length === 0 ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-gradient-to-br from-rose-50 to-white p-5 text-sm text-rose-800 shadow-sm"
        >
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Pesanan belum bisa dimuat</p>
            <p className="mt-0.5">{error}</p>
            <button
              type="button"
              onClick={() => loadOrders(null, true)}
              className="mt-3 rounded-lg bg-rose-700 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-800 min-h-[40px]"
            >
              Coba lagi
            </button>
          </div>
        </div>
      ) : orders.length === 0 ? (
        <div className="rounded-3xl bg-white border border-zinc-200/70 p-10 text-center shadow-[0_12px_30px_-18px_rgba(0,0,0,0.3)]">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-zinc-100 text-zinc-400">
            <PackageOpen className="w-7 h-7" />
          </div>
          <p className="text-base font-bold text-zinc-900">Belum ada pesanan</p>
          <p className="mt-1 text-sm text-zinc-500">
            Pesanan COD yang Anda buat akan tampil di halaman ini.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {/* Daftar Pesanan */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 gap-3 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:pr-1 lg:pb-2">
            {orders.slice(0, visibleCount).map((ord) => {
              const meta = getMeta(ord.status);
              const cardTheme = getOrderStatusCardTheme(ord.status);
              const active = selectedOrder?.id === ord.id;
              return (
                <button
                  key={ord.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSelectOrder(ord.id)}
                  className={`group relative w-full overflow-hidden text-left rounded-2xl border p-4 pl-5 transition-all duration-200 motion-reduce:transition-none ${
                    active
                      ? cardTheme.activeCardClass
                      : `${cardTheme.cardClass} shadow-sm hover:-translate-y-0.5`
                  }`}
                >
                  <span
                    aria-hidden
                    className={`absolute inset-y-0 left-0 transition-all ${cardTheme.accentBarClass} ${
                      active ? 'w-2 opacity-100' : 'w-1.5 opacity-85 group-hover:opacity-100'
                    }`}
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-zinc-900 truncate">
                      {ord.order_number}
                    </span>
                    <span
                      className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${meta.colorClass}`}
                    >
                      {meta.label}
                    </span>
                  </div>
                  {(ord.items || []).length > 0 && (
                    <div className="mt-3 flex items-center gap-1.5">
                      {(ord.items || []).slice(0, 3).map((it) => (
                        <ProductThumb
                          key={it.id}
                          src={resolveItemImage(it, getProductImage)}
                          alt={it.product_name_snapshot}
                          className="h-11 w-11"
                        />
                      ))}
                      {(ord.items || []).length > 3 && (
                        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/80 border border-black/5 text-xs font-bold text-zinc-600">
                          +{(ord.items || []).length - 3}
                        </span>
                      )}
                    </div>
                  )}
                  <div className="mt-2 flex items-end justify-between gap-2">
                    <div>
                      <p className="text-base font-bold text-zinc-900 font-mono tabular-nums">
                        {formatRupiah(ord.total_cod_idr)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-zinc-500">
                        {formatTanggalID(ord.created_at)}
                      </p>
                    </div>
                    <ChevronRight
                      className={`w-4 h-4 transition-transform ${
                        active
                          ? `${cardTheme.chevronActiveClass} translate-x-0.5`
                          : 'text-zinc-400 group-hover:text-zinc-700 group-hover:translate-x-0.5'
                      }`}
                    />
                  </div>
                </button>
              );
            })}
            {hasMore && (
              <div
                ref={sentinelRef}
                className="md:col-span-2 lg:col-span-1 flex justify-center pt-1"
              >
                <button
                  type="button"
                  onClick={loadMore}
                  disabled={isStepping}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-2xl border border-zinc-200 bg-white px-4 py-2.5 text-xs font-semibold text-zinc-700 shadow-xs hover:bg-stone-50 disabled:opacity-60 min-h-[42px]"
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
                        Muat {nextBatchCount} Pesanan Lainnya (sisa {remainingCount})
                      </span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Detail Pesanan */}
          {selectedOrder && selMeta && selTheme && (
            <div
              ref={detailRef}
              className={`lg:col-span-2 min-w-0 scroll-mt-20 overflow-hidden rounded-3xl bg-white border shadow-[0_24px_50px_-24px_rgba(0,0,0,0.35)] ${selTheme.borderClass}`}
            >
              {/* Header gradien */}
              <div
                className="relative overflow-hidden px-5 sm:px-6 py-5 text-white"
                style={{ background: gradient }}
              >
                <div
                  aria-hidden
                  className="pointer-events-none absolute -right-8 -top-10 h-40 w-40 rounded-full bg-white/10 blur-2xl"
                />
                <p className="relative text-xs font-medium text-white/70">Nomor Pesanan</p>
                <h2 className="relative font-mono text-base sm:text-lg font-bold break-all">
                  {selectedOrder.order_number}
                </h2>
                <p className="relative text-xs text-white/70 mt-0.5">
                  Dibuat {formatTanggalID(selectedOrder.created_at)}
                </p>
              </div>

              <div className="p-4 sm:p-6 space-y-5">
                {/* Status */}
                <div
                  className={`flex flex-col sm:flex-row sm:items-center gap-2.5 rounded-2xl border p-4 ${selTheme.bannerClass}`}
                >
                  <span
                    className={`self-start shrink-0 rounded-full border px-3.5 py-1 text-xs font-bold shadow-sm ${selMeta.colorClass}`}
                  >
                    {selMeta.label}
                  </span>
                  {selMeta.description && (
                    <p className="text-xs text-zinc-700 leading-snug">
                      {selMeta.description}
                    </p>
                  )}
                </div>

                {actionMsg && (
                  <div
                    role="status"
                    className="rounded-xl bg-gradient-to-r from-emerald-50 to-white border border-emerald-200 p-3 text-xs font-medium text-emerald-800"
                  >
                    {actionMsg}
                  </div>
                )}
                {actionErr && (
                  <div
                    role="alert"
                    className="rounded-xl bg-gradient-to-r from-rose-50 to-white border border-rose-200 p-3 text-xs font-medium text-rose-800"
                  >
                    {actionErr}
                  </div>
                )}

                {/* Rincian Produk */}
                <div className="space-y-2.5">
                  <SectionTitle>Barang Pesanan</SectionTitle>
                  <div className="divide-y divide-zinc-100 overflow-hidden rounded-2xl border border-zinc-200/70 shadow-sm">
                    {(selectedOrder.items || []).map((it) => (
                      <div
                        key={it.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3.5 text-sm transition-colors hover:bg-stone-50/70"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <ProductThumb
                            src={resolveItemImage(it, getProductImage)}
                            alt={it.product_name_snapshot}
                            className="h-16 w-16 sm:h-20 sm:w-20"
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-zinc-900 break-words">
                              {it.product_name_snapshot}
                            </p>
                            {it.variant_name_snapshot && (
                              <span className="mt-0.5 inline-flex items-center rounded-md border border-teal-200 bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-900">
                                {it.variant_name_snapshot}
                              </span>
                            )}
                            <p className="text-xs text-zinc-500 font-mono tabular-nums mt-0.5">
                              {it.quantity} {it.unit_snapshot} ×{' '}
                              {formatRupiah(it.price_idr_snapshot)}
                            </p>
                          </div>
                        </div>
                        <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                          <span className="font-bold text-zinc-900 font-mono tabular-nums">
                            {formatRupiah(it.subtotal_idr)}
                          </span>
                          {selectedOrder.status === 'selesai' &&
                            (reviewedProductIds.includes(it.product_id) ? (
                              <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Sudah Diulas</span>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void openReviewModal(selectedOrder, it)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-amber-400 to-orange-400 px-3 py-1.5 text-[11px] font-bold text-amber-950 shadow-md shadow-amber-500/30 transition hover:brightness-105 active:scale-[0.98] min-h-[36px] motion-reduce:transition-none"
                              >
                                <Star className="w-3.5 h-3.5 fill-amber-950 text-amber-950" />
                                <span>Beri Rating &amp; Ulasan</span>
                              </button>
                            ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Total & Ongkir */}
                <div className="overflow-hidden rounded-2xl border border-zinc-200/70 shadow-sm text-sm">
                  <div className="space-y-2 bg-gradient-to-b from-stone-50 to-white p-4">
                    <div className="flex justify-between gap-3">
                      <span className="text-zinc-600">Subtotal Barang</span>
                      <span className="font-semibold font-mono tabular-nums text-zinc-900">
                        {formatRupiah(selectedOrder.subtotal_idr)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-zinc-600">
                        Ongkir{' '}
                        {selectedOrder.route_distance_km != null
                          ? `(${selectedOrder.route_distance_km} km)`
                          : selectedOrder.shipping_status === 'pending_confirmation'
                          ? '(Sementara — menunggu konfirmasi admin)'
                          : '(Ditetapkan admin)'}
                      </span>
                      <span className="shrink-0 font-semibold font-mono tabular-nums text-zinc-900">
                        {formatRupiah(selectedOrder.shipping_fee_idr)}
                      </span>
                    </div>
                  </div>
                  <div
                    className="flex items-center justify-between gap-3 px-4 py-3.5 text-white"
                    style={{ background: gradient }}
                  >
                    <span className="text-sm font-semibold">Total COD (Bayar Tunai)</span>
                    <span className="text-lg font-bold font-mono tabular-nums">
                      {formatRupiah(selectedOrder.total_cod_idr)}
                    </span>
                  </div>
                </div>

                {/* Alamat Pengiriman */}
                <div className="rounded-2xl border border-zinc-200/70 bg-gradient-to-br from-white to-stone-50 p-4 text-xs text-zinc-700 space-y-1.5 break-words shadow-sm">
                  <div className="flex items-center gap-2 font-bold text-zinc-900 text-sm">
                    <span
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-white shadow"
                      style={{ background: gradient }}
                    >
                      <MapPin className="w-4 h-4" />
                    </span>
                    <span>Alamat Pengantaran</span>
                  </div>
                  <p className="font-semibold text-zinc-900 pt-1">
                    {selectedOrder.recipient_name} · {selectedOrder.recipient_phone}
                  </p>
                  <p>{buildAddress(selectedOrder)}</p>
                  {selectedOrder.landmark && (
                    <p className="text-zinc-500">Patokan: {selectedOrder.landmark}</p>
                  )}
                  {selectedOrder.courier_note && (
                    <p className="text-zinc-500">
                      Catatan kurir: {selectedOrder.courier_note}
                    </p>
                  )}
                  {hasCoords && (
                    <a
                      href={`https://www.google.com/maps?q=${lat},${lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 pt-1 font-mono text-[11px] text-zinc-500 break-all hover:text-zinc-900 hover:underline"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span>
                        {lat.toFixed(6)}, {lng.toFixed(6)}
                      </span>
                    </a>
                  )}
                </div>

                {/* Aksi Pembeli: Chat Penjual & Pembatalan */}
                <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 sm:gap-3">
                  {(() => {
                    const orderUnread = getOrderThreadUnreadCount(
                      selectedOrder.id,
                      'buyer'
                    );
                    return (
                      <button
                        type="button"
                        onClick={() => onOpenOrderChat?.(selectedOrder)}
                        style={{ background: gradient }}
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold text-white shadow-lg transition hover:brightness-110 hover:shadow-xl active:scale-[0.98] min-h-[44px] motion-reduce:transition-none"
                      >
                        <MessageCircle className="w-4 h-4 shrink-0" />
                        <span>Chat Penjual</span>
                        {orderUnread > 0 && (
                          <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                            {orderUnread > 99 ? '99+' : orderUnread}
                          </span>
                        )}
                      </button>
                    );
                  })()}

                  {canBuyerCancel(selectedOrder.status) ? (
                    <button
                      type="button"
                      onClick={() => setCancelTargetId(selectedOrder.id)}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-gradient-to-b from-white to-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700 shadow-sm transition hover:to-rose-100 hover:shadow-md min-h-[44px] motion-reduce:transition-none"
                    >
                      <XCircle className="w-4 h-4 shrink-0" />
                      <span>Batalkan Pesanan</span>
                    </button>
                  ) : selectedOrder.status !== 'dibatalkan' &&
                    selectedOrder.status !== 'selesai' ? (
                    <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500">
                      <AlertCircle className="w-4 h-4 text-zinc-400 shrink-0" />
                      <span>
                        Tidak dapat dibatalkan karena barang sudah berstatus{' '}
                        <strong>{selMeta.label}</strong>.
                      </span>
                    </span>
                  ) : null}
                </div>

                {cancelTargetId === selectedOrder.id && (
                  <div className="rounded-2xl border border-rose-200 bg-gradient-to-br from-rose-50 to-white p-4 space-y-3 shadow-sm">
                    <p className="text-xs font-bold text-rose-900">
                      Konfirmasi Pembatalan Pesanan
                    </p>
                    <input
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                      placeholder="Alasan pembatalan (opsional)"
                      className="w-full h-11 rounded-xl border border-rose-200 bg-white px-3 text-xs shadow-inner focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-200"
                    />
                    <div className="grid grid-cols-2 sm:flex gap-2">
                      <button
                        type="button"
                        disabled={cancelling}
                        onClick={() => handleCancelOrder(selectedOrder.id)}
                        className="rounded-xl bg-gradient-to-r from-rose-600 to-rose-800 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-rose-700/30 transition hover:brightness-110 disabled:opacity-60 min-h-[44px]"
                      >
                        {cancelling ? 'Membatalkan...' : 'Ya, Batalkan'}
                      </button>
                      <button
                        type="button"
                        disabled={cancelling}
                        onClick={() => setCancelTargetId(null)}
                        className="rounded-xl bg-white border border-zinc-300 px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-stone-50 disabled:opacity-60 min-h-[44px]"
                      >
                        Tutup
                      </button>
                    </div>
                  </div>
                )}

                {/* Riwayat Perubahan Status */}
                {(selectedOrder.history || []).length > 0 && (
                  <div className="border-t border-zinc-100 pt-5 space-y-3">
                    <SectionTitle>Riwayat Status</SectionTitle>
                    <ol className="relative space-y-4 pl-6 before:absolute before:left-[9px] before:top-1.5 before:bottom-1.5 before:w-px before:bg-gradient-to-b before:from-zinc-300 before:to-transparent">
                      {(selectedOrder.history || []).map((h, idx) => (
                        <li key={h.id} className="relative text-xs text-zinc-600">
                          <span
                            className={`absolute -left-6 top-0 flex h-[19px] w-[19px] items-center justify-center rounded-full ring-4 ring-white ${
                              idx === 0 ? 'text-white shadow' : 'bg-zinc-100 text-zinc-400'
                            }`}
                            style={idx === 0 ? { background: gradient } : undefined}
                          >
                            <Clock className="w-2.5 h-2.5" />
                          </span>
                          <span className="font-semibold text-zinc-900">
                            {getMeta(h.new_status).label}
                          </span>
                          <span className="text-zinc-400">
                            {' '}
                            · {formatTanggalID(h.created_at)} ({h.actor_role})
                          </span>
                          {h.note && <p className="text-zinc-500">{h.note}</p>}
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal Ulasan Khusus Produk yang Dibeli (Tanpa Pilihan Varian/Produk Lain) */}
      {reviewTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/55 backdrop-blur-[2px] p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="order-review-modal-title"
        >
          <div className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl bg-white border border-zinc-200 shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col">
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-zinc-100">
              <div className="min-w-0">
                <h2
                  id="order-review-modal-title"
                  className="font-display text-base font-bold text-zinc-900"
                >
                  Beri Rating &amp; Ulasan
                </h2>
                <p className="text-[11px] text-zinc-500 font-mono truncate">
                  Pesanan {reviewTarget.order.order_number}
                </p>
              </div>
              <button
                type="button"
                onClick={closeReviewModal}
                disabled={submittingReview}
                aria-label="Tutup form ulasan"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-500 hover:bg-stone-100 hover:text-zinc-900 disabled:opacity-50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4">
              {/* Identitas Produk yang Dibeli (Terkunci pada produk pesanan ini) */}
              <div className="flex items-center gap-3 rounded-xl border border-zinc-200 bg-stone-50/80 p-3">
                <ProductThumb
                  src={resolveItemImage(reviewTarget.item, getProductImage)}
                  alt={reviewTarget.item.product_name_snapshot}
                  className="h-14 w-14"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-800">
                    Produk yang Anda Beli
                  </p>
                  <p className="text-sm font-bold text-zinc-900 break-words">
                    {reviewTarget.item.product_name_snapshot}
                  </p>
                  <p className="text-[11px] text-zinc-500 font-mono tabular-nums">
                    {reviewTarget.item.quantity} {reviewTarget.item.unit_snapshot} ·{' '}
                    {formatRupiah(reviewTarget.item.subtotal_idr)}
                  </p>
                </div>
              </div>

              {reviewEligibilityLoading ? (
                <div className="space-y-2.5 py-4">
                  <div className="h-6 w-40 rounded-lg bg-stone-100 animate-pulse" />
                  <div className="h-24 w-full rounded-xl bg-stone-100 animate-pulse" />
                </div>
              ) : reviewEligibility && !reviewEligibility.can_review ? (
                <div className="space-y-3">
                  <div className="rounded-xl bg-stone-50 border border-zinc-200 p-3.5 text-xs text-zinc-600 leading-relaxed">
                    {reviewEligibility.reason ||
                      'Ulasan untuk produk ini pada pesanan ini sudah dikirim.'}
                  </div>
                  {reviewEligibility.existing_review && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Ulasan Anda Sudah Terkirim</span>
                        </span>
                        <div className="flex items-center gap-0.5">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <Star
                              key={star}
                              className={`w-3 h-3 ${
                                star <= reviewEligibility.existing_review!.rating
                                  ? 'text-amber-500 fill-amber-500'
                                  : 'text-zinc-300'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                      <p className="text-xs text-zinc-700 leading-relaxed break-words">
                        &ldquo;{reviewEligibility.existing_review.comment}&rdquo;
                      </p>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={closeReviewModal}
                    className="w-full min-h-[42px] rounded-xl border border-zinc-300 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-stone-50"
                  >
                    Tutup
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmitOrderItemReview} className="space-y-4">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-xs font-semibold text-zinc-700">
                        Rating Bintang
                      </span>
                      <span className="text-xs font-bold text-teal-800">
                        {REVIEW_RATING_LABELS[reviewHoverRating || reviewRating]}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => {
                        const filled = star <= (reviewHoverRating || reviewRating);
                        return (
                          <button
                            key={star}
                            type="button"
                            aria-label={`Beri ${star} bintang`}
                            onMouseEnter={() => setReviewHoverRating(star)}
                            onMouseLeave={() => setReviewHoverRating(0)}
                            onClick={() => setReviewRating(star)}
                            className="flex h-11 w-11 items-center justify-center rounded-xl hover:bg-stone-100 transition-colors"
                          >
                            <Star
                              className={`w-6 h-6 transition-transform ${
                                filled
                                  ? 'text-amber-500 fill-amber-500 scale-105'
                                  : 'text-zinc-300'
                              }`}
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label
                        htmlFor="order-item-review-comment"
                        className="text-xs font-semibold text-zinc-700"
                      >
                        Ulasan Produk
                      </label>
                      <span className="text-[11px] text-zinc-400 tabular-nums">
                        {reviewComment.length}/500
                      </span>
                    </div>
                    <textarea
                      id="order-item-review-comment"
                      required
                      minLength={5}
                      maxLength={500}
                      rows={3}
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      placeholder="Ceritakan kualitas produk yang Anda terima..."
                      className="w-full rounded-xl border border-zinc-300 p-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-teal-800 focus:outline-none"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-semibold text-zinc-700">
                        Foto Produk Diterima (Opsional, Maks. 3)
                      </label>
                      <span className="text-[11px] text-zinc-400">
                        {reviewPhotos.length}/3 foto
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      {reviewPhotos.map((photoUrl, idx) => (
                        <div
                          key={idx}
                          className="relative h-16 w-16 rounded-xl border border-zinc-200 overflow-hidden bg-stone-100"
                        >
                          <img
                            src={photoUrl}
                            alt={`Lampiran ulasan ${idx + 1}`}
                            className="h-full w-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setReviewPhotos((prev) => prev.filter((_, i) => i !== idx))
                            }
                            aria-label="Hapus foto"
                            className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-zinc-900/75 text-white hover:bg-rose-700"
                          >
                            &times;
                          </button>
                        </div>
                      ))}

                      {reviewPhotos.length < 3 && (
                        <label className="flex h-16 w-16 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-zinc-300 bg-stone-50 hover:bg-teal-50/50 hover:border-teal-800 text-zinc-500 transition-colors">
                          {compressingReviewPhoto ? (
                            <div className="w-5 h-5 border-2 border-teal-800 border-t-transparent rounded-full animate-spin" />
                          ) : (
                            <>
                              <span className="text-xl font-bold leading-none">+</span>
                              <span className="text-[10px] font-medium mt-0.5">Foto</span>
                            </>
                          )}
                          <input
                            type="file"
                            accept="image/*"
                            disabled={compressingReviewPhoto}
                            className="sr-only"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              setCompressingReviewPhoto(true);
                              setReviewModalError(null);
                              try {
                                const existingPendingBytes = reviewPhotos.reduce(
                                  (sum, url) => sum + url.length,
                                  0
                                );
                                const uploaded = await uploadReviewImage(file, {
                                  existingPendingBytes,
                                });
                                setReviewPhotos((prev) =>
                                  [...prev, uploaded.url].slice(0, 3)
                                );
                              } catch (err) {
                                setReviewModalError(
                                  err instanceof Error
                                    ? err.message
                                    : 'Gagal memproses gambar ulasan.'
                                );
                              } finally {
                                setCompressingReviewPhoto(false);
                                e.target.value = '';
                              }
                            }}
                          />
                        </label>
                      )}
                    </div>
                  </div>

                  {reviewModalError && (
                    <p className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-medium text-rose-800">
                      {reviewModalError}
                    </p>
                  )}

                  <p className="text-[11px] text-zinc-500 leading-relaxed">
                    Ulasan hanya berlaku untuk produk yang Anda beli di atas dan tidak dapat diubah setelah dikirim.
                  </p>

                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={submittingReview}
                      onClick={closeReviewModal}
                      className="min-h-[44px] rounded-xl border border-zinc-300 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-stone-50 disabled:opacity-50"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={submittingReview}
                      style={{ background: gradient }}
                      className="min-h-[44px] rounded-xl px-4 py-2 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-60"
                    >
                      {submittingReview ? 'Mengirim...' : 'Kirim Ulasan'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
