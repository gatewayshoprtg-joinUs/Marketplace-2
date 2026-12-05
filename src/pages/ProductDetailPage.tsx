import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Layers,
  Loader2,
  MessageSquareText,
  Minus,
  Package,
  Plus,
  ShieldCheck,
  Share2,
  ShoppingCart,
  Star,
  Truck,
} from 'lucide-react';
import {
  CartItem,
  Product,
  ProductReviewListResponse,
  ProductVariant,
  Profile,
  PublicStoreConfig,
  ReviewEligibilityResponse,
} from '../types/marketplace';
import { ApiError, apiClient } from '../lib/apiClient';
import { formatRupiah, formatTanggalID } from '../lib/format';
import { uploadReviewImage } from '../services/imageUploadService';
import {
  extractVariantMatrix,
  getActiveVariants,
  getCartItemKey,
} from '../lib/variants';

interface ProductDetailPageProps {
  product: Product;
  venueName?: string;
  storeConfig: PublicStoreConfig;
  cart?: CartItem[];
  currentCartQty: number;
  profile: Profile | null;
  onBack: () => void;
  onAddQty: (product: Product, qty: number, variant?: ProductVariant | null) => void;
  onBuyNowDirect?: (product: Product, qty: number, variant?: ProductVariant | null) => void;
  onOpenVariantPicker?: (product: Product, initialVariantId?: string | null) => void;
  onGoToCart: () => void;
  onRequireLogin: () => void;
  onReviewsUpdated?: () => void;
}

const RATING_LABELS: Record<number, string> = {
  1: 'Sangat Kurang',
  2: 'Kurang Memuaskan',
  3: 'Cukup Baik',
  4: 'Bagus',
  5: 'Sangat Puas',
};

interface UploadedReviewPhoto {
  path: string;
  previewUrl: string;
}

