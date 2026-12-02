import React, { useCallback, useDeferredValue, useMemo, useRef } from 'react';
import { ChevronRight, Compass, Grid } from 'lucide-react';
import {
  Category,
  Product,
  PublicStoreConfig,
  ShoppingVenue,
} from '../types/marketplace';
import { ProductCard } from '../components/ProductCard';
import { SearchAutocompleteInput } from '../components/SearchAutocompleteInput';
import { BatchedProductFooter } from '../components/BatchedProductFooter';
import { useIncrementalBatch } from '../hooks/useIncrementalBatch';
import {
  compareProductsByPerformance,
  getCategoryTopProductMap,
} from '../lib/featuredRanking';
import {
  VenueIcon,
  getVenueTheme,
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
  searchQuery?: string;
  cartQuantities: Record<string, number>;
  onSearchChange?: (q: string) => void;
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
  searchQuery = '',
  cartQuantities,
  onSearchChange = () => {},
  onSelectVenue,
  onSelectCategory,
  onSelectProduct,
  onAddToCart,
  onChangeCartQty,
}) => {
  const accent = storeConfig.primary_color || '#0F4C46';
  const gridRef = useRef<HTMLDivElement>(null);

  const categoryIconMap = useMemo(() => {
    const map: Record<string, string> = {};
    categories.forEach((c) => {
      map[c.id] = c.icon_name;
    });
    return map;
  }, [categories]);

  const venueNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    venues.forEach((v) => {
      map[v.slug] = v.name;
    });
    return map;
  }, [venues]);

  const venueProductCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    products.forEach((p) => {
      const slug = resolveProductVenueSlug(p, categories);
      counts[slug] = (counts[slug] || 0) + 1;
    });
    return counts;
  }, [products, categories]);

  const activeVenue = useMemo(
    () => venues.find((v) => v.slug === selectedVenue) || null,
    [venues, selectedVenue]
  );

  const visibleCategories = useMemo(() => {
    const sorted = [...categories].sort((a, b) => a.sort_order - b.sort_order);
    if (!selectedVenue) return sorted;
    return sorted.filter((c) => resolveCategoryVenueSlug(c) === selectedVenue);
  }, [categories, selectedVenue]);

  const deferredSearch = useDeferredValue(searchQuery);

  const categoryTopProductMap = useMemo(
    () => getCategoryTopProductMap(products),
    [products]
  );

  const filtered = useMemo(() => {
    const selectedCat = categories.find((c) => c.slug === selectedCategory);
    const q = deferredSearch.trim().toLowerCase();
    const list = products.filter((p) => {
      const prodVenue = resolveProductVenueSlug(p, categories);
      if (selectedVenue && prodVenue !== selectedVenue) {
        return false;
      }
      if (selectedCategory && selectedCat && p.category_id !== selectedCat.id) {
        return false;
      }
      if (q) {
        const venueLabel = (venueNameMap[prodVenue] || '').toLowerCase();
        const variantMatch = Array.isArray(p.variants)
          ? p.variants.some((v) => v.name.toLowerCase().includes(q))
          : false;
        return (
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          (p.category_name || '').toLowerCase().includes(q) ||
          venueLabel.includes(q) ||
          variantMatch
        );
      }
      return true;
    });
    return [...list].sort(compareProductsByPerformance);
  }, [
    products,
    categories,
    selectedVenue,
    selectedCategory,
    deferredSearch,
    venueNameMap,
  ]);

  const batch = useIncrementalBatch({
    totalItems: filtered.length,
    initialCount: 8,
    stepCount: 8,
    resetKey: `${selectedVenue}|${selectedCategory}|${deferredSearch.trim().toLowerCase()}`,
    autoLoadOnScroll: true,
  });

  const visibleProducts = useMemo(
    () => filtered.slice(0, batch.visibleCount),
    [filtered, batch.visibleCount]
  );

  const scrollToGrid = useCallback(() => {
    window.requestAnimationFrame(() => {
      gridRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, []);

  const handleSelectKeyword = useCallback(
    (kw: string) => {
      onSearchChange(kw);
      scrollToGrid();
    },
    [onSearchChange, scrollToGrid]
  );

  const handleSelectCategoryShortcut = useCallback(
    (catSlug: string, venueSlug?: string) => {
      if (venueSlug) onSelectVenue(venueSlug);
      onSelectCategory(catSlug);
      onSearchChange('');
      scrollToGrid();
    },
    [onSelectVenue, onSelectCategory, onSearchChange, scrollToGrid]
  );

  const activeVenueProductTotal = selectedVenue
    ? venueProductCounts[selectedVenue] || 0
    : products.length;

  const hasFilter = Boolean(selectedVenue || selectedCategory || searchQuery.trim());

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 py-5 sm:py-6 pt-[max(1.25rem,env(safe-area-inset-top))] md:pt-7 pb-28 md:pb-12 space-y-5">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-xl sm:text-2xl font-bold text-zinc-900 tracking-tight">
            Tujuan Belanja &amp; Kategori
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-zinc-500">
            Pilih tujuan seperti Pasar Inpres, Mall, Rombengan, Mini Market, atau Kios, lalu pilih kategori di dalamnya.
          </p>
        </div>

        {/* Kotak Pencarian Cepat */}
        <div className="w-full md:w-[380px] lg:w-[440px] shrink-0 relative z-30">
          <SearchAutocompleteInput
            value={searchQuery}
            onChange={onSearchChange}
            products={products}
            categories={categories}
            venues={venues}
            activeVenueName={activeVenue?.name}
            placeholder="Cari nama produk atau merek..."
            onSelectProduct={onSelectProduct}
            onSelectKeyword={handleSelectKeyword}
            onSelectCategory={handleSelectCategoryShortcut}
            onSubmitSearch={scrollToGrid}
          />
        </div>
      </div>

      {/* Panel Filter Terstruktur (Desktop & Tablet Rapi) */}
      <div className="rounded-2xl border border-zinc-200/90 bg-white p-4 sm:p-5 shadow-sm space-y-4">
        {/* Layer 1: Filter Tujuan Belanja */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-zinc-700">1. Tujuan Belanja</p>
            {hasFilter && (
              <button
                type="button"
                onClick={() => {
                  onSelectVenue('');
                  onSelectCategory('');
                  onSearchChange('');
                }}
                className="text-xs font-semibold text-teal-800 hover:underline whitespace-nowrap"
              >
                Reset Filter ({filtered.length} hasil)
              </button>
            )}
          </div>
          <div className="-mx-4 px-4 sm:mx-0 sm:px-0 flex flex-nowrap overflow-x-auto no-scrollbar sm:flex-wrap gap-2 pb-1 sm:pb-0">
            <button
              type="button"
              onClick={() => onSelectVenue('')}
              style={selectedVenue === '' ? { backgroundColor: accent } : undefined}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors min-h-[40px] whitespace-nowrap shrink-0 ${
                selectedVenue === ''
                  ? 'text-white'
                  : 'bg-stone-50 border border-zinc-200 text-zinc-700 hover:bg-stone-100 hover:border-zinc-300'
              }`}
            >
              <Compass className="w-4 h-4" />
              <span>Semua Tujuan ({products.length})</span>
            </button>

            {venues.map((v) => {
              const active = selectedVenue === v.slug;
              const count = venueProductCounts[v.slug] || 0;
              const theme = getVenueTheme(v.icon_name);
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => onSelectVenue(active ? '' : v.slug)}
                  style={
                    active
                      ? {
                          background: `linear-gradient(135deg, ${theme.from}, ${theme.to})`,
                        }
                      : undefined
                  }
                  className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors min-h-[40px] whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-white shadow-sm'
                      : 'bg-white border border-zinc-200 text-zinc-700 hover:bg-stone-50 hover:border-zinc-300'
                  }`}
                >
                  <span
                    style={
                      active
                        ? undefined
                        : {
                            backgroundColor: theme.bgSoft,
                            borderColor: theme.border,
                            color: theme.ink,
                          }
                    }
                    className={`flex h-6 w-6 items-center justify-center rounded-md ${
                      active ? 'bg-white/20 text-white' : 'border'
                    }`}
                  >
                    <VenueIcon iconName={v.icon_name} className="w-3.5 h-3.5" />
                  </span>
                  <span>
                    {v.name} ({count})
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Layer 2: Filter Sub-Kategori */}
        <div className="space-y-2 pt-3 border-t border-zinc-100">
          <p className="text-xs font-semibold text-zinc-700">
            2. {activeVenue ? `Kategori di ${activeVenue.name}` : 'Semua Kategori'}
          </p>
          <div className="-mx-4 px-4 sm:mx-0 sm:px-0 flex flex-nowrap overflow-x-auto no-scrollbar sm:flex-wrap gap-2 pb-1 sm:pb-0">
            <button
              type="button"
              onClick={() => onSelectCategory('')}
              style={selectedCategory === '' ? { backgroundColor: accent } : undefined}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors min-h-[40px] whitespace-nowrap shrink-0 ${
                selectedCategory === ''
                  ? 'text-white'
                  : 'bg-stone-50 border border-zinc-200 text-zinc-700 hover:bg-stone-100 hover:border-zinc-300'
              }`}
            >
              <Grid className="w-4 h-4" />
              <span>
                {activeVenue ? `Semua di ${activeVenue.name}` : 'Semua'} ({activeVenueProductTotal})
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
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors min-h-[40px] whitespace-nowrap shrink-0 ${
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
      </div>

      <div ref={gridRef} className="scroll-mt-20">
        {filtered.length === 0 ? (
          <div className="rounded-xl bg-white border border-zinc-200 p-8 text-center">
            <p className="font-display text-base font-bold text-zinc-900">
              Belum ada produk tersedia pada pilihan ini
            </p>
            <p className="mt-1 text-sm text-zinc-500">
              Coba ubah kata kunci pencarian atau pilih tujuan belanja dan kategori lain.
            </p>
            {(selectedVenue || selectedCategory || searchQuery) && (
              <button
                type="button"
                onClick={() => {
                  onSelectVenue('');
                  onSelectCategory('');
                  onSearchChange('');
                }}
                className="mt-4 rounded-lg bg-teal-800 hover:bg-teal-900 px-4 py-2 text-xs font-semibold text-white min-h-[42px]"
              >
                Reset Pencarian &amp; Filter
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
              {visibleProducts.map((p) => (
                <ProductCard
                  key={p.id}
                  product={p}
                  iconName={categoryIconMap[p.category_id || '']}
                  isCategoryFeatured={
                    Boolean(selectedCategory) &&
                    categoryTopProductMap[p.category_id || ''] === p.id
                  }
                  cartQuantity={cartQuantities[p.id] || 0}
                  primaryColor={accent}
                  onSelect={onSelectProduct}
                  onAdd={onAddToCart}
                  onChangeQty={onChangeCartQty}
                />
              ))}
            </div>

            <BatchedProductFooter
              visibleCount={batch.visibleCount}
              totalCount={filtered.length}
              hasMore={batch.hasMore}
              nextBatchCount={batch.nextBatchCount}
              remainingCount={batch.remainingCount}
              isStepping={batch.isStepping}
              accentColor={accent}
              onLoadMore={batch.loadMore}
              sentinelRef={batch.sentinelRef}
            />
          </>
        )}
      </div>
    </div>
  );
};
