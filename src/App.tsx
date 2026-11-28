import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  IS_DEMO_MODE,
  defaultStoreConfig,
} from './config/storeConfig';
import {
  Address,
  CartItem,
  Category,
  Product,
  Profile,
  PublicStoreConfig,
} from './types/marketplace';
import { apiClient } from './lib/apiClient';
import { supabase } from './lib/supabase';
import { AppRoute, Navbar } from './components/Navbar';
import { LocationPermissionPrompt } from './components/LocationPermissionPrompt';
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
};

export default function App() {
  const [route, setRoute] = useState<AppRoute>('home');
  const [storeConfig, setStoreConfig] =
    useState<PublicStoreConfig>(initialStoreConfig);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [authChecked, setAuthChecked] = useState(false);
  const [detectedLocation, setDetectedLocation] =
    useState<DetectedGpsLocation | null>(null);

  const loadCatalogAndConfig = useCallback(async () => {
    setLoadingCatalog(true);
    setCatalogError(null);
    try {
      const [cfg, cats, prods] = await Promise.all([
        apiClient.getPublicStoreConfig(),
        apiClient.listCategories(),
        apiClient.listProducts(selectedCategory, searchQuery),
      ]);
      setStoreConfig(cfg);
      setCategories(cats);
      setProducts(prods);
    } catch {
      setCatalogError(
        'Gagal memuat katalog produk dari backend. Pastikan server API Go aktif.'
      );
    } finally {
      setLoadingCatalog(false);
    }
  }, [selectedCategory, searchQuery]);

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
      if (me) {
        const addrs = await apiClient.listAddresses(token);
        setAddresses(addrs);
      } else {
        setAddresses([]);
      }
      return me;
    } catch {
      setProfile(null);
      setAddresses([]);
      return null;
    } finally {
      setAuthChecked(true);
    }
  }, []);

  useEffect(() => {
    loadCatalogAndConfig();
  }, [loadCatalogAndConfig]);

  useEffect(() => {
    loadAuthAndProfile().then((me) => {
      if (me?.role === 'admin') {
        setRoute('admin');
      }
    });
    if (!IS_DEMO_MODE && supabase) {
      const { data } = supabase.auth.onAuthStateChange((event) => {
        loadAuthAndProfile().then((me) => {
          if (event === 'SIGNED_IN' && me?.role === 'admin') {
            setRoute('admin');
          }
        });
        if (event === 'SIGNED_OUT') {
          setSelectedCategory('');
          setSearchQuery('');
          setSelectedProduct(null);
          setSelectedOrderId(null);
          setDetectedLocation(null);
          setRoute('home');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      });
      return () => {
        data.subscription.unsubscribe();
      };
    }
  }, [loadAuthAndProfile]);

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

  const handleNavigate = (next: AppRoute) => {
    setRoute(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (!authChecked) {
    return (
      <div className="min-h-dvh bg-white flex items-center justify-center">
        <StoreLogo
          size="lg"
          logoUrl={storeConfig.logo_url}
          logoText={storeConfig.logo_text}
          primaryColor={storeConfig.primary_color}
        />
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
            setRoute(me?.role === 'admin' ? 'admin' : 'home');
            window.scrollTo({ top: 0 });
          }}
        />
        <OfflineIndicator />
      </>
    );
  }

  const isDedicatedAdminView = route === 'admin' && profile.role === 'admin';

  return (
    <div className="min-h-dvh flex flex-col bg-[#F8F7F4] text-slate-900 overflow-x-clip">
      {!isDedicatedAdminView && profile.role === 'admin' && (
        <div className="bg-slate-900 text-white px-4 py-2 text-xs flex items-center justify-between gap-3">
          <span className="font-medium text-slate-300">
            Pratinjau Etalase Pembeli
          </span>
          <button
            type="button"
            onClick={() => handleNavigate('admin')}
            className="rounded-lg bg-white/10 hover:bg-white/20 px-3 py-1.5 font-semibold text-white transition-colors"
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
          onNavigate={handleNavigate}
        />
      )}

      {!isDedicatedAdminView && profile.role !== 'admin' && (
        <LocationPermissionPrompt
          primaryColor={storeConfig.primary_color}
          hasDetectedLocation={detectedLocation !== null}
          onLocationDetected={setDetectedLocation}
        />
      )}

      <main className="flex-1">
        {route === 'home' && (
          <HomePage
            storeConfig={storeConfig}
            categories={categories}
            products={products}
            loading={loadingCatalog}
            error={catalogError}
            selectedCategory={selectedCategory}
            searchQuery={searchQuery}
            cartQuantities={cartQuantities}
            cartCount={cartCount}
            onSearchChange={setSearchQuery}
            onCategoryChange={setSelectedCategory}
            onSelectProduct={(p) => {
              setSelectedProduct(p);
              handleNavigate('product');
            }}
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
            selectedCategory={selectedCategory}
            cartQuantities={cartQuantities}
            onSelectCategory={setSelectedCategory}
            onSelectProduct={(p) => {
              setSelectedProduct(p);
              handleNavigate('product');
            }}
            onAddToCart={(p) => handleAddToCart(p, 1)}
            onChangeCartQty={handleChangeCartQty}
          />
        )}

        {route === 'product' && selectedProduct && (
          <ProductDetailPage
            product={
              products.find((p) => p.id === selectedProduct.id) || selectedProduct
            }
            storeConfig={storeConfig}
            currentCartQty={cartQuantities[selectedProduct.id] || 0}
            profile={profile}
            accessToken={accessToken}
            onBack={() => handleNavigate('home')}
            onAddQty={(p, q) => handleAddToCart(p, q)}
            onGoToCart={() => handleNavigate('cart')}
            onRequireLogin={() => handleNavigate('account')}
            onReviewsUpdated={loadCatalogAndConfig}
          />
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
            onBackToCart={() => handleNavigate('cart')}
            onBackToHome={() => handleNavigate('home')}
            onRequireLogin={() => handleNavigate('account')}
            onOrderCreated={(ord) => {
              setCart([]);
              setSelectedOrderId(ord.id);
              loadCatalogAndConfig();
              handleNavigate('orders');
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
            onReviewProduct={(productId) => {
              const found = products.find((p) => p.id === productId);
              if (found) {
                setSelectedProduct(found);
                handleNavigate('product');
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
              setSelectedCategory('');
              setSearchQuery('');
              setSelectedProduct(null);
              setSelectedOrderId(null);
              setDetectedLocation(null);
              handleNavigate('home');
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
            }}
            onDataUpdated={loadCatalogAndConfig}
            onPreviewStorefront={() => handleNavigate('home')}
            onLoggedOut={async () => {
              setSelectedCategory('');
              setSearchQuery('');
              setSelectedProduct(null);
              setSelectedOrderId(null);
              setDetectedLocation(null);
              await loadAuthAndProfile();
              handleNavigate('home');
            }}
          />
        )}
      </main>

      {!isDedicatedAdminView && (
        <footer className="hidden md:block border-t border-slate-200 bg-white py-5 px-6 text-xs text-slate-500">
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

      <OfflineIndicator />
    </div>
  );
}
