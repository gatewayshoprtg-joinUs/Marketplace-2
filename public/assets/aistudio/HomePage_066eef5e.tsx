import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronRight,
  Clock,
  MapPin,
  MessageCircle,
  RefreshCw,
  Route,
  Search,
  SearchX,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import { Category, Order, Product, PublicStoreConfig } from '../types/marketplace';
import { ProductCard } from '../components/ProductCard';
import { CategoryTile } from '../components/CategoryIcon';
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
  /** Seluruh katalog (tanpa filter) — untuk jumlah item & thumbnail kategori. */
  products: Product[];
  /** Katalog setelah pencarian + kategori diterapkan. */
  visibleProducts: Product[];
  loading: boolean;
  error: string | null;
  onRetry?: () => void;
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

type SortKey = 'featured' | 'price_asc' | 'price_desc';

const SORT_OPTIONS: { id: SortKey; label: string }[] = [
  { id: 'featured', label: 'Unggulan' },
  { id: 'price_asc', label: 'Termurah' },
  { id: 'price_desc', label: 'Termahal' },
];

const TRUST_ITEMS = [
  { Icon: Wallet, title: 'Bayar tunai (COD)', text: 'Bayar saat barang tiba di rumah' },
  { Icon: Route, title: 'Ongkir sesuai rute', text: 'Dihitung dari jarak jalan sebenarnya' },
  { Icon: Sparkles, title: 'Stok segar harian', text: 'Langsung dari toko di kabupaten Anda' },
];

const SearchField: React.FC<{
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  className?: string;
  inputClassName?: string;
}> = ({ value, onChange, placeholder, className = '', inputClassName = '' }) => (
  <div className={`relative flex items-center ${className}`}>
    <Search className="pointer-events-none absolute left-3.5 h-[18px] w-[18px] text-zinc-400" />
    <input
      type="text"
      inputMode="search"
      enterKeyHint="search"
      autoComplete="off"
      aria-label="Cari produk"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className={`w-full bg-transparent pl-10 pr-9 text-zinc-900 placeholder:text-zinc-400 focus:outline-none ${inputClassName}`}
    />
    {value && (
      <button
        type="button"
        aria-label="Hapus pencarian"
        onClick={() => onChange('')}
        className="absolute right-2 flex h-6 w-6 items-center justify-center rounded-full bg-zinc-200/80 text-zinc-600 hover:bg-zinc-300"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    )}
  </div>
);

