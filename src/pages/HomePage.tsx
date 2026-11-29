import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  Clock,
  Drumstick,
  Egg,
  Flame,
  Leaf,
  MapPin,
  MessageCircle,
  Package,
  Search,
  ShoppingBag,
  ShoppingCart,
  SlidersHorizontal,
  Truck,
  Wheat,
} from 'lucide-react';
import { Category, Order, Product, PublicStoreConfig } from '../types/marketplace';
import { ProductCard } from '../components/ProductCard';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { BuyerOrderNotifications } from '../components/BuyerOrderNotifications';
import {
  buildWhatsAppLink,
  formatRupiah,
  getStoreOperatingStatus,
} from '../lib/format';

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
  const cls = 'w-6 h-6 text-teal-800';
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

  const accent = storeConfig.primary_color || '#0F4C46';

  // Sticky bar hanya muncul setelah kotak pencarian besar di hero ter-scroll keluar layar
  const heroSearchRef = useRef<HTMLDivElement>(null);
  const [showStickyBar, setShowStickyBar] = useState(false);

  useEffect(() => {
    const el = heroSearchRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        // true hanya jika kotak pencarian sudah lewat di sisi ATAS layar
        setShowStickyBar(!entry.isIntersecting && entry.boundingClientRect.top < 0);
      },
      { threshold: 0 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const sortedProducts = [...products].sort((a, b) => {
    if (sortBy === 'price_asc') return a.price_idr - b.price_idr;
    if (sortBy === 'price_desc') return b.price_idr - a.price_idr;
    return Number(b.is_featured) - Number(a.is_featured);
  });

  const featuredProducts = sortedProducts.filter((p) => p.is_featured);
  const displayFeatured =
    featuredProducts.length > 0 ? featuredProducts : sortedProducts.slice(0, 4);
  const operatingStatus = getStoreOperatingStatus(storeConfig);
  const waUrl = buildWhatsAppLink(
    storeConfig.whatsapp_number,
    `Halo ${storeConfig.store_name}, saya ingin bertanya mengenai produk & pengantaran COD.`
  );
  const showcaseImage =
    storeConfig.logo_url?.trim() ||
    displayFeatured[0]?.image_url ||
    sortedProducts[0]?.image_url ||
    '';

  return (
    <div className="pb-28 md:pb-14">
      {/* Mobile Sticky Header on Scroll (Boundary at Search Box) */}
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
            {storeConfig.store_name}
          </span>
        </div>

        <div className="flex-1 min-w-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Cari..."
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

      {/* Marketplace-New Editorial Deep Teal Hero Band */}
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

          {/* Top Utility Strip: Delivery Region, Operating Status & COD */}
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
                <span
                  className={`inline-block h-1.5 w-1.5 rounded-full ${
                    operatingStatus.isOpen ? 'bg-emerald-300' : 'bg-rose-300'
                  }`}
                />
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

          {/* Hero Main Grid: Search-first left + Kiosk showcase right */}
          <div className="grid lg:grid-cols-12 gap-6 lg:gap-8 items-center">
            <div className="lg:col-span-7 space-y-5">
              <div>
                <h1 className="text-2xl sm:text-4xl font-display font-bold tracking-tight leading-[1.15] [text-wrap:balance]">
                  Belanja Harian Stok Toko Cepat &amp; Bayar COD di Tempat
                </h1>
                <p className="mt-2.5 text-sm text-teal-100/90 max-w-2xl leading-relaxed">
                  Kebutuhan dapur dan harian pilihan langsung dari {storeConfig.store_name}, diantar ke titik pin rumah Anda dengan ongkir rute transparan.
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
                    placeholder={`Cari produk ${storeConfig.store_name}...`}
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
                  Lihat Semua Produk ({products.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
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
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent flex items-end p-4">
                  <div className="text-xs text-white/95 min-w-0">
                    <div className="font-display font-bold text-sm truncate">
                      {storeConfig.store_name}
                    </div>
                    <div className="text-white/80 line-clamp-1 mt-0.5">
                      {storeConfig.store_address || storeConfig.regency_name}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Overlapping White Category Tile Strip */}
      <section aria-label="Kategori produk" className="max-w-7xl mx-auto px-4 sm:px-6 -mt-6">
        <div className="bg-white border border-zinc-200 rounded-2xl p-4 sm:p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-sm font-bold text-zinc-900">
              Kategori Belanja
            </h2>
            <button
              type="button"
              onClick={onOpenCategories}
              className="inline-flex items-center gap-0.5 text-xs font-semibold text-teal-800 hover:underline"
            >
              <span>Lihat Semua</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex gap-3 overflow-x-auto pb-1 no-scrollbar">
            <button
              type="button"
              onClick={() => onCategoryChange('')}
              className={`group flex flex-col items-center shrink-0 w-20 sm:w-24 p-2 rounded-xl border transition-colors ${
                selectedCategory === ''
                  ? 'border-teal-800 bg-teal-50/70'
                  : 'border-transparent hover:bg-stone-50'
              }`}
            >
              <div
                className={`w-14 h-14 rounded-2xl border overflow-hidden flex items-center justify-center mb-1.5 transition-colors ${
                  selectedCategory === ''
                    ? 'bg-teal-50 border-teal-700'
                    : 'bg-stone-100 border-zinc-200 group-hover:border-teal-700'
                }`}
              >
                <ShoppingBag className="w-6 h-6 text-teal-800" />
              </div>
              <span className="text-xs font-semibold text-zinc-900 text-center leading-tight">
                Semua
              </span>
              <span className="text-[11px] text-zinc-400 mt-0.5 tabular-nums">
                {products.length} item
              </span>
            </button>

            {categories.map((cat) => {
              const active = selectedCategory === cat.slug;
              const categorySampleImg = products.find(
                (p) => p.category_id === cat.id && p.image_url
              )?.image_url;
              const catCount = products.filter((p) => p.category_id === cat.id).length;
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
                    className={`w-14 h-14 rounded-2xl border overflow-hidden flex items-center justify-center mb-1.5 transition-colors ${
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
                      renderCategoryIcon(cat.icon_name)
                    )}
                  </div>
                  <span className="text-xs font-semibold text-zinc-900 text-center leading-tight line-clamp-2">
                    {cat.name}
                  </span>
                  <span className="text-[11px] text-zinc-400 mt-0.5 tabular-nums">
                    {catCount} item
                  </span>
                </button>
              );
            })}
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
        ) : sortedProducts.length === 0 ? (
          <div className="rounded-xl bg-white border border-zinc-200 p-8 text-center">
            <p className="font-display text-base font-bold text-zinc-900">
              Produk tidak ditemukan
            </p>
            <p className="mt-1 text-sm text-zinc-500">
              Coba ubah kata kunci pencarian atau pilih kategori lain.
            </p>
            {(selectedCategory || searchQuery) && (
              <button
                type="button"
                onClick={() => {
                  onCategoryChange('');
                  onSearchChange('');
                }}
                className="mt-4 rounded-lg bg-teal-800 hover:bg-teal-900 px-4 py-2 text-xs font-semibold text-white min-h-[40px]"
              >
                Tampilkan Semua Produk
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Section 1: Produk Unggulan */}
            {!selectedCategory && !searchQuery && (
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

            {/* Section 2: Produk Terbaru / Hasil Pencarian */}
            <section>
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-display text-lg sm:text-xl font-bold text-zinc-900 tracking-tight">
                  {selectedCategory || searchQuery
                    ? `Hasil Produk (${sortedProducts.length})`
                    : 'Semua Produk Toko'}
                </h2>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-5">
                {sortedProducts.map((p) => (
                  <ProductCard
                    key={p.id}
                    product={p}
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
