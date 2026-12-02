import React, { useMemo } from 'react';
import { ChevronRight, Compass, Grid } from 'lucide-react';
import {
  Category,
  Product,
  PublicStoreConfig,
  ShoppingVenue,
} from '../types/marketplace';
import { ProductCard } from '../components/ProductCard';
import {
  VenueIcon,
  resolveCategoryVenueSlug,
  resolveProductVenueSlug,
} from '../lib/venues';

interface CategoriesPageProps {
  storeConfig: PublicStoreConfig;
  venues: ShoppingVenue[];
  categories: Category[];
  products: Product[];
  selectedVenue: string;
  selectedCategory: string;
  cartQuantities: Record<string, number>;
  onSelectVenue: (slug: string) => void;
  onSelectCategory: (slug: string) => void;
  onSelectProduct: (p: Product) => void;
  onAddToCart: (p: Product) => void;
  onChangeCartQty: (productId: string, qty: number) => void;
}

export const CategoriesPage: React.FC<CategoriesPageProps> = ({
  storeConfig,
  venues,
  categories,
  products,
  selectedVenue,
  selectedCategory,
  cartQuantities,
  onSelectVenue,
  onSelectCategory,
  onSelectProduct,
  onAddToCart,
  onChangeCartQty,
}) => {
  const accent = storeConfig.primary_color || '#0F4C46';

  const categoryIconMap = useMemo(() => {
    const map: Record<string, string> = {};
    categories.forEach((c) => {
      map[c.id] = c.icon_name;
    });
    return map;
  }, [categories]);

  const activeVenue = useMemo(
    () => venues.find((v) => v.slug === selectedVenue) || null,
    [venues, selectedVenue]
  );

  const visibleCategories = useMemo(() => {
    const sorted = [...categories].sort((a, b) => a.sort_order - b.sort_order);
    if (!selectedVenue) return sorted;
    return sorted.filter((c) => resolveCategoryVenueSlug(c) === selectedVenue);
  }, [categories, selectedVenue]);

  const filtered = useMemo(() => {
    const selectedCat = categories.find((c) => c.slug === selectedCategory);
    return products.filter((p) => {
      if (selectedVenue && resolveProductVenueSlug(p, categories) !== selectedVenue) {
        return false;
      }
      if (selectedCategory && selectedCat && p.category_id !== selectedCat.id) {
        return false;
      }
      return true;
    });
  }, [products, categories, selectedVenue, selectedCategory]);

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 py-5 sm:py-6 pt-[max(1.25rem,env(safe-area-inset-top))] md:pt-6 pb-28 md:pb-12 space-y-5">
      <div>
        <h1 className="font-display text-xl sm:text-2xl font-bold text-zinc-900 tracking-tight">
          Tujuan Belanja &amp; Kategori
        </h1>
        <p className="mt-1 text-xs sm:text-sm text-zinc-500">
          Pilih tujuan seperti Pasar Inpres, Mall, Rombengan, Mini Market, atau Kios, lalu pilih kategori di dalamnya.
        </p>
      </div>

      {/* Layer 1: Filter Tujuan Belanja */}
      <div className="space-y-2">
        <p className="text-xs font-semibold text-zinc-700">1. Tujuan Belanja</p>
        <div className="-mx-4 px-4 sm:mx-0 sm:px-0 flex flex-nowrap overflow-x-auto no-scrollbar sm:flex-wrap gap-2 pb-1">
          <button
            type="button"
            onClick={() => onSelectVenue('')}
            style={selectedVenue === '' ? { backgroundColor: accent } : undefined}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors min-h-[42px] whitespace-nowrap shrink-0 ${
              selectedVenue === ''
                ? 'text-white'
                : 'bg-white border border-zinc-200 text-zinc-700 hover:bg-stone-50 hover:border-zinc-300'
            }`}
          >
            <Compass className="w-4 h-4" />
            <span>Semua Tujuan ({products.length})</span>
          </button>

          {venues.map((v) => {
            const active = selectedVenue === v.slug;
            const count = products.filter(
              (p) => resolveProductVenueSlug(p, categories) === v.slug
            ).length;
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => onSelectVenue(active ? '' : v.slug)}
                style={active ? { backgroundColor: accent } : undefined}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors min-h-[42px] whitespace-nowrap shrink-0 ${
                  active
                    ? 'text-white'
                    : 'bg-white border border-zinc-200 text-zinc-700 hover:bg-stone-50 hover:border-zinc-300'
                }`}
              >
                <VenueIcon iconName={v.icon_name} className="w-4 h-4" />
                <span>
                  {v.name} ({count})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Layer 2: Filter Sub-Kategori */}
      <div className="space-y-2">
        <p className="text-xs font-semibold text-zinc-700">
          2. {activeVenue ? `Kategori di ${activeVenue.name}` : 'Semua Kategori'}
        </p>
        <div className="-mx-4 px-4 sm:mx-0 sm:px-0 flex flex-nowrap overflow-x-auto no-scrollbar sm:flex-wrap gap-2 pb-1">
          <button
            type="button"
            onClick={() => onSelectCategory('')}
            style={selectedCategory === '' ? { backgroundColor: accent } : undefined}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 sm:px-4 py-2 text-xs font-semibold transition-colors min-h-[42px] whitespace-nowrap shrink-0 ${
              selectedCategory === ''
                ? 'text-white'
                : 'bg-white border border-zinc-200 text-zinc-700 hover:bg-stone-50 hover:border-zinc-300'
            }`}
          >
            <Grid className="w-4 h-4" />
            <span>
              {activeVenue ? `Semua di ${activeVenue.name}` : 'Semua'} (
              {
                products.filter(
                  (p) => !selectedVenue || resolveProductVenueSlug(p, categories) === selectedVenue
                ).length
              }
              )
            </span>
          </button>

          {visibleCategories.map((cat) => {
            const active = selectedCategory === cat.slug;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(active ? '' : cat.slug)}
                style={active ? { backgroundColor: accent } : undefined}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 sm:px-4 py-2 text-xs font-semibold transition-colors min-h-[42px] whitespace-nowrap shrink-0 ${
                  active
                    ? 'text-white'
                    : 'bg-white border border-zinc-200 text-zinc-700 hover:bg-stone-50 hover:border-zinc-300'
                }`}
              >
                <span>{cat.name}</span>
                <ChevronRight className="w-3.5 h-3.5 opacity-60" />
              </button>
            );
          })}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl bg-white border border-zinc-200 p-8 text-center">
          <p className="font-display text-base font-bold text-zinc-900">
            Belum ada produk tersedia pada pilihan ini
          </p>
          <p className="mt-1 text-sm text-zinc-500">
            Pilih tujuan belanja atau kategori lain untuk melihat stok produk yang siap diantar.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
          {filtered.map((p) => (
            <ProductCard
              key={p.id}
              product={p}
              iconName={categoryIconMap[p.category_id || '']}
              cartQuantity={cartQuantities[p.id] || 0}
              primaryColor={accent}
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
