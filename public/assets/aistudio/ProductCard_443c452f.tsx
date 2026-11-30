import React, { useEffect, useState } from 'react';
import { Minus, Plus, Star, Zap } from 'lucide-react';
import { Product } from '../types/marketplace';
import { formatRupiah } from '../lib/format';
import { CategoryIcon, getCategoryTheme } from './CategoryIcon';

interface ProductCardProps {
  product: Product;
  cartQuantity: number;
  primaryColor: string;
  /** Nama ikon kategori produk (wheat, leaf, ...) untuk warna & thumbnail cadangan. */
  iconName?: string;
  onSelect: (product: Product) => void;
  onAdd: (product: Product) => void;
  onChangeQty: (productId: string, qty: number) => void;
}

const LOW_STOCK_THRESHOLD = 5;

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  cartQuantity,
  iconName,
  onSelect,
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

  const outOfStock = product.stock <= 0;
  const lowStock = !outOfStock && product.stock <= LOW_STOCK_THRESHOLD;
  const theme = getCategoryTheme(iconName);
  const hasImage = Boolean(product.image_url) && !imgError;
  const hasRating = (product.review_count ?? 0) > 0;
  const hasSold = (product.sold_count ?? 0) > 0;

  const handleAdd = () => {
    setBumpKey((k) => k + 1);
    onAdd(product);
  };

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-[1.4rem] bg-white ring-1 ring-black/[0.05] shadow-card transition-all duration-300 ease-out hover:-translate-y-1 hover:shadow-lift">
      {/* ---------- Thumbnail ---------- */}
      <button
        type="button"
        onClick={() => onSelect(product)}
        aria-label={`Lihat detail ${product.name}`}
        className="relative block aspect-[4/3] w-full overflow-hidden text-left"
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
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onLoad={() => setImgLoaded(true)}
              onError={() => setImgError(true)}
              className={`h-full w-full object-cover transition duration-500 ease-out group-hover:scale-[1.06] ${
                imgLoaded ? 'opacity-100' : 'opacity-0'
              }`}
            />
          </>
        ) : (
          <span className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center">
            <span
              className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/60 shadow-card"
              style={{ color: theme.ink }}
            >
              <CategoryIcon iconName={iconName} className="h-7 w-7" />
            </span>
            <span className="line-clamp-2 text-xs font-semibold" style={{ color: theme.ink }}>
              {product.name}
            </span>
          </span>
        )}

        {/* Lapisan gradasi agar chip di atas foto selalu terbaca */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-black/0 to-black/20"
        />

        {/* Kategori */}
        <span className={`glass absolute left-2.5 top-2.5 inline-flex ${lowStock ? 'max-w-[54%]' : 'max-w-[72%]'} items-center gap-1 rounded-full py-1 pl-1.5 pr-2.5 text-[10.5px] font-semibold text-zinc-800`}>
          <span
            className="flex h-4 w-4 items-center justify-center rounded-full"
            style={{ backgroundImage: `linear-gradient(145deg, ${theme.from}, ${theme.to})`, color: theme.ink }}
          >
            <CategoryIcon iconName={iconName} className="h-2.5 w-2.5" strokeWidth={2.6} />
          </span>
          <span className="truncate">{product.category_name || 'Produk Toko'}</span>
        </span>

        {/* Sisa stok menipis */}
        {lowStock && (
          <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-amber-400 px-2 py-1 text-[10.5px] font-bold text-amber-950 shadow-[0_6px_14px_-6px_rgb(245_158_11/0.9)]">
            <Zap className="h-3 w-3" fill="currentColor" />
            Sisa {product.stock}
          </span>
        )}

        {/* Rating */}
        {hasRating && (
          <span className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-black/45 px-2 py-1 text-[11px] font-semibold text-white backdrop-blur-md">
            <Star className="h-3 w-3 fill-amber-300 text-amber-300" />
            <span className="tabular-nums">{(product.avg_rating || 0).toFixed(1)}</span>
            <span className="font-normal text-white/70 tabular-nums">({product.review_count})</span>
          </span>
        )}

        {outOfStock && (
          <span className="absolute inset-0 flex items-center justify-center bg-zinc-900/60 backdrop-blur-[2px]">
            <span className="rounded-full bg-white px-3.5 py-1.5 text-xs font-bold text-zinc-900 shadow-lg">
              Stok Habis
            </span>
          </span>
        )}
      </button>

      {/* ---------- Info ---------- */}
      <div className="flex flex-1 flex-col gap-2.5 p-3 sm:p-3.5">
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => onSelect(product)}
            className="block w-full text-left text-[13px] font-semibold leading-snug text-zinc-900 line-clamp-2 transition-colors hover:text-brand sm:text-[14.5px]"
          >
            {product.name}
          </button>
          <p className="mt-1 text-[11px] text-zinc-500">
            {hasSold ? `Terjual ${product.sold_count}` : outOfStock ? 'Sedang habis' : `Stok ${product.stock}`}
          </p>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-x-2 gap-y-2">
          <div className="min-w-0">
            <div className="text-[15px] font-extrabold leading-none tracking-tight text-zinc-900 tabular-nums sm:text-base">
              {formatRupiah(product.price_idr)}
            </div>
            <div className="mt-1 text-[11px] text-zinc-500">per {product.unit}</div>
          </div>

          {cartQuantity > 0 ? (
            <div className="ml-auto flex shrink-0 items-center rounded-full bg-brand-soft p-0.5 ring-1 ring-brand/15">
              <button
                type="button"
                aria-label={`Kurangi ${product.name}`}
                onClick={() => onChangeQty(product.id, cartQuantity - 1)}
                className="flex h-8 w-8 items-center justify-center rounded-full text-brand-deep transition-colors hover:bg-white active:scale-95"
              >
                <Minus className="h-3.5 w-3.5" strokeWidth={2.6} />
              </button>
              <span
                key={cartQuantity}
                className="min-w-[1.4rem] animate-bump text-center text-sm font-bold text-brand-deep tabular-nums"
              >
                {cartQuantity}
              </span>
              <button
                type="button"
                aria-label={`Tambah ${product.name}`}
                disabled={cartQuantity >= product.stock}
                onClick={() => onChangeQty(product.id, cartQuantity + 1)}
                className="flex h-8 w-8 items-center justify-center rounded-full text-brand-deep transition-colors hover:bg-white active:scale-95 disabled:opacity-35"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2.6} />
              </button>
            </div>
          ) : (
            <button
              key={bumpKey}
              type="button"
              disabled={outOfStock}
              onClick={handleAdd}
              aria-label={outOfStock ? `${product.name} stok habis` : `Tambah ${product.name} ke keranjang`}
              className="btn-brand ml-auto flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:-translate-y-0.5 hover:brightness-110 active:scale-90 disabled:cursor-not-allowed disabled:opacity-35 disabled:shadow-none"
            >
              <Plus className="h-5 w-5" strokeWidth={2.6} />
            </button>
          )}
        </div>
      </div>
    </article>
  );
};
