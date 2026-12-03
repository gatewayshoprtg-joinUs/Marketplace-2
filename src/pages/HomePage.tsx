import React, {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Compass,
  MessageCircle,
  ShoppingBag,
  ShoppingCart,
  SlidersHorizontal,
} from 'lucide-react';
import {
  Category,
  Order,
  Product,
  PublicStoreConfig,
  ShoppingVenue,
} from '../types/marketplace';
import { ProductCard } from '../components/ProductCard';
import { CategoryIcon } from '../components/CategoryIcon';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { StoreLogo } from '../components/StoreLogo';
import { BuyerOrderNotifications } from '../components/BuyerOrderNotifications';
import { PromoBannerCarousel } from '../components/PromoBannerCarousel';
import { SearchAutocompleteInput } from '../components/SearchAutocompleteInput';
import { BatchedProductFooter } from '../components/BatchedProductFooter';
import { useIncrementalBatch } from '../hooks/useIncrementalBatch';
import {
  compareProductsByPerformance,
  getCategoryTopProductMap,
} from '../lib/featuredRanking';
import {
  getProductGridContainerClass,
  normalizeDesktopGridColumns,
  normalizeMobileGridColumns,
} from '../lib/gridLayout';
import {
  VenueIcon,
  getVenueTheme,
  resolveCategoryVenueSlug,
  resolveProductVenueSlug,
} from '../lib/venues';

interface HomePageProps {
  storeConfig: PublicStoreConfig;
  venues: ShoppingVenue[];
  categories: Category[];
  products: Product[];
  loading: boolean;
  error: string | null;
  selectedVenue: string;
  selectedCategory: string;
  searchQuery: string;
  cartQuantities: Record<string, number>;
  cartCount: number;
  unreadChatCount?: number;
  orders?: Order[];
  seenOrderSignatures?: Record<string, string>;
  onMarkOrderNotifRead?: (order: Order) => void;
  onMarkAllOrderNotifsRead?: () => void;
  onSelectOrderNotif?: (order: Order) => void;
  onOpenInbox?: () => void;
  onOpenOrders?: () => void;
  onSearchChange: (q: string) => void;
  onVenueChange: (slug: string) => void;
  onCategoryChange: (slug: string) => void;
  onSelectProduct: (p: Product) => void;
  onAddToCart: (p: Product) => void;
  onChangeCartQty: (productId: string, qty: number) => void;
  onOpenCart: () => void;
  onOpenCategories: () => void;
}

type SortKey = 'featured' | 'price_asc' | 'price_desc';

const SORT_OPTIONS: { id: SortKey; label: string }[] = [
  { id: 'featured', label: 'Terlaris & Terbaik' },
  { id: 'price_asc', label: 'Harga Terendah' },
  { id: 'price_desc', label: 'Harga Tertinggi' },
];

/** Badge angka kecil (keranjang / pesan). */
const CountBadge: React.FC<{ count: number; className?: string }> = ({
  count,
  className = '',
}) =>
  count > 0 ? (
    <span
      className={`absolute -top-1 -right-1 flex items-center justify-center rounded-full font-bold text-white tabular-nums ${className}`}
    >
      {count > 99 ? '99+' : count}
    </span>
  ) : null;

