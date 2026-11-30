import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Info, SearchX } from 'lucide-react';
import { IS_DEMO_MODE, defaultStoreConfig } from './config/storeConfig';
import {
  Address,
  CartItem,
  Category,
  Order,
  Product,
  Profile,
  PublicStoreConfig,
} from './types/marketplace';
import { apiClient } from './lib/apiClient';
import { supabase } from './lib/supabase';
import { ROUTE_TITLES, buildHash, parseHash } from './lib/router';
import { AppRoute, Navbar } from './components/Navbar';
import { getOrderNotificationSignature } from './components/BuyerOrderNotifications';
import { OfflineIndicator } from './components/OfflineIndicator';
import { StoreLogo } from './components/StoreLogo';
import { DetectedGpsLocation } from './lib/indonesiaRegions';
import { LoginPage } from './pages/LoginPage';
import { HomePage } from './pages/HomePage';
import { CategoriesPage } from './pages/CategoriesPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { CartAndCheckoutPage } from './pages/CartAndCheckoutPage';
import { OrdersPage } from './pages/OrdersPage';
import { AccountPage } from './pages/AccountPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';

const CART_STORAGE_KEY = 'pasar_lokal_cart_v1';
const SEEN_NOTIFS_KEY = 'pasar_lokal_seen_order_notifs_v1';
const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

const initialStoreConfig: PublicStoreConfig = {
  store_name: defaultStoreConfig.storeName,
  logo_text: defaultStoreConfig.logoText,
  logo_url: defaultStoreConfig.logoUrl,
  primary_color: defaultStoreConfig.primaryColor,
  whatsapp_number: defaultStoreConfig.whatsappNumber,
  store_address: defaultStoreConfig.storeAddress,
  regency_name: defaultStoreConfig.regencyName,
  store_coordinates_set: false,
  service_radius_km: 15,
  base_shipping_fee_idr: 5000,
  per_km_fee_idr: 2500,
  round_up_km: true,
  provisional_shipping_fee_idr: 0,
  routing_configured: false,
  operating_days: ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'],
  operating_open_time: '07:00',
  operating_close_time: '20:00',
};

function readStoredCart(): CartItem[] {
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (i): i is CartItem =>
        i &&
        typeof i === 'object' &&
        i.product &&
        typeof i.product.id === 'string' &&
        Number.isFinite(i.quantity) &&
        i.quantity > 0
    );
  } catch {
    return [];
  }
}

interface ToastState {
  id: number;
  text: string;
  tone: 'success' | 'info';
  actionLabel?: string;
  onAction?: () => void;
}

