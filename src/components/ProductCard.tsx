import React, { useState } from 'react';
import { Minus, Package, Plus, Star } from 'lucide-react';
import { Product } from '../types/marketplace';
import { formatRupiah } from '../lib/format';

interface ProductCardProps {
  product: Product;
  cartQuantity: number;
  primaryColor: string;
  onSelect: (product: Product) => void;
  onAdd: (product: Product) => void;
  onChangeQty: (productId: string, qty: number) => void;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  cartQuantity,
  primaryColor,
  onSelect,
  onAdd,
  onChangeQty,
}) => {
  const [imgError, setImgError] = useState(false);
  const outOfStock = product.stock <= 0;
  const accent = primaryColor || '#0F4C46';

  return (
    <article className="group bg-white border border-zinc-200 rounded-xl overflow-hidden flex flex-col hover:border-zinc-300 transition-colors">
      <button
        type="button"
        onClick={() => onSelect(product)}
        className="relative aspect-[4/3] w-full bg-stone-100 overflow-hidden text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-800"
      >
        {!imgError && product.image_url ? (
          <img
            src={product.image_url}
            alt={product.name}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-stone-100 p-4 text-center">
            <Package className="w-8 h-8 text-zinc-400 mb-1.5" />
            <span className="text-xs font-medium text-zinc-500 line-clamp-2">
              {product.name}
            </span>
          </div>
        )}

        {outOfStock && (
          <div className="absolute inset-0 bg-zinc-900/55 flex items-center justify-center">
            <span className="rounded-lg bg-white px-3 py-1 text-xs font-bold text-zinc-900">
              Stok Habis
            </span>
          </div>
        )}
      </button>

      <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between gap-2.5 sm:gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500">
            <span className="truncate">{product.category_name || 'Produk Toko'}</span>
            <span aria-hidden="true">·</span>
            <span
              className={`tabular-nums shrink-0 ${
                outOfStock ? 'text-rose-700' : 'text-teal-800'
              }`}
            >
              {outOfStock ? 'Habis' : `Stok ${product.stock}`}
            </span>
          </div>

          <button
            type="button"
            onClick={() => onSelect(product)}
            className="mt-1 text-left text-[13px] sm:text-[15px] font-semibold text-zinc-900 line-clamp-2 leading-snug hover:text-teal-800 transition-colors"
          >
            {product.name}
          </button>
        </div>

        <div className="space-y-2 pt-2 border-t border-zinc-100">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
            <div className="min-w-0">
              <span className="text-sm sm:text-[15px] font-bold text-zinc-900 tabular-nums">
                {formatRupiah(product.price_idr)}
              </span>
              <span className="ml-1 text-[11px] text-zinc-500">/ {product.unit}</span>
            </div>

            {((typeof product.review_count === 'number' && product.review_count > 0) ||
              (typeof product.sold_count === 'number' && product.sold_count > 0)) && (
              <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500 tabular-nums">
                {typeof product.review_count === 'number' && product.review_count > 0 && (
                  <>
                    <Star className="w-3 h-3 fill-amber-500 text-amber-500 shrink-0" />
                    <span className="font-medium text-zinc-700">
                      {(product.avg_rating || 0).toFixed(1)}
                    </span>
                    {typeof product.sold_count === 'number' && product.sold_count > 0 && (
                      <span aria-hidden="true">·</span>
                    )}
                  </>
                )}
                {typeof product.sold_count === 'number' && product.sold_count > 0 && (
                  <span>Terjual {product.sold_count}</span>
                )}
              </span>
            )}
          </div>

          {cartQuantity > 0 ? (
            <div className="flex items-center justify-between rounded-lg border border-zinc-200 bg-stone-50">
              <button
                type="button"
                aria-label={`Kurangi ${product.name}`}
                onClick={() => onChangeQty(product.id, cartQuantity - 1)}
                className="flex h-9 w-9 items-center justify-center text-zinc-700 hover:bg-stone-200/70 rounded-l-lg transition-colors"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="text-xs sm:text-sm font-bold text-zinc-900 tabular-nums">
                {cartQuantity} di keranjang
              </span>
              <button
                type="button"
                aria-label={`Tambah ${product.name}`}
                disabled={cartQuantity >= product.stock}
                onClick={() => onChangeQty(product.id, cartQuantity + 1)}
                className="flex h-9 w-9 items-center justify-center text-zinc-700 hover:bg-stone-200/70 rounded-r-lg disabled:opacity-40 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={outOfStock}
              onClick={() => onAdd(product)}
              style={!outOfStock ? { borderColor: `${accent}4D` } : undefined}
              className="w-full min-h-[38px] sm:min-h-[36px] py-2 px-2.5 text-xs font-semibold rounded-lg border border-teal-800/30 bg-teal-50/60 text-teal-900 hover:bg-teal-800 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{outOfStock ? 'Stok Habis' : 'Keranjang'}</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
};