export const HomePage: React.FC<HomePageProps> = ({
  storeConfig,
  venues,
  categories,
  products,
  loading,
  error,
  selectedVenue,
  selectedCategory,
  searchQuery,
  cartQuantities,
  cartCount,
  unreadChatCount = 0,
  orders = [],
  seenOrderSignatures = {},
  onMarkOrderNotifRead = () => {},
  onMarkAllOrderNotifsRead = () => {},
  onSelectOrderNotif = () => {},
  onOpenInbox,
  onOpenOrders = () => {},
  onSearchChange,
  onVenueChange,
  onCategoryChange,
  onSelectProduct,
  onAddToCart,
  onChangeCartQty,
  onOpenCart,
  onOpenCategories,
}) => {
  const [showFilters, setShowFilters] = useState(false);
  const [sortBy, setSortBy] = useState<SortKey>('featured');

  const accent = storeConfig.primary_color || '#0F4C46';

  const heroSearchRef = useRef<HTMLDivElement>(null);
  const catalogSectionRef = useRef<HTMLDivElement>(null);
  const categoryTrackRef = useRef<HTMLDivElement>(null);
  const [showStickyBar, setShowStickyBar] = useState(false);

  const scrollCategoryTrack = useCallback((direction: 'left' | 'right') => {
    const el = categoryTrackRef.current;
    if (!el) return;
    el.scrollBy({
      left: direction === 'left' ? -280 : 280,
      behavior: 'smooth',
    });
  }, []);

  useEffect(() => {
    const el = heroSearchRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setShowStickyBar(
          !entry.isIntersecting && entry.boundingClientRect.top < 0
        );
      },
      { threshold: 0 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const activeVenue = useMemo(
    () => venues.find((v) => v.slug === selectedVenue) || null,
    [venues, selectedVenue]
  );

  const venueNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    venues.forEach((v) => {
      map[v.slug] = v.name;
    });
    return map;
  }, [venues]);

  const categoryIconMap = useMemo(() => {
    const map: Record<string, string> = {};
    categories.forEach((c) => {
      map[c.id] = c.icon_name;
    });
    return map;
  }, [categories]);

  const visibleCategories = useMemo(() => {
    if (!selectedVenue) return [];
    return [...categories]
      .filter((c) => resolveCategoryVenueSlug(c) === selectedVenue)
      .sort((a, b) => a.sort_order - b.sort_order);
  }, [categories, selectedVenue]);

  const activeCategoryObj = useMemo(() => {
    if (!selectedCategory) return null;
    return (
      categories.find(
        (c) =>
          c.slug === selectedCategory &&
          (!selectedVenue || resolveCategoryVenueSlug(c) === selectedVenue)
      ) || null
    );
  }, [categories, selectedCategory, selectedVenue]);

  const venueStats = useMemo(() => {
    const catCounts: Record<string, number> = {};
    const prodCounts: Record<string, number> = {};
    categories.forEach((c) => {
      const slug = resolveCategoryVenueSlug(c);
      catCounts[slug] = (catCounts[slug] || 0) + 1;
    });
    products.forEach((p) => {
      const slug = resolveProductVenueSlug(p, categories);
      prodCounts[slug] = (prodCounts[slug] || 0) + 1;
    });
    return { catCounts, prodCounts };
  }, [categories, products]);

  const categoryProductStats = useMemo(() => {
    const map: Record<string, { count: number; sampleImg?: string }> = {};
    products.forEach((p) => {
      if (!p.category_id) return;
      const prev = map[p.category_id];
      if (!prev) {
        map[p.category_id] = {
          count: 1,
          sampleImg: p.image_url || undefined,
        };
      } else {
        prev.count += 1;
        if (!prev.sampleImg && p.image_url) {
          prev.sampleImg = p.image_url;
        }
      }
    });
    return map;
  }, [products]);

  const deferredSearchQuery = useDeferredValue(searchQuery);

  const categoryTopProductMap = useMemo(
    () => getCategoryTopProductMap(products),
    [products]
  );

  const filteredProducts = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    const list = products.filter((p) => {
      const prodVenue = resolveProductVenueSlug(p, categories);
      if (selectedVenue && prodVenue !== selectedVenue) return false;
      if (selectedCategory) {
        if (!activeCategoryObj || p.category_id !== activeCategoryObj.id) {
          return false;
        }
      }
      if (q) {
        const venueLabel = (venueNameMap[prodVenue] || '').toLowerCase();
        const variantMatch = Array.isArray(p.variants)
          ? p.variants.some((v) => (v.name || '').toLowerCase().includes(q))
          : false;
        return (
          (p.name || '').toLowerCase().includes(q) ||
          (p.description || '').toLowerCase().includes(q) ||
          (p.category_name || '').toLowerCase().includes(q) ||
          venueLabel.includes(q) ||
          variantMatch
        );
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'price_asc') return a.price_idr - b.price_idr;
      if (sortBy === 'price_desc') return b.price_idr - a.price_idr;
      return compareProductsByPerformance(a, b);
    });
  }, [
    products,
    categories,
    selectedVenue,
    selectedCategory,
    activeCategoryObj,
    deferredSearchQuery,
    venueNameMap,
    sortBy,
  ]);

  const batch = useIncrementalBatch({
    totalItems: filteredProducts.length,
    initialCount: 8,
    stepCount: 8,
    resetKey: `${selectedVenue}|${selectedCategory}|${deferredSearchQuery
      .trim()
      .toLowerCase()}|${sortBy}`,
    autoLoadOnScroll: true,
  });

  const visibleCatalogProducts = useMemo(
    () => filteredProducts.slice(0, batch.visibleCount),
    [filteredProducts, batch.visibleCount]
  );

  const hasActiveFilter = Boolean(
    selectedVenue || selectedCategory || searchQuery.trim()
  );

  const scrollToCatalog = useCallback(() => {
    window.requestAnimationFrame(() => {
      catalogSectionRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    });
  }, []);

  /** Ganti tujuan; kategori ikut di-reset bila tidak cocok dengan tujuan baru. */
  const changeVenue = useCallback(
    (slug: string) => {
      onVenueChange(slug);
      if (selectedCategory) {
        const cat = categories.find((c) => c.slug === selectedCategory);
        if (!cat || (slug && resolveCategoryVenueSlug(cat) !== slug)) {
          onCategoryChange('');
        }
      }
    },
    [onVenueChange, onCategoryChange, selectedCategory, categories]
  );

  const handleSelectVenueTile = useCallback(
    (slug: string) => {
      changeVenue(slug);
      if (slug) {
        scrollToCatalog();
      }
    },
    [changeVenue, scrollToCatalog]
  );

  const handleSearchKeywordSelect = useCallback(
    (keyword: string) => {
      onSearchChange(keyword);
      scrollToCatalog();
    },
    [onSearchChange, scrollToCatalog]
  );

  const handleSearchCategorySelect = useCallback(
    (categorySlug: string, venueSlug?: string) => {
      const matchedCat = categories.find((c) => c.slug === categorySlug);
      const resolvedVenue =
        venueSlug || (matchedCat ? resolveCategoryVenueSlug(matchedCat) : '');
      if (resolvedVenue) {
        onVenueChange(resolvedVenue);
      }
      onCategoryChange(categorySlug);
      onSearchChange('');
      scrollToCatalog();
    },
    [categories, onVenueChange, onCategoryChange, onSearchChange, scrollToCatalog]
  );

  const handleSearchSubmit = useCallback(
    (q: string) => {
      if (q.trim()) {
        scrollToCatalog();
      }
    },
    [scrollToCatalog]
  );

  const resetAll = useCallback(() => {
    onVenueChange('');
    onCategoryChange('');
    onSearchChange('');
    setSortBy('featured');
  }, [onVenueChange, onCategoryChange, onSearchChange]);

  return (
    <div className="pb-[calc(78px+env(safe-area-inset-bottom,0px)+16px)] md:pb-12">
      {/* Sticky Header Mobile saat Scroll: logo + search lebar maks + ikon 40px (nama toko disembunyikan) */}
      <div
        aria-hidden={!showStickyBar}
        className={`fixed inset-x-0 top-0 z-40 flex items-center gap-2 border-b border-zinc-200 bg-white/95 px-4 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] shadow-card backdrop-blur-md no-print transition-[transform,visibility] duration-150 md:hidden ${
          showStickyBar
            ? 'visible translate-y-0'
            : 'invisible -translate-y-full pointer-events-none'
        }`}
      >
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label={`${storeConfig.logo_text} — kembali ke atas`}
          className="relative after:absolute after:-inset-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-white p-1 overflow-hidden"
        >
          <StoreLogo
            size="sm"
            logoUrl={storeConfig.logo_url}
            logoText={storeConfig.logo_text}
            primaryColor={accent}
            className="!w-7 !h-7"
          />
        </button>

        <div className="flex-1 min-w-0">
          <SearchAutocompleteInput
            compact
            isVisible={showStickyBar}
            value={searchQuery}
            onChange={onSearchChange}
            products={products}
            categories={categories}
            venues={venues}
            activeVenueName={activeVenue?.name}
            placeholder="Cari produk..."
            onSelectProduct={onSelectProduct}
            onSelectKeyword={handleSearchKeywordSelect}
            onSelectCategory={handleSearchCategorySelect}
            onSubmitSearch={handleSearchSubmit}
          />
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onOpenInbox && (
            <button
              type="button"
              onClick={onOpenInbox}
              aria-label={`Inbox Pesan${
                unreadChatCount > 0 ? `, ${unreadChatCount} pesan baru` : ''
              }`}
              className="relative after:absolute after:-inset-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-700 hover:bg-stone-100 active:scale-95 transition-all duration-150"
            >
              <MessageCircle className="w-[18px] h-[18px]" />
              <CountBadge
                count={unreadChatCount}
                className="min-w-[16px] h-[16px] px-1 text-[11px] leading-none bg-rose-600 ring-2 ring-white"
              />
            </button>
          )}
          <div className="[&>button]:!h-10 [&>button]:!w-10">
            <BuyerOrderNotifications
              orders={orders}
              seenSignatures={seenOrderSignatures}
              accentColor={accent}
              variant="light"
              onMarkRead={onMarkOrderNotifRead}
              onMarkAllRead={onMarkAllOrderNotifsRead}
              onSelectOrder={onSelectOrderNotif}
              onViewAllOrders={onOpenOrders}
            />
          </div>
          <button
            type="button"
            onClick={onOpenCart}
            aria-label={`Buka Keranjang (${cartCount})`}
            className="relative after:absolute after:-inset-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-700 hover:bg-stone-100 active:scale-95 transition-all duration-150"
          >
            <ShoppingCart className="w-[18px] h-[18px]" />
            <CountBadge
              count={cartCount}
              className="min-w-[16px] h-[16px] px-1 text-[11px] leading-none bg-rose-600 ring-2 ring-white"
            />
          </button>
        </div>
      </div>

      {/* 1. Header Ringkas + Judul 1 Baris + Pencarian */}
      <section
        style={
          { backgroundColor: accent, '--accent': accent } as React.CSSProperties
        }
        className="hero-surface text-white"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] md:pt-5 pb-4 space-y-3">
          {/* Baris Header Mobile */}
          <div className="flex items-center justify-between gap-2 md:hidden">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white p-1 shadow-xs overflow-hidden">
                <StoreLogo
                  size="md"
                  logoUrl={storeConfig.logo_url}
                  logoText={storeConfig.logo_text}
                  primaryColor={accent}
                  className="!w-7 !h-7"
                />
              </div>
              <span className="font-display text-[17px] font-bold tracking-tight truncate">
                {storeConfig.logo_text}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <PWAInstallButton variant="hero" />
              {onOpenInbox && (
                <button
                  type="button"
                  onClick={onOpenInbox}
                  aria-label={`Inbox Pesan${
                    unreadChatCount > 0 ? `, ${unreadChatCount} pesan baru` : ''
                  }`}
                  className="relative after:absolute after:-inset-0.5 flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 hover:bg-white/25 active:scale-95 transition-all duration-150"
                >
                  <MessageCircle className="w-5 h-5 text-white" />
                  <CountBadge
                    count={unreadChatCount}
                    className="min-w-[17px] h-[17px] px-1 text-[11px] leading-none bg-rose-600 ring-2 ring-[color:var(--accent)]"
                  />
                </button>
              )}
              <BuyerOrderNotifications
                orders={orders}
                seenSignatures={seenOrderSignatures}
                accentColor={accent}
                variant="dark"
                onMarkRead={onMarkOrderNotifRead}
                onMarkAllRead={onMarkAllOrderNotifsRead}
                onSelectOrder={onSelectOrderNotif}
                onViewAllOrders={onOpenOrders}
              />
              <button
                type="button"
                onClick={onOpenCart}
                aria-label={`Buka Keranjang (${cartCount})`}
                className="relative after:absolute after:-inset-0.5 flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 hover:bg-white/25 active:scale-95 transition-all duration-150"
              >
                <ShoppingCart className="w-5 h-5 text-white" />
                <CountBadge
                  count={cartCount}
                  className="min-w-[17px] h-[17px] px-1 text-[11px] leading-none bg-rose-600 ring-2 ring-[color:var(--accent)]"
                />
              </button>
            </div>
          </div>

          {/* Judul 1 Baris (maks 20px, tanpa paragraf deskripsi) + Kolom Cari */}
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2.5 md:gap-6">
            <h1 className="font-display text-[18px] sm:text-[20px] font-bold tracking-tight leading-snug text-white">
              Pasar, Mall &amp; Kuliner Bayar COD
            </h1>

            <div className="w-full md:max-w-lg space-y-2 relative z-30">
              <SearchAutocompleteInput
                inputContainerRef={heroSearchRef}
                value={searchQuery}
                onChange={onSearchChange}
                products={products}
                categories={categories}
                venues={venues}
                activeVenueName={activeVenue?.name}
                placeholder={
                  activeVenue
                    ? `Cari di ${activeVenue.name}...`
                    : 'Cari produk...'
                }
                onSelectProduct={onSelectProduct}
                onSelectKeyword={handleSearchKeywordSelect}
                onSelectCategory={handleSearchCategorySelect}
                onSubmitSearch={handleSearchSubmit}
                rightSlot={
                  <button
                    type="button"
                    onClick={() => setShowFilters((v) => !v)}
                    aria-label="Urutkan produk"
                    aria-expanded={showFilters}
                    className={`relative after:absolute after:-inset-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors duration-150 ${
                      showFilters || sortBy !== 'featured'
                        ? 'border-[var(--brand)] bg-brand-soft text-brand-deep'
                        : 'border-zinc-200 bg-stone-50 text-zinc-700 hover:bg-stone-100'
                    }`}
                  >
                    <SlidersHorizontal className="w-4 h-4" />
                    {sortBy !== 'featured' && (
                      <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[var(--brand)]" />
                    )}
                  </button>
                }
              />

              {showFilters && (
                <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-white/15 backdrop-blur-xs p-2 text-[12px]">
                  <span className="font-semibold text-white/95 px-1">
                    Urutkan:
                  </span>
                  {SORT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSortBy(opt.id)}
                      aria-pressed={sortBy === opt.id}
                      className={`rounded-lg px-3 py-1.5 font-semibold transition-colors duration-150 min-h-[40px] ${
                        sortBy === opt.id
                          ? 'bg-white text-zinc-900'
                          : 'text-white hover:bg-white/15'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Konten Beranda: Pilih Tujuan Belanja -> Banner -> Produk */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-3.5 space-y-4">
        {/* 2. Pilih Tujuan Belanja (Snap-scroll Horizontal Cards <= 76px) */}
        <section aria-label="Pilih tujuan belanja" className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-[16px] font-semibold text-zinc-900">
              Pilih Tujuan Belanja
            </h2>
            {activeVenue ? (
              <button
                type="button"
                onClick={() => changeVenue('')}
                className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand-deep hover:underline whitespace-nowrap shrink-0 min-h-[44px] px-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Semua</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenCategories}
                className="inline-flex items-center gap-0.5 text-[13px] font-semibold text-brand-deep hover:underline whitespace-nowrap shrink-0 min-h-[44px] px-1"
              >
                <span>Semua</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="-mx-4 px-4 sm:mx-0 sm:px-0 flex gap-2.5 overflow-x-auto snap-x snap-mandatory no-scrollbar pb-0.5">
            {/* Chip Semua Tujuan */}
            <button
              type="button"
              onClick={() => handleSelectVenueTile('')}
              aria-pressed={selectedVenue === ''}
              style={
                selectedVenue === ''
                  ? {
                      borderColor: accent,
                      backgroundColor: 'var(--brand-soft)',
                    }
                  : undefined
              }
              className={`snap-start shrink-0 h-[64px] max-h-[76px] inline-flex items-center gap-2.5 rounded-[14px] border px-3 py-2 text-left transition-all duration-150 active:scale-[0.98] ${
                selectedVenue === ''
                  ? 'shadow-card'
                  : 'border-zinc-200/90 bg-white hover:bg-stone-50'
              }`}
            >
              <span
                style={
                  selectedVenue === ''
                    ? { backgroundColor: accent, color: '#ffffff' }
                    : {
                        backgroundColor: 'var(--brand-soft)',
                        color: 'var(--brand-deep)',
                      }
                }
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
              >
                <Compass className="w-5 h-5" strokeWidth={1.9} />
              </span>
              <span className="min-w-0">
                <span className="block text-[14px] font-semibold text-zinc-900 leading-tight whitespace-nowrap">
                  Semua Tujuan
                </span>
                <span className="block text-[11px] sm:text-[12px] text-zinc-500 mt-0.5 tabular-nums whitespace-nowrap">
                  {venues.length} lokasi · {products.length} item
                </span>
              </span>
            </button>

            {venues.map((venue) => {
              const isActive = selectedVenue === venue.slug;
              const catTotal = venueStats.catCounts[venue.slug] || 0;
              const prodTotal = venueStats.prodCounts[venue.slug] || 0;
              const theme = getVenueTheme(venue.icon_name);
              return (
                <button
                  key={venue.id}
                  type="button"
                  onClick={() =>
                    handleSelectVenueTile(isActive ? '' : venue.slug)
                  }
                  aria-pressed={isActive}
                  style={
                    isActive
                      ? {
                          borderColor: theme.borderActive,
                          backgroundColor: theme.bgSoft,
                        }
                      : undefined
                  }
                  className={`snap-start shrink-0 h-[64px] max-h-[76px] inline-flex items-center gap-2.5 rounded-[14px] border px-3 py-2 text-left transition-all duration-150 active:scale-[0.98] ${
                    isActive
                      ? 'shadow-card'
                      : 'border-zinc-200/90 bg-white hover:bg-stone-50'
                  }`}
                >
                  <span
                    style={
                      isActive
                        ? {
                            background: `linear-gradient(135deg, ${theme.from}, ${theme.to})`,
                            color: '#ffffff',
                          }
                        : {
                            backgroundColor: theme.bgSoft,
                            borderColor: theme.border,
                            color: theme.ink,
                          }
                    }
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                      isActive ? '' : 'border'
                    }`}
                  >
                    <VenueIcon
                      iconName={venue.icon_name}
                      className="w-5 h-5"
                      strokeWidth={1.9}
                    />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[14px] font-semibold text-zinc-900 leading-tight whitespace-nowrap">
                      {venue.name}
                    </span>
                    <span className="block text-[11px] sm:text-[12px] text-zinc-500 mt-0.5 tabular-nums whitespace-nowrap">
                      {catTotal} kat · {prodTotal} item
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 3. Banner Carousel (Maks 150px) */}
        <section aria-label="Banner promo">
          <PromoBannerCarousel onSelectVenue={handleSelectVenueTile} />
        </section>

        {/* 4. Produk + Strip Kategori Ringkas */}
        <section
          ref={catalogSectionRef}
          aria-label="Katalog produk"
          className="scroll-mt-20 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-[16px] font-semibold text-zinc-900 truncate">
              {activeVenue
                ? activeCategoryObj
                  ? `${activeVenue.name} · ${activeCategoryObj.name} (${filteredProducts.length})`
                  : `Produk ${activeVenue.name} (${filteredProducts.length})`
                : activeCategoryObj
                ? `${activeCategoryObj.name} (${filteredProducts.length})`
                : searchQuery.trim()
                ? `Hasil Cari (${filteredProducts.length})`
                : `Produk Pilihan (${filteredProducts.length})`}
            </h2>

            <div className="flex items-center gap-1.5 shrink-0">
              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={resetAll}
                  className="inline-flex min-h-[44px] items-center rounded-xl border border-zinc-200 bg-white px-3 text-[12px] font-semibold text-zinc-700 hover:bg-stone-50 whitespace-nowrap"
                >
                  Reset
                </button>
              )}
              {activeVenue && visibleCategories.length > 4 && (
                <div className="hidden md:flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => scrollCategoryTrack('left')}
                    aria-label="Geser kategori ke kiri"
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-600 hover:bg-stone-50 hover:text-zinc-900"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollCategoryTrack('right')}
                    aria-label="Geser kategori ke kanan"
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-600 hover:bg-stone-50 hover:text-zinc-900"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Chip Kategori Terkait: hanya tampil setelah pengguna memilih salah satu tujuan belanja */}
          {activeVenue && visibleCategories.length > 0 && (
            <div
              ref={categoryTrackRef}
              className="-mx-4 px-4 sm:mx-0 sm:px-0 flex items-center gap-2 overflow-x-auto snap-x snap-mandatory no-scrollbar scroll-smooth"
            >
              <button
                type="button"
                onClick={() => onCategoryChange('')}
                aria-pressed={selectedCategory === ''}
                style={
                  selectedCategory === ''
                    ? { backgroundColor: accent, borderColor: accent }
                    : undefined
                }
                className={`snap-start shrink-0 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-[13px] font-semibold whitespace-nowrap transition-colors duration-150 ${
                  selectedCategory === ''
                    ? 'text-white shadow-xs'
                    : 'border-zinc-200 bg-white text-zinc-700 hover:bg-stone-50'
                }`}
              >
                <span>Semua {activeVenue.name}</span>
              </button>

              {visibleCategories.map((cat) => {
                const active = selectedCategory === cat.slug;
                const catCount = categoryProductStats[cat.id]?.count || 0;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => onCategoryChange(active ? '' : cat.slug)}
                    aria-pressed={active}
                    style={
                      active
                        ? { backgroundColor: accent, borderColor: accent }
                        : undefined
                    }
                    className={`snap-start shrink-0 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 py-2 text-[13px] font-semibold whitespace-nowrap transition-colors duration-150 ${
                      active
                        ? 'text-white shadow-xs'
                        : 'border-zinc-200 bg-white text-zinc-700 hover:bg-stone-50'
                    }`}
                  >
                    <CategoryIcon
                      iconName={cat.icon_name}
                      className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-brand-deep'}`}
                    />
                    <span>{cat.name}</span>
                    <span
                      className={`text-[11px] tabular-nums ${
                        active ? 'text-white/80' : 'text-zinc-400'
                      }`}
                    >
                      ({catCount})
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {loading ? (
            <div
              className={getProductGridContainerClass(
                storeConfig.product_grid_columns_mobile,
                storeConfig.product_grid_columns_desktop
              )}
            >
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="overflow-hidden rounded-[15px] bg-white border border-zinc-200/80 shadow-card"
                >
                  <div className="aspect-[4/3] w-full skeleton" />
                  <div className="p-3 space-y-2.5">
                    <div className="h-4 w-4/5 rounded-md skeleton" />
                    <div className="h-3 w-1/2 rounded-md skeleton" />
                    <div className="flex items-center justify-between pt-1">
                      <div className="h-5 w-20 rounded-md skeleton" />
                      <div className="h-9 w-9 rounded-full skeleton" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : error ? (
            <div
              role="alert"
              className="rounded-2xl bg-rose-50 border border-rose-200 p-4 text-[13px] text-rose-800"
            >
              {error}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="rounded-2xl bg-white border border-zinc-200 p-6 sm:p-8 text-center shadow-card space-y-3">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand-deep">
                <ShoppingBag className="w-6 h-6" />
              </div>
              <p className="text-[14px] text-zinc-600">
                Produk yang Anda cari belum ditemukan pada pilihan ini.
              </p>
              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={resetAll}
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
                {visibleCatalogProducts.map((p) => (
                  <ProductCard
                    key={p.id}
                    product={p}
                    iconName={categoryIconMap[p.category_id || '']}
                    isCategoryFeatured={
                      sortBy === 'featured' &&
                      Boolean(selectedCategory && activeCategoryObj) &&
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
                    onAdd={onAddToCart}
                    onChangeQty={onChangeCartQty}
                  />
                ))}
              </div>

              <BatchedProductFooter
                visibleCount={batch.visibleCount}
                totalCount={filteredProducts.length}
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
        </section>
      </div>
    </div>
  );
};
