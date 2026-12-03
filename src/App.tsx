import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  IS_DEMO_MODE,
  defaultStoreConfig,
} from './config/storeConfig';
import {
  Address,
  CartItem,
  Category,
  Order,
  Product,
  ProductVariant,
  Profile,
  PublicStoreConfig,
  ShoppingVenue,
} from './types/marketplace';
import { apiClient } from './lib/apiClient';
import {
  getCartItemKey,
  getDefaultVariant,
} from './lib/variants';
import { DEFAULT_VENUES, resolveProductVenueSlug } from './lib/venues';
import { supabase } from './lib/supabase';
import { CheckCircle2 } from 'lucide-react';
import { AppRoute, Navbar } from './components/Navbar';
import { getOrderNotificationSignature } from './components/BuyerOrderNotifications';
import { ChatPopupModal } from './components/ChatPopupModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { SplashScreen } from './components/SplashScreen';
import { VariantPickerModal } from './components/VariantPickerModal';
import {
  getOrCreateOrderThread,
  getUnreadChatCount,
  listChatThreads,
  subscribeChatUpdates,
} from './lib/chatStore';
import {
  NOTIFICATION_CLICK_EVENT,
  setupAutoNotificationPrompt,
  subscribeTransactionSync,
  syncAndNotifyBuyerOrders,
  syncAndNotifyUnreadChats,
  updateAppNotificationBadge,
} from './lib/externalNotifications';
import { useReportBuyerPresence } from './lib/livePresence';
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
  operating_days: ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'],
  operating_open_time: '07:00',
  operating_close_time: '20:00',
  product_grid_columns_mobile: 2,
  product_grid_columns_desktop: 4,
};

const POST_LOGIN_ROUTE_KEY = 'pasar_lokal_post_login_route_v1';
const CART_STORAGE_KEY = 'pasar_lokal_cart_v1';

function readStoredCart(): CartItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CartItem =>
        Boolean(item) &&
        typeof item === 'object' &&
        Boolean(item.product?.id) &&
        typeof item.quantity === 'number' &&
        item.quantity > 0
    );
  } catch {
    return [];
  }
}

function readStoredPostLoginRoute(): AppRoute | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.sessionStorage.getItem(POST_LOGIN_ROUTE_KEY);
    if (
      val === 'home' ||
      val === 'categories' ||
      val === 'product' ||
      val === 'cart' ||
      val === 'checkout' ||
      val === 'orders' ||
      val === 'account'
    ) {
      return val;
    }
  } catch {
    // Abaikan
  }
  return null;
}

function writeStoredPostLoginRoute(next: AppRoute | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (next) {
      window.sessionStorage.setItem(POST_LOGIN_ROUTE_KEY, next);
    } else {
      window.sessionStorage.removeItem(POST_LOGIN_ROUTE_KEY);
    }
  } catch {
    // Abaikan
  }
}

