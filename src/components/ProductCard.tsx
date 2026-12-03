import React, { memo, useEffect, useMemo, useState } from 'react';
import { Award, Layers, Minus, Plus, Star, Zap } from 'lucide-react';
import { Product } from '../types/marketplace';
import { formatRupiah } from '../lib/format';
import { getActiveVariants, getProductDisplayPrice } from '../lib/variants';
import {
  DEFAULT_DESKTOP_GRID_COLUMNS,
  DEFAULT_MOBILE_GRID_COLUMNS,
  getProductCardScaleClasses,
} from '../lib/gridLayout';
import { CategoryIcon, getCategoryTheme } from './CategoryIcon';

interface ProductCardProps {
  product: Product;
  cartQuantity: number;
  primaryColor: string;
  /** Nama ikon kategori produk (wheat, leaf, ...) untuk warna & thumbnail cadangan. */
  iconName?: string;
  /** Ditandai true hanya ketika produk berada di dalam kategori dan menjadi peringkat #1 penjualan & review terbaik. */
  isCategoryFeatured?: boolean;
  /** Pengaturan kolom grid mobile & desktop untuk menyesuaikan ukuran huruf & kerapatan kartu. */
  gridColumnsMobile?: number;
  gridColumnsDesktop?: number;
  /** Mode pratinjau di Pengaturan Penjual untuk memaksa skala mobile/desktop. */
  forcePreviewViewport?: 'mobile' | 'desktop';
  onSelect: (product: Product) => void;
  onPickVariant?: (product: Product) => void;
  onAdd: (product: Product) => void;
  onChangeQty: (productId: string, qty: number) => void;
}

const LOW_STOCK_THRESHOLD = 5;

