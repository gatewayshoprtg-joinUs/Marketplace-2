import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Clock,
  Compass,
  MapPin,
  MessageCircle,
  Search,
  ShoppingBag,
  ShoppingCart,
  SlidersHorizontal,
  Truck,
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
import { BuyerOrderNotifications } from '../components/BuyerOrderNotifications';
import {
  buildWhatsAppLink,
  formatRupiah,
  getStoreOperatingStatus,
} from '../lib/format';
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
  orders?: Order[];
  seenOrderSignatures?: Record<string, string>;
  onMarkOrderNotifRead?: (order: Order) => void;
  onMarkAllOrderNotifsRead?: () => void;
  onSelectOrderNotif?: (order: Order) => void;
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
  orders = [],
  seenOrderSignatures = {},
  onMarkOrderNotifRead = () => {},
  onMarkAllOrderNotifsRead = () => {},
  onSelectOrderNotif = () => {},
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
  const [sortBy, setSortBy] = useState<'featured' | 'price_asc' | 'price_desc'>('featured');

  const accent = storeConfig.primary_color || '#0F4C46';

  const heroSearchRef = useRef<HTMLDivElement>(null);
  const catalogSectionRef = useRef<HTMLElement>(null);
  const [showStickyBar, setShowStickyBar] = useState(false);

  useEffect(() => {
    const el = heroSearchRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setShowStickyBar(!entry.isIntersecting && entry.boundingClientRect.top < 0);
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

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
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
        return (
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          (p.category_name || '').toLowerCase().includes(q) ||
          venueLabel.includes(q)
        );
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'price_asc') return a.price_idr - b.price_idr;
      if (sortBy === 'price_desc') return b.price_idr - a.price_idr;
      return Number(b.is_featured) - Number(a.is_featured);
    });
  }, [
    products,
    categories,
    selectedVenue,
    selectedCategory,
    activeCategoryObj,
    searchQuery,
    venueNameMap,
    sortBy,
  ]);

  const allSortedProducts = useMemo(
    () =>
      [...products].sort((a, b) => {
        if (sortBy === 'price_asc') return a.price_idr - b.price_idr;
        if (sortBy === 'price_desc') return b.price_idr - a.price_idr;
        return Number(b.is_featured) - Number(a.is_featured);
      }),
    [products, sortBy]
  );

  const featuredProducts = allSortedProducts.filter((p) => p.is_featured);
  const displayFeatured =
    featuredProducts.length > 0 ? featuredProducts : allSortedProducts.slice(0, 4);

  const operatingStatus = getStoreOperatingStatus(storeConfig);
  const waUrl = buildWhatsAppLink(
    storeConfig.whatsapp_number,
    `Halo ${storeConfig.store_name}, saya ingin bertanya mengenai produk & pengantaran COD.`
  );
  const showcaseImage =
    storeConfig.logo_url?.trim() ||
    displayFeatured[0]?.image_url ||
    allSortedProducts[0]?.image_url ||
    '';

  const handleSelectVenueTile = (slug: string) => {
    onVenueChange(slug);
    if (slug && catalogSectionRef.current) {
      catalogSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  return (
    <div className="pb-28 md:pb-14">
      {/* Mobile Sticky Header on Scroll */}
      <div
        aria-hidden={!showStickyBar}
        className={`fixed inset-x-0 top-0 z-40 bg-white/95 backdrop-blur-md border-b border-zinc-200 px-4 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] shadow-sm md:hidden flex items-center justify-between gap-2.5 no-print transition-transform duration-200 ${
          showStickyBar ? 'translate-y-0' : '-translate-y-full pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {storeConfig.logo_url && storeConfig.logo_url.trim() ? (
            <img
              src={storeConfig.logo_url.trim()}
              alt={storeConfig.logo_text}
              className="w-7 h-7 rounded-lg object-contain border border-zinc-200 bg-white p-0.5 shrink-0"
            />
          ) : null}
          <span className="font-display text-sm font-bold text-zinc-950 truncate">
            {activeVenue ? activeVenue.name : storeConfig.store_name}
          </span>
        </div>

        <div className="flex-1 min-w-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={activeVenue ? `Cari di ${activeVenue.name}...` : 'Cari produk...'}
              className="w-full bg-stone-100 rounded-lg pl-8 pr-2.5 py-1 text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-teal-800"
            />
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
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
          <button
            type="button"
            onClick={onOpenCart}
            aria-label="Buka Keranjang"
            style={{ backgroundColor: accent }}
            className="relative flex h-8 w-8 items-center justify-center rounded-lg text-white shrink-0"
          >
            <ShoppingCart className="w-4 h-4 text-white" />
            {cartCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[15px] h-[15px] rounded-full bg-rose-700 px-0.5 text-[9px] font-mono font-semibold text-white ring-2 ring-white flex items-center justify-center tabular-nums">
                {cartCount > 99 ? '99+' : cartCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Editorial Deep Teal Hero Band */}
      <section style={{ backgroundColor: accent }} className="text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-[max(0.85rem,env(safe-area-inset-top))] md:pt-5 pb-10 space-y-6">
          {/* Mobile Compact Header Row inside Hero */}
          <div className="flex items-center justify-between gap-2 md:hidden">
            <div className="flex items-center gap-2.5 min-w-0">
              {storeConfig.logo_url && storeConfig.logo_url.trim() ? (
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white p-0.5 overflow-hidden">
                  <img
                    src={storeConfig.logo_url.trim()}
                    alt={storeConfig.logo_text}
                    className="w-full h-full object-contain"
                  />
                </div>
              ) : null}
              <span className="font-display text-lg font-bold tracking-tight truncate">
                {storeConfig.logo_text}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <PWAInstallButton variant="hero" />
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
                {cartCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] rounded-full bg-rose-700 px-1 text-[10px] font-mono font-semibold text-white ring-2 ring-[#0F4C46] flex items-center justify-center tabular-nums">
                    {cartCount > 99 ? '99+' : cartCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Top Utility Strip */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 text-xs border-b border-white/15 pb-4">
            <div className="flex items-start sm:items-center gap-2 min-w-0">
              <MapPin className="w-4 h-4 text-teal-200 shrink-0 mt-0.5 sm:mt-0" />
              <span className="text-teal-100 leading-snug break-words">
                <strong className="font-semibold text-white">
                  {storeConfig.regency_name || 'Layanan Satu Kabupaten'}
                </strong>
                {storeConfig.store_address ? ` · ${storeConfig.store_address}` : ''}
                {` · Ongkir mulai ${formatRupiah(storeConfig.base_shipping_fee_idr)} (maks. ${storeConfig.service_radius_km} km)`}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-teal-100 shrink-0">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-teal-200 shrink-0" />
                <span>
                  {operatingStatus.statusLabel} · {operatingStatus.scheduleLabel}
                </span>
              </span>
              <span aria-hidden="true" className="hidden sm:inline text-white/30">
                |
              </span>
              <span className="hidden sm:inline font-medium text-white">
                COD Tunai di Tempat
              </span>
              {waUrl && (
                <>
                  <span aria-hidden="true" className="hidden sm:inline text-white/30">
                    |
                  </span>
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 font-medium text-white hover:text-teal-200 transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>WhatsApp Toko</span>
                  </a>
                </>
              )}
            </div>
          </div>

          {/* Hero Main Grid */}
          <div className="grid lg:grid-cols-12 gap-6 lg:gap-8 items-center">
            <div className="lg:col-span-7 space-y-5">
              <div>
                <h1 className="text-2xl sm:text-4xl font-display font-bold tracking-tight leading-[1.15] [text-wrap:balance]">
                  Belanja dari Pasar Inpres, Mall, Rombengan hingga Kios Terdekat
                </h1>
                <p className="mt-2.5 text-sm text-teal-100/90 max-w-2xl leading-relaxed">
                  Pilih tujuan belanja favorit Anda di {storeConfig.regency_name || 'kota Anda'}, telusuri kategori di dalamnya, lalu bayar COD langsung di rumah.
                </p>
              </div>

              {/* Large White Search Bar */}
              <div className="space-y-2.5 max-w-2xl">
                <div ref={heroSearchRef} className="bg-white rounded-xl p-1.5 flex items-center gap-1.5 shadow-sm">
                  <Search className="w-5 h-5 text-zinc-400 ml-2.5 shrink-0" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => onSearchChange(e.target.value)}
                    placeholder={
                      activeVenue
                        ? `Cari produk di ${activeVenue.name}...`
                        : 'Cari produk Pasar Inpres, Mall, Rombengan, Mini Market, Kios...'
                    }
                    className="flex-1 min-w-0 bg-transparent px-2 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowFilters((v) => !v)}
                    aria-label="Filter dan urutkan produk"
                    aria-expanded={showFilters}
                    className={`relative flex h-9 w-9 items-center justify-center rounded-lg border transition-colors shrink-0 ${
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
                </div>

                {showFilters && (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl bg-white/15 backdrop-blur-sm p-2.5 text-xs">
                    <span className="font-semibold text-white/95 mr-1">Urutkan:</span>
                    {[
                      { id: 'featured' as const, label: 'Unggulan' },
                      { id: 'price_asc' as const, label: 'Harga Terendah' },
                      { id: 'price_desc' as const, label: 'Harga Tertinggi' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSortBy(opt.id)}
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

              {/* Quick Action Links */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-teal-100">
                <button
                  type="button"
                  onClick={onOpenCategories}
                  className="hover:text-white underline underline-offset-4"
                >
                  Jelajahi Semua Produk ({products.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onVenueChange('');
                    onCategoryChange('');
                    setSortBy('featured');
                  }}
                  className="hover:text-white underline underline-offset-4"
                >
                  Produk Unggulan
                </button>
              </div>
            </div>

            {/* Right Store Showcase Card */}
            <div className="lg:col-span-5">
              <div className="relative h-48 sm:h-64 rounded-2xl overflow-hidden border border-white/15 bg-teal-950/40">
                {showcaseImage ? (
                  <img
                    src={showcaseImage}
                    alt={storeConfig.store_name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center">
                    <ShoppingBag className="w-12 h-12 text-teal-200/70" />
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent flex items-end p-4">
                  <div className="text-xs text-white/95 min-w-0">
                    <div className="font-display font-bold text-sm truncate">
                      {activeVenue ? `${activeVenue.name} · ${storeConfig.store_name}` : storeConfig.store_name}
                    </div>
                    <div className="text-white/80 line-clamp-1 mt-0.5">
                      {activeVenue
                        ? activeVenue.subtitle
                        : storeConfig.store_address || storeConfig.regency_name}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Overlapping Unified Navigation Panel: Tujuan Belanja + Sub-Kategori */}
      <section aria-label="Tujuan dan kategori belanja" className="max-w-7xl mx-auto px-4 sm:px-6 -mt-6">
        <div className="bg-white border border-zinc-200 rounded-2xl p-4 sm:p-5 shadow-sm space-y-5">
          {/* Layer 1: Tujuan Belanja (Pasar Inpres, Mall, Rombengan, Mini Market, Kios, dll) */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="font-display text-sm sm:text-base font-bold text-zinc-900">
                  Pilih Tujuan Belanja
                </h2>
                <p className="text-xs text-zinc-500">
                  Klik lokasi tujuan untuk melihat kategori dan produk khusus di dalamnya
                </p>
              </div>
              {activeVenue ? (
                <button
                  type="button"
                  onClick={() => onVenueChange('')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-800 hover:underline whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Semua Tujuan</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenCategories}
                  className="inline-flex items-center gap-0.5 text-xs font-semibold text-teal-800 hover:underline whitespace-nowrap shrink-0"
                >
                  <span>Lihat Semua</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2.5">
              {/* Tile: Semua Tujuan */}
              <button
                type="button"
                onClick={() => handleSelectVenueTile('')}
                className={`group flex flex-col items-start text-left p-3 rounded-xl border transition-all min-h-[44px] ${
                  selectedVenue === ''
                    ? 'border-teal-800 bg-teal-50/70'
                    : 'border-zinc-200/80 bg-stone-50/50 hover:bg-stone-50 hover:border-zinc-300'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center mb-2 transition-colors ${
                    selectedVenue === ''
                      ? 'bg-teal-800 text-white'
                      : 'bg-white border border-zinc-200 text-teal-800 group-hover:border-teal-700'
                  }`}
                >
                  <Compass className="w-5 h-5" />
                </div>
                <span className="text-xs font-bold text-zinc-900 leading-tight line-clamp-1">
                  Semua Tujuan
                </span>
                <span className="text-[11px] text-zinc-500 mt-0.5 tabular-nums">
                  {venues.length} lokasi · {products.length} item
                </span>
              </button>

              {venues.map((venue) => {
                const isActive = selectedVenue === venue.slug;
                const theme = getVenueTheme(venue.icon_name);
                const catTotal = venueStats.catCounts[venue.slug] || 0;
                const prodTotal = venueStats.prodCounts[venue.slug] || 0;
                return (
                  <button
                    key={venue.id}
                    type="button"
                    onClick={() => handleSelectVenueTile(isActive ? '' : venue.slug)}
                    style={
                      isActive
                        ? {
                            backgroundColor: theme.bgSoft,
                            borderColor: theme.borderActive,
                          }
                        : undefined
                    }
                    className={`group flex flex-col items-start text-left p-3 rounded-xl border transition-all min-h-[44px] ${
                      isActive
                        ? 'shadow-xs'
                        : 'border-zinc-200/80 bg-white hover:bg-stone-50 hover:border-zinc-300'
                    }`}
                  >
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center mb-2 transition-transform duration-200 group-hover:scale-105"
                      style={
                        isActive
                          ? {
                              backgroundColor: theme.borderActive,
                              color: '#FFFFFF',
                            }
                          : {
                              backgroundImage: `linear-gradient(145deg, ${theme.from}, ${theme.to})`,
                              color: theme.ink,
                            }
                      }
                    >
                      <VenueIcon iconName={venue.icon_name} className="w-5 h-5" strokeWidth={2.1} />
                    </div>
                    <span className="text-xs font-bold text-zinc-900 leading-tight line-clamp-1">
                      {venue.name}
                    </span>
                    <span className="text-[11px] text-zinc-500 mt-0.5 tabular-nums">
                      {catTotal} kat · {prodTotal} item
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Layer 2: Sub-Kategori di dalam Tujuan yang Dipilih */}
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
              {selectedCategory && (
                <button
                  type="button"
                  onClick={() => onCategoryChange('')}
                  className="text-xs font-semibold text-teal-800 hover:underline whitespace-nowrap shrink-0"
                >
                  {activeVenue ? `Semua di ${activeVenue.name}` : 'Semua Kategori'}
                </button>
              )}
            </div>

            <div className="flex gap-3 overflow-x-auto pb-1 no-scrollbar">
              <button
                type="button"
                onClick={() => onCategoryChange('')}
                className={`group flex flex-col items-center shrink-0 w-24 sm:w-28 p-2 rounded-xl border transition-colors ${
                  selectedCategory === ''
                    ? 'border-teal-800 bg-teal-50/70'
                    : 'border-transparent hover:bg-stone-50'
                }`}
              >
                <div
                  className={`w-12 h-12 rounded-2xl border overflow-hidden flex items-center justify-center mb-1.5 transition-colors ${
                    selectedCategory === ''
                      ? 'bg-teal-50 border-teal-700'
                      : 'bg-stone-100 border-zinc-200 group-hover:border-teal-700'
                  }`}
                >
                  {activeVenue ? (
                    <VenueIcon
                      iconName={activeVenue.icon_name}
                      className="w-5 h-5 text-teal-800"
                    />
                  ) : (
                    <ShoppingBag className="w-5 h-5 text-teal-800" />
                  )}
                </div>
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
                const categorySampleImg = products.find(
                  (p) => p.category_id === cat.id && p.image_url
                )?.image_url;
                const catCount = products.filter((p) => p.category_id === cat.id).length;
                const catVenueName = venueNameMap[resolveCategoryVenueSlug(cat)];
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => onCategoryChange(active ? '' : cat.slug)}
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
                      {categorySampleImg ? (
                        <img
                          src={categorySampleImg}
                          alt={cat.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <CategoryIcon iconName={cat.icon_name} className="w-5 h-5 text-teal-800" />
                      )}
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

      {/* Main Content Sections */}
      <div className="mx-auto max-w-7xl px-4 sm:px-6 space-y-8 mt-6">
        {/* COD & Route Shipping Trust Strip */}
        <section className="rounded-xl bg-white border border-zinc-200 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-zinc-700">
          <div className="flex items-center gap-2 font-semibold text-zinc-900">
            <Truck className="w-4 h-4 text-teal-800 shrink-0" />
            <span>Ongkir dihitung dari jarak rute jalan toko ke titik pin rumah Anda</span>
          </div>
          <span className="text-zinc-500 tabular-nums">
            Tarif dasar mulai {formatRupiah(storeConfig.base_shipping_fee_idr)} · Bayar tunai COD saat barang tiba
          </span>
        </section>

        {/* Loading / Error / Empty States */}
        {loading ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-64 rounded-xl bg-white border border-zinc-200 animate-pulse"
              />
            ))}
          </div>
        ) : error ? (
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-5 text-sm text-rose-800">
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
            {(selectedVenue || selectedCategory || searchQuery) && (
              <button
                type="button"
                onClick={() => {
                  onVenueChange('');
                  onCategoryChange('');
                  onSearchChange('');
                }}
                className="mt-4 rounded-lg bg-teal-800 hover:bg-teal-900 px-4 py-2 text-xs font-semibold text-white min-h-[40px]"
              >
                Tampilkan Semua Tujuan &amp; Produk
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Section 1: Produk Unggulan (hanya saat melihat Semua Tujuan tanpa filter/pencarian) */}
            {!selectedVenue && !selectedCategory && !searchQuery && (
              <section>
                <div className="flex items-center justify-between mb-4">
                  <h2 className="font-display text-lg sm:text-xl font-bold text-zinc-900 tracking-tight">
                    Belanja Harian &amp; Unggulan
                  </h2>
                  <button
                    type="button"
                    onClick={onOpenCategories}
                    className="inline-flex items-center gap-0.5 text-xs sm:text-sm font-semibold text-teal-800 hover:underline"
                  >
                    <span>Lihat Semua</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-5">
                  {displayFeatured.map((p) => (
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
              </section>
            )}

            {/* Section 2: Produk Sesuai Tujuan / Kategori / Semua Produk */}
            <section ref={catalogSectionRef}>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="font-display text-lg sm:text-xl font-bold text-zinc-900 tracking-tight">
                    {activeVenue
                      ? activeCategoryObj
                        ? `${activeVenue.name} · ${activeCategoryObj.name} (${filteredProducts.length})`
                        : `Produk di ${activeVenue.name} (${filteredProducts.length})`
                      : activeCategoryObj
                      ? `${activeCategoryObj.name} (${filteredProducts.length})`
                      : searchQuery
                      ? `Hasil Pencarian (${filteredProducts.length})`
                      : 'Semua Produk Toko'}
                  </h2>
                  {activeVenue && (
                    <p className="text-xs text-zinc-500 mt-0.5">
                      {activeVenue.subtitle} · Pilih kategori di atas untuk mempersempit pilihan
                    </p>
                  )}
                </div>

                {(selectedVenue || selectedCategory || searchQuery) && (
                  <button
                    type="button"
                    onClick={() => {
                      onVenueChange('');
                      onCategoryChange('');
                      onSearchChange('');
                    }}
                    className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-stone-50 whitespace-nowrap shrink-0"
                  >
                    Reset Filter
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-5">
                {filteredProducts.map((p) => (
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
            </section>
          </>
        )}
      </div>
    </div>
  );
};