function isReturningFromOAuthCallback(): boolean {
  if (typeof window === 'undefined') return false;
  const search = window.location.search || '';
  const hash = window.location.hash || '';
  return (
    search.includes('code=') ||
    hash.includes('access_token=') ||
    hash.includes('refresh_token=')
  );
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>('home');
  const [postLoginRoute, setPostLoginRoute] = useState<AppRoute | null>(() =>
    readStoredPostLoginRoute()
  );
  const [splashMinDone, setSplashMinDone] = useState(() =>
    isReturningFromOAuthCallback()
  );
  const [splashFading, setSplashFading] = useState(false);
  const [splashDismissed, setSplashDismissed] = useState(() =>
    isReturningFromOAuthCallback()
  );
  const [storeConfig, setStoreConfig] =
    useState<PublicStoreConfig>(initialStoreConfig);
  const [venues, setVenues] = useState<ShoppingVenue[]>(DEFAULT_VENUES);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [selectedVenue, setSelectedVenue] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  const [cart, setCart] = useState<CartItem[]>(() => readStoredCart());
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [buyerOrders, setBuyerOrders] = useState<Order[]>([]);
  const [seenOrderSignatures, setSeenOrderSignatures] = useState<Record<string, string>>(() => {
    try {
      const raw = window.localStorage.getItem('pasar_lokal_seen_order_notifs_v1');
      return raw ? (JSON.parse(raw) as Record<string, string>) : {};
    } catch {
      return {};
    }
  });
  const [authChecked, setAuthChecked] = useState(false);
  const [detectedLocation, setDetectedLocation] =
    useState<DetectedGpsLocation | null>(null);
  const [unreadBuyerChats, setUnreadBuyerChats] = useState<number>(0);
  const [buyerChatOpen, setBuyerChatOpen] = useState(false);
  const [buyerChatMode, setBuyerChatMode] = useState<'inbox' | 'thread'>('inbox');
  const [buyerChatThreadId, setBuyerChatThreadId] = useState<string | null>(null);
  const [accountTabMode, setAccountTabMode] = useState<'overview' | 'settings'>('overview');
  const [variantModalState, setVariantModalState] = useState<{
    product: Product;
    initialVariantId?: string | null;
    showDetailLink: boolean;
  } | null>(null);
  const [cartToast, setCartToast] = useState<string | null>(null);

  const isDedicatedAdminRoute = route === 'admin' && profile?.role === 'admin';
  useReportBuyerPresence({
    enabled: authChecked && !isDedicatedAdminRoute && route !== 'login',
    route,
    userId: profile?.id,
  });

  useEffect(() => {
    if (splashDismissed || splashMinDone) return;
    const timer = window.setTimeout(() => {
      setSplashMinDone(true);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [splashDismissed, splashMinDone]);

  useEffect(() => {
    if (splashDismissed || !splashMinDone || !authChecked) return;
    setSplashFading(true);
    const fadeTimer = window.setTimeout(() => {
      setSplashDismissed(true);
    }, 320);
    return () => window.clearTimeout(fadeTimer);
  }, [splashDismissed, splashMinDone, authChecked]);

  useEffect(() => {
    const sync = () => {
      const unreadCount = getUnreadChatCount('buyer', profile?.id);
      setUnreadBuyerChats(unreadCount);
      if (profile?.role === 'buyer') {
        void syncAndNotifyUnreadChats(
          'buyer',
          listChatThreads('buyer', profile.id),
          storeConfig.store_name
        );
      }
    };
    sync();
    return subscribeChatUpdates(sync);
  }, [profile?.id, profile?.role, storeConfig.store_name]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Abaikan bila penyimpanan penuh
    }
  }, [cart]);

  const loadCatalogAndConfig = useCallback(async () => {
    setLoadingCatalog(true);
    setCatalogError(null);
    try {
      const [cfg, venueList, cats, prods] = await Promise.all([
        apiClient.getPublicStoreConfig(),
        apiClient.listVenues(),
        apiClient.listCategories(),
        apiClient.listProducts('', ''),
      ]);
      setStoreConfig(cfg);
      setVenues(venueList.length > 0 ? venueList : DEFAULT_VENUES);
      setCategories(cats);
      setProducts(prods);

      if (prods.length > 0) {
        const prodMap = new Map(prods.map((p) => [p.id, p]));
        setCart((prev) => {
          if (prev.length === 0) return prev;
          let changed = false;
          const next: CartItem[] = [];
          for (const item of prev) {
            const latest = prodMap.get(item.product.id);
            if (!latest || !latest.is_active) {
              changed = true;
              continue;
            }
            if (item.variant) {
              const freshVariant = (latest.variants || []).find(
                (v) => v.id === item.variant?.id && (v.is_active ?? true)
              );
              if (!freshVariant || freshVariant.stock <= 0) {
                changed = true;
                continue;
              }
              const clampedQty = Math.min(item.quantity, freshVariant.stock);
              if (
                clampedQty !== item.quantity ||
                freshVariant.price_idr !== item.variant.price_idr ||
                freshVariant.stock !== item.variant.stock ||
                latest.updated_at !== item.product.updated_at
              ) {
                changed = true;
              }
              next.push({
                product: latest,
                variant: freshVariant,
                quantity: clampedQty,
              });
            } else {
              if (latest.stock <= 0) {
                changed = true;
                continue;
              }
              const clampedQty = Math.min(item.quantity, latest.stock);
              if (
                clampedQty !== item.quantity ||
                latest.price_idr !== item.product.price_idr ||
                latest.stock !== item.product.stock ||
                latest.updated_at !== item.product.updated_at
              ) {
                changed = true;
              }
              next.push({
                product: latest,
                variant: null,
                quantity: clampedQty,
              });
            }
          }
          return changed ? next : prev;
        });
      }
    } catch {
      setCatalogError(
        'Gagal memuat katalog produk dari backend. Pastikan server API Go aktif.'
      );
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const rawColor = (storeConfig.primary_color || '').trim();
    const validHex = /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/.test(rawColor)
      ? rawColor
      : defaultStoreConfig.primaryColor;
    document.documentElement.style.setProperty('--brand', validHex);

    const storeTitle = (storeConfig.store_name || defaultStoreConfig.storeName).trim();
    if (storeTitle) {
      document.title = `${storeTitle} — Belanja Harian COD`;
    }
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', validHex);
    }
  }, [storeConfig.primary_color, storeConfig.store_name]);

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
      window.localStorage.setItem(
        'pasar_lokal_seen_order_notifs_v1',
        JSON.stringify(next)
      );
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

  useEffect(() => {
    loadCatalogAndConfig();
    if (typeof window !== 'undefined') {
      const handleStorage = (e: StorageEvent) => {
        if (
          e.key === 'pasar_lokal_products_v1' ||
          e.key === 'pasar_lokal_categories_v1' ||
          e.key === 'pasar_lokal_venues_v1' ||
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
    }
  }, [loadCatalogAndConfig, refreshBuyerOrders]);

  useEffect(() => {
    refreshBuyerOrders();
  }, [route, refreshBuyerOrders]);

  useEffect(() => {
    if (!profile) return;
    return setupAutoNotificationPrompt();
  }, [profile]);

  // Sinkronisasi transaksi latar belakang & notifikasi di luar aplikasi untuk Pembeli
  useEffect(() => {
    if (!profile || profile.role !== 'buyer') return;
    void syncAndNotifyBuyerOrders(profile.id, buyerOrders, storeConfig.store_name);
    const unreadOrderNotifs = buyerOrders.filter(
      (ord) => seenOrderSignatures[ord.id] !== getOrderNotificationSignature(ord)
    ).length;
    updateAppNotificationBadge(unreadOrderNotifs + unreadBuyerChats);
  }, [
    profile,
    buyerOrders,
    seenOrderSignatures,
    unreadBuyerChats,
    storeConfig.store_name,
  ]);

  useEffect(() => {
    if (!profile || profile.role !== 'buyer') return;
    const triggerRefresh = () => {
      void refreshBuyerOrders();
      void syncAndNotifyUnreadChats(
        'buyer',
        listChatThreads('buyer', profile.id),
        storeConfig.store_name
      );
    };

    const unsubSync = subscribeTransactionSync((ev) => {
      if (ev.roleTarget === 'admin') return;
      triggerRefresh();
    });
    const timer = window.setInterval(triggerRefresh, 12000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        triggerRefresh();
      }
    };
    window.addEventListener('online', triggerRefresh);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      unsubSync();
      window.clearInterval(timer);
      window.removeEventListener('online', triggerRefresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [profile, storeConfig.store_name, refreshBuyerOrders]);

  // Tangani klik notifikasi OS (dari Service Worker atau Notification.onclick)
  useEffect(() => {
    if (!profile) return;

    const applyNotificationTarget = (detail?: {
      role?: string;
      route?: string;
      orderId?: string;
      threadId?: string;
    }) => {
      if (!detail) return;
      if (detail.role === 'admin' && profile.role === 'admin') {
        setRoute('admin');
        return;
      }
      if (profile.role !== 'buyer') return;

      if (detail.route === 'chat') {
        if (detail.threadId) {
          setBuyerChatThreadId(detail.threadId);
          setBuyerChatMode('thread');
        } else {
          setBuyerChatMode('inbox');
        }
        setBuyerChatOpen(true);
        return;
      }
      if (detail.route === 'orders' || detail.orderId) {
        if (detail.orderId) setSelectedOrderId(detail.orderId);
        setRoute('orders');
      }
    };

    if (typeof window !== 'undefined' && window.location.search) {
      const params = new URLSearchParams(window.location.search);
      const notifRoute = params.get('notif_route') || undefined;
      const notifOrderId = params.get('notif_order_id') || undefined;
      const notifThreadId = params.get('notif_thread_id') || undefined;
      const notifRole = params.get('notif_role') || undefined;
      if (notifRoute || notifOrderId || notifThreadId || notifRole) {
        applyNotificationTarget({
          role: notifRole,
          route: notifRoute,
          orderId: notifOrderId,
          threadId: notifThreadId,
        });
        params.delete('notif_route');
        params.delete('notif_order_id');
        params.delete('notif_thread_id');
        params.delete('notif_role');
        const nextQs = params.toString();
        const nextUrl = `${window.location.pathname}${nextQs ? `?${nextQs}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
      }
    }

    const handleCustomClick = (e: Event) => {
      const ce = e as CustomEvent<{
        role?: string;
        route?: string;
        orderId?: string;
        threadId?: string;
      }>;
      applyNotificationTarget(ce.detail);
    };

    const handleSwMessage = (e: MessageEvent) => {
      if (e.data?.type === 'PASAR_LOKAL_NOTIFICATION_CLICK') {
        applyNotificationTarget(e.data.payload);
      }
    };

    window.addEventListener(NOTIFICATION_CLICK_EVENT, handleCustomClick);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
    }
    return () => {
      window.removeEventListener(NOTIFICATION_CLICK_EVENT, handleCustomClick);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      }
    };
  }, [profile]);

  useEffect(() => {
    loadAuthAndProfile().then((me) => {
      if (me?.role === 'admin') {
        setRoute('admin');
      } else if (me) {
        const pendingTarget = readStoredPostLoginRoute();
        if (pendingTarget && pendingTarget !== 'login') {
          writeStoredPostLoginRoute(null);
          setPostLoginRoute(null);
          setRoute(pendingTarget);
        }
      }
    });
    if (!IS_DEMO_MODE && supabase) {
      const { data } = supabase.auth.onAuthStateChange((event) => {
        loadAuthAndProfile().then((me) => {
          if (event === 'SIGNED_IN') {
            if (me?.role === 'admin') {
              writeStoredPostLoginRoute(null);
              setPostLoginRoute(null);
              setRoute('admin');
            } else if (me) {
              const pendingTarget = readStoredPostLoginRoute();
              if (pendingTarget && pendingTarget !== 'login') {
                writeStoredPostLoginRoute(null);
                setPostLoginRoute(null);
                setRoute(pendingTarget);
              }
            }
          }
        });
        if (event === 'SIGNED_OUT') {
          setSelectedVenue('');
          setSelectedCategory('');
          setSearchQuery('');
          setSelectedProduct(null);
          setSelectedOrderId(null);
          setDetectedLocation(null);
          writeStoredPostLoginRoute(null);
          setPostLoginRoute(null);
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
      map[c.product.id] = (map[c.product.id] || 0) + c.quantity;
    });
    return map;
  }, [cart]);

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  const handleAddToCart = useCallback(
    (product: Product, qtyToAdd = 1, variant?: ProductVariant | null) => {
      const resolvedVariant =
        variant !== undefined ? variant : getDefaultVariant(product);
      const maxStock = resolvedVariant ? resolvedVariant.stock : product.stock;
      if (maxStock <= 0) return;

      const targetKey = getCartItemKey(product.id, resolvedVariant?.id);
      setCart((prev) => {
        const idx = prev.findIndex(
          (i) => getCartItemKey(i.product.id, i.variant?.id) === targetKey
        );
        if (idx === -1) {
          return [
            ...prev,
            {
              product,
              variant: resolvedVariant || null,
              quantity: Math.min(qtyToAdd, maxStock),
            },
          ];
        }
        const next = [...prev];
        const newQty = Math.min(maxStock, next[idx].quantity + qtyToAdd);
        next[idx] = {
          ...next[idx],
          product,
          variant: resolvedVariant || null,
          quantity: newQty,
        };
        return next;
      });
    },
    []
  );

  const handleQuickAddOne = useCallback(
    (product: Product) => {
      handleAddToCart(product, 1);
    },
    [handleAddToCart]
  );

  const handleChangeCartQty = useCallback(
    (productId: string, qty: number, variantId?: string | null) => {
      const matchItem = (i: CartItem) =>
        variantId !== undefined
          ? getCartItemKey(i.product.id, i.variant?.id) ===
            getCartItemKey(productId, variantId)
          : i.product.id === productId;

      if (qty <= 0) {
        setCart((prev) => prev.filter((i) => !matchItem(i)));
        return;
      }
      setCart((prev) =>
        prev.map((i) => {
          if (!matchItem(i)) return i;
          const maxStock = i.variant ? i.variant.stock : i.product.stock;
          return { ...i, quantity: Math.min(qty, maxStock) };
        })
      );
    },
    []
  );

  const handleRemoveCartItem = useCallback(
    (productId: string, variantId?: string | null) => {
      setCart((prev) =>
        prev.filter((i) =>
          variantId !== undefined
            ? getCartItemKey(i.product.id, i.variant?.id) !==
              getCartItemKey(productId, variantId)
            : i.product.id !== productId
        )
      );
    },
    []
  );

  const openLoginPage = useCallback((returnTo: AppRoute = 'home') => {
    const cleanReturn = returnTo === 'login' ? 'home' : returnTo;
    setPostLoginRoute(cleanReturn);
    writeStoredPostLoginRoute(cleanReturn);
    setRoute('login');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const clearPostLoginRoute = useCallback(() => {
    setPostLoginRoute(null);
    writeStoredPostLoginRoute(null);
  }, []);

  const handleNavigate = useCallback(
    (next: AppRoute) => {
      if (next === 'checkout' && !profile) {
        openLoginPage('checkout');
        return;
      }
      if (next === 'account') {
        setAccountTabMode('overview');
      }
      setRoute(next);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [profile, openLoginPage]
  );

  const handleOpenAddressSettings = useCallback(() => {
    setAccountTabMode('settings');
    setRoute('account');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    if (authChecked && !profile && route === 'checkout') {
      openLoginPage('checkout');
    }
  }, [authChecked, profile, route, openLoginPage]);

  const handleSelectProduct = useCallback(
    (p: Product) => {
      setSelectedProduct(p);
      handleNavigate('product');
    },
    [handleNavigate]
  );

  const showQuickCartToast = useCallback((text: string) => {
    setCartToast(text);
    window.setTimeout(() => {
      setCartToast((prev) => (prev === text ? null : prev));
    }, 2400);
  }, []);

  const handleOpenVariantPicker = useCallback(
    (
      p: Product,
      initialVariantId?: string | null,
      showDetailLink = true
    ) => {
      setVariantModalState({
        product: p,
        initialVariantId: initialVariantId ?? null,
        showDetailLink,
      });
    },
    []
  );

  const handleBuyNowFromStorefront = useCallback(
    (p: Product, qty: number, variant?: ProductVariant | null) => {
      handleAddToCart(p, qty, variant);
      handleNavigate('checkout');
    },
    [handleAddToCart, handleNavigate]
  );

  const handleVenueChange = useCallback((slug: string) => {
    setSelectedVenue(slug);
    setSelectedCategory('');
  }, []);

  const handleOpenBuyerInbox = useCallback(() => {
    if (!profile) {
      openLoginPage('home');
      return;
    }
    setBuyerChatMode('inbox');
    setBuyerChatOpen(true);
  }, [profile, openLoginPage]);

  const handleOpenOrders = useCallback(() => {
    handleNavigate('orders');
  }, [handleNavigate]);

  const handleOpenCart = useCallback(() => {
    handleNavigate('cart');
  }, [handleNavigate]);

  const handleOpenCategories = useCallback(() => {
    handleNavigate('categories');
  }, [handleNavigate]);

  const handleOpenOrderChat = (order: Order) => {
    const thread = getOrCreateOrderThread(
      order,
      (productId) => products.find((p) => p.id === productId)?.image_url
    );
    setBuyerChatThreadId(thread.id);
    setBuyerChatMode('thread');
    setBuyerChatOpen(true);
  };

  if (!authChecked) {
    return (
      <>
        <SplashScreen storeConfig={storeConfig} fadingOut={false} />
        <OfflineIndicator />
      </>
    );
  }

  if (route === 'login') {
    const isCheckoutRedirect = postLoginRoute === 'checkout';
    return (
      <>
        {!splashDismissed && (
          <SplashScreen storeConfig={storeConfig} fadingOut={splashFading} />
        )}
        <LoginPage
          storeConfig={storeConfig}
          redirectedFromCheckout={isCheckoutRedirect}
          detectedLocation={detectedLocation}
          backLabel={isCheckoutRedirect ? 'Kembali ke Keranjang' : 'Kembali ke Toko'}
          onBack={() => {
            const backTarget = isCheckoutRedirect ? 'cart' : 'home';
            clearPostLoginRoute();
            handleNavigate(backTarget);
          }}
          onLoginSuccess={async () => {
            const me = await loadAuthAndProfile();
            await loadCatalogAndConfig();
            const target =
              me?.role === 'admin'
                ? 'admin'
                : postLoginRoute && postLoginRoute !== 'login'
                ? postLoginRoute
                : 'home';
            clearPostLoginRoute();
            setRoute(target);
            window.scrollTo({ top: 0 });
          }}
        />
        <OfflineIndicator />
      </>
    );
  }

  const isDedicatedAdminView = route === 'admin' && profile?.role === 'admin';

  return (
    <div className="min-h-dvh flex flex-col bg-[#F8F8F6] text-zinc-900 overflow-x-clip">
      {!splashDismissed && (
        <SplashScreen storeConfig={storeConfig} fadingOut={splashFading} />
      )}
      {!isDedicatedAdminView && (
        <Navbar
          route={route}
          logoText={storeConfig.logo_text}
          logoUrl={storeConfig.logo_url}
          primaryColor={storeConfig.primary_color}
          cartCount={cartCount}
          unreadChatCount={unreadBuyerChats}
          orders={buyerOrders}
          seenOrderSignatures={seenOrderSignatures}
          onMarkOrderNotifRead={handleMarkOrderNotifRead}
          onMarkAllOrderNotifsRead={handleMarkAllOrderNotifsRead}
          onSelectOrderNotif={(ord) => {
            setSelectedOrderId(ord.id);
            handleNavigate('orders');
          }}
          onOpenInbox={handleOpenBuyerInbox}
          onNavigate={handleNavigate}
        />
      )}

      <main className={isDedicatedAdminView ? 'flex-1' : 'flex-1 md:pt-16'}>
        {!isDedicatedAdminView && profile?.role === 'admin' && (
          <div className="hero-surface border-b border-black/15 text-white px-4 sm:px-6 py-2 text-[12px]">
            <div className="mx-auto max-w-7xl flex items-center justify-between gap-3">
              <span className="font-medium text-white/90">
                Pratinjau Etalase Pembeli
              </span>
              <button
                type="button"
                onClick={() => handleNavigate('admin')}
                className="relative rounded-lg bg-white/15 hover:bg-white/25 px-3 min-h-[36px] font-semibold text-white transition-colors whitespace-nowrap after:absolute after:-inset-1"
              >
                Kembali ke Pusat Penjual
              </button>
            </div>
          </div>
        )}
        {route === 'home' && (
          <HomePage
            storeConfig={storeConfig}
            venues={venues}
            categories={categories}
            products={products}
            loading={loadingCatalog}
            error={catalogError}
            selectedVenue={selectedVenue}
            selectedCategory={selectedCategory}
            searchQuery={searchQuery}
            cartQuantities={cartQuantities}
            cartCount={cartCount}
            unreadChatCount={unreadBuyerChats}
            orders={buyerOrders}
            seenOrderSignatures={seenOrderSignatures}
            onMarkOrderNotifRead={handleMarkOrderNotifRead}
            onMarkAllOrderNotifsRead={handleMarkAllOrderNotifsRead}
            onSelectOrderNotif={(ord) => {
              setSelectedOrderId(ord.id);
              handleNavigate('orders');
            }}
            onOpenInbox={handleOpenBuyerInbox}
            onOpenOrders={handleOpenOrders}
            onSearchChange={setSearchQuery}
            onVenueChange={handleVenueChange}
            onCategoryChange={setSelectedCategory}
            onSelectProduct={handleSelectProduct}
            onPickVariant={(p) => handleOpenVariantPicker(p, null, true)}
            onAddToCart={handleQuickAddOne}
            onChangeCartQty={handleChangeCartQty}
            onOpenCart={handleOpenCart}
            onOpenCategories={handleOpenCategories}
          />
        )}

        {route === 'categories' && (
          <CategoriesPage
            storeConfig={storeConfig}
            venues={venues}
            categories={categories}
            products={products}
            selectedVenue={selectedVenue}
            selectedCategory={selectedCategory}
            searchQuery={searchQuery}
            cartQuantities={cartQuantities}
            onSearchChange={setSearchQuery}
            onSelectVenue={handleVenueChange}
            onSelectCategory={setSelectedCategory}
            onSelectProduct={handleSelectProduct}
            onPickVariant={(p) => handleOpenVariantPicker(p, null, true)}
            onAddToCart={handleQuickAddOne}
            onChangeCartQty={handleChangeCartQty}
          />
        )}

        {route === 'product' && selectedProduct && (
          <ProductDetailPage
            product={
              products.find((p) => p.id === selectedProduct.id) || selectedProduct
            }
            venueName={
              venues.find(
                (v) =>
                  v.slug ===
                  resolveProductVenueSlug(
                    products.find((p) => p.id === selectedProduct.id) || selectedProduct,
                    categories
                  )
              )?.name
            }
            storeConfig={storeConfig}
            cart={cart}
            currentCartQty={cartQuantities[selectedProduct.id] || 0}
            profile={profile}
            accessToken={accessToken}
            onBack={() => handleNavigate('home')}
            onAddQty={(p, q, v) => handleAddToCart(p, q, v)}
            onBuyNowDirect={(p, q, v) => handleBuyNowFromStorefront(p, q, v)}
            onOpenVariantPicker={(p, initialVarId) =>
              handleOpenVariantPicker(p, initialVarId, false)
            }
            onGoToCart={() => handleNavigate('cart')}
            onRequireLogin={() => openLoginPage('product')}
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
            onProceedToCheckout={() => {
              if (!profile) {
                openLoginPage('checkout');
                return;
              }
              handleNavigate('checkout');
            }}
            onBackToCart={() => handleNavigate('cart')}
            onBackToHome={() => handleNavigate('home')}
            onRequireLogin={() => openLoginPage('checkout')}
            onOpenAddressSettings={handleOpenAddressSettings}
            onAddressesChanged={async () => {
              await loadAuthAndProfile();
            }}
            onOrderCreated={(ord) => {
              setCart([]);
              setSelectedOrderId(ord.id);
              setBuyerOrders((prev) => [ord, ...prev.filter((o) => o.id !== ord.id)]);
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
            unreadChatCount={unreadBuyerChats}
            onRequireLogin={() => openLoginPage('orders')}
            onProductsChanged={loadCatalogAndConfig}
            onOrdersUpdated={setBuyerOrders}
            onOpenOrderChat={handleOpenOrderChat}
            onOpenInbox={handleOpenBuyerInbox}
            getProductImage={(productId) => products.find((p) => p.id === productId)?.image_url}
          />
        )}

        {route === 'account' && (
          <AccountPage
            profile={profile}
            accessToken={accessToken}
            storeConfig={storeConfig}
            addresses={addresses}
            detectedLocation={detectedLocation}
            initialView={accountTabMode}
            onViewChange={setAccountTabMode}
            onOpenLogin={() => openLoginPage('account')}
            onRefreshAuthAndData={async () => {
              await loadAuthAndProfile();
              await loadCatalogAndConfig();
            }}
            onLoggedOut={() => {
              setSelectedVenue('');
              setSelectedCategory('');
              setSearchQuery('');
              setSelectedProduct(null);
              setSelectedOrderId(null);
              setDetectedLocation(null);
              clearPostLoginRoute();
              handleNavigate('home');
            }}
          />
        )}

        {route === 'admin' && (
          <AdminDashboardPage
            profile={profile}
            accessToken={accessToken}
            venues={venues}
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
              product_grid_columns_mobile: storeConfig.product_grid_columns_mobile,
              product_grid_columns_desktop: storeConfig.product_grid_columns_desktop,
            }}
            onDataUpdated={loadCatalogAndConfig}
            onPreviewStorefront={() => handleNavigate('home')}
            onLoggedOut={async () => {
              setSelectedVenue('');
              setSelectedCategory('');
              setSearchQuery('');
              setSelectedProduct(null);
              setSelectedOrderId(null);
              setDetectedLocation(null);
              clearPostLoginRoute();
              await loadAuthAndProfile();
              handleNavigate('home');
            }}
          />
        )}
      </main>

      {!isDedicatedAdminView && (
        <footer className="hidden md:block border-t border-zinc-200 bg-white py-5 px-6 text-xs text-zinc-500">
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

      {!isDedicatedAdminView && profile && (
        <ChatPopupModal
          isOpen={buyerChatOpen}
          mode={buyerChatMode}
          onChangeMode={setBuyerChatMode}
          viewerRole="buyer"
          viewerName={profile.full_name || 'Pembeli'}
          buyerId={profile.id}
          buyerProfile={profile}
          storeName={storeConfig.store_name}
          accentColor={storeConfig.primary_color}
          activeThreadId={buyerChatThreadId}
          orders={buyerOrders}
          products={products}
          onSelectThread={setBuyerChatThreadId}
          onOpenOrder={(orderId) => {
            setSelectedOrderId(orderId);
            setBuyerChatOpen(false);
            handleNavigate('orders');
          }}
          onClose={() => setBuyerChatOpen(false)}
        />
      )}

      {!isDedicatedAdminView && (
        <VariantPickerModal
          product={
            variantModalState
              ? products.find((p) => p.id === variantModalState.product.id) ||
                variantModalState.product
              : null
          }
          initialVariantId={variantModalState?.initialVariantId}
          cart={cart}
          accentColor={storeConfig.primary_color}
          venueName={
            variantModalState
              ? venues.find(
                  (v) =>
                    v.slug ===
                    resolveProductVenueSlug(
                      variantModalState.product,
                      categories
                    )
                )?.name
              : undefined
          }
          showDetailLink={variantModalState?.showDetailLink ?? true}
          onClose={() => setVariantModalState(null)}
          onAddToCart={(p, qty, variant) => {
            handleAddToCart(p, qty, variant);
            setVariantModalState(null);
            showQuickCartToast(`${p.name} (${variant.name}) ditambahkan`);
          }}
          onBuyNow={(p, qty, variant) => {
            setVariantModalState(null);
            handleBuyNowFromStorefront(p, qty, variant);
          }}
          onViewDetail={handleSelectProduct}
        />
      )}

      {cartToast && (
        <div
          role="status"
          className="fixed bottom-[calc(84px+env(safe-area-inset-bottom,0px))] md:bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-full bg-zinc-900/95 px-4 py-2.5 text-[12px] font-semibold text-white shadow-lg backdrop-blur-sm max-w-[92vw]"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="truncate">{cartToast}</span>
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
