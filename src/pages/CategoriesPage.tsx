import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef } from 'react';
import { Compass, Grid } from 'lucide-react';
import {
  Category,
  Product,
  PublicStoreConfig,
  ShoppingVenue,
} from '../types/marketplace';
import { ProductCard } from '../components/ProductCard';
import { CategoryIcon } from '../components/CategoryIcon';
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
import {
  getProductGridContainerClass,
  normalizeDesktopGridColumns,
  normalizeMobileGridColumns,
} from '../lib/gridLayout';

interface CategoriesPageProps {
  storeConfig: PublicStoreConfig;
  venues: ShoppingVenue[];
  categories: Category[];
  products: Product[];
  totalServerCount?: number;
  hasMoreServer?: boolean;
  loadingMoreServer?: boolean;
  onLoadMoreServer?: () => void;
  selectedVenue: string;
  selectedCategory: string;
  searchQuery?: string;
  cartQuantities: Record<string, number>;
  onSearchChange?: (q: string) => void;
  onSelectVenue: (slug: string) => void;
  onSelectCategory: (slug: string) => void;
  onSelectProduct: (p: Product) => void;
  onPickVariant?: (p: Product) => void;
  onAddToCart: (p: Product) => void;
  onChangeCartQty: (productId: string, qty: number) => void;
}

