import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  Clock,
  Drumstick,
  Egg,
  Flame,
  Leaf,
  MapPin,
  Package,
  Search,
  ShoppingBag,
  ShoppingCart,
  Truck,
  Wheat,
} from 'lucide-react';
import { Category, Order, Product, PublicStoreConfig } from '../types/marketplace';
import { ProductCard } from '../components/ProductCard';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { BuyerOrderNotifications } from '../components/BuyerOrderNotifications';
import { getStoreOperatingStatus } from '../lib/format';

interface HomePageProps {
  storeConfig: PublicStoreConfig;
  categories: Category[];
  products: Product[];
  loading: boolean;
  error: string | null;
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
  onCategoryChange: (slug: string) => void;
  onSelectProduct: (p: Product) => void;
  onAddToCart: (p: Product) => void;
  onChangeCartQty: (productId: string, qty: number) => void;
  onOpenCart: () => void;
  onOpenCategories: () => void;
}

function renderCategoryIcon(iconName: string) {
  const cls = 'w-6 h-6 text-[#EA580C]';
  switch (iconName) {
    case 'wheat':
      return <Wheat className={cls} />;
    case 'drumstick':
      return <Drumstick className={cls} />;
    case 'leaf':
      return <Leaf className={cls} />;
    case 'flame':
      return <Flame className={cls} />;
    case 'egg':
      return <Egg className={cls} />;
    default:
      return <Package className={cls} />;
  }
}

const FilterSliderIcon: React.FC<{ active?: boolean; className?: string }> = ({
  active,
  className = 'w-5 h-5',
}) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M4 7h4m5 0h7M4 12h10m5 0h1M4 17h3m5 0h8"
      stroke="currentColor"
      strokeWidth={active ? 2.1 : 1.85}
      strokeLinecap="round"
    />
    <circle
      cx="10.5"
      cy="7"
      r="2.25"
      fill="currentColor"
      fillOpacity={active ? 0.25 : 0.14}
      stroke="currentColor"
      strokeWidth={active ? 2.1 : 1.85}
    />
    <circle
      cx="16.5"
      cy="12"
      r="2.25"
      fill="currentColor"
      fillOpacity={active ? 0.25 : 0.14}
      stroke="currentColor"
      strokeWidth={active ? 2.1 : 1.85}
    />
    <circle
      cx="9.5"
      cy="17"
      r="2.25"
      fill="currentColor"
      fillOpacity={active ? 0.25 : 0.14}
      stroke="currentColor"
      strokeWidth={active ? 2.1 : 1.85}
    />
  </svg>
);

