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
      className={`absolute -top-1 -right-1 flex items-center justify-center rounded-full font-mono font-semibold text-white tabular-nums ${className}`}
    >
      {count > 99 ? '99+' : count}
    </span>
  ) : null;

/** Thumbnail kategori dengan cadangan ikon bila gambar gagal dimuat. */
const CategoryThumb: React.FC<{
  src?: string;
  alt: string;
  iconName?: string;
}> = ({ src, alt, iconName }) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return <CategoryIcon iconName={iconName} className="w-5 h-5 text-teal-800" />;
  }
  return (
    <img
      src={src}
      alt={alt}
      width={48}
      height={48}
      loading="lazy"
      decoding="async"
      fetchPriority="low"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-full h-full object-cover"
    />
  );
};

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
      left: direction === 'left' ? -320 : 320,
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
    const sorted = [...categories].sort((a, b) => a.sort_order - b.sort_order);
    if (!selectedVenue) return sorted;
    return sorted.filter((c) => resolveCategoryVenueSlug(c) === selectedVenue);
  }, [categories, selectedVenue]);

  const activeCategoryObj = useMemo(
    () => categories.find((c) => c.slug === selectedCategory) || null,
    [categories, selectedCategory]
  );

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
      if (venueSlug) {
        onVenueChange(venueSlug);
      }
      onCategoryChange(categorySlug);
      onSearchChange('');
      scrollToCatalog();
    },
    [onVenueChange, onCategoryChange, onSearchChange, scrollToCatalog]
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
    <div className="pb-28 md:pb-14">
      {/* Mobile Sticky Header on Scroll */}
      <div
        aria-hidden={!showStickyBar}
        className={`fixed inset-x-0 top-0 z-40 flex items-center justify-between gap-2 border-b border-zinc-200 bg-white/95 px-3 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] shadow-sm backdrop-blur-md no-print transition-[transform,visibility] duration-200 md:hidden ${
          showStickyBar
            ? 'visible translate-y-0'
            : 'invisible -translate-y-full pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-1.5 shrink-0 max-w-[112px]">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white p-0.5 overflow-hidden">
            <StoreLogo
              size="sm"
              logoUrl={storeConfig.logo_url}
              logoText={storeConfig.logo_text}
              primaryColor={accent}
              className="!w-6 !h-6"
            />
          </div>
          <span className="font-display text-xs font-bold text-zinc-950 truncate">
            {activeVenue ? activeVenue.name : storeConfig.logo_text}
          </span>
        </div>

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
            placeholder={
              activeVenue ? `Cari di ${activeVenue.name}...` : 'Cari produk...'
            }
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
              className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 hover:bg-stone-100"
            >
              <MessageCircle className="w-4 h-4" />
              <CountBadge
                count={unreadChatCount}
                className="min-w-[15px] h-[15px] px-0.5 text-[9px] bg-rose-600 ring-2 ring-white"
              />
            </button>
          )}
          <div className="[&>button]:!min-w-[36px] [&>button]:!min-h-[36px] [&>button]:!h-9 [&>button]:!w-9 [&>button]:!p-0">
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
            aria-label="Buka Keranjang"
            style={{ backgroundColor: accent }}
            className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white"
          >
            <ShoppingCart className="w-4 h-4 text-white" />
            <CountBadge
              count={cartCount}
              className="min-w-[15px] h-[15px] px-0.5 text-[9px] bg-rose-700 ring-2 ring-white"
            />
          </button>
        </div>
      </div>

      {/* Hero Band */}
      <section
        style={
          { backgroundColor: accent, '--accent': accent } as React.CSSProperties
        }
        className="text-white"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-[max(0.85rem,env(safe-area-inset-top))] md:pt-7 lg:pt-8 pb-9 sm:pb-10 space-y-5 sm:space-y-6">
          {/* Mobile Compact Header Row */}
          <div className="flex items-center justify-between gap-2 md:hidden">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white p-1 shadow-sm overflow-hidden">
                <StoreLogo
                  size="md"
                  logoUrl={storeConfig.logo_url}
                  logoText={storeConfig.logo_text}
                  primaryColor={accent}
                  className="!w-7 !h-7"
                />
              </div>
              <span className="font-display text-base sm:text-lg font-bold tracking-tight truncate">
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
                  className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 hover:bg-white/25 transition-colors"
                >
                  <MessageCircle className="w-5 h-5 text-white" />
                  <CountBadge
                    count={unreadChatCount}
                    className="min-w-[17px] h-[17px] px-1 text-[10px] bg-rose-600 ring-2 ring-[color:var(--accent)]"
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
                aria-label="Buka Keranjang"
                className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 hover:bg-white/25 transition-colors"
              >
                <ShoppingCart className="w-5 h-5 text-white" />
                <CountBadge
                  count={cartCount}
                  className="min-w-[17px] h-[17px] px-1 text-[10px] bg-rose-700 ring-2 ring-[color:var(--accent)]"
                />
              </button>
            </div>
          </div>

          {/* Hero Main Grid */}
          <div className="grid md:grid-cols-12 gap-5 md:gap-6 lg:gap-8 items-center">
            <div className="md:col-span-6 space-y-4 sm:space-y-5">
              <div>
                <h1 className="text-[22px] sm:text-3xl lg:text-4xl font-display font-bold tracking-tight leading-[1.2] [text-wrap:balance]">
                  Belanja dari Pasar Inpres, Mall, Rombengan hingga Kios
                  Terdekat
                </h1>
                <p className="mt-2 text-xs sm:text-sm text-teal-100/90 max-w-xl leading-relaxed">
                  Pilih tujuan belanja favorit Anda, telusuri kategori di
                  dalamnya, lalu bayar COD langsung di rumah.
                </p>
              </div>

              <div className="space-y-2.5 max-w-2xl relative z-30">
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
                      ? `Cari produk di ${activeVenue.name}...`
                      : 'Cari produk Pasar Inpres, Mall, Rombengan, Kios...'
                  }
                  onSelectProduct={onSelectProduct}
                  onSelectKeyword={handleSearchKeywordSelect}
                  onSelectCategory={handleSearchCategorySelect}
                  onSubmitSearch={handleSearchSubmit}
                  rightSlot={
                    <button
                      type="button"
                      onClick={() => setShowFilters((v) => !v)}
                      aria-label="Filter dan urutkan produk"
                      aria-expanded={showFilters}
                      className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                        showFilters || sortBy !== 'featured'
                          ? 'border-teal-800 bg-teal-50 text-teal-900'
                          : 'border-zinc-200 bg-stone-50 text-zinc-700 hover:bg-stone-100'
                      }`}
                    >
                      <SlidersHorizontal className="w-4 h-4" />
                      {sortBy !== 'featured' && (
                        <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-teal-800" />
                      )}
                    </button>
                  }
                />

                {showFilters && (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl bg-white/15 backdrop-blur-sm p-2.5 text-xs">
                    <span className="font-semibold text-white/95 mr-1">
                      Urutkan:
                    </span>
                    {SORT_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSortBy(opt.id)}
                        aria-pressed={sortBy === opt.id}
                        className={`rounded-lg px-3 py-1.5 font-semibold transition-colors min-h-[34px] ${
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

            {/* Right Swipeable Promo Banner Carousel */}
            <div className="md:col-span-6">
              <PromoBannerCarousel onSelectVenue={handleSelectVenueTile} />
            </div>
          </div>
        </div>
      </section>

      {/* Panel Navigasi: Tujuan Belanja + Sub-Kategori */}
      <section
        aria-label="Tujuan dan kategori belanja"
        className="max-w-7xl mx-auto px-4 sm:px-6 -mt-6"
      >
        <div className="bg-white border border-zinc-200 rounded-2xl p-4 sm:p-5 shadow-sm space-y-5">
          {/* Layer 1: Tujuan Belanja */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="font-display text-sm sm:text-base font-bold text-zinc-900">
                  Pilih Tujuan Belanja
                </h2>
                <p className="text-xs text-zinc-500">
                  Klik lokasi tujuan untuk melihat kategori dan produk khusus di
                  dalamnya
                </p>
              </div>
              {activeVenue ? (
                <button
                  type="button"
                  onClick={() => changeVenue('')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-800 hover:underline whitespace-nowrap shrink-0 min-h-[36px]"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Semua Tujuan</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenCategories}
                  className="inline-flex items-center gap-0.5 text-xs font-semibold text-teal-800 hover:underline whitespace-nowrap shrink-0 min-h-[36px]"
                >
                  <span>Lihat Semua</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 sm:gap-3">
              {/* Tile: Semua Tujuan */}
              <button
                type="button"
                onClick={() => handleSelectVenueTile('')}
                aria-pressed={selectedVenue === ''}
                style={
                  selectedVenue === ''
                    ? { borderColor: accent, backgroundColor: '#F0FDFA' }
                    : undefined
                }
                className={`group col-span-2 sm:col-span-2 lg:col-span-1 flex flex-row lg:flex-col items-center lg:items-start gap-3 lg:gap-0 text-left p-3 rounded-xl border transition-all min-h-[48px] ${
                  selectedVenue === ''
                    ? 'shadow-sm'
                    : 'border-zinc-200/80 bg-white hover:bg-stone-50/90 hover:border-zinc-300'
                }`}
              >
                <div
                  style={
                    selectedVenue === ''
                      ? {
                          background: `linear-gradient(135deg, ${accent}, #0D9488)`,
                          boxShadow: '0 6px 14px -4px rgba(15, 76, 70, 0.35)',
                        }
                      : {
                          backgroundColor: '#F0FDFA',
                          borderColor: '#99F6E4',
                          color: '#0F4C46',
                        }
                  }
                  className={`w-10 h-10 shrink-0 rounded-xl flex items-center justify-center lg:mb-2 transition-all duration-200 group-hover:scale-[1.04] ${
                    selectedVenue === '' ? 'text-white' : 'border'
                  }`}
                >
                  <Compass className="w-5 h-5" strokeWidth={1.75} />
                </div>
                <div className="min-w-0 flex-1 lg:w-full">
                  <span className="block text-xs font-bold text-zinc-900 leading-tight truncate">
                    Semua Tujuan
                  </span>
                  <span className="block text-[11px] text-zinc-500 mt-0.5 tabular-nums truncate">
                    {venues.length} lokasi · {products.length} item
                  </span>
                </div>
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
                    className={`group flex flex-col items-start text-left p-3 rounded-xl border transition-all min-h-[44px] min-w-0 ${
                      isActive
                        ? 'shadow-sm'
                        : 'border-zinc-200/80 bg-white hover:bg-stone-50/90 hover:border-zinc-300'
                    }`}
                  >
                    <div
                      style={
                        isActive
                          ? {
                              background: `linear-gradient(135deg, ${theme.from}, ${theme.to})`,
                              boxShadow: `0 6px 14px -4px ${theme.shadowGlow}`,
                            }
                          : {
                              backgroundColor: theme.bgSoft,
                              borderColor: theme.border,
                              color: theme.ink,
                            }
                      }
                      className={`w-10 h-10 rounded-xl flex items-center justify-center mb-2 transition-all duration-200 group-hover:scale-[1.04] shrink-0 ${
                        isActive ? 'text-white' : 'border'
                      }`}
                    >
                      <VenueIcon
                        iconName={venue.icon_name}
                        className="w-5 h-5"
                        strokeWidth={1.75}
                      />
                    </div>
                    <span className="w-full text-xs font-bold text-zinc-900 leading-tight truncate">
                      {venue.name}
                    </span>
                    <span className="w-full text-[11px] text-zinc-500 mt-0.5 tabular-nums truncate">
                      {catTotal} kat · {prodTotal} item
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Layer 2: Sub-Kategori */}
          <div className="pt-4 border-t border-zinc-200/80">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="min-w-0">
                <h2 className="font-display text-sm font-bold text-zinc-900">
                  {activeVenue
                    ? `Kategori di ${activeVenue.name}`
                    : 'Kategori Belanja'}
                </h2>
                {activeVenue && (
                  <p className="text-xs text-zinc-500 mt-0.5">
                    {activeVenue.subtitle}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {selectedCategory && (
                  <button
                    type="button"
                    onClick={() => onCategoryChange('')}
                    className="text-xs font-semibold text-teal-800 hover:underline whitespace-nowrap shrink-0 min-h-[36px] inline-flex items-center"
                  >
                    {activeVenue ? `Semua di ${activeVenue.name}` : 'Semua Kategori'}
                  </button>
                )}
                {visibleCategories.length > 4 && (
                  <div className="hidden md:flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => scrollCategoryTrack('left')}
                      aria-label="Geser kategori ke kiri"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 hover:bg-stone-50 hover:text-zinc-900 transition-colors"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => scrollCategoryTrack('right')}
                      aria-label="Geser kategori ke kanan"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 hover:bg-stone-50 hover:text-zinc-900 transition-colors"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div
              ref={categoryTrackRef}
              className="flex gap-2.5 sm:gap-3 overflow-x-auto pb-1 no-scrollbar scroll-smooth -mx-4 px-4 sm:mx-0 sm:px-0"
            >
              <button
                type="button"
                onClick={() => onCategoryChange('')}
                aria-pressed={selectedCategory === ''}
                className={`group flex flex-col items-center shrink-0 w-24 sm:w-28 p-2 rounded-xl border transition-colors ${
                  selectedCategory === ''
                    ? 'border-teal-800 bg-teal-50/70'
                    : 'border-transparent hover:bg-stone-50'
                }`}
              >
                {(() => {
                  const activeVenueTheme = activeVenue
                    ? getVenueTheme(activeVenue.icon_name)
                    : null;
                  return (
                    <div
                      style={
                        activeVenueTheme
                          ? {
                              backgroundColor: activeVenueTheme.bgSoft,
                              borderColor:
                                selectedCategory === ''
                                  ? activeVenueTheme.borderActive
                                  : activeVenueTheme.border,
                              color: activeVenueTheme.ink,
                            }
                          : undefined
                      }
                      className={`w-12 h-12 rounded-2xl border overflow-hidden flex items-center justify-center mb-1.5 transition-colors ${
                        activeVenueTheme
                          ? ''
                          : selectedCategory === ''
                          ? 'bg-teal-50 border-teal-700 text-teal-800'
                          : 'bg-teal-50/60 border-teal-200 text-teal-800 group-hover:border-teal-700'
                      }`}
                    >
                      {activeVenue ? (
                        <VenueIcon
                          iconName={activeVenue.icon_name}
                          className="w-5 h-5"
                        />
                      ) : (
                        <ShoppingBag className="w-5 h-5" />
                      )}
                    </div>
                  );
                })()}
                <span className="text-xs font-semibold text-zinc-900 text-center leading-tight line-clamp-2">
                  {activeVenue ? `Semua ${activeVenue.name}` : 'Semua'}
                </span>
                <span className="text-[11px] text-zinc-400 mt-0.5 tabular-nums">
                  {activeVenue
                    ? venueStats.prodCounts[activeVenue.slug] || 0
                    : products.length}{' '}
                  item
                </span>
              </button>

              {visibleCategories.map((cat) => {
                const active = selectedCategory === cat.slug;
                const stats = categoryProductStats[cat.id];
                const catCount = stats?.count || 0;
                const catVenueName = venueNameMap[resolveCategoryVenueSlug(cat)];
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => onCategoryChange(active ? '' : cat.slug)}
                    aria-pressed={active}
                    className={`group flex flex-col items-center shrink-0 w-24 sm:w-28 p-2 rounded-xl border transition-colors ${
                      active
                        ? 'border-teal-800 bg-teal-50/70'
                        : 'border-transparent hover:bg-stone-50'
                    }`}
                  >
                    <div
                      className={`w-12 h-12 rounded-2xl border overflow-hidden flex items-center justify-center mb-1.5 transition-colors ${
                        active
                          ? 'bg-teal-50 border-teal-700'
                          : 'bg-stone-100 border-zinc-200 group-hover:border-teal-700'
                      }`}
                    >
                      <CategoryThumb
                        src={stats?.sampleImg}
                        alt={cat.name}
                        iconName={cat.icon_name}
                      />
                    </div>
                    <span className="text-xs font-semibold text-zinc-900 text-center leading-tight line-clamp-2">
                      {cat.name}
                    </span>
                    <span className="text-[11px] text-zinc-400 mt-0.5 tabular-nums text-center line-clamp-1">
                      {!activeVenue && catVenueName ? `${catVenueName} · ` : ''}
                      {catCount} item
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Konten Utama (ref katalog selalu ada, walau hasil kosong) */}
      <div
        ref={catalogSectionRef}
        className="mx-auto max-w-7xl px-4 sm:px-6 space-y-8 mt-6 scroll-mt-20"
      >
        {loading ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-64 rounded-xl bg-white border border-zinc-200 animate-pulse"
              />
            ))}
          </div>
        ) : error ? (
          <div
            role="alert"
            className="rounded-xl bg-rose-50 border border-rose-200 p-5 text-sm text-rose-800"
          >
            {error}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="rounded-xl bg-white border border-zinc-200 p-8 text-center">
            <p className="font-display text-base font-bold text-zinc-900">
              Produk tidak ditemukan
            </p>
            <p className="mt-1 text-sm text-zinc-500">
              Coba ubah kata kunci pencarian atau pilih tujuan dan kategori lain.
            </p>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={resetAll}
                className="mt-4 rounded-lg bg-teal-800 hover:bg-teal-900 px-4 py-2 text-xs font-semibold text-white min-h-[42px]"
              >
                Tampilkan Semua Tujuan &amp; Produk
              </button>
            )}
          </div>
        ) : (
          <section>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5 sm:mb-4">
              <div className="min-w-0">
                <h2 className="font-display text-base sm:text-xl font-bold text-zinc-900 tracking-tight">
                  {activeVenue
                    ? activeCategoryObj
                      ? `${activeVenue.name} · ${activeCategoryObj.name} (${filteredProducts.length})`
                      : `Produk di ${activeVenue.name} (${filteredProducts.length})`
                    : activeCategoryObj
                    ? `${activeCategoryObj.name} (${filteredProducts.length})`
                    : searchQuery.trim()
                    ? `Hasil Pencarian (${filteredProducts.length})`
                    : `Semua Produk Toko (${filteredProducts.length})`}
                </h2>
                {activeVenue && (
                  <p className="text-xs text-zinc-500 mt-0.5">
                    {activeVenue.subtitle} · Pilih kategori di atas untuk
                    mempersempit pilihan
                  </p>
                )}
              </div>

              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={resetAll}
                  className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-stone-50 whitespace-nowrap shrink-0 min-h-[36px]"
                >
                  Reset Filter
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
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
          </section>
        )}
      </div>
    </div>
  );
};