export const CategoriesPage: React.FC<CategoriesPageProps> = ({
  storeConfig,
  venues,
  categories,
  products,
  totalServerCount,
  hasMoreServer = false,
  loadingMoreServer = false,
  onLoadMoreServer,
  selectedVenue,
  selectedCategory,
  searchQuery = '',
  cartQuantities,
  onSearchChange = () => {},
  onSelectVenue,
  onSelectCategory,
  onSelectProduct,
  onPickVariant,
  onAddToCart,
  onChangeCartQty,
}) => {
  const accent = storeConfig.primary_color || '#356B65';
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

  const categoryProductCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    products.forEach((p) => {
      if (p.category_id) {
        counts[p.category_id] = (counts[p.category_id] || 0) + 1;
      }
    });
    return counts;
  }, [products]);

  const activeVenue = useMemo(
    () => venues.find((v) => v.slug === selectedVenue) || null,
    [venues, selectedVenue]
  );

  const visibleCategories = useMemo(() => {
    if (!selectedVenue) return [];
    return [...categories]
      .filter((c) => resolveCategoryVenueSlug(c) === selectedVenue)
      .sort((a, b) => a.sort_order - b.sort_order);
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

  const wasLoadingMoreRef = useRef(false);
  useEffect(() => {
    if (loadingMoreServer) {
      wasLoadingMoreRef.current = true;
      return;
    }
    if (wasLoadingMoreRef.current) {
      wasLoadingMoreRef.current = false;
      if (batch.visibleCount < filtered.length) {
        batch.loadMore();
      }
    }
  }, [loadingMoreServer, batch.visibleCount, filtered.length, batch.loadMore]);

  const effectiveTotalCount =
    totalServerCount !== undefined
      ? Math.max(filtered.length, totalServerCount)
      : filtered.length;
  const combinedHasMore = batch.hasMore || Boolean(hasMoreServer);
  const combinedRemainingCount = Math.max(
    0,
    effectiveTotalCount - visibleProducts.length
  );
  const combinedNextBatchCount = batch.hasMore
    ? batch.nextBatchCount
    : Math.min(24, Math.max(1, combinedRemainingCount));
  const handleCombinedLoadMore = useCallback(() => {
    if (batch.hasMore) {
      batch.loadMore();
    } else if (hasMoreServer && onLoadMoreServer && !loadingMoreServer) {
      onLoadMoreServer();
    }
  }, [batch, hasMoreServer, onLoadMoreServer, loadingMoreServer]);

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
      const matchedCat = categories.find((c) => c.slug === catSlug);
      const resolvedVenue =
        venueSlug || (matchedCat ? resolveCategoryVenueSlug(matchedCat) : '');
      if (resolvedVenue) onSelectVenue(resolvedVenue);
      onSelectCategory(catSlug);
      onSearchChange('');
      scrollToGrid();
    },
    [categories, onSelectVenue, onSelectCategory, onSearchChange, scrollToGrid]
  );

  const activeVenueProductTotal = selectedVenue
    ? venueProductCounts[selectedVenue] || 0
    : products.length;

  const hasFilter = Boolean(selectedVenue || selectedCategory || searchQuery.trim());

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 pt-[max(1rem,env(safe-area-inset-top))] md:pt-7 pb-[calc(78px+env(safe-area-inset-bottom,0px)+16px)] md:pb-12 space-y-4">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-[20px] sm:text-2xl font-bold text-zinc-900 leading-tight tracking-tight">
            Produk &amp; Kategori
          </h1>
          <p className="mt-1 text-[13px] text-zinc-500">
            Pilih tujuan belanja dan kategori untuk menemukan produk dengan cepat.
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
            placeholder="Cari produk..."
            onSelectProduct={onSelectProduct}
            onSelectKeyword={handleSelectKeyword}
            onSelectCategory={handleSelectCategoryShortcut}
            onSubmitSearch={scrollToGrid}
          />
        </div>
      </div>

      {/* Panel Filter Terstruktur */}
      <div className="rounded-[15px] border border-zinc-200/80 bg-white p-3.5 sm:p-4 shadow-card space-y-3.5">
        {/* Layer 1: Filter Tujuan Belanja */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[13px] font-semibold text-zinc-800">Tujuan Belanja</p>
            {hasFilter && (
              <button
                type="button"
                onClick={() => {
                  onSelectVenue('');
                  onSelectCategory('');
                  onSearchChange('');
                }}
                className="min-h-[36px] px-1 text-[12px] font-semibold text-brand-deep hover:underline whitespace-nowrap"
              >
                Reset ({effectiveTotalCount} hasil)
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onSelectVenue('')}
              style={selectedVenue === '' ? { backgroundColor: accent } : undefined}
              className={`max-w-full inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-[13px] font-semibold transition-colors duration-150 min-h-[44px] active:scale-[0.98] ${
                selectedVenue === ''
                  ? 'text-white shadow-xs'
                  : 'bg-stone-50 border border-zinc-200 text-zinc-700 hover:bg-stone-100'
              }`}
            >
              <Compass className="w-4 h-4 shrink-0" />
              <span className="truncate">
                Semua (
                {!hasFilter && totalServerCount !== undefined
                  ? totalServerCount
                  : products.length}
                )
              </span>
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
                  className={`max-w-full inline-flex items-center gap-2 rounded-xl px-3 py-2 text-[13px] font-semibold transition-colors duration-150 min-h-[44px] active:scale-[0.98] ${
                    active
                      ? 'text-white shadow-xs'
                      : 'bg-white border border-zinc-200 text-zinc-700 hover:bg-stone-50'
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
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${
                      active ? 'bg-white/20 text-white' : 'border'
                    }`}
                  >
                    <VenueIcon iconName={v.icon_name} className="w-3.5 h-3.5" />
                  </span>
                  <span className="truncate">
                    {v.name} ({count})
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Layer 2: Filter Sub-Kategori Terkait (hanya tampil setelah memilih jenis market) */}
        {activeVenue && visibleCategories.length > 0 && (
          <div className="space-y-2 pt-3 border-t border-zinc-100">
            <p className="text-[13px] font-semibold text-zinc-800">
              Kategori di {activeVenue.name}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onSelectCategory('')}
                style={selectedCategory === '' ? { backgroundColor: accent } : undefined}
                className={`max-w-full inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[13px] font-semibold transition-colors duration-150 min-h-[44px] active:scale-[0.98] ${
                  selectedCategory === ''
                    ? 'text-white shadow-xs'
                    : 'bg-stone-50 border border-zinc-200 text-zinc-700 hover:bg-stone-100'
                }`}
              >
                <Grid className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  Semua {activeVenue.name} ({activeVenueProductTotal})
                </span>
              </button>

              {visibleCategories.map((cat) => {
                const active = selectedCategory === cat.slug;
                const catCount = categoryProductCounts[cat.id] || 0;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => onSelectCategory(active ? '' : cat.slug)}
                    style={active ? { backgroundColor: accent } : undefined}
                    className={`max-w-full inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[13px] font-semibold transition-colors duration-150 min-h-[44px] active:scale-[0.98] ${
                      active
                        ? 'text-white shadow-xs'
                        : 'bg-white border border-zinc-200 text-zinc-700 hover:bg-stone-50'
                    }`}
                  >
                    <CategoryIcon
                      iconName={cat.icon_name}
                      className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-brand-deep'}`}
                    />
                    <span className="truncate">{cat.name}</span>
                    <span
                      className={`text-[11px] tabular-nums shrink-0 ${
                        active ? 'text-white/80' : 'text-zinc-400'
                      }`}
                    >
                      ({catCount})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div ref={gridRef} className="scroll-mt-20">
        {filtered.length === 0 ? (
          <div className="rounded-2xl bg-white border border-zinc-200 p-6 sm:p-8 text-center shadow-card space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand-deep">
              <Grid className="w-6 h-6" />
            </div>
            <p className="text-[14px] text-zinc-600">
              Belum ada produk yang cocok dengan filter ini.
            </p>
            {(selectedVenue || selectedCategory || searchQuery) && (
              <button
                type="button"
                onClick={() => {
                  onSelectVenue('');
                  onSelectCategory('');
                  onSearchChange('');
                }}
                className="btn-brand inline-flex min-h-[48px] items-center justify-center rounded-xl px-5 text-[14px] font-semibold hover:brightness-105"
              >
                Tampilkan Semua Produk
              </button>
            )}
          </div>
        ) : (
          <>
            <div
              className={getProductGridContainerClass(
                storeConfig.product_grid_columns_mobile,
                storeConfig.product_grid_columns_desktop
              )}
            >
              {visibleProducts.map((p, idx) => (
                <ProductCard
                  key={p.id}
                  product={p}
                  priority={idx < 6}
                  iconName={categoryIconMap[p.category_id || '']}
                  isCategoryFeatured={
                    Boolean(selectedCategory) &&
                    categoryTopProductMap[p.category_id || ''] === p.id
                  }
                  gridColumnsMobile={normalizeMobileGridColumns(
                    storeConfig.product_grid_columns_mobile
                  )}
                  gridColumnsDesktop={normalizeDesktopGridColumns(
                    storeConfig.product_grid_columns_desktop
                  )}
                  cartQuantity={cartQuantities[p.id] || 0}
                  primaryColor={accent}
                  onSelect={onSelectProduct}
                  onPickVariant={onPickVariant}
                  onAdd={onAddToCart}
                  onChangeQty={onChangeCartQty}
                />
              ))}
            </div>

            <BatchedProductFooter
              visibleCount={visibleProducts.length}
              totalCount={effectiveTotalCount}
              hasMore={combinedHasMore}
              nextBatchCount={combinedNextBatchCount}
              remainingCount={combinedRemainingCount}
              isStepping={batch.isStepping || loadingMoreServer}
              accentColor={accent}
              onLoadMore={handleCombinedLoadMore}
              sentinelRef={batch.sentinelRef}
            />
          </>
        )}
      </div>
    </div>
  );
};