export default function App() {
  const initialHash = useMemo(() => parseHash(window.location.hash), []);
  const [route, setRoute] = useState<AppRoute>(initialHash.route);
  const [storeConfig, setStoreConfig] =
    useState<PublicStoreConfig>(initialStoreConfig);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(
    initialHash.route === 'product' ? initialHash.id : null
  );
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(
    initialHash.route === 'orders' ? initialHash.id : null
  );

  const [cart, setCart] = useState<CartItem[]>(readStoredCart);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [buyerOrders, setBuyerOrders] = useState<Order[]>([]);
  const [seenOrderSignatures, setSeenOrderSignatures] = useState<Record<string, string>>(() => {
    try {
      const raw = window.localStorage.getItem(SEEN_NOTIFS_KEY);
      return raw ? (JSON.parse(raw) as Record<string, string>) : {};
    } catch {
      return {};
    }
  });
  const [authChecked, setAuthChecked] = useState(false);
  const [detectedLocation, setDetectedLocation] =
    useState<DetectedGpsLocation | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const hasProfileRef = useRef(false);
  const catalogSeqRef = useRef(0);
  const catalogLoadedOnceRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);

  /* ------------------------------------------------------------------ */
  /* Toast                                                              */
  /* ------------------------------------------------------------------ */

  const showToast = useCallback((next: Omit<ToastState, 'id'>) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ ...next, id: Date.now() });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  useEffect(
    () => () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    },
    []
  );

  /* ------------------------------------------------------------------ */
  /* Navigasi + riwayat browser                                         */
  /* ------------------------------------------------------------------ */

  const navigate = useCallback(
    (next: AppRoute, id?: string | null, options?: { replace?: boolean }) => {
      const hash = buildHash(next, id);
      const currentIdx: number = window.history.state?.idx ?? 0;
      if (window.location.hash !== hash) {
        if (options?.replace) {
          window.history.replaceState({ app: true, idx: currentIdx }, '', hash);
        } else {
          window.history.pushState({ app: true, idx: currentIdx + 1 }, '', hash);
        }
      }
      setRoute(next);
      if (next === 'product') setSelectedProductId(id ?? null);
      if (next === 'orders') setSelectedOrderId(id ?? null);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    []
  );

  const handleNavigate = useCallback(
    (next: AppRoute) => navigate(next),
    [navigate]
  );

  const goBack = useCallback(() => {
    const idx: number = window.history.state?.idx ?? 0;
    if (idx > 0) {
      window.history.back();
    } else {
      navigate('home', null, { replace: true });
    }
  }, [navigate]);

  // Tandai entri riwayat pertama & dengarkan tombol Kembali/Maju
  useEffect(() => {
    if (!window.history.state?.app) {
      window.history.replaceState({ app: true, idx: 0 }, '', window.location.hash || '#/');
    }
    const onPopState = () => {
      const parsed = parseHash(window.location.hash);
      setRoute(parsed.route);
      if (parsed.route === 'product') setSelectedProductId(parsed.id);
      if (parsed.route === 'orders') setSelectedOrderId(parsed.id);
      window.scrollTo({ top: 0, behavior: 'auto' });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const productName =
      route === 'product'
        ? (products.find((p) => p.id === selectedProductId) || selectedProduct)?.name
        : undefined;
    const label = productName || ROUTE_TITLES[route];
    document.title = `${label} — ${storeConfig.store_name}`;
  }, [route, selectedProductId, selectedProduct, products, storeConfig.store_name]);

  /* ------------------------------------------------------------------ */
  /* Warna merek dinamis (dipakai seluruh gradasi lewat CSS variable)   */
  /* ------------------------------------------------------------------ */

  useEffect(() => {
    const color = HEX_COLOR.test(storeConfig.primary_color || '')
      ? storeConfig.primary_color
      : '#0F4C46';
    document.documentElement.style.setProperty('--brand', color);
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', color);
  }, [storeConfig.primary_color]);

  /* ------------------------------------------------------------------ */
  /* Katalog                                                            */
  /* ------------------------------------------------------------------ */

  // Katalog dimuat SEKALI lengkap (tanpa filter). Pencarian & kategori disaring
  // di klien agar tidak ada request per ketikan, tidak berkedip, dan jumlah
  // item tiap kategori tetap benar saat satu kategori sedang dipilih.
  const loadCatalogAndConfig = useCallback(async () => {
    const seq = ++catalogSeqRef.current;
    if (!catalogLoadedOnceRef.current) setLoadingCatalog(true);
    setCatalogError(null);
    try {
      const [cfg, cats, prods] = await Promise.all([
        apiClient.getPublicStoreConfig(),
        apiClient.listCategories(),
        apiClient.listProducts(),
      ]);
      if (seq !== catalogSeqRef.current) return;
      catalogLoadedOnceRef.current = true;
      setStoreConfig(cfg);
      setCategories(cats);
      setProducts(prods);
    } catch {
      if (seq !== catalogSeqRef.current) return;
      setCatalogError(
        'Gagal memuat katalog produk dari backend. Pastikan server API Go aktif.'
      );
    } finally {
      if (seq === catalogSeqRef.current) setLoadingCatalog(false);
    }
  }, []);

  const visibleProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const cat = selectedCategory
      ? categories.find((c) => c.slug === selectedCategory)
      : undefined;
    return products.filter((p) => {
      if (cat && p.category_id !== cat.id) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q) ||
        (p.category_name || '').toLowerCase().includes(q)
      );
    });
  }, [products, categories, selectedCategory, searchQuery]);

  /* ------------------------------------------------------------------ */
  /* Auth & profil                                                      */
  /* ------------------------------------------------------------------ */

  const loadAuthAndProfile = useCallback(async (): Promise<Profile | null> => {
    let token: string | null = null;
    if (!IS_DEMO_MODE && supabase) {
      const { data } = await supabase.auth.getSession();
      token = data.session?.access_token || null;
    }
    setAccessToken(token);
    try {
      const me = await apiClient.getMe(token);
      setProfile(me);
      hasProfileRef.current = Boolean(me);
      if (me) {
        const [addrs, ords] = await Promise.all([
          apiClient.listAddresses(token),
          apiClient.listMyOrders(token).catch(() => []),
        ]);
        setAddresses(addrs);
        setBuyerOrders(ords);
      } else {
        setAddresses([]);
        setBuyerOrders([]);
      }
      return me;
    } catch {
      setProfile(null);
      hasProfileRef.current = false;
      setAddresses([]);
      setBuyerOrders([]);
      return null;
    } finally {
      setAuthChecked(true);
    }
  }, []);

  const refreshBuyerOrders = useCallback(async () => {
    if (!profile) {
      setBuyerOrders([]);
      return;
    }
    try {
      const ords = await apiClient.listMyOrders(accessToken);
      setBuyerOrders(ords);
    } catch {
      // Abaikan gangguan sementara
    }
  }, [profile, accessToken]);

  const persistSeenOrderSignatures = (next: Record<string, string>) => {
    setSeenOrderSignatures(next);
    try {
      window.localStorage.setItem(SEEN_NOTIFS_KEY, JSON.stringify(next));
    } catch {
      // Abaikan
    }
  };

  const handleMarkOrderNotifRead = (ord: Order) => {
    persistSeenOrderSignatures({
      ...seenOrderSignatures,
      [ord.id]: getOrderNotificationSignature(ord),
    });
  };

  const handleMarkAllOrderNotifsRead = () => {
    const next = { ...seenOrderSignatures };
    buyerOrders.forEach((ord) => {
      next[ord.id] = getOrderNotificationSignature(ord);
    });
    persistSeenOrderSignatures(next);
  };

  /* ------------------------------------------------------------------ */
  /* Keranjang (disimpan di perangkat)                                  */
  /* ------------------------------------------------------------------ */

  useEffect(() => {
    try {
      if (cart.length === 0) window.localStorage.removeItem(CART_STORAGE_KEY);
      else window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Abaikan jika penyimpanan penuh / tidak tersedia
    }
  }, [cart]);

  // Setelah katalog terbaru dimuat: segarkan harga/stok isi keranjang dan
  // buang barang yang sudah tidak tersedia.
  useEffect(() => {
    if (!catalogLoadedOnceRef.current || loadingCatalog || catalogError) return;
    setCart((prev) => {
      if (prev.length === 0) return prev;
      let removed = 0;
      let changed = false;
      const next: CartItem[] = [];
      prev.forEach((item) => {
        const fresh = products.find((p) => p.id === item.product.id);
        if (!fresh || fresh.stock <= 0) {
          removed += 1;
          changed = true;
          return;
        }
        const qty = Math.min(item.quantity, fresh.stock);
        if (
          qty !== item.quantity ||
          fresh.price_idr !== item.product.price_idr ||
          fresh.stock !== item.product.stock ||
          fresh.name !== item.product.name ||
          fresh.image_url !== item.product.image_url
        ) {
          changed = true;
        }
        next.push({ product: fresh, quantity: qty });
      });
      if (removed > 0) {
        window.setTimeout(
          () =>
            showToast({
              tone: 'info',
              text: `${removed} barang dihapus dari keranjang karena stok habis atau tidak dijual lagi.`,
            }),
          0
        );
      }
      return changed ? next : prev;
    });
  }, [products, loadingCatalog, catalogError, showToast]);

  const cartQuantities = useMemo(() => {
    const map: Record<string, number> = {};
    cart.forEach((c) => {
      map[c.product.id] = c.quantity;
    });
    return map;
  }, [cart]);

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  const handleAddToCart = (product: Product, qtyToAdd = 1) => {
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.product.id === product.id);
      if (idx === -1) {
        return [...prev, { product, quantity: Math.min(qtyToAdd, product.stock) }];
      }
      const next = [...prev];
      const newQty = Math.min(product.stock, next[idx].quantity + qtyToAdd);
      next[idx] = { ...next[idx], product, quantity: newQty };
      return next;
    });
    showToast({
      tone: 'success',
      text: `${product.name} masuk keranjang`,
      actionLabel: 'Lihat',
      onAction: () => navigate('cart'),
    });
  };

  const handleChangeCartQty = (productId: string, qty: number) => {
    if (qty <= 0) {
      setCart((prev) => prev.filter((i) => i.product.id !== productId));
      return;
    }
    setCart((prev) =>
      prev.map((i) =>
        i.product.id === productId
          ? { ...i, quantity: Math.min(qty, i.product.stock) }
          : i
      )
    );
  };

  const handleRemoveCartItem = (productId: string) => {
    setCart((prev) => prev.filter((i) => i.product.id !== productId));
  };

  const resetSessionState = useCallback(() => {
    setSelectedCategory('');
    setSearchQuery('');
    setSelectedProduct(null);
    setSelectedProductId(null);
    setSelectedOrderId(null);
    setDetectedLocation(null);
    setCart([]);
  }, []);

  /* ------------------------------------------------------------------ */
  /* Efek awal                                                          */
  /* ------------------------------------------------------------------ */

  useEffect(() => {
    loadCatalogAndConfig();
    const handleStorage = (e: StorageEvent) => {
      if (
        e.key === 'pasar_lokal_products_v1' ||
        e.key === 'pasar_lokal_categories_v1' ||
        e.key === 'pasar_lokal_store_settings_v1' ||
        e.key === 'pasar_lokal_store_brand_v1'
      ) {
        loadCatalogAndConfig();
      }
      if (e.key === 'pasar_lokal_orders_v1') {
        refreshBuyerOrders();
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [loadCatalogAndConfig, refreshBuyerOrders]);

  useEffect(() => {
    refreshBuyerOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route]);

  useEffect(() => {
    loadAuthAndProfile().then((me) => {
      // Admin yang membuka aplikasi tanpa tautan khusus langsung ke Pusat Penjual
      if (me?.role === 'admin' && parseHash(window.location.hash).route === 'home') {
        navigate('admin', null, { replace: true });
      }
    });
    if (!IS_DEMO_MODE && supabase) {
      const { data } = supabase.auth.onAuthStateChange((event) => {
        if (event === 'SIGNED_OUT') {
          hasProfileRef.current = false;
          resetSessionState();
          loadAuthAndProfile();
          navigate('home', null, { replace: true });
          return;
        }
        // Supabase juga memicu SIGNED_IN saat tab kembali aktif. Pindah ke
        // Pusat Penjual hanya bila sebelumnya memang belum masuk.
        if (
          event === 'SIGNED_IN' ||
          event === 'TOKEN_REFRESHED' ||
          event === 'USER_UPDATED'
        ) {
          const wasSignedOut = !hasProfileRef.current;
          loadAuthAndProfile().then((me) => {
            if (event === 'SIGNED_IN' && wasSignedOut && me?.role === 'admin') {
              navigate('admin', null, { replace: true });
            }
          });
        }
      });
      return () => {
        data.subscription.unsubscribe();
      };
    }
  }, [loadAuthAndProfile, navigate, resetSessionState]);

  // Lindungi rute admin: pembeli yang membuka #/admin dikembalikan ke Beranda
  useEffect(() => {
    if (authChecked && route === 'admin' && profile && profile.role !== 'admin') {
      navigate('home', null, { replace: true });
    }
  }, [authChecked, route, profile, navigate]);

  /* ------------------------------------------------------------------ */
  /* Render                                                             */
  /* ------------------------------------------------------------------ */

  if (!authChecked) {
    return (
      <div className="min-h-dvh flex items-center justify-center">
        <div className="animate-rise-in flex flex-col items-center gap-4">
          <StoreLogo
            size="lg"
            logoUrl={storeConfig.logo_url}
            logoText={storeConfig.logo_text}
            primaryColor={storeConfig.primary_color}
          />
          <div className="h-1 w-24 overflow-hidden rounded-full bg-brand/10">
            <div className="skeleton h-full w-full" />
          </div>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <>
        <LoginPage
          storeConfig={storeConfig}
          onLoginSuccess={async () => {
            const me = await loadAuthAndProfile();
            await loadCatalogAndConfig();
            navigate(me?.role === 'admin' ? 'admin' : 'home', null, { replace: true });
          }}
        />
        <OfflineIndicator />
      </>
    );
  }

  const isDedicatedAdminView = route === 'admin' && profile.role === 'admin';
  const currentProduct =
    route === 'product' && selectedProductId
      ? products.find((p) => p.id === selectedProductId) ||
        (selectedProduct?.id === selectedProductId ? selectedProduct : null)
      : null;

  const openProduct = (p: Product) => {
    setSelectedProduct(p);
    navigate('product', p.id);
  };

  const openOrderFromNotif = (ord: Order) => {
    navigate('orders', ord.id);
  };

  return (
    <div className="min-h-dvh flex flex-col text-zinc-900 overflow-x-clip">
      {!isDedicatedAdminView && profile.role === 'admin' && (
        <div className="bg-brand-grad text-white px-4 py-2 text-xs flex items-center justify-between gap-3">
          <span className="font-semibold text-white/90">Pratinjau Etalase Pembeli</span>
          <button
            type="button"
            onClick={() => handleNavigate('admin')}
            className="rounded-lg bg-white/15 hover:bg-white/25 px-3 py-1.5 font-semibold text-white transition-colors"
          >
            Kembali ke Pusat Penjual
          </button>
        </div>
      )}

      {!isDedicatedAdminView && (
        <Navbar
          route={route}
          logoText={storeConfig.logo_text}
          logoUrl={storeConfig.logo_url}
          primaryColor={storeConfig.primary_color}
          cartCount={cartCount}
          orders={buyerOrders}
          seenOrderSignatures={seenOrderSignatures}
          onMarkOrderNotifRead={handleMarkOrderNotifRead}
          onMarkAllOrderNotifsRead={handleMarkAllOrderNotifsRead}
          onSelectOrderNotif={openOrderFromNotif}
          onNavigate={handleNavigate}
        />
      )}

      <main className="flex-1 md:pt-16">
        {route === 'home' && (
          <HomePage
            storeConfig={storeConfig}
            categories={categories}
            products={products}
            visibleProducts={visibleProducts}
            loading={loadingCatalog}
            error={catalogError}
            onRetry={loadCatalogAndConfig}
            selectedCategory={selectedCategory}
            searchQuery={searchQuery}
            cartQuantities={cartQuantities}
            cartCount={cartCount}
            orders={buyerOrders}
            seenOrderSignatures={seenOrderSignatures}
            onMarkOrderNotifRead={handleMarkOrderNotifRead}
            onMarkAllOrderNotifsRead={handleMarkAllOrderNotifsRead}
            onSelectOrderNotif={openOrderFromNotif}
            onOpenOrders={() => handleNavigate('orders')}
            onSearchChange={setSearchQuery}
            onCategoryChange={setSelectedCategory}
            onSelectProduct={openProduct}
            onAddToCart={(p) => handleAddToCart(p, 1)}
            onChangeCartQty={handleChangeCartQty}
            onOpenCart={() => handleNavigate('cart')}
            onOpenCategories={() => handleNavigate('categories')}
          />
        )}

        {route === 'categories' && (
          <CategoriesPage
            storeConfig={storeConfig}
            categories={categories}
            products={products}
            visibleProducts={visibleProducts}
            loading={loadingCatalog}
            searchQuery={searchQuery}
            selectedCategory={selectedCategory}
            cartQuantities={cartQuantities}
            onSearchChange={setSearchQuery}
            onSelectCategory={setSelectedCategory}
            onSelectProduct={openProduct}
            onAddToCart={(p) => handleAddToCart(p, 1)}
            onChangeCartQty={handleChangeCartQty}
          />
        )}

        {route === 'product' && currentProduct && (
          <ProductDetailPage
            product={currentProduct}
            storeConfig={storeConfig}
            currentCartQty={cartQuantities[currentProduct.id] || 0}
            profile={profile}
            accessToken={accessToken}
            onBack={goBack}
            onAddQty={(p, q) => handleAddToCart(p, q)}
            onGoToCart={() => handleNavigate('cart')}
            onRequireLogin={() => handleNavigate('account')}
            onReviewsUpdated={loadCatalogAndConfig}
          />
        )}

        {route === 'product' && !currentProduct && (
          <div className="mx-auto max-w-md px-4 pt-16 pb-28 text-center">
            {loadingCatalog ? (
              <div className="skeleton mx-auto h-48 w-full rounded-3xl" />
            ) : (
              <div className="rounded-3xl bg-white border border-zinc-200 p-8 space-y-3 shadow-card">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-soft text-brand">
                  <SearchX className="w-7 h-7" />
                </div>
                <h1 className="font-display text-lg font-bold text-zinc-900">
                  Produk tidak ditemukan
                </h1>
                <p className="text-sm text-zinc-500">
                  Produk ini mungkin sudah habis atau tidak dijual lagi.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('categories', null, { replace: true })}
                  className="btn-brand mt-2 inline-flex min-h-[44px] items-center justify-center rounded-xl px-5 text-sm font-semibold"
                >
                  Lihat semua produk
                </button>
              </div>
            )}
          </div>
        )}

        {(route === 'cart' || route === 'checkout') && (
          <CartAndCheckoutPage
            mode={route}
            cart={cart}
            profile={profile}
            accessToken={accessToken}
            storeConfig={storeConfig}
            addresses={addresses}
            detectedLocation={detectedLocation}
            onChangeQty={handleChangeCartQty}
            onRemoveItem={handleRemoveCartItem}
            onProceedToCheckout={() => handleNavigate('checkout')}
            onBackToCart={() => goBack()}
            onBackToHome={() => handleNavigate('home')}
            onRequireLogin={() => handleNavigate('account')}
            onOrderCreated={(ord) => {
              setCart([]);
              setBuyerOrders((prev) => [ord, ...prev.filter((o) => o.id !== ord.id)]);
              loadCatalogAndConfig();
              // replace: tombol Kembali tidak membawa pengguna ke form checkout yang sudah terkirim
              navigate('orders', ord.id, { replace: true });
            }}
          />
        )}

        {route === 'orders' && (
          <OrdersPage
            profile={profile}
            accessToken={accessToken}
            storeConfig={storeConfig}
            initialSelectedOrderId={selectedOrderId}
            onRequireLogin={() => handleNavigate('account')}
            onProductsChanged={loadCatalogAndConfig}
            onOrdersUpdated={setBuyerOrders}
            getProductImage={(productId) => products.find((p) => p.id === productId)?.image_url}
            onReviewProduct={(productId) => {
              const found = products.find((p) => p.id === productId);
              if (found) {
                openProduct(found);
              } else {
                handleNavigate('home');
              }
            }}
          />
        )}

        {route === 'account' && (
          <AccountPage
            profile={profile}
            accessToken={accessToken}
            storeConfig={storeConfig}
            addresses={addresses}
            detectedLocation={detectedLocation}
            onRefreshAuthAndData={async () => {
              await loadAuthAndProfile();
              await loadCatalogAndConfig();
            }}
            onLoggedOut={() => {
              resetSessionState();
              navigate('home', null, { replace: true });
            }}
          />
        )}

        {route === 'admin' && (
          <AdminDashboardPage
            profile={profile}
            accessToken={accessToken}
            categories={categories}
            storeSettings={{
              store_name: storeConfig.store_name,
              logo_text: storeConfig.logo_text,
              logo_url: storeConfig.logo_url,
              primary_color: storeConfig.primary_color,
              whatsapp_number: storeConfig.whatsapp_number,
              store_address: storeConfig.store_address,
              regency_name: storeConfig.regency_name,
              latitude: storeConfig.latitude ?? null,
              longitude: storeConfig.longitude ?? null,
              service_radius_km: storeConfig.service_radius_km,
              base_shipping_fee_idr: storeConfig.base_shipping_fee_idr,
              per_km_fee_idr: storeConfig.per_km_fee_idr,
              round_up_km: storeConfig.round_up_km,
              provisional_shipping_fee_idr: storeConfig.provisional_shipping_fee_idr,
              operating_days: storeConfig.operating_days,
              operating_open_time: storeConfig.operating_open_time,
              operating_close_time: storeConfig.operating_close_time,
            }}
            onDataUpdated={loadCatalogAndConfig}
            onPreviewStorefront={() => handleNavigate('home')}
            onLoggedOut={async () => {
              resetSessionState();
              await loadAuthAndProfile();
              navigate('home', null, { replace: true });
            }}
          />
        )}
      </main>

      {!isDedicatedAdminView && (
        <footer className="hidden md:block border-t border-zinc-200/70 bg-white/70 backdrop-blur py-5 px-6 text-xs text-zinc-500">
          <div className="mx-auto max-w-7xl flex flex-wrap items-center justify-between gap-3">
            <span>
              &copy; {new Date().getFullYear()} {storeConfig.store_name} · Marketplace Lokal COD Satu Kabupaten
            </span>
            <span>
              Pembayaran tunai di tempat (COD) · Koordinat lokasi hanya untuk pengantaran pesanan.
            </span>
          </div>
        </footer>
      )}

      {toast && (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          className="animate-toast-in fixed left-1/2 z-[60] bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] md:bottom-8 w-[min(92vw,26rem)]"
        >
          <div className="flex items-center gap-3 rounded-2xl bg-[#0d2421]/95 px-4 py-3 text-sm text-white shadow-[0_22px_44px_-16px_rgba(0,0,0,0.6)] ring-1 ring-white/10 backdrop-blur-xl">
            {toast.tone === 'success' ? (
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-300" />
            ) : (
              <Info className="h-5 w-5 shrink-0 text-amber-300" />
            )}
            <span className="min-w-0 flex-1 leading-snug line-clamp-2">{toast.text}</span>
            {toast.actionLabel && toast.onAction && (
              <button
                type="button"
                onClick={() => {
                  toast.onAction?.();
                  setToast(null);
                }}
                className="shrink-0 rounded-lg bg-white/15 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/25"
              >
                {toast.actionLabel}
              </button>
            )}
          </div>
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