export const HomePage: React.FC<HomePageProps> = ({
  storeConfig,
  categories,
  products,
  visibleProducts,
  loading,
  error,
  onRetry,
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
  const [sortBy, setSortBy] = useState<SortKey>('featured');
  const accent = storeConfig.primary_color || '#0F4C46';

  // Bilah lengket (HP) muncul setelah kotak cari di hero tergulir ke atas layar
  const heroSearchRef = useRef<HTMLDivElement>(null);
  const [showStickyBar, setShowStickyBar] = useState(false);
  useEffect(() => {
    const el = heroSearchRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => setShowStickyBar(!entry.isIntersecting && entry.boundingClientRect.top < 0),
      { threshold: 0 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const iconByCategoryId = useMemo(() => {
    const map: Record<string, string> = {};
    categories.forEach((c) => {
      map[c.id] = c.icon_name;
    });
    return map;
  }, [categories]);

  const sortedProducts = useMemo(
    () =>
      [...visibleProducts].sort((a, b) => {
        if (sortBy === 'price_asc') return a.price_idr - b.price_idr;
        if (sortBy === 'price_desc') return b.price_idr - a.price_idr;
        return Number(b.is_featured) - Number(a.is_featured);
      }),
    [visibleProducts, sortBy]
  );

  const featuredAll = useMemo(() => products.filter((p) => p.is_featured), [products]);
  const displayFeatured = (featuredAll.length > 0 ? featuredAll : products).slice(0, 4);
  const showcase = (featuredAll.length > 0 ? featuredAll : products).filter((p) => p.image_url).slice(0, 3);
  const isFiltering = Boolean(selectedCategory || searchQuery.trim());

  const operatingStatus = getStoreOperatingStatus(storeConfig);
  const waUrl = buildWhatsAppLink(
    storeConfig.whatsapp_number,
    `Halo ${storeConfig.store_name}, saya ingin bertanya mengenai produk & pengantaran COD.`
  );

  const scrollToFeatured = () => {
    onCategoryChange('');
    onSearchChange('');
    setSortBy('featured');
    window.setTimeout(
      () => document.getElementById('featured')?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
      60
    );
  };

  const renderCard = (p: Product) => (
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
  );

  const cartButtonBadge = cartCount > 0 && (
    <span
      key={cartCount}
      className="absolute -right-1 -top-1 flex h-[17px] min-w-[17px] animate-bump items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[10px] font-semibold text-white ring-2 ring-white tabular-nums"
    >
      {cartCount > 99 ? '99+' : cartCount}
    </span>
  );

  return (
    <div className="pb-32 md:pb-14">
      {/* ===== Bilah lengket HP ===== */}
      <div
        aria-hidden={!showStickyBar}
        className={`fixed inset-x-0 top-0 z-40 flex items-center gap-2.5 border-b border-black/[0.06] bg-white/80 backdrop-blur-xl backdrop-saturate-150 px-3.5 pb-2.5 pt-[max(0.6rem,env(safe-area-inset-top))] shadow-[0_10px_30px_-18px_rgba(13,36,33,0.5)] md:hidden no-print transition-transform duration-300 ${
          showStickyBar ? 'translate-y-0' : '-translate-y-full pointer-events-none'
        }`}
      >
        <div className="flex h-10 min-w-0 flex-1 items-center rounded-full bg-black/[0.05]">
          <SearchField
            value={searchQuery}
            onChange={onSearchChange}
            placeholder="Cari produk..."
            className="w-full"
            inputClassName="py-2 text-sm"
          />
        </div>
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
          aria-label={`Buka keranjang, ${cartCount} barang`}
          tabIndex={showStickyBar ? 0 : -1}
          className="btn-brand relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
        >
          <ShoppingCart className="h-[18px] w-[18px]" />
          {cartButtonBadge}
        </button>
      </div>

      {/* ===== Hero ===== */}
      <section className="hero-surface relative overflow-hidden rounded-b-[2rem] text-white md:rounded-b-[2.5rem]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full border border-white/10"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-8 -top-8 h-44 w-44 rounded-full border border-white/10"
        />
        <div className="relative mx-auto max-w-7xl space-y-6 px-4 pb-14 pt-[max(0.9rem,env(safe-area-inset-top))] sm:px-6 md:pt-6">
          {/* Baris merek (HP) */}
          <div className="flex items-center justify-between gap-2 md:hidden">
            <div className="flex min-w-0 items-center gap-2.5">
              {storeConfig.logo_url?.trim() ? (
                <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white p-0.5 shadow-lg">
                  <img src={storeConfig.logo_url.trim()} alt="" className="h-full w-full object-contain" />
                </span>
              ) : (
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25">
                  <ShoppingBag className="h-5 w-5" />
                </span>
              )}
              <span className="truncate font-display text-lg font-extrabold tracking-tight">
                {storeConfig.logo_text}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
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
                aria-label={`Buka keranjang, ${cartCount} barang`}
                className="relative flex h-10 w-10 items-center justify-center rounded-full bg-white/15 ring-1 ring-white/20 backdrop-blur-md transition-colors hover:bg-white/25"
              >
                <ShoppingCart className="h-5 w-5" />
                {cartButtonBadge}
              </button>
            </div>
          </div>

          {/* Info toko */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="glass-dark inline-flex max-w-full items-center gap-1.5 rounded-full py-1.5 pl-2.5 pr-3">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-200" />
              <span className="truncate font-semibold">{storeConfig.regency_name || 'Layanan Satu Kabupaten'}</span>
            </span>
            <span className="glass-dark inline-flex items-center gap-1.5 rounded-full py-1.5 pl-2.5 pr-3">
              <span className="relative flex h-2 w-2">
                {operatingStatus.isOpen && (
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-300 opacity-70" />
                )}
                <span
                  className={`relative inline-flex h-2 w-2 rounded-full ${
                    operatingStatus.isOpen ? 'bg-emerald-300' : 'bg-rose-300'
                  }`}
                />
              </span>
              <Clock className="h-3.5 w-3.5 shrink-0 text-white/70" />
              <span className="font-semibold">{operatingStatus.statusLabel}</span>
              <span className="hidden text-white/70 sm:inline">{operatingStatus.scheduleLabel}</span>
            </span>
            {waUrl && (
              <a
                href={waUrl}
                target="_blank"
                rel="noreferrer"
                className="glass-dark inline-flex items-center gap-1.5 rounded-full py-1.5 pl-2.5 pr-3 font-semibold transition-colors hover:bg-white/20"
              >
                <MessageCircle className="h-3.5 w-3.5 shrink-0 text-emerald-200" />
                WhatsApp toko
              </a>
            )}
          </div>

          <div className="grid items-center gap-8 lg:grid-cols-12">
            <div className="animate-rise-in space-y-5 lg:col-span-7">
              <div>
                <h1 className="font-display text-[1.7rem] font-extrabold leading-[1.12] tracking-tight [text-wrap:balance] sm:text-5xl">
                  Belanja dapur hari ini, bayar saat barang tiba
                </h1>
                <p className="mt-3 max-w-xl text-sm leading-relaxed text-white/80 sm:text-base">
                  Pesan dari {storeConfig.store_name}, diantar ke titik pin rumah Anda. Ongkir mulai{' '}
                  {formatRupiah(storeConfig.base_shipping_fee_idr)}, maksimal {storeConfig.service_radius_km} km.
                </p>
              </div>

              <div
                ref={heroSearchRef}
                className="flex max-w-xl items-center rounded-2xl bg-white p-1.5 shadow-[0_20px_40px_-18px_rgba(0,0,0,0.55)]"
              >
                <SearchField
                  value={searchQuery}
                  onChange={onSearchChange}
                  placeholder={`Cari di ${storeConfig.store_name}...`}
                  className="min-w-0 flex-1"
                  inputClassName="py-3 text-[15px]"
                />
                <button
                  type="button"
                  onClick={onOpenCategories}
                  className="btn-brand hidden min-h-[44px] shrink-0 items-center rounded-xl px-5 text-sm font-semibold sm:inline-flex"
                >
                  Semua produk
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-semibold text-white/90">
                <button type="button" onClick={onOpenCategories} className="inline-flex items-center gap-1 hover:text-white sm:hidden">
                  Lihat semua produk ({products.length})
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button type="button" onClick={scrollToFeatured} className="inline-flex items-center gap-1.5 hover:text-white">
                  <Sparkles className="h-4 w-4 text-amber-300" />
                  Lihat produk unggulan
                </button>
              </div>
            </div>

            {/* Tumpukan thumbnail */}
            <div className="lg:col-span-5">
              {showcase.length > 0 ? (
                <div className="relative mx-auto h-64 max-w-md sm:h-80">
                  <button
                    type="button"
                    onClick={() => onSelectProduct(showcase[0])}
                    aria-label={`Lihat ${showcase[0].name}`}
                    className="group absolute inset-y-0 left-0 right-12 overflow-hidden rounded-[1.75rem] shadow-[0_30px_60px_-24px_rgba(0,0,0,0.65)] ring-4 ring-white/20 sm:right-16"
                  >
                    <img
                      src={showcase[0].image_url}
                      alt={showcase[0].name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition duration-700 group-hover:scale-105"
                    />
                    <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                    <span className="glass-dark absolute inset-x-3 bottom-3 flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5 text-left">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-bold">{showcase[0].name}</span>
                        <span className="text-xs text-white/75">per {showcase[0].unit}</span>
                      </span>
                      <span className="shrink-0 text-base font-extrabold tabular-nums">
                        {formatRupiah(showcase[0].price_idr)}
                      </span>
                    </span>
                  </button>
                  {showcase.slice(1).map((p, i) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onSelectProduct(p)}
                      aria-label={`Lihat ${p.name}`}
                      className={`absolute right-0 h-20 w-20 overflow-hidden rounded-2xl shadow-[0_18px_34px_-14px_rgba(0,0,0,0.6)] ring-4 ring-white transition-transform hover:scale-105 sm:h-28 sm:w-28 ${
                        i === 0 ? 'top-3 rotate-6' : 'top-36 hidden -rotate-3 sm:block'
                      }`}
                    >
                      <img src={p.image_url} alt={p.name} referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              ) : (
                <div className="mx-auto flex h-56 max-w-md items-center justify-center rounded-[1.75rem] bg-white/10 ring-1 ring-white/20">
                  <ShoppingBag className="h-14 w-14 text-white/60" />
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ===== Kategori ===== */}
      <section aria-label="Kategori produk" className="relative z-10 mx-auto -mt-8 max-w-7xl px-4 sm:px-6">
        <div className="rounded-3xl bg-white p-4 shadow-lift ring-1 ring-black/[0.04] sm:p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-zinc-900">Belanja per kategori</h2>
            <button
              type="button"
              onClick={onOpenCategories}
              className="inline-flex items-center gap-0.5 text-xs font-semibold text-brand hover:underline"
            >
              Lihat semua
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <div className="no-scrollbar -mx-1 flex gap-2.5 overflow-x-auto px-1 pb-1">
            <button
              type="button"
              onClick={() => onCategoryChange('')}
              aria-pressed={selectedCategory === ''}
              className={`flex w-[5.25rem] shrink-0 flex-col items-center rounded-2xl p-2.5 transition-all sm:w-24 ${
                selectedCategory === '' ? 'bg-brand-soft ring-2 ring-brand/70' : 'hover:bg-black/[0.03]'
              }`}
            >
              <span className="mb-1.5 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-grad text-white shadow-brand">
                <ShoppingBag className="h-6 w-6" />
              </span>
              <span className="text-xs font-bold text-zinc-900">Semua</span>
              <span className="mt-0.5 text-[11px] text-zinc-400 tabular-nums">{products.length} item</span>
            </button>

            {categories.map((cat) => {
              const active = selectedCategory === cat.slug;
              const count = products.filter((p) => p.category_id === cat.id).length;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onCategoryChange(active ? '' : cat.slug)}
                  aria-pressed={active}
                  className={`flex w-[5.75rem] shrink-0 flex-col items-center rounded-2xl p-2.5 transition-all sm:w-28 ${
                    active ? 'bg-brand-soft ring-2 ring-brand/70' : 'hover:bg-black/[0.03]'
                  }`}
                >
                  <CategoryTile iconName={cat.icon_name} size={56} className="mb-1.5" />
                  <span className="line-clamp-2 text-center text-xs font-bold leading-tight text-zinc-900">
                    {cat.name}
                  </span>
                  <span className="mt-0.5 text-[11px] text-zinc-400 tabular-nums">{count} item</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <div className="mx-auto mt-6 max-w-7xl space-y-9 px-4 sm:px-6">
        {/* Jaminan layanan */}
        <section aria-label="Keunggulan layanan" className="no-scrollbar -mx-4 flex snap-x gap-2.5 overflow-x-auto px-4 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0">
          {TRUST_ITEMS.map(({ Icon, title, text }) => (
            <div key={title} className="flex w-[17rem] shrink-0 snap-start items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow-card ring-1 ring-black/[0.04] sm:w-auto">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-grad text-white shadow-brand">
                <Icon className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-zinc-900">{title}</p>
                <p className="text-xs text-zinc-500">{text}</p>
              </div>
            </div>
          ))}
        </section>

        {loading ? (
          <div className="grid grid-cols-2 gap-3.5 sm:gap-5 md:grid-cols-3 lg:grid-cols-4" aria-busy="true">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="overflow-hidden rounded-[1.4rem] bg-white shadow-card ring-1 ring-black/[0.05]">
                <div className="skeleton aspect-[4/3]" />
                <div className="space-y-2.5 p-3.5">
                  <div className="skeleton h-3.5 w-4/5 rounded-full" />
                  <div className="skeleton h-3 w-1/3 rounded-full" />
                  <div className="skeleton h-5 w-1/2 rounded-full" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="flex flex-col items-center gap-3 rounded-3xl bg-rose-50 p-8 text-center ring-1 ring-rose-200">
            <p className="max-w-md text-sm font-medium text-rose-800">{error}</p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-rose-700 px-5 text-sm font-semibold text-white hover:bg-rose-800"
              >
                <RefreshCw className="h-4 w-4" />
                Coba lagi
              </button>
            )}
          </div>
        ) : products.length === 0 ? (
          <div className="rounded-3xl bg-white p-10 text-center shadow-card ring-1 ring-black/[0.04]">
            <ShoppingBag className="mx-auto h-10 w-10 text-zinc-300" />
            <p className="mt-3 font-display text-base font-bold text-zinc-900">Belum ada produk yang dijual</p>
            <p className="mt-1 text-sm text-zinc-500">Toko sedang menyiapkan stok. Silakan cek lagi nanti.</p>
          </div>
        ) : (
          <>
            {!isFiltering && (
              <section id="featured" className="scroll-mt-24">
                <div className="mb-4 flex items-end justify-between">
                  <div>
                    <h2 className="font-display text-xl font-extrabold tracking-tight text-zinc-900 sm:text-2xl">
                      Pilihan unggulan
                    </h2>
                    <p className="mt-0.5 text-xs text-zinc-500 sm:text-sm">Paling sering dipesan minggu ini</p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenCategories}
                    className="inline-flex items-center gap-0.5 text-sm font-semibold text-brand hover:underline"
                  >
                    Lihat semua
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3.5 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
                  {displayFeatured.map(renderCard)}
                </div>
              </section>
            )}

            <section id="results" className="scroll-mt-24">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-xl font-extrabold tracking-tight text-zinc-900 sm:text-2xl">
                  {isFiltering ? 'Hasil pencarian' : 'Semua produk'}
                  <span className="ml-2 rounded-full bg-brand-soft px-2.5 py-0.5 align-middle text-xs font-bold text-brand-deep tabular-nums">
                    {sortedProducts.length}
                  </span>
                </h2>
                <div role="group" aria-label="Urutkan produk" className="flex rounded-full bg-black/[0.05] p-1 text-xs font-semibold">
                  {SORT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSortBy(opt.id)}
                      aria-pressed={sortBy === opt.id}
                      className={`rounded-full px-3.5 py-1.5 transition-all ${
                        sortBy === opt.id
                          ? 'bg-white text-brand-deep shadow-[0_3px_10px_-4px_rgba(13,36,33,0.4)]'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {sortedProducts.length === 0 ? (
                <div className="rounded-3xl bg-white p-10 text-center shadow-card ring-1 ring-black/[0.04]">
                  <SearchX className="mx-auto h-10 w-10 text-zinc-300" />
                  <p className="mt-3 font-display text-base font-bold text-zinc-900">Produk tidak ditemukan</p>
                  <p className="mt-1 text-sm text-zinc-500">Coba kata kunci lain atau pilih kategori yang berbeda.</p>
                  <button
                    type="button"
                    onClick={() => {
                      onCategoryChange('');
                      onSearchChange('');
                    }}
                    className="btn-brand mt-5 inline-flex min-h-[44px] items-center rounded-xl px-5 text-sm font-semibold"
                  >
                    Tampilkan semua produk
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3.5 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
                  {sortedProducts.map(renderCard)}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
};
