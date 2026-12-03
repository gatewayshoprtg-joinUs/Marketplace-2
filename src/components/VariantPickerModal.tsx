import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronRight,
  Maximize2,
  Minimize2,
  Minus,
  Package,
  Plus,
  ShoppingCart,
  Truck,
  X,
} from 'lucide-react';
import { CartItem, Product, ProductVariant } from '../types/marketplace';
import { formatRupiah } from '../lib/format';
import {
  extractVariantMatrix,
  getActiveVariants,
  getCartItemKey,
  getDefaultVariant,
  getProductDisplayPrice,
  resolveVariantParts,
} from '../lib/variants';

interface VariantPickerModalProps {
  product: Product | null;
  initialVariantId?: string | null;
  cart: CartItem[];
  accentColor: string;
  venueName?: string;
  showDetailLink?: boolean;
  onClose: () => void;
  onAddToCart: (
    product: Product,
    qty: number,
    variant: ProductVariant
  ) => void;
  onBuyNow: (
    product: Product,
    qty: number,
    variant: ProductVariant
  ) => void;
  onViewDetail?: (product: Product) => void;
}

export const VariantPickerModal: React.FC<VariantPickerModalProps> = ({
  product,
  initialVariantId,
  cart,
  accentColor,
  venueName,
  showDetailLink = true,
  onClose,
  onAddToCart,
  onBuyNow,
  onViewDetail,
}) => {
  const accent = accentColor || '#356B65';

  const activeVariants = useMemo(
    () => (product ? getActiveVariants(product) : []),
    [product]
  );

  const matrix = useMemo(
    () => (product ? extractVariantMatrix(product) : null),
    [product]
  );

  const [selectedPrimary, setSelectedPrimary] = useState<string>('');
  const [selectedSecondary, setSelectedSecondary] = useState<string>('');
  const [qty, setQty] = useState<number>(1);
  const [imgZoomed, setImgZoomed] = useState(false);
  const [imgError, setImgError] = useState(false);

  // Inisialisasi pilihan default saat popup dibuka
  useEffect(() => {
    if (!product || !matrix) return;
    const preferred =
      (initialVariantId &&
        activeVariants.find((v) => v.id === initialVariantId)) ||
      getDefaultVariant(product) ||
      activeVariants[0];

    if (preferred) {
      if (matrix.isTwoLevel) {
        const parts = resolveVariantParts(preferred);
        setSelectedPrimary(parts.primary);
        setSelectedSecondary(parts.secondary);
      } else {
        setSelectedPrimary(preferred.name.trim());
        setSelectedSecondary('');
      }
    } else {
      setSelectedPrimary('');
      setSelectedSecondary('');
    }
    setQty(1);
    setImgZoomed(false);
    setImgError(false);
  }, [product, initialVariantId, activeVariants, matrix]);

  // Kunci scroll latar belakang & tangani tombol Escape saat popup terbuka
  useEffect(() => {
    if (!product) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [product, onClose]);

  const selectedVariant = useMemo(() => {
    if (!product || !matrix) return null;
    if (matrix.isTwoLevel) {
      if (!selectedPrimary || !selectedSecondary) return null;
      return (
        activeVariants.find((v) => {
          const parts = resolveVariantParts(v);
          return (
            parts.primary === selectedPrimary &&
            parts.secondary === selectedSecondary
          );
        }) || null
      );
    }
    if (!selectedPrimary) return null;
    return activeVariants.find((v) => v.name.trim() === selectedPrimary) || null;
  }, [product, matrix, activeVariants, selectedPrimary, selectedSecondary]);

  const priceInfo = useMemo(
    () =>
      product
        ? getProductDisplayPrice(product)
        : { minPrice: 0, maxPrice: 0, hasRange: false },
    [product]
  );

  const previewImageUrl = useMemo(() => {
    if (!product) return '';
    if (selectedVariant?.image_url?.trim()) {
      return selectedVariant.image_url.trim();
    }
    const primaryMatch = matrix?.primaryOptions.find(
      (opt) => opt.value === selectedPrimary
    );
    if (primaryMatch?.imageUrl) return primaryMatch.imageUrl;
    return product.image_url || '';
  }, [product, selectedVariant, matrix, selectedPrimary]);

  useEffect(() => {
    setImgError(false);
  }, [previewImageUrl]);

  const activeStock = useMemo(() => {
    if (!product) return 0;
    if (selectedVariant) return Math.max(0, Number(selectedVariant.stock) || 0);
    return activeVariants.reduce(
      (sum, v) => sum + Math.max(0, Number(v.stock) || 0),
      0
    );
  }, [product, selectedVariant, activeVariants]);

  const alreadyInCart = useMemo(() => {
    if (!product || !selectedVariant) return 0;
    const key = getCartItemKey(product.id, selectedVariant.id);
    return (
      cart.find(
        (c) => getCartItemKey(c.product.id, c.variant?.id) === key
      )?.quantity || 0
    );
  }, [product, selectedVariant, cart]);

  const maxAddable = Math.max(0, activeStock - alreadyInCart);
  const canSubmit = Boolean(selectedVariant) && maxAddable > 0 && qty > 0;

  // Pertahankan jumlah pesanan dalam batas stok tersisa ketika varian berganti
  useEffect(() => {
    if (maxAddable <= 0) {
      setQty(1);
    } else {
      setQty((prev) => Math.max(1, Math.min(prev, maxAddable)));
    }
  }, [maxAddable, selectedVariant?.id]);

  if (!product || !matrix) return null;

  const handleSelectPrimary = (val: string) => {
    setSelectedPrimary(val);
    if (!matrix.isTwoLevel) return;

    // Jika kombinasi dengan pilihan sekunder aktif tidak ada/habis, pilih otomatis ukuran/opsi sekunder yang tersedia
    const exactMatch = activeVariants.find((v) => {
      const parts = resolveVariantParts(v);
      return parts.primary === val && parts.secondary === selectedSecondary;
    });

    if (exactMatch && exactMatch.stock > 0) return;

    const candidatesForPrimary = activeVariants.filter((v) => {
      const parts = resolveVariantParts(v);
      return parts.primary === val;
    });
    const best =
      candidatesForPrimary.find((v) => v.stock > 0) || candidatesForPrimary[0];
    if (best) {
      setSelectedSecondary(resolveVariantParts(best).secondary);
    }
  };

  const handleSelectSecondary = (val: string) => {
    setSelectedSecondary(val);
  };

  const priceDisplay = selectedVariant
    ? formatRupiah(selectedVariant.price_idr)
    : priceInfo.hasRange
    ? `${formatRupiah(priceInfo.minPrice)} – ${formatRupiah(priceInfo.maxPrice)}`
    : formatRupiah(priceInfo.minPrice);

  const selectionSummaryText = selectedVariant
    ? matrix.isTwoLevel
      ? `${selectedPrimary}, ${selectedSecondary}`
      : selectedPrimary
    : 'Pilih variasi produk';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] sm:p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="variant-picker-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-[480px] max-h-[90dvh] flex flex-col rounded-t-[20px] sm:rounded-2xl bg-white shadow-2xl overflow-hidden border border-zinc-200/80"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Ringkas: Thumbnail 1:1 + Harga Dinamis + Stok + Tutup */}
        <div className="relative flex items-start gap-3.5 px-4 pt-4 pb-3 border-b border-zinc-100 shrink-0">
          <button
            type="button"
            onClick={() => previewImageUrl && !imgError && setImgZoomed((z) => !z)}
            aria-label={imgZoomed ? 'Perkecil foto produk' : 'Perbesar foto produk'}
            className="relative h-24 w-24 shrink-0 rounded-xl border border-zinc-200 bg-stone-100 overflow-hidden group"
          >
            {previewImageUrl && !imgError ? (
              <>
                <img
                  src={previewImageUrl}
                  alt={product.name}
                  referrerPolicy="no-referrer"
                  onError={() => setImgError(true)}
                  className="h-full w-full object-cover"
                />
                <span className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-md bg-black/55 text-white transition-opacity group-hover:bg-black/75">
                  {imgZoomed ? (
                    <Minimize2 className="w-3.5 h-3.5" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5" />
                  )}
                </span>
              </>
            ) : (
              <div className="flex h-full w-full items-center justify-center text-zinc-400">
                <Package className="w-8 h-8" />
              </div>
            )}
          </button>

          <div className="min-w-0 flex-1 pr-9 pt-0.5 space-y-1">
            <h2
              id="variant-picker-title"
              className="text-[13px] font-semibold text-zinc-800 line-clamp-2 leading-snug"
            >
              {product.name}
            </h2>

            <p
              style={{ color: accent }}
              className="font-display text-[20px] font-bold leading-tight tracking-tight tabular-nums"
            >
              {priceDisplay}
            </p>

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[12px] text-zinc-500 tabular-nums">
              <span>
                Stok:{' '}
                <strong
                  className={
                    activeStock <= 0
                      ? 'text-rose-700'
                      : activeStock <= 5
                      ? 'text-amber-700'
                      : 'text-zinc-800'
                  }
                >
                  {activeStock}
                </strong>
              </span>
              {alreadyInCart > 0 && (
                <span className="font-medium text-brand-deep">
                  ({alreadyInCart} di keranjang)
                </span>
              )}
            </div>

            <p className="text-[11px] font-medium text-zinc-500 truncate">
              Dipilih: <span className="text-zinc-800">{selectionSummaryText}</span>
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pilihan varian"
            className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full text-zinc-500 hover:bg-stone-100 hover:text-zinc-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Pratinjau Foto Diperbesar (Opsional ketika ikon zoom diklik) */}
        {imgZoomed && previewImageUrl && !imgError && (
          <div className="px-4 py-3 bg-stone-50 border-b border-zinc-100 shrink-0">
            <div className="relative mx-auto aspect-[4/3] max-h-52 overflow-hidden rounded-xl border border-zinc-200 bg-white">
              <img
                src={previewImageUrl}
                alt={`${product.name} — ${selectionSummaryText}`}
                referrerPolicy="no-referrer"
                className="h-full w-full object-contain"
              />
            </div>
          </div>
        )}

        {/* Strip Estimasi Pengiriman + Link Detail */}
        <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-zinc-100 bg-stone-50/70 text-[12px] shrink-0">
          <div className="flex items-center gap-1.5 min-w-0 font-medium text-brand-deep">
            <Truck className="w-4 h-4 shrink-0" />
            <span className="truncate">
              {product.estimated_delivery_text?.trim() ||
                'Pengantaran COD hari ini sesuai jadwal toko'}
            </span>
          </div>
          {showDetailLink && onViewDetail && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onViewDetail(product);
              }}
              className="inline-flex items-center gap-0.5 shrink-0 font-semibold text-zinc-600 hover:text-zinc-900 whitespace-nowrap"
            >
              <span>Detail</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Area Pilihan Varian (Scrollable) */}
        <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-4">
          {/* Grup 1 (Contoh: Warna / Kemasan / Rasa) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-zinc-900">
                {matrix.primaryGroup}
              </span>
              {venueName && (
                <span className="text-[11px] font-medium text-zinc-400">
                  {venueName}
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {matrix.primaryOptions.map((opt) => {
                const isSelected = selectedPrimary === opt.value;
                const matchedSingle = !matrix.isTwoLevel
                  ? matrix.findVariant(opt.value)
                  : null;
                const disabled = !opt.inStock;

                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleSelectPrimary(opt.value)}
                    style={
                      isSelected
                        ? {
                            borderColor: accent,
                            backgroundColor: 'var(--brand-soft, #EEF4F3)',
                            color: accent,
                          }
                        : undefined
                    }
                    className={`relative inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 min-h-[40px] max-w-full text-left transition-all active:scale-[0.98] ${
                      isSelected
                        ? 'font-semibold shadow-2xs'
                        : disabled
                        ? 'border-zinc-200 bg-stone-50 text-zinc-400 opacity-60'
                        : 'border-zinc-200 bg-stone-50/70 text-zinc-800 hover:border-zinc-300 hover:bg-white'
                    }`}
                  >
                    {opt.imageUrl && (
                      <img
                        src={opt.imageUrl}
                        alt={opt.value}
                        referrerPolicy="no-referrer"
                        className="h-7 w-7 shrink-0 rounded-md object-cover border border-black/10"
                      />
                    )}
                    <span className="text-[13px] leading-tight truncate">
                      {opt.value}
                    </span>
                    {!matrix.isTwoLevel && matchedSingle && priceInfo.hasRange && (
                      <span className="text-[11px] opacity-75 tabular-nums shrink-0">
                        · {formatRupiah(matchedSingle.price_idr)}
                      </span>
                    )}
                    {isSelected && (
                      <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2.8} />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Grup 2 (Hanya muncul untuk Model 2 Pilihan, mis. Ukuran) */}
          {matrix.isTwoLevel && matrix.secondaryOptions.length > 0 && (
            <div className="space-y-2 pt-3 border-t border-zinc-100">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-semibold text-zinc-900">
                  {matrix.secondaryGroup}
                </span>
                <span className="text-[11px] font-medium text-zinc-500">
                  {selectedSecondary || 'Pilih salah satu'}
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {matrix.secondaryOptions.map((opt) => {
                  const comboVariant = selectedPrimary
                    ? activeVariants.find((v) => {
                        const parts = resolveVariantParts(v);
                        return (
                          parts.primary === selectedPrimary &&
                          parts.secondary === opt.value
                        );
                      })
                    : null;

                  const comboExists = Boolean(comboVariant);
                  const comboInStock = Boolean(comboVariant && comboVariant.stock > 0);
                  const isSelected = selectedSecondary === opt.value;

                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={!comboExists}
                      onClick={() => handleSelectSecondary(opt.value)}
                      style={
                        isSelected
                          ? {
                              borderColor: accent,
                              backgroundColor: 'var(--brand-soft, #EEF4F3)',
                              color: accent,
                            }
                          : undefined
                      }
                      className={`inline-flex items-center justify-center rounded-lg border min-w-[64px] min-h-[40px] px-3.5 py-1.5 text-[13px] transition-all active:scale-[0.98] ${
                        isSelected
                          ? 'font-semibold shadow-2xs'
                          : !comboExists
                          ? 'border-zinc-200 bg-stone-100/70 text-zinc-300 cursor-not-allowed line-through'
                          : !comboInStock
                          ? 'border-zinc-200 bg-stone-50 text-zinc-400 opacity-60'
                          : 'border-zinc-200 bg-stone-50/70 text-zinc-800 hover:border-zinc-300 hover:bg-white font-medium'
                      }`}
                    >
                      {opt.value}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Catatan / Rekomendasi Varian (Opsional dari Penjual) */}
          {matrix.recommendationNote && (
            <p className="text-[12px] font-medium text-zinc-600 bg-stone-50 border border-zinc-200/80 rounded-lg px-3 py-2">
              {matrix.recommendationNote}
            </p>
          )}

          {/* Baris Jumlah Pembelian */}
          <div className="flex items-center justify-between pt-3 border-t border-zinc-100">
            <div>
              <span className="text-[13px] font-semibold text-zinc-900">
                Jumlah
              </span>
              {selectedVariant && activeStock > 0 && maxAddable <= 0 && (
                <p className="text-[11px] font-medium text-amber-700">
                  Semua stok varian ini sudah ada di keranjang
                </p>
              )}
            </div>

            <div className="inline-flex items-center rounded-lg border border-zinc-200 bg-stone-50">
              <button
                type="button"
                aria-label="Kurangi jumlah"
                disabled={qty <= 1 || !canSubmit}
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                className="flex h-10 w-10 items-center justify-center text-zinc-700 hover:bg-stone-200/70 rounded-l-lg disabled:opacity-35 transition-colors"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="w-10 text-center text-[14px] font-bold text-zinc-900 tabular-nums">
                {qty}
              </span>
              <button
                type="button"
                aria-label="Tambah jumlah"
                disabled={!canSubmit || qty >= maxAddable}
                onClick={() => setQty((q) => Math.min(maxAddable, q + 1))}
                className="flex h-10 w-10 items-center justify-center text-zinc-700 hover:bg-stone-200/70 rounded-r-lg disabled:opacity-35 transition-colors"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Sticky Bottom Bar: + Keranjang & Beli Sekarang */}
        <div className="grid grid-cols-2 gap-2.5 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-zinc-200 bg-white shrink-0">
          <button
            type="button"
            disabled={!canSubmit}
            onClick={() => {
              if (!selectedVariant || !canSubmit) return;
              onAddToCart(product, qty, selectedVariant);
            }}
            style={
              canSubmit
                ? { borderColor: accent, color: accent }
                : undefined
            }
            className="min-h-[48px] inline-flex items-center justify-center gap-1.5 rounded-xl border bg-brand-soft/60 px-3 text-[13px] sm:text-[14px] font-bold transition-all hover:brightness-95 active:scale-[0.98] disabled:border-zinc-200 disabled:bg-zinc-100 disabled:text-zinc-400"
          >
            <ShoppingCart className="w-4 h-4 shrink-0" />
            <span>+ Keranjang</span>
          </button>

          <button
            type="button"
            disabled={!canSubmit}
            onClick={() => {
              if (!selectedVariant || !canSubmit) return;
              onBuyNow(product, qty, selectedVariant);
            }}
            style={canSubmit ? { backgroundColor: accent } : undefined}
            className="min-h-[48px] inline-flex items-center justify-center rounded-xl px-3 text-[13px] sm:text-[14px] font-bold text-white shadow-xs transition-all hover:brightness-105 active:scale-[0.98] disabled:bg-zinc-200 disabled:text-zinc-500 disabled:shadow-none"
          >
            {activeStock <= 0
              ? 'Stok Habis'
              : maxAddable <= 0
              ? 'Maks. di Keranjang'
              : 'Beli Sekarang'}
          </button>
        </div>
      </div>
    </div>
  );
};
