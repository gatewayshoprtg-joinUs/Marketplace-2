import React, { useMemo } from 'react';
import { LayoutGrid, Search, SearchX, X } from 'lucide-react';
import { Category, Product, PublicStoreConfig } from '../types/marketplace';
import { ProductCard } from '../components/ProductCard';
import { CategoryTile } from '../components/CategoryIcon';

interface CategoriesPageProps {
  storeConfig: PublicStoreConfig;
  categories: Category[];
  /** Seluruh katalog (untuk hitungan per kategori). */
  products: Product[];
  /** Katalog setelah pencarian + kategori diterapkan. */
  visibleProducts: Product[];
  loading?: boolean;
  searchQuery: string;
  selectedCategory: string;
  cartQuantities: Record<string, number>;
  onSearchChange: (q: string) => void;
  onSelectCategory: (slug: string) => void;
  onSelectProduct: (p: Product) => void;
  onAddToCart: (p: Product) => void;
  onChangeCartQty: (productId: string, qty: number) => void;
}

export const CategoriesPage: React.FC<CategoriesPageProps> = ({
  storeConfig,
  categories,
  products,
  visibleProducts,
  loading = false,
  searchQuery,
  selectedCategory,
  cartQuantities,
  onSearchChange,
  onSelectCategory,
  onSelectProduct,
  onAddToCart,
  onChangeCartQty,
}) => {
  const accent = storeConfig.primary_color || '#0F4C46';
  const iconByCategoryId = useMemo(() => {
    const map: Record<string, string> = {};
    categories.forEach((c) => {
      map[c.id] = c.icon_name;
    });
    return map;
  }, [categories]);
  const isFiltering = Boolean(selectedCategory || searchQuery.trim());

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 pb-32 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-6 sm:py-6 md:pb-12 md:pt-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-3xl">
            Produk &amp; Kategori
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            {products.length} produk siap diantar dengan pembayaran COD.
          </p>
        </div>
        <div className="relative w-full md:max-w-sm">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-zinc-400" />
          <input
            type="text"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            aria-label="Cari produk"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Cari produk..."
            className="h-12 w-full rounded-2xl border border-black/[0.06] bg-white pl-10 pr-10 text-sm shadow-card placeholder:text-zinc-400 focus:border-brand/50 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Hapus pencarian"
              onClick={() => onSearchChange('')}
              className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-zinc-200/80 text-zinc-600 hover:bg-zinc-300"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        <button
          type="button"
          onClick={() => onSelectCategory('')}
          aria-pressed={selectedCategory === ''}
          className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-full py-1.5 pl-1.5 pr-4 text-sm font-semibold transition-all ${
            selectedCategory === ''
              ? 'bg-brand-grad text-white shadow-brand'
              : 'bg-white text-zinc-700 shadow-card ring-1 ring-black/[0.05] hover:ring-brand/30'
          }`}
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20">
            <LayoutGrid className="h-4 w-4" />
          </span>
          Semua
          <span className="tabular-nums opacity-70">{products.length}</span>
        </button>
        {categories.map((cat) => {
          const active = selectedCategory === cat.slug;
          const count = products.filter((p) => p.category_id === cat.id).length;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => onSelectCategory(active ? '' : cat.slug)}
              aria-pressed={active}
              className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-full py-1.5 pl-1.5 pr-4 text-sm font-semibold transition-all ${
                active
                  ? 'bg-brand-grad text-white shadow-brand'
                  : 'bg-white text-zinc-700 shadow-card ring-1 ring-black/[0.05] hover:ring-brand/30'
              }`}
            >
              <CategoryTile iconName={cat.icon_name} size={32} round />
              {cat.name}
              <span className="tabular-nums opacity-70">{count}</span>
            </button>
          );
        })}
      </div>

      {isFiltering && !loading && (
        <div className="flex items-center justify-between text-sm text-zinc-600">
          <span>
            <strong className="tabular-nums text-zinc-900">{visibleProducts.length}</strong> produk ditemukan
          </span>
          <button
            type="button"
            onClick={() => {
              onSelectCategory('');
              onSearchChange('');
            }}
            className="font-semibold text-brand hover:underline"
          >
            Hapus filter
          </button>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-2 gap-3.5 sm:gap-5 md:grid-cols-3 lg:grid-cols-4" aria-busy="true">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="overflow-hidden rounded-[1.4rem] bg-white shadow-card ring-1 ring-black/[0.05]">
              <div className="skeleton aspect-[4/3]" />
              <div className="space-y-2.5 p-3.5">
                <div className="skeleton h-3.5 w-4/5 rounded-full" />
                <div className="skeleton h-5 w-1/2 rounded-full" />
              </div>
            </div>
          ))}
        </div>
      ) : visibleProducts.length === 0 ? (
        <div className="rounded-3xl bg-white p-10 text-center shadow-card ring-1 ring-black/[0.04]">
          <SearchX className="mx-auto h-10 w-10 text-zinc-300" />
          <p className="mt-3 font-display text-base font-bold text-zinc-900">
            {isFiltering ? 'Tidak ada produk yang cocok' : 'Belum ada produk yang dijual'}
          </p>
          <p className="mt-1 text-sm text-zinc-500">
            {isFiltering ? 'Ubah kata kunci atau pilih kategori lain.' : 'Toko sedang menyiapkan stok.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3.5 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
          {visibleProducts.map((p) => (
            <ProductCard
              key={p.id}
              product={p}
              cartQuantity={cartQuantities[p.id] || 0}
              primaryColor={accent}
              iconName={p.category_id ? iconByCategoryId[p.category_id] : undefined}
              onSelect={onSelectProduct}
              onAdd={onAddToCart}
              onChangeQty={onChangeCartQty}
            />
          ))}
        </div>
      )}
    </div>
  );
};