const ProductCardInner: React.FC<ProductCardProps> = ({
  product,
  cartQuantity,
  iconName,
  isCategoryFeatured = false,
  gridColumnsMobile = DEFAULT_MOBILE_GRID_COLUMNS,
  gridColumnsDesktop = DEFAULT_DESKTOP_GRID_COLUMNS,
  forcePreviewViewport,
  onSelect,
  onPickVariant,
  onAdd,
  onChangeQty,
}) => {
  const [imgError, setImgError] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [bumpKey, setBumpKey] = useState(0);

  // Gambar produk bisa berganti (admin mengedit) — reset status muat.
  useEffect(() => {
    setImgError(false);
    setImgLoaded(false);
  }, [product.image_url]);

  const { activeVariants, hasVariants, minPrice, totalStock } = useMemo(() => {
    const active = getActiveVariants(product);
    const hasVar = active.length > 0;
    const priceInfo = getProductDisplayPrice(product);
    const stockSum = hasVar
      ? active.reduce((sum, v) => sum + Math.max(0, v.stock), 0)
      : product.stock;
    return {
      activeVariants: active,
      hasVariants: hasVar,
      minPrice: priceInfo.minPrice,
      totalStock: stockSum,
    };
  }, [product]);

  const scale = useMemo(
    () =>
      getProductCardScaleClasses(
        gridColumnsMobile,
        gridColumnsDesktop,
        forcePreviewViewport
      ),
    [gridColumnsMobile, gridColumnsDesktop, forcePreviewViewport]
  );

  const isCompactMobile =
    forcePreviewViewport !== 'desktop' && Number(gridColumnsMobile) >= 3;
  const isCompactDesktop =
    forcePreviewViewport !== 'mobile' && Number(gridColumnsDesktop) >= 5;

  const outOfStock = totalStock <= 0;
  const lowStock = !outOfStock && totalStock <= LOW_STOCK_THRESHOLD;
  const theme = getCategoryTheme(iconName);
  const hasImage = Boolean(product.image_url) && !imgError;
  const hasRating = (product.review_count ?? 0) > 0;
  const hasSold = (product.sold_count ?? 0) > 0;

  const handleOpenVariantOrAdd = () => {
    if (hasVariants) {
      (onPickVariant || onSelect)(product);
      return;
    }
    setBumpKey((k) => k + 1);
    onAdd(product);
  };

  return (
    <article
      className={`card-lazy group relative flex flex-col overflow-hidden ${scale.radius} bg-white ring-1 ring-black/[0.05] shadow-card transition-all duration-150 hover:shadow-lift`}
    >
      {/* ---------- Thumbnail (seragam 4:3) ---------- */}
      <button
        type="button"
        onClick={() => onSelect(product)}
        aria-label={`Lihat detail ${product.name}`}
        className="relative block aspect-[4/3] w-full overflow-hidden text-left active:opacity-95"
        style={{
          backgroundImage: `linear-gradient(145deg, ${theme.from}, ${theme.to})`,
        }}
      >
        {hasImage ? (
          <>
            {!imgLoaded && <span aria-hidden="true" className="skeleton absolute inset-0" />}
            <img
              src={product.image_url}
              alt={product.name}
              width={400}
              height={300}
              loading="lazy"
              decoding="async"
              fetchPriority="low"
              referrerPolicy="no-referrer"
              onLoad={() => setImgLoaded(true)}
              onError={() => setImgError(true)}
              className={`h-full w-full object-cover transition-transform duration-200 ease-out group-hover:scale-[1.03] ${
                imgLoaded ? 'opacity-100' : 'opacity-0'
              }`}
            />
          </>
        ) : (
          <span className="flex h-full w-full flex-col items-center justify-center gap-2 p-3 text-center">
            <span
              className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/75 shadow-card"
              style={{ color: theme.ink }}
            >
              <CategoryIcon iconName={iconName} className="h-6 w-6" />
            </span>
            <span className="line-clamp-2 text-[12px] font-semibold" style={{ color: theme.ink }}>
              {product.name}
            </span>
          </span>
        )}

        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/28 via-black/0 to-black/10"
        />

        {/* Label kategori: 1 baris, ellipsis rapi & proporsional terhadap jumlah kolom */}
        <span
          className={`glass absolute ${scale.thumbChipGap} inline-flex ${
            lowStock ? 'max-w-[52%]' : 'max-w-[78%]'
          } items-center gap-1 rounded-full ${scale.thumbBadge} font-semibold leading-tight text-zinc-800`}
        >
          <span
            className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full"
            style={{ backgroundImage: `linear-gradient(145deg, ${theme.from}, ${theme.to})`, color: theme.ink }}
          >
            <CategoryIcon iconName={iconName} className="h-2.5 w-2.5" strokeWidth={2.5} />
          </span>
          <span className="truncate">{product.category_name || 'Produk Toko'}</span>
        </span>

        {/* Sisa stok menipis */}
        {lowStock && (
          <span
            className={`absolute right-1.5 top-1.5 sm:right-2 sm:top-2 inline-flex items-center gap-0.5 rounded-full bg-amber-100/95 border border-amber-300/70 ${scale.thumbBadge} font-semibold leading-tight text-amber-900`}
          >
            <Zap className="h-2.5 w-2.5 shrink-0" fill="currentColor" />
            <span className="tabular-nums">Sisa {totalStock}</span>
          </span>
        )}

        {/* Rating */}
        {hasRating && (
          <span
            className={`absolute bottom-1.5 left-1.5 sm:bottom-2 sm:left-2 inline-flex items-center gap-1 rounded-full bg-black/55 ${scale.thumbBadge} font-semibold leading-tight text-white backdrop-blur-xs`}
          >
            <Star className="h-2.5 w-2.5 fill-amber-300 text-amber-300 shrink-0" />
            <span className="tabular-nums">{(product.avg_rating || 0).toFixed(1)}</span>
            {!isCompactMobile && !isCompactDesktop && (
              <span className="font-normal text-white/80 tabular-nums">({product.review_count})</span>
            )}
          </span>
        )}

        {/* Badge Varian */}
        {hasVariants && !outOfStock && (
          <span
            className={`glass absolute bottom-1.5 right-1.5 sm:bottom-2 sm:right-2 inline-flex items-center gap-1 rounded-full ${scale.thumbBadge} font-semibold leading-tight text-zinc-800`}
          >
            <Layers className="h-2.5 w-2.5 text-brand-deep shrink-0" />
            <span className="tabular-nums">{activeVariants.length} Varian</span>
          </span>
        )}

        {outOfStock && (
          <span className="absolute inset-0 flex items-center justify-center bg-zinc-900/60 backdrop-blur-[2px]">
            <span className="rounded-full bg-white px-3 py-1 text-[12px] font-bold text-zinc-900 shadow-sm">
              Stok Habis
            </span>
          </span>
        )}
      </button>

      {/* ---------- Info (ukuran huruf dinamis mengikuti grid) ---------- */}
      <div className={`flex flex-1 flex-col justify-between ${scale.bodyPadding}`}>
        <div className="min-w-0">
          {isCategoryFeatured && (
            <span
              className={`mb-1 inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 ${scale.featuredBadge} font-semibold text-amber-900`}
            >
              <Award className="h-3 w-3 text-amber-600 shrink-0" />
              <span>Unggulan</span>
            </span>
          )}
          <button
            type="button"
            onClick={() => onSelect(product)}
            className={`block w-full text-left ${scale.titleText} font-semibold text-zinc-900 line-clamp-2 transition-colors duration-150 hover:text-brand`}
          >
            {product.name}
          </button>
          <p className={`${scale.metaText} leading-snug text-zinc-500 truncate`}>
            {hasSold ? `Terjual ${product.sold_count}` : outOfStock ? 'Sedang habis' : `Stok ${totalStock}`}
            {hasVariants ? ` · ${product.variant_group_name || 'Varian'}` : ''}
          </p>
        </div>

        {/* Harga penuh 1 baris (tidak pernah terpotong) + tombol dengan area sentuh nyaman */}
        <div className="space-y-1.5 pt-0.5">
          <div>
            {hasVariants && (
              <span className={`block ${scale.startFromText} font-medium leading-tight text-zinc-500`}>
                Mulai dari
              </span>
            )}
            <div
              className={`${scale.priceText} font-bold leading-tight tracking-tight text-zinc-900 tabular-nums whitespace-nowrap`}
            >
              {formatRupiah(minPrice)}
            </div>
          </div>

          <div className="flex items-center justify-between gap-1.5">
            <span className={`min-w-0 ${scale.unitText} text-zinc-500 truncate`}>
              per {product.unit}
            </span>

            {hasVariants ? (
              <button
                type="button"
                disabled={outOfStock}
                onClick={handleOpenVariantOrAdd}
                aria-label={`Pilih varian ${product.name}`}
                className={`btn-brand relative after:absolute after:-inset-1 inline-flex ${scale.selectBtn} shrink-0 items-center justify-center rounded-full font-bold hover:brightness-105 active:scale-95 disabled:cursor-not-allowed disabled:opacity-35 disabled:shadow-none`}
              >
                <span>{cartQuantity > 0 ? `${cartQuantity} · Pilih` : 'Pilih'}</span>
              </button>
            ) : cartQuantity > 0 ? (
              <div className="shrink-0 flex items-center rounded-full bg-brand-soft p-0.5 ring-1 ring-brand/15">
                <button
                  type="button"
                  aria-label={`Kurangi ${product.name}`}
                  onClick={() => onChangeQty(product.id, cartQuantity - 1)}
                  className={`relative after:absolute after:-inset-1.5 flex ${scale.qtyBtn} items-center justify-center rounded-full text-brand-deep transition-colors duration-150 hover:bg-white active:scale-95`}
                >
                  <Minus className="h-3.5 w-3.5" strokeWidth={2.5} />
                </button>
                <span
                  key={cartQuantity}
                  className={`${scale.qtyText} animate-bump text-center font-bold text-brand-deep tabular-nums`}
                >
                  {cartQuantity}
                </span>
                <button
                  type="button"
                  aria-label={`Tambah ${product.name}`}
                  disabled={cartQuantity >= totalStock}
                  onClick={() => onChangeQty(product.id, cartQuantity + 1)}
                  className={`relative after:absolute after:-inset-1.5 flex ${scale.qtyBtn} items-center justify-center rounded-full text-brand-deep transition-colors duration-150 hover:bg-white active:scale-95 disabled:opacity-35`}
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
                </button>
              </div>
            ) : (
              <button
                key={bumpKey}
                type="button"
                disabled={outOfStock}
                onClick={handleOpenVariantOrAdd}
                aria-label={outOfStock ? `${product.name} stok habis` : `Tambah ${product.name} ke keranjang`}
                className={`btn-brand relative after:absolute after:-inset-1 flex ${scale.addBtn} shrink-0 items-center justify-center rounded-full hover:brightness-105 active:scale-90 disabled:cursor-not-allowed disabled:opacity-35 disabled:shadow-none`}
              >
                <Plus className={scale.addIcon} strokeWidth={2.6} />
              </button>
            )}
          </div>
        </div>
      </div>
    </article>
  );
};

export const ProductCard = memo(ProductCardInner);