export const HomePage: React.FC<HomePageProps> = ({
  storeConfig,
  categories,
  products,
  loading,
  error,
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
  onCategoryChange,
  onSelectProduct,
  onAddToCart,
  onChangeCartQty,
  onOpenCart,
  onOpenCategories,
}) => {
  const [showFilters, setShowFilters] = useState(false);
  const [sortBy, setSortBy] = useState<'featured' | 'price_asc' | 'price_desc'>('featured');
  const [isSearchStuck, setIsSearchStuck] = useState(false);
  const stickySentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const checkStuck = () => {
      const el = stickySentinelRef.current;
      if (!el) return;
      const topThreshold = window.innerWidth >= 768 ? 69 : 1;
      setIsSearchStuck(el.getBoundingClientRect().top <= topThreshold);
    };
    checkStuck();
    window.addEventListener('scroll', checkStuck, { passive: true });
    window.addEventListener('resize', checkStuck, { passive: true });
    return () => {
      window.removeEventListener('scroll', checkStuck);
      window.removeEventListener('resize', checkStuck);
    };
  }, []);

  const sortedProducts = [...products].sort((a, b) => {
    if (sortBy === 'price_asc') return a.price_idr - b.price_idr;
    if (sortBy === 'price_desc') return b.price_idr - a.price_idr;
    return Number(b.is_featured) - Number(a.is_featured);
  });

  const featuredProducts = sortedProducts.filter((p) => p.is_featured);
  const displayFeatured = featuredProducts.length > 0 ? featuredProducts : sortedProducts.slice(0, 4);
  const operatingStatus = getStoreOperatingStatus(storeConfig);

  return (
    <div className="pb-28 md:pb-12">
      {/* Upper Orange Marketplace Info Header (scrolls naturally) */}
      <section
        style={{ backgroundColor: storeConfig.primary_color || '#EA580C' }}
        className="text-white pt-[max(0.85rem,env(safe-area-inset-top))] md:pt-4 pb-2 px-3.5 sm:px-4 md:px-6"
      >
        <div className="mx-auto max-w-7xl space-y-2.5">
          {/* Mobile compact brand row */}
          <div className="flex items-center justify-between gap-2 md:hidden">
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 backdrop-blur-sm overflow-hidden">
                {storeConfig.logo_url && storeConfig.logo_url.trim() ? (
                  <img
                    src={storeConfig.logo_url.trim()}
                    alt={storeConfig.logo_text}
                    className="w-full h-full object-contain bg-white p-0.5"
                  />
                ) : (
                  <ShoppingBag className="w-5 h-5 text-amber-200" />
                )}
              </div>
              <span className="font-display text-lg font-extrabold tracking-tight truncate">
                {storeConfig.logo_text}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <PWAInstallButton variant="header" />
              <BuyerOrderNotifications
                orders={orders}
                seenSignatures={seenOrderSignatures}
                accentColor={storeConfig.primary_color || '#EA580C'}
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
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] rounded-full bg-slate-900 px-1 text-[10px] font-bold text-white ring-2 ring-[#EA580C] flex items-center justify-center tabular-nums">
                    {cartCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Store Service Regency, Operating Schedule & COD Info */}
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-1.5 sm:gap-2 text-xs sm:text-sm text-white/90">
            <div className="flex items-start sm:items-center gap-1.5 min-w-0">
              <MapPin className="w-4 h-4 shrink-0 text-yellow-300 mt-0.5 sm:mt-0" />
              <span className="font-medium leading-snug break-words">
                {storeConfig.regency_name || 'Layanan Satu Kabupaten'}
                {storeConfig.store_address ? ` · ${storeConfig.store_address}` : ''}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-white/90 leading-snug">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-yellow-300 shrink-0" />
                <span
                  className={`inline-block h-1.5 w-1.5 rounded-full ${
                    operatingStatus.isOpen ? 'bg-emerald-300' : 'bg-rose-300'
                  }`}
                />
                <span>
                  {operatingStatus.statusLabel} · {operatingStatus.scheduleLabel}
                </span>
              </span>
              <span className="hidden sm:inline text-white/50">·</span>
              <span className="text-white/85">
                COD · Radius maks. {storeConfig.service_radius_km} km
              </span>
            </div>
          </div>
        </div>
      </section>

      <div ref={stickySentinelRef} className="h-0 w-full" aria-hidden="true" />

      {/* Sticky Top Bar tepat di Pencarian & Filter (tetap diam saat di-scroll) */}
      <div
        style={{ backgroundColor: storeConfig.primary_color || '#EA580C' }}
        className={`sticky top-0 md:top-[68px] z-30 md:z-20 text-white px-3.5 sm:px-4 md:px-6 pb-3.5 transition-shadow ${
          isSearchStuck
            ? 'pt-[max(0.625rem,env(safe-area-inset-top))] md:pt-3 shadow-md'
            : 'pt-2 md:pt-2.5'
        }`}
      >
        <div className="mx-auto max-w-7xl space-y-2.5">
          {/* Search Input + Attached Filter SVG Icon */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={`Cari produk ${storeConfig.store_name} sekarang...`}
                className="w-full h-11 rounded-xl bg-white pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm focus:outline-none focus:ring-2 focus:ring-yellow-300"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              aria-label="Filter dan urutkan produk"
              aria-expanded={showFilters}
              className={`relative flex h-11 w-11 items-center justify-center rounded-xl shadow-sm shrink-0 transition-all active:scale-95 ${
                showFilters || sortBy !== 'featured'
                  ? 'bg-orange-50 text-[#EA580C] ring-2 ring-amber-300'
                  : 'bg-white text-[#EA580C] hover:bg-orange-50'
              }`}
            >
              <FilterSliderIcon active={showFilters || sortBy !== 'featured'} />
              {sortBy !== 'featured' && (
                <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[#EA580C] ring-2 ring-white" />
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
                      ? 'bg-white text-slate-900'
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

      <div className="mx-auto max-w-7xl px-3.5 sm:px-4 md:px-6 space-y-7 sm:space-y-8 mt-5">
        {/* Horizontal Category Tiles (matching InstantMart card tiles) */}
        <section aria-label="Kategori produk">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-slate-800 tracking-wide">
              Kategori Belanja
            </h2>
            <button
              type="button"
              onClick={onOpenCategories}
              className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#C2410C] hover:underline"
            >
              <span>Lihat Semua</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex gap-3 overflow-x-auto pb-2 no-scrollbar">
            <button
              type="button"
              onClick={() => onCategoryChange('')}
              className={`flex flex-col items-center shrink-0 w-20 p-2 rounded-xl border transition-colors ${
                selectedCategory === ''
                  ? 'border-[#EA580C] bg-orange-50/80'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-orange-50">
                <ShoppingBag className="w-5 h-5 text-[#EA580C]" />
              </div>
              <span className="mt-1.5 text-[11px] font-semibold text-slate-800 text-center leading-tight">
                Semua
              </span>
            </button>

            {categories.map((cat) => {
              const active = selectedCategory === cat.slug;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onCategoryChange(active ? '' : cat.slug)}
                  className={`flex flex-col items-center shrink-0 w-24 p-2 rounded-xl border transition-colors ${
                    active
                      ? 'border-[#EA580C] bg-orange-50/80'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-orange-50/60">
                    {renderCategoryIcon(cat.icon_name)}
                  </div>
                  <span className="mt-1.5 text-[11px] font-semibold text-slate-800 text-center leading-tight line-clamp-2">
                    {cat.name}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* COD & Route Shipping Trust Strip */}
        <section className="rounded-xl bg-white border border-slate-200/80 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-700">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <Truck className="w-4 h-4 text-[#EA580C] shrink-0" />
            <span>Ongkir dihitung dari jarak rute jalan toko ke titik pin rumah Anda</span>
          </div>
          <span className="text-slate-500">
            Tarif dasar mulai Rp{storeConfig.base_shipping_fee_idr.toLocaleString('id-ID')} · Bayar tunai COD saat barang tiba
          </span>
        </section>

        {/* Loading / Error / Empty States */}
        {loading ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-64 rounded-xl bg-white border border-slate-200 animate-pulse"
              />
            ))}
          </div>
        ) : error ? (
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-5 text-sm text-rose-800">
            {error}
          </div>
        ) : sortedProducts.length === 0 ? (
          <div className="rounded-xl bg-white border border-slate-200 p-8 text-center">
            <p className="text-base font-semibold text-slate-900">
              Produk tidak ditemukan
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Coba ubah kata kunci pencarian atau pilih kategori lain.
            </p>
            {(selectedCategory || searchQuery) && (
              <button
                type="button"
                onClick={() => {
                  onCategoryChange('');
                  onSearchChange('');
                }}
                className="mt-4 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white min-h-[40px]"
              >
                Tampilkan Semua Produk
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Section 1: Produk Unggulan (only when no active search/filter) */}
            {!selectedCategory && !searchQuery && (
              <section>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-base font-extrabold text-slate-900 tracking-tight">
                    Belanja Mingguan & Unggulan
                  </h2>
                  <button
                    type="button"
                    onClick={onOpenCategories}
                    className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#C2410C] hover:underline"
                  >
                    <span>Lihat Semua</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4 md:gap-5">
                  {displayFeatured.map((p) => (
                    <ProductCard
                      key={p.id}
                      product={p}
                      cartQuantity={cartQuantities[p.id] || 0}
                      primaryColor={storeConfig.primary_color}
                      onSelect={onSelectProduct}
                      onAdd={onAddToCart}
                      onChangeQty={onChangeCartQty}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* Section 2: Produk Terbaru / Hasil Pencarian */}
            <section>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-base font-extrabold text-slate-900 tracking-tight">
                  {selectedCategory || searchQuery
                    ? `Hasil Produk (${sortedProducts.length})`
                    : 'Produk Terbaru'}
                </h2>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4 md:gap-5">
                {sortedProducts.map((p) => (
                  <ProductCard
                    key={p.id}
                    product={p}
                    cartQuantity={cartQuantities[p.id] || 0}
                    primaryColor={storeConfig.primary_color}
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