export const ProductDetailPage: React.FC<ProductDetailPageProps> = ({
  product,
  venueName,
  storeConfig,
  cart = [],
  currentCartQty,
  profile,
  onBack,
  onAddQty,
  onBuyNowDirect,
  onOpenVariantPicker,
  onGoToCart,
  onRequireLogin,
  onReviewsUpdated,
}) => {
  const accent = storeConfig.primary_color || '#356B65';
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const activeProduct =
    detailProduct && detailProduct.id === product.id ? detailProduct : product;

  const activeVariants = useMemo(() => getActiveVariants(activeProduct), [activeProduct]);
  const variantMatrix = useMemo(() => extractVariantMatrix(activeProduct), [activeProduct]);
  const hasVariants = activeVariants.length > 0;
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(() => {
    const firstInStock = activeVariants.find((v) => v.stock > 0);
    return (firstInStock || activeVariants[0])?.id || null;
  });
  const [qty, setQty] = useState(1);
  const [imgError, setImgError] = useState(false);
  const [addedFeedback, setAddedFeedback] = useState(false);
  const [shareFeedback, setShareFeedback] = useState(false);

  const [reviewsData, setReviewsData] = useState<ProductReviewListResponse | null>(null);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [reviewPage, setReviewPage] = useState(0);
  const [loadingMoreReviews, setLoadingMoreReviews] = useState(false);
  const [eligibility, setEligibility] = useState<ReviewEligibilityResponse | null>(null);

  const [ratingInput, setRatingInput] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [commentInput, setCommentInput] = useState('');
  const [reviewPhotos, setReviewPhotos] = useState<UploadedReviewPhoto[]>([]);
  const [compressingPhoto, setCompressingPhoto] = useState(false);
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewSuccess, setReviewSuccess] = useState<string | null>(null);

  useEffect(() => {
    setDetailProduct(null);
  }, [product.id]);

  useEffect(() => {
    if (!hasVariants) {
      setSelectedVariantId(null);
      return;
    }
    const stillValid = activeVariants.some((v) => v.id === selectedVariantId);
    if (!stillValid) {
      const firstInStock = activeVariants.find((v) => v.stock > 0);
      setSelectedVariantId((firstInStock || activeVariants[0])?.id || null);
    }
  }, [hasVariants, activeVariants, selectedVariantId]);

  const selectedVariant = useMemo(() => {
    if (!hasVariants) return null;
    return (
      activeVariants.find((v) => v.id === selectedVariantId) || activeVariants[0]
    );
  }, [hasVariants, activeVariants, selectedVariantId]);

  const activePrice = selectedVariant ? selectedVariant.price_idr : activeProduct.price_idr;
  const activeStock = selectedVariant ? selectedVariant.stock : activeProduct.stock;

  const variantCartQty = useMemo(() => {
    if (!hasVariants || !selectedVariant) return currentCartQty;
    const key = getCartItemKey(activeProduct.id, selectedVariant.id);
    const matched = cart.find(
      (c) => getCartItemKey(c.product.id, c.variant?.id) === key
    );
    return matched ? matched.quantity : 0;
  }, [hasVariants, selectedVariant, cart, activeProduct.id, currentCartQty]);

  const maxAddable = Math.max(0, activeStock - variantCartQty);
  const outOfStock = activeStock <= 0;

  const loadReviewsAndEligibility = useCallback(async () => {
    setReviewsLoading(true);
    try {
      const [freshProduct, listRes, elig] = await Promise.all([
        apiClient.getProductById(product.id).catch(() => null),
        apiClient.listProductReviews(product.id, 0, 20),
        profile ? apiClient.getProductReviewEligibility(product.id) : Promise.resolve(null),
      ]);
      if (freshProduct) {
        setDetailProduct(freshProduct);
      }
      setReviewsData(listRes);
      setReviewPage(0);
      if (profile?.id) {
        setEligibility(elig);
        setRatingInput(5);
        setHoverRating(0);
        setCommentInput('');
        setReviewPhotos([]);
      } else {
        setEligibility(null);
      }
    } catch {
      // Abaikan gangguan jaringan sementara dan pertahankan UI produk utama tetap interaktif
    } finally {
      setReviewsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.id, profile?.id]);

  const handleLoadMoreReviews = async () => {
    if (loadingMoreReviews || !reviewsData?.has_more) return;
    const nextPage = reviewPage + 1;
    setLoadingMoreReviews(true);
    try {
      const res = await apiClient.listProductReviews(product.id, nextPage, 20);
      setReviewsData((prev) => {
        if (!prev) return res;
        const seen = new Set(prev.items.map((r) => r.id));
        const merged = [...prev.items, ...res.items.filter((r) => !seen.has(r.id))];
        return {
          summary: prev.summary,
          items: merged,
          has_more: res.has_more,
          total_count: res.total_count ?? prev.total_count,
        };
      });
      setReviewPage(nextPage);
    } catch {
      // Pertahankan daftar ulasan yang sudah termuat
    } finally {
      setLoadingMoreReviews(false);
    }
  };

  useEffect(() => {
    setImgError(false);
    setQty(1);
    setReviewError(null);
    setReviewSuccess(null);
    void loadReviewsAndEligibility();
  }, [loadReviewsAndEligibility]);

  const handleAdd = () => {
    if (hasVariants && onOpenVariantPicker) {
      onOpenVariantPicker(activeProduct, selectedVariant?.id);
      return;
    }
    if (maxAddable <= 0) return;
    const addCount = Math.min(qty, maxAddable);
    onAddQty(activeProduct, addCount, selectedVariant);
    setQty(1);
    setAddedFeedback(true);
    setTimeout(() => setAddedFeedback(false), 1800);
  };

  const handleBuyNow = () => {
    if (hasVariants && onOpenVariantPicker) {
      onOpenVariantPicker(activeProduct, selectedVariant?.id);
      return;
    }
    if (maxAddable <= 0) return;
    const addCount = Math.min(qty, maxAddable);
    if (onBuyNowDirect) {
      onBuyNowDirect(activeProduct, addCount, selectedVariant);
    } else {
      onAddQty(activeProduct, addCount, selectedVariant);
      onGoToCart();
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewError(null);
    setReviewSuccess(null);

    const trimmed = commentInput.trim();
    if (ratingInput < 1 || ratingInput > 5) {
      setReviewError('Pilih rating 1 hingga 5 bintang terlebih dahulu.');
      return;
    }
    if (trimmed.length < 5) {
      setReviewError('Tulis ulasan singkat minimal 5 karakter.');
      return;
    }

    setSubmittingReview(true);
    try {
      await apiClient.submitProductReview(product.id, {
        rating: ratingInput,
        comment: trimmed,
        image_paths:
          reviewPhotos.length > 0 ? reviewPhotos.map((p) => p.path) : undefined,
      });
      setReviewSuccess(
        'Terima kasih! Rating dan testimoni Anda telah dikirim dan disimpan permanen.'
      );
      await loadReviewsAndEligibility();
      onReviewsUpdated?.();
    } catch (err) {
      setReviewError(
        err instanceof ApiError
          ? err.message
          : 'Gagal mengirim testimoni. Pastikan pesanan Anda sudah berstatus Selesai.'
      );
    } finally {
      setSubmittingReview(false);
    }
  };

  const summary = reviewsData?.summary;
  const displayRating = summary
    ? summary.average_rating
    : activeProduct.avg_rating || 0;
  const displayCount = summary
    ? summary.total_reviews
    : activeProduct.review_count || 0;
  const activeStarValue = hoverRating || ratingInput;

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] md:pt-7 pb-[calc(78px+env(safe-area-inset-bottom,0px)+16px)] md:pb-12 space-y-5">
      <div>
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBack}
            className="relative after:absolute after:-inset-0.5 inline-flex items-center gap-1.5 h-10 px-3 text-[13px] font-semibold text-zinc-700 bg-white border border-zinc-200 hover:border-zinc-300 rounded-xl transition-colors duration-150 whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span className="sm:hidden">Kembali</span>
            <span className="hidden sm:inline">Kembali ke Katalog</span>
          </button>

          <button
            type="button"
            onClick={async () => {
              const shareUrl = window.location.href;
              const shareText = `Belanja ${activeProduct.name}${selectedVariant ? ` (${selectedVariant.name})` : ''} (${formatRupiah(activePrice)}) di ${storeConfig.store_name}. Cek selengkapnya: ${shareUrl}`;
              if (navigator.share) {
                try {
                  await navigator.share({
                    title: activeProduct.name,
                    text: shareText,
                    url: shareUrl,
                  });
                  return;
                } catch {
                  // User cancelled or share failed, fallback to clipboard
                }
              }
              try {
                await navigator.clipboard.writeText(shareUrl);
                setShareFeedback(true);
                setTimeout(() => setShareFeedback(false), 2000);
              } catch {
                // Ignore clipboard error
              }
            }}
            className="relative after:absolute after:-inset-0.5 inline-flex items-center gap-1.5 h-10 px-3.5 text-[13px] font-semibold text-brand-deep bg-brand-soft border border-[var(--brand)]/25 hover:brightness-95 rounded-xl transition-all duration-150 whitespace-nowrap"
          >
            <Share2 className="w-4 h-4 shrink-0" />
            <span className="sm:hidden">{shareFeedback ? 'Tersalin!' : 'Bagikan'}</span>
            <span className="hidden sm:inline">{shareFeedback ? 'Link Tersalin!' : 'Bagikan Produk'}</span>
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4 lg:gap-8 items-start">
          {/* Foto Produk (4:3 seragam, sinkron foto varian bila tersedia) */}
          <div className="aspect-[4/3] w-full rounded-[15px] bg-stone-100 border border-zinc-200/80 overflow-hidden shadow-card md:sticky md:top-20">
            {!imgError && (selectedVariant?.image_url || activeProduct.image_url) ? (
              <img
                src={selectedVariant?.image_url || activeProduct.image_url}
                alt={activeProduct.name}
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center bg-stone-100 p-6 text-center">
                <Package className="w-12 h-12 text-zinc-400 mb-2" />
                <span className="text-[14px] font-medium text-zinc-500">
                  {activeProduct.name}
                </span>
              </div>
            )}
          </div>

          {/* Info Produk & Aksi Beli */}
          <div className="rounded-[15px] bg-white border border-zinc-200/80 p-3.5 sm:p-5 shadow-card space-y-4 min-w-0">
            <div>
              <p className="text-[12px] font-medium text-zinc-500">
                {venueName ? `${venueName} · ` : ''}
                {activeProduct.category_name || 'Produk Lokal'} · per {activeProduct.unit}
              </p>
              <h1 className="mt-1 font-display text-[20px] sm:text-2xl font-bold text-zinc-900 leading-snug break-words">
                {activeProduct.name}
              </h1>

              {/* Ringkasan Rating & Terjual Inline */}
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px] font-medium text-zinc-600 tabular-nums">
                <a
                  href="#ulasan-produk"
                  className="inline-flex min-h-[36px] items-center gap-1.5 hover:text-brand-deep"
                >
                  <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
                  <span className="font-bold text-zinc-900">
                    {displayCount > 0 ? displayRating.toFixed(1) : 'Belum ada rating'}
                  </span>
                  {displayCount > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="underline decoration-zinc-300 underline-offset-4">
                        {displayCount} ulasan
                      </span>
                    </>
                  )}
                </a>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-zinc-700">
                  Terjual {activeProduct.sold_count ?? 0} {activeProduct.unit}
                </span>
              </div>

              <p className="mt-2.5 font-display text-[22px] sm:text-2xl font-bold text-zinc-900 tabular-nums">
                {formatRupiah(activePrice)}
              </p>
              <p className="mt-1 text-[13px] font-medium text-zinc-600 tabular-nums">
                {outOfStock
                  ? `Stok${selectedVariant ? ` varian ${selectedVariant.name}` : ''} saat ini habis`
                  : `Stok tersedia: ${activeStock} ${activeProduct.unit}`}
                {variantCartQty > 0 && ` (${variantCartQty} di keranjang)`}
              </p>
            </div>

            {hasVariants && (
              <div className="border-t border-zinc-100 pt-4 space-y-2.5">
                <button
                  type="button"
                  onClick={() => onOpenVariantPicker?.(activeProduct, selectedVariant?.id)}
                  className="w-full rounded-[14px] border border-zinc-200 bg-stone-50/80 hover:bg-stone-100/80 px-3.5 py-3 text-left transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-zinc-900 min-w-0">
                      <Layers className="w-4 h-4 text-brand-deep shrink-0" />
                      <span className="truncate">
                        Pilih Variasi ({activeProduct.variant_group_name || 'Varian'})
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-0.5 text-[12px] font-semibold text-brand-deep shrink-0">
                      <span>Ubah</span>
                      <ChevronRight className="w-4 h-4" />
                    </span>
                  </div>

                  {/* Strip Pratinjau Pilihan Grup Utama */}
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {variantMatrix.primaryOptions.slice(0, 6).map((opt) => (
                      <span
                        key={opt.value}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2 py-1 text-[12px] font-medium text-zinc-700"
                      >
                        {opt.imageUrl && (
                          <img
                            src={opt.imageUrl}
                            alt={opt.value}
                            referrerPolicy="no-referrer"
                            className="h-5 w-5 rounded object-cover"
                          />
                        )}
                        <span className="truncate max-w-[120px]">{opt.value}</span>
                      </span>
                    ))}
                    {variantMatrix.primaryOptions.length > 6 && (
                      <span className="text-[11px] font-medium text-zinc-500 px-1">
                        +{variantMatrix.primaryOptions.length - 6} lainnya
                      </span>
                    )}
                  </div>

                  {selectedVariant && (
                    <p className="mt-2 text-[12px] text-zinc-600">
                      Pilihan saat ini:{' '}
                      <strong className="text-zinc-900">
                        {selectedVariant.name}
                      </strong>
                      {variantMatrix.isTwoLevel &&
                        variantMatrix.secondaryOptions.length > 0 && (
                          <span className="text-zinc-500">
                            {' '}
                            · {variantMatrix.secondaryOptions.length} pilihan{' '}
                            {variantMatrix.secondaryGroup}
                          </span>
                        )}
                    </p>
                  )}
                </button>
              </div>
            )}

            <div className="border-t border-zinc-100 pt-4">
              <h2 className="text-[15px] font-semibold text-zinc-900">
                Deskripsi Produk
              </h2>
              <p className="mt-1.5 text-[13px] sm:text-[14px] text-zinc-600 leading-relaxed break-words">
                {activeProduct.description || 'Produk pilihan segar langsung dari toko lokal.'}
              </p>
            </div>

            <div className="rounded-[14px] bg-brand-soft border border-[var(--brand)]/20 p-3.5 flex items-start gap-2.5 text-[13px] text-zinc-700">
              <Truck className="w-4 h-4 text-brand-deep shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-semibold text-zinc-900">Estimasi Tiba Barang</p>
                <p className="text-zinc-700 leading-snug">
                  {activeProduct.estimated_delivery_text?.trim() ||
                    'Pengantaran di hari yang sama sesuai jadwal operasional toko.'}
                </p>
              </div>
            </div>

            <div className="rounded-[14px] bg-stone-50 border border-zinc-200 p-3.5 flex items-start gap-2.5 text-[13px] text-zinc-600">
              <ShieldCheck className="w-4 h-4 text-brand-deep shrink-0 mt-0.5" />
              <span>
                Bayar tunai (COD) saat kurir mengantarkan pesanan ke alamat Anda.
              </span>
            </div>

            {/* Jumlah (untuk non-varian) & Tombol Tambah ke Keranjang + Beli Sekarang */}
            <div className="space-y-3 pt-1">
              {!hasVariants && (
                <div className="flex items-center justify-between">
                  <span className="text-[14px] font-semibold text-zinc-800">Jumlah</span>
                  <div className="flex items-center rounded-xl border border-zinc-200 bg-stone-50">
                    <button
                      type="button"
                      aria-label="Kurangi jumlah"
                      onClick={() => setQty((q) => Math.max(1, q - 1))}
                      className="flex h-11 w-11 items-center justify-center text-zinc-700 hover:bg-stone-200/70 rounded-l-xl active:scale-95 transition-transform duration-150"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="w-10 text-center text-[14px] font-bold text-zinc-900 tabular-nums">
                      {qty}
                    </span>
                    <button
                      type="button"
                      aria-label="Tambah jumlah"
                      disabled={qty >= maxAddable}
                      onClick={() => setQty((q) => Math.min(maxAddable, q + 1))}
                      className="flex h-11 w-11 items-center justify-center text-zinc-700 hover:bg-stone-200/70 rounded-r-xl disabled:opacity-40 active:scale-95 transition-transform duration-150"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={!hasVariants && (outOfStock || maxAddable <= 0)}
                  onClick={handleAdd}
                  style={
                    hasVariants || (!outOfStock && maxAddable > 0)
                      ? { borderColor: accent, color: accent }
                      : undefined
                  }
                  className="min-h-[48px] inline-flex items-center justify-center gap-1.5 rounded-xl border bg-brand-soft/60 px-3 py-3 text-[13px] sm:text-[14px] font-bold transition-all duration-150 hover:brightness-95 active:scale-[0.98] disabled:border-zinc-200 disabled:bg-zinc-100 disabled:text-zinc-400"
                >
                  <ShoppingCart className="w-4 h-4 shrink-0" />
                  <span>
                    {addedFeedback
                      ? 'Ditambahkan'
                      : hasVariants
                      ? '+ Keranjang'
                      : 'Tambah Keranjang'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={!hasVariants && (outOfStock || maxAddable <= 0)}
                  onClick={handleBuyNow}
                  style={
                    hasVariants || (!outOfStock && maxAddable > 0)
                      ? { backgroundColor: accent }
                      : undefined
                  }
                  className="min-h-[48px] inline-flex items-center justify-center rounded-xl px-4 py-3 text-[13px] sm:text-[14px] font-bold text-white transition-all duration-150 hover:brightness-105 active:scale-[0.98] disabled:bg-zinc-200 disabled:text-zinc-500"
                >
                  <span>
                    {!hasVariants && outOfStock
                      ? 'Stok Habis'
                      : !hasVariants && maxAddable <= 0
                      ? 'Maks. di Keranjang'
                      : 'Beli Sekarang'}
                  </span>
                </button>
              </div>

              {currentCartQty > 0 && (
                <button
                  type="button"
                  onClick={onGoToCart}
                  className="w-full min-h-[44px] rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-[13px] font-semibold text-zinc-900 hover:bg-stone-50 active:scale-[0.98] transition-all duration-150"
                >
                  Lihat Keranjang ({currentCartQty})
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Bagian Rating Bintang & Testimoni Pelanggan */}
      <section
        id="ulasan-produk"
        className="rounded-[15px] bg-white border border-zinc-200/80 p-3.5 sm:p-5 shadow-card space-y-4 sm:space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 pb-3.5">
          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
            <MessageSquareText className="w-5 h-5 text-brand-deep shrink-0 mt-0.5 sm:mt-0" />
            <div className="min-w-0">
              <h2 className="font-display text-[16px] font-semibold text-zinc-900">
                Rating &amp; Testimoni Pelanggan
              </h2>
              <p className="text-[12px] text-zinc-500">
                Ulasan dari pembeli yang telah menerima produk ini.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
          {/* Ringkasan Bintang & Form Testimoni */}
          <div className="lg:col-span-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 gap-4 items-start lg:sticky lg:top-20 min-w-0">
            {/* Skor Rata-Rata & Distribusi */}
            <div className="rounded-[14px] bg-stone-50 border border-zinc-200 p-3.5 space-y-3.5">
              <div className="flex items-center gap-3.5">
                <div className="text-center pr-3.5 border-r border-zinc-200 shrink-0">
                  <p className="font-display text-3xl font-bold text-zinc-900 tabular-nums leading-none">
                    {displayCount > 0 ? displayRating.toFixed(1) : '0.0'}
                  </p>
                  <p className="mt-1 text-[11px] font-medium text-zinc-500">
                    dari 5 bintang
                  </p>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Star
                        key={star}
                        className={`w-4 h-4 ${
                          star <= Math.round(displayRating)
                            ? 'text-amber-500 fill-amber-500'
                            : 'text-zinc-300'
                        }`}
                      />
                    ))}
                  </div>
                  <p className="text-[13px] font-semibold text-zinc-700 tabular-nums">
                    {displayCount > 0
                      ? `${displayCount} testimoni terverifikasi`
                      : 'Belum ada testimoni'}
                  </p>
                </div>
              </div>

              {/* Batang Distribusi 5 -> 1 */}
              <div className="space-y-1.5">
                {[5, 4, 3, 2, 1].map((star) => {
                  const count = summary?.rating_counts?.[String(star)] || 0;
                  const pct =
                    displayCount > 0 ? Math.round((count / displayCount) * 100) : 0;
                  return (
                    <div
                      key={star}
                      className="flex items-center gap-2 text-[12px] text-zinc-600 tabular-nums"
                    >
                      <span className="w-8 font-semibold text-zinc-700">
                        {star} ★
                      </span>
                      <div className="flex-1 h-2 rounded-full bg-zinc-200 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-amber-500 transition-all duration-150"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="w-6 text-right text-zinc-500">{count}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Form Tulis Testimoni */}
            <div className="rounded-[14px] border border-zinc-200 p-3.5 space-y-3">
              <h3 className="font-display text-[15px] font-semibold text-zinc-900">
                Tulis Testimoni Anda
              </h3>

              {!profile ? (
                <div className="space-y-3">
                  <p className="text-[13px] text-zinc-600 leading-relaxed">
                    Masuk ke akun Anda untuk memberikan ulasan setelah pesanan berstatus selesai.
                  </p>
                  <button
                    type="button"
                    onClick={onRequireLogin}
                    style={{ backgroundColor: accent }}
                    className="w-full rounded-xl px-4 py-2.5 text-[14px] font-semibold text-white min-h-[48px]"
                  >
                    Masuk Akun
                  </button>
                </div>
              ) : reviewsLoading || !eligibility ? (
                <div className="space-y-2.5 py-2">
                  <div className="h-4 w-36 rounded skeleton" />
                  <div className="h-16 w-full rounded-xl skeleton" />
                </div>
              ) : !eligibility.can_review ? (
                <div className="space-y-3">
                  <div className="rounded-xl bg-stone-50 border border-zinc-200 p-3.5 text-[13px] text-zinc-600 leading-relaxed">
                    {eligibility.reason ||
                      'Testimoni dapat dikirim setelah Anda menerima pesanan yang berisi produk ini.'}
                  </div>
                  {(eligibility.already_reviewed || eligibility.existing_review) &&
                    eligibility.existing_review && (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 text-[12px] font-bold text-emerald-800">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Ulasan Terkirim</span>
                          </span>
                          <div className="flex items-center gap-0.5">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <Star
                                key={star}
                                className={`w-3.5 h-3.5 ${
                                  star <= eligibility.existing_review!.rating
                                    ? 'text-amber-500 fill-amber-500'
                                    : 'text-zinc-300'
                                }`}
                              />
                            ))}
                          </div>
                        </div>
                        <p className="text-[13px] text-zinc-700 leading-relaxed break-words">
                          &ldquo;{eligibility.existing_review.comment}&rdquo;
                        </p>
                        <p className="text-[11px] text-zinc-500">
                          Ulasan bersifat final. Beli produk ini lagi untuk memberi ulasan baru.
                        </p>
                      </div>
                    )}
                </div>
              ) : (
                <form onSubmit={handleSubmitReview} className="space-y-3.5">
                  <div className="rounded-xl border border-zinc-200 bg-stone-50 px-3 py-2 text-[13px] text-zinc-700">
                    Produk: <strong className="text-zinc-900">{activeProduct.name}</strong>
                  </div>
                  {eligibility.already_reviewed && (
                    <p className="rounded-xl bg-brand-soft border border-[var(--brand)]/25 px-3 py-2 text-[12px] text-brand-deep leading-relaxed">
                      Anda memiliki pembelian baru yang telah selesai. Silakan tulis ulasan baru.
                    </p>
                  )}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[13px] font-semibold text-zinc-700">
                        Pilih Rating Bintang
                      </span>
                      <span className="text-[13px] font-bold text-brand-deep">
                        {RATING_LABELS[activeStarValue]}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => {
                        const filled = star <= activeStarValue;
                        return (
                          <button
                            key={star}
                            type="button"
                            aria-label={`Beri ${star} bintang`}
                            onMouseEnter={() => setHoverRating(star)}
                            onMouseLeave={() => setHoverRating(0)}
                            onClick={() => setRatingInput(star)}
                            className="flex h-11 w-11 items-center justify-center rounded-xl hover:bg-stone-100 transition-colors duration-150"
                          >
                            <Star
                              className={`w-6 h-6 transition-transform duration-150 ${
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
                        htmlFor="review-comment"
                        className="text-[13px] font-semibold text-zinc-700"
                      >
                        Ulasan Singkat
                      </label>
                      <span className="text-[11px] text-zinc-500 tabular-nums">
                        {commentInput.length}/500
                      </span>
                    </div>
                    <textarea
                      id="review-comment"
                      required
                      minLength={5}
                      maxLength={500}
                      rows={3}
                      value={commentInput}
                      onChange={(e) => setCommentInput(e.target.value)}
                      placeholder="Ceritakan kualitas produk dan pengantaran COD Anda..."
                      className="w-full rounded-xl border border-zinc-300 p-3 text-[14px] text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--brand)] focus:outline-none"
                    />
                  </div>

                  {/* Unggah Foto Ulasan */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-[13px] font-semibold text-zinc-700">
                        Foto Produk (Maks. 3)
                      </label>
                      <span className="text-[11px] text-zinc-500 tabular-nums">
                        {reviewPhotos.length}/3 foto
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      {reviewPhotos.map((photo, idx) => (
                        <div
                          key={photo.path}
                          className="relative h-16 w-16 rounded-xl border border-zinc-200 overflow-hidden bg-stone-100"
                        >
                          <img
                            src={photo.previewUrl}
                            alt={`Lampiran ulasan ${idx + 1}`}
                            className="h-full w-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setReviewPhotos((prev) =>
                                prev.filter((_, i) => i !== idx)
                              )
                            }
                            className="absolute top-1 right-1 flex h-6 w-6 items-center justify-center rounded-full bg-zinc-900/80 text-white hover:bg-rose-700 transition-colors"
                            aria-label="Hapus foto"
                          >
                            &times;
                          </button>
                        </div>
                      ))}

                      {reviewPhotos.length < 3 && (
                        <label className="flex h-16 w-16 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-zinc-300 bg-stone-50 hover:bg-brand-soft hover:border-[var(--brand)] text-zinc-500 transition-colors duration-150">
                          {compressingPhoto ? (
                            <div className="w-5 h-5 border-2 border-[var(--brand)] border-t-transparent rounded-full animate-spin" />
                          ) : (
                            <>
                              <span className="text-xl font-bold leading-none">+</span>
                              <span className="text-[11px] font-medium mt-0.5">Foto</span>
                            </>
                          )}
                          <input
                            type="file"
                            accept="image/*"
                            disabled={compressingPhoto}
                            className="sr-only"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              setCompressingPhoto(true);
                              setReviewError(null);
                              try {
                                const uploaded = await uploadReviewImage(file);
                                setReviewPhotos((prev) =>
                                  [
                                    ...prev,
                                    { path: uploaded.path, previewUrl: uploaded.url },
                                  ].slice(0, 3)
                                );
                              } catch (err) {
                                setReviewError(
                                  err instanceof Error
                                    ? err.message
                                    : 'Gagal memproses gambar ulasan.'
                                );
                              } finally {
                                setCompressingPhoto(false);
                                e.target.value = '';
                              }
                            }}
                          />
                        </label>
                      )}
                    </div>
                  </div>

                  {reviewError && (
                    <p className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[13px] font-medium text-rose-800">
                      {reviewError}
                    </p>
                  )}
                  {reviewSuccess && (
                    <p className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-[13px] font-medium text-emerald-800 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{reviewSuccess}</span>
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={submittingReview}
                    style={{ backgroundColor: accent }}
                    className="w-full min-h-[48px] rounded-xl px-4 py-2.5 text-[14px] font-semibold text-white hover:brightness-105 active:scale-[0.98] disabled:opacity-60 transition-all duration-150"
                  >
                    {submittingReview ? 'Mengirim...' : 'Kirim Testimoni'}
                  </button>
                </form>
              )}
            </div>
          </div>

          {/* Daftar Testimoni Pelanggan */}
          <div className="lg:col-span-7 space-y-3">
            {reviewsLoading ? (
              <div className="space-y-3">
                {[1, 2].map((i) => (
                  <div
                    key={i}
                    className="h-24 rounded-[14px] skeleton"
                  />
                ))}
              </div>
            ) : !reviewsData || reviewsData.items.length === 0 ? (
              <div className="rounded-[14px] border border-dashed border-zinc-200 bg-stone-50 p-6 sm:p-8 text-center space-y-2">
                <MessageSquareText className="w-8 h-8 text-zinc-300 mx-auto" />
                <p className="text-[14px] font-semibold text-zinc-800">
                  Belum ada ulasan untuk produk ini
                </p>
                <p className="text-[13px] text-zinc-500">
                  Jadilah pembeli pertama yang membagikan ulasan setelah pesanan diterima.
                </p>
              </div>
            ) : (
              reviewsData.items.map((rev) => (
                <article
                  key={rev.id}
                  className="rounded-[14px] border border-zinc-200 bg-white p-3.5 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-[14px] font-semibold text-zinc-900">
                        {rev.reviewer_name}
                      </p>
                      <p className="text-[11px] font-medium text-zinc-500">
                        Pembeli Terverifikasi · {formatTanggalID(rev.updated_at)}
                      </p>
                    </div>
                    <div
                      className="flex items-center gap-0.5"
                      aria-label={`Rating ${rev.rating} dari 5 bintang`}
                    >
                      {[1, 2, 3, 4, 5].map((star) => (
                        <Star
                          key={star}
                          className={`w-3.5 h-3.5 ${
                            star <= rev.rating
                              ? 'text-amber-500 fill-amber-500'
                              : 'text-zinc-200'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                  <p className="text-[13px] sm:text-[14px] text-zinc-700 leading-relaxed break-words">
                    {rev.comment}
                  </p>
                  {rev.photos && rev.photos.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {rev.photos.map((pUrl, pIdx) => (
                        <a
                          key={pIdx}
                          href={pUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block h-16 w-16 rounded-xl border border-zinc-200 overflow-hidden bg-stone-100 hover:opacity-95 transition-opacity"
                        >
                          <img
                            src={pUrl}
                            alt={`Foto ulasan ${pIdx + 1}`}
                            className="h-full w-full object-cover"
                          />
                        </a>
                      ))}
                    </div>
                  )}
                </article>
              ))
            )}

            {reviewsData?.has_more && (
              <div className="pt-1 flex justify-center">
                <button
                  type="button"
                  onClick={() => void handleLoadMoreReviews()}
                  disabled={loadingMoreReviews}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-[13px] font-semibold text-zinc-800 hover:bg-stone-50 disabled:opacity-60 min-h-[44px]"
                >
                  {loadingMoreReviews ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-brand-deep" />
                      <span>Memuat ulasan...</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-4 h-4 text-brand-deep" />
                      <span>Muat Ulasan Lainnya</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
