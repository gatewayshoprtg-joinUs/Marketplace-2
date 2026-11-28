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

  return (
    <article className="group flex flex-col bg-white rounded-xl border border-slate-200/80 overflow-hidden transition-transform duration-200 hover:-translate-y-0.5 hover:shadow-md">
      <button
        type="button"
        onClick={() => onSelect(product)}
        className="relative aspect-[4/3] w-full bg-[#FAF9F7] overflow-hidden text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C]"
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
          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-orange-50/70 p-4 text-center">
            <Package className="w-8 h-8 text-slate-400 mb-1.5" />
            <span className="text-xs font-medium text-slate-500 line-clamp-2">
              {product.name}
            </span>
          </div>
        )}

        {outOfStock && (
          <div className="absolute inset-0 bg-slate-900/55 flex items-center justify-center">
            <span className="rounded-lg bg-white px-3 py-1 text-xs font-bold text-slate-900">
              Stok Habis
            </span>
          </div>
        )}
      </button>

      <div className="flex flex-1 flex-col p-2.5 sm:p-3.5">
        <div className="flex items-center gap-1 text-[11px] font-medium text-slate-500 truncate">
          <span className="truncate">{product.category_name || 'Produk Toko'}</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums shrink-0">
            {outOfStock ? 'Habis' : `Stok ${product.stock}`}
          </span>
        </div>

        <button
          type="button"
          onClick={() => onSelect(product)}
          className="mt-1 text-left text-[13px] sm:text-sm font-semibold text-slate-900 line-clamp-2 leading-snug hover:text-[#C2410C] min-h-[38px] sm:min-h-[40px]"
        >
          {product.name}
        </button>

        {((typeof product.review_count === 'number' && product.review_count > 0) ||
          (typeof product.sold_count === 'number' && product.sold_count > 0)) && (
          <div className="mt-1 flex items-center gap-1 text-[11px] font-medium text-slate-600 tabular-nums truncate">
            {typeof product.review_count === 'number' && product.review_count > 0 && (
              <>
                <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400 shrink-0" />
                <span className="font-bold text-slate-800">
                  {(product.avg_rating || 0).toFixed(1)}
                </span>
                <span>({product.review_count})</span>
              </>
            )}
            {typeof product.review_count === 'number' &&
              product.review_count > 0 &&
              typeof product.sold_count === 'number' &&
              product.sold_count > 0 && <span aria-hidden="true">·</span>}
            {typeof product.sold_count === 'number' && product.sold_count > 0 && (
              <span className="truncate">Terjual {product.sold_count}</span>
            )}
          </div>
        )}

        <div className="mt-auto pt-2.5 border-t border-slate-100 flex flex-col items-stretch gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <p className="text-sm sm:text-base font-bold text-slate-900 tabular-nums leading-none">
              {formatRupiah(product.price_idr)}
            </p>
            <p className="mt-1 text-[11px] text-slate-500 truncate">per {product.unit}</p>
          </div>

          {cartQuantity > 0 ? (
            <div className="flex items-center justify-between sm:justify-start rounded-lg border border-slate-200 bg-slate-50">
              <button
                type="button"
                aria-label={`Kurangi ${product.name}`}
                onClick={() => onChangeQty(product.id, cartQuantity - 1)}
                className="flex h-10 w-10 items-center justify-center text-slate-700 hover:bg-slate-200/70 rounded-l-lg"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="w-7 text-center text-sm font-bold text-slate-900 tabular-nums">
                {cartQuantity}
              </span>
              <button
                type="button"
                aria-label={`Tambah ${product.name}`}
                disabled={cartQuantity >= product.stock}
                onClick={() => onChangeQty(product.id, cartQuantity + 1)}
                className="flex h-10 w-10 items-center justify-center text-slate-700 hover:bg-slate-200/70 rounded-r-lg disabled:opacity-40"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={outOfStock}
              onClick={() => onAdd(product)}
              style={!outOfStock ? { backgroundColor: primaryColor } : undefined}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1 rounded-lg px-3 py-2 min-h-[40px] text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:bg-slate-200 disabled:text-slate-500 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Keranjang</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
};
