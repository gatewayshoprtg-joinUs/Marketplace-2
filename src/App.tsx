import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { defaultStoreConfig } from './config/storeConfig';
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
import { resolveProductVenueSlug } from './lib/venues';
import {
  isSupabaseConfigured,
  SUPABASE_CONFIG_ERROR_MESSAGE,
  supabase,
  translateSupabaseError,
} from './lib/supabase';
import { AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import { AppRoute, Navbar } from './components/Navbar';
import { getOrderNotificationSignature } from './components/BuyerOrderNotifications';
import { ChatPopupModal } from './components/ChatPopupModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { SplashScreen } from './components/SplashScreen';
import { VariantPickerModal } from './components/VariantPickerModal';
import {
  getOrCreateOrderThread,
  getUnreadChatThreadsCount,
  listChatThreadsPage,
} from './lib/chatStore';
import {
  NOTIFICATION_CLICK_EVENT,
  setupAutoNotificationPrompt,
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

function extractOAuthCallbackError(): string | null {
  if (typeof window === 'undefined') return null;
  const searchParams = new URLSearchParams(window.location.search || '');
  const rawHash = (window.location.hash || '').replace(/^#/, '');
  const hashParams = new URLSearchParams(rawHash);
  const errCode = searchParams.get('error') || hashParams.get('error');
  const errDesc =
    searchParams.get('error_description') || hashParams.get('error_description');
  if (!errCode && !errDesc) return null;
  return translateSupabaseError(
    { message: errDesc || errCode || 'access_denied' },
    { fallback: 'Gagal masuk dengan Google. Silakan coba kembali.' }
  );
}

function cleanOAuthParamsFromUrl(): void {
  if (typeof window === 'undefined') return;
  const params = new URLSearchParams(window.location.search || '');
  let changed = false;
  for (const key of ['code', 'state', 'error', 'error_code', 'error_description']) {
    if (params.has(key)) {
      params.delete(key);
      changed = true;
    }
  }

  let nextHash = window.location.hash || '';
  if (nextHash) {
    const rawHash = nextHash.replace(/^#/, '');
    const hashParams = new URLSearchParams(rawHash);
    const hasOAuthHash =
      hashParams.has('access_token') ||
      hashParams.has('refresh_token') ||
      hashParams.has('error') ||
      hashParams.has('error_description');
    if (hasOAuthHash) {
      nextHash = '';
      changed = true;
    }
  }

  if (changed) {
    const nextQs = params.toString();
    const nextUrl = `${window.location.pathname}${nextQs ? `?${nextQs}` : ''}${nextHash}`;
    window.history.replaceState({}, '', nextUrl);
  }
}

export default function App() {
  const [oauthLoginError, setOauthLoginError] = useState<string | null>(() =>
    extractOAuthCallbackError()
  );
  const [route, setRoute] = useState<AppRoute>(() =>
    extractOAuthCallbackError() ? 'login' : 'home'
  );
  const [postLoginRoute, setPostLoginRoute] = useState<AppRoute | null>(null);
  const postLoginRouteRef = useRef<AppRoute | null>(null);
  const [splashMinDone, setSplashMinDone] = useState(
    () => isReturningFromOAuthCallback() || Boolean(extractOAuthCallbackError())
  );
  const [splashFading, setSplashFading] = useState(false);
  const [splashDismissed, setSplashDismissed] = useState(
    () => isReturningFromOAuthCallback() || Boolean(extractOAuthCallbackError())
  );
  const [storeConfig, setStoreConfig] =
    useState<PublicStoreConfig>(initialStoreConfig);
  const [venues, setVenues] = useState<ShoppingVenue[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [productsTotal, setProductsTotal] = useState(0);
  const [productsHasMore, setProductsHasMore] = useState(false);
  const [productsPage, setProductsPage] = useState(0);
  const [loadingMoreProducts, setLoadingMoreProducts] = useState(false);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [selectedVenue, setSelectedVenue] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  const selectedVenueRef = useRef(selectedVenue);
  selectedVenueRef.current = selectedVenue;
  const selectedCategoryRef = useRef(selectedCategory);
  selectedCategoryRef.current = selectedCategory;
  const debouncedSearchRef = useRef(debouncedSearchQuery);
  debouncedSearchRef.current = debouncedSearchQuery;
  const productQuerySeqRef = useRef(0);
  const initialCatalogDoneRef = useRef(false);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [buyerOrders, setBuyerOrders] = useState<Order[]>([]);
  const [seenOrderSignatures, setSeenOrderSignatures] = useState<Record<string, string>>({});
  const [authChecked, setAuthChecked] = useState(() => !isSupabaseConfigured);
  const profileRef = useRef<Profile | null>(null);
  profileRef.current = profile;
  const routeRef = useRef<AppRoute>(route);
  routeRef.current = route;
  const loadedUserIdRef = useRef<string | null>(null);
  const authLoadInflightRef = useRef<Promise<Profile | null> | null>(null);
  const initialAuthDoneRef = useRef(false);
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
  // Dinonaktifkan sementara hingga Fitur 5 (Live presence khusus admin/penjual)
  useReportBuyerPresence({
    enabled: false,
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

  const lastBuyerChatRefreshRef = useRef(0);
  const refreshBuyerUnreadChats = useCallback(
    async (force = false) => {
      if (!isSupabaseConfigured || !profile?.id || profile.role !== 'buyer') {
        setUnreadBuyerChats(0);
        return;
      }
      const now = Date.now();
      if (!force && now - lastBuyerChatRefreshRef.current < 15_000) return;
      lastBuyerChatRefreshRef.current = now;
      try {
        const unreadCount = await getUnreadChatThreadsCount('buyer', profile.id);
        setUnreadBuyerChats(unreadCount);
        if (unreadCount > 0) {
          const page0 = await listChatThreadsPage({
            viewerRole: 'buyer',
            buyerId: profile.id,
            page: 0,
            pageSize: 20,
            buyerProfileHint: profile,
          });
          await syncAndNotifyUnreadChats(
            'buyer',
            page0.items,
            storeConfig.store_name
          );
        }
      } catch {
        // Abaikan gangguan sementara saat menyegarkan jumlah chat belum dibaca
      }
    },
    [profile, storeConfig.store_name]
  );

  useEffect(() => {
    void refreshBuyerUnreadChats(true);
  }, [refreshBuyerUnreadChats]);

  useEffect(() => {
    postLoginRouteRef.current = postLoginRoute;
  }, [postLoginRoute]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearchQuery(searchQuery.trim());
    }, 280);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const syncCartWithProducts = useCallback((prods: Product[]) => {
    if (prods.length === 0) return;
    const prodMap = new Map(prods.map((p) => [p.id, p]));
    setCart((prev) => {
      if (prev.length === 0) return prev;
      let changed = false;
      const next: CartItem[] = [];
      for (const item of prev) {
        const latest = prodMap.get(item.product.id);
        if (!latest) {
          // Jangan hapus item keranjang hanya karena filter/halaman aktif tidak memuatnya
          next.push(item);
          continue;
        }
        if (!latest.is_active) {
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
  }, []);

  const loadCatalogAndConfig = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const seq = ++productQuerySeqRef.current;
    setLoadingCatalog(true);
    setCatalogError(null);
    try {
      const [cfg, venueList, cats, prodPage] = await Promise.all([
        apiClient.getPublicStoreConfig(),
        apiClient.listVenues(),
        apiClient.listCategories(),
        apiClient.listProductsPage({
          page: 0,
          pageSize: 24,
          venueSlug: selectedVenueRef.current || undefined,
          categorySlug: selectedCategoryRef.current || undefined,
          search: debouncedSearchRef.current || undefined,
        }),
      ]);
      if (seq !== productQuerySeqRef.current) return;
      setStoreConfig(cfg);
      setVenues(venueList);
      setCategories(cats);
      setProducts(prodPage.items);
      setProductsTotal(prodPage.total);
      setProductsHasMore(prodPage.hasMore);
      setProductsPage(0);
      initialCatalogDoneRef.current = true;
      syncCartWithProducts(prodPage.items);
    } catch {
      if (seq !== productQuerySeqRef.current) return;
      setCatalogError(
        'Gagal memuat katalog produk dari server. Silakan muat ulang halaman.'
      );
    } finally {
      if (seq === productQuerySeqRef.current) {
        setLoadingCatalog(false);
      }
    }
  }, [syncCartWithProducts]);

  const loadMoreProducts = useCallback(async () => {
    if (!isSupabaseConfigured || loadingMoreProducts || !productsHasMore) return;
    const nextPage = productsPage + 1;
    const seq = productQuerySeqRef.current;
    setLoadingMoreProducts(true);
    try {
      const prodPage = await apiClient.listProductsPage({
        page: nextPage,
        pageSize: 24,
        venueSlug: selectedVenueRef.current || undefined,
        categorySlug: selectedCategoryRef.current || undefined,
        search: debouncedSearchRef.current || undefined,
      });
      if (seq !== productQuerySeqRef.current) return;
      setProducts((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        const appended = prodPage.items.filter((p) => !seen.has(p.id));
        return [...prev, ...appended];
      });
      setProductsTotal(prodPage.total);
      setProductsHasMore(prodPage.hasMore);
      setProductsPage(nextPage);
      syncCartWithProducts(prodPage.items);
    } catch {
      // Abaikan gangguan sementara saat memuat halaman berikutnya
    } finally {
      setLoadingMoreProducts(false);
    }
  }, [loadingMoreProducts, productsHasMore, productsPage, syncCartWithProducts]);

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

  const loadAuthAndProfile = useCallback(
    async (options?: {
      force?: boolean;
      allowSessionReuse?: boolean;
    }): Promise<Profile | null> => {
      if (!isSupabaseConfigured) {
        setAuthChecked(true);
        initialAuthDoneRef.current = true;
        return null;
      }

      if (authLoadInflightRef.current) {
        return authLoadInflightRef.current;
      }

      const promise = (async (): Promise<Profile | null> => {
        try {
          const { data } = await supabase.auth.getSession();
          const sessionUser = data.session?.user || null;
          if (!sessionUser) {
            loadedUserIdRef.current = null;
            setProfile(null);
            setAddresses([]);
            setBuyerOrders([]);
            return null;
          }

          if (
            options?.allowSessionReuse &&
            !options?.force &&
            loadedUserIdRef.current === sessionUser.id &&
            profileRef.current
          ) {
            return profileRef.current;
          }

          const me = await apiClient.getMe();
          loadedUserIdRef.current = me?.id ?? sessionUser.id;
          setProfile(me);
          if (me) {
            const addrs = await apiClient.listAddresses().catch(() => []);
            setAddresses(addrs);
          } else {
            setAddresses([]);
            setBuyerOrders([]);
          }
          return me;
        } catch {
          loadedUserIdRef.current = null;
          setProfile(null);
          setAddresses([]);
          setBuyerOrders([]);
          return null;
        } finally {
          initialAuthDoneRef.current = true;
          setAuthChecked(true);
          authLoadInflightRef.current = null;
        }
      })();

      authLoadInflightRef.current = promise;
      return promise;
    },
    []
  );

  const persistSeenOrderSignatures = (next: Record<string, string>) => {
    setSeenOrderSignatures(next);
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
    void loadCatalogAndConfig();
  }, [loadCatalogAndConfig]);

  useEffect(() => {
    if (!isSupabaseConfigured || !initialCatalogDoneRef.current) return;
    const seq = ++productQuerySeqRef.current;
    setLoadingCatalog(true);
    setCatalogError(null);
    void apiClient
      .listProductsPage({
        page: 0,
        pageSize: 24,
        venueSlug: selectedVenue || undefined,
        categorySlug: selectedCategory || undefined,
        search: debouncedSearchQuery || undefined,
      })
      .then((prodPage) => {
        if (seq !== productQuerySeqRef.current) return;
        setProducts(prodPage.items);
        setProductsTotal(prodPage.total);
        setProductsHasMore(prodPage.hasMore);
        setProductsPage(0);
        syncCartWithProducts(prodPage.items);
      })
      .catch(() => {
        if (seq !== productQuerySeqRef.current) return;
        setCatalogError(
          'Gagal memuat katalog produk dari server. Silakan muat ulang halaman.'
        );
      })
      .finally(() => {
        if (seq === productQuerySeqRef.current) {
          setLoadingCatalog(false);
        }
      });
  }, [selectedVenue, selectedCategory, debouncedSearchQuery, syncCartWithProducts]);

  useEffect(() => {
    if (!profile?.id) return;
    return setupAutoNotificationPrompt();
  }, [profile?.id]);

  // Sinkronisasi notifikasi di luar aplikasi untuk Pembeli (tanpa fetch orders otomatis)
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
    if (!isSupabaseConfigured || !profile?.id || profile.role !== 'buyer') return;

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void refreshBuyerUnreadChats(false);
      }
    };
    const onOnline = () => {
      void refreshBuyerUnreadChats(false);
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [profile?.id, profile?.role, refreshBuyerUnreadChats]);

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
    if (!isSupabaseConfigured) return;

    void loadAuthAndProfile().then((me) => {
      cleanOAuthParamsFromUrl();
      if (me?.role === 'admin') {
        setOauthLoginError(null);
        setRoute('admin');
      } else if (me) {
        setOauthLoginError(null);
        const pendingTarget = postLoginRouteRef.current;
        if (pendingTarget && pendingTarget !== 'login' && pendingTarget !== 'admin') {
          postLoginRouteRef.current = null;
          setPostLoginRoute(null);
          setRoute(pendingTarget);
        }
      }
    });

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        loadedUserIdRef.current = null;
        setProfile(null);
        setAddresses([]);
        setBuyerOrders([]);
        setSeenOrderSignatures({});
        setBuyerChatOpen(false);
        setBuyerChatThreadId(null);
        setUnreadBuyerChats(0);
        setSelectedVenue('');
        setSelectedCategory('');
        setSearchQuery('');
        setSelectedProduct(null);
        setSelectedOrderId(null);
        setDetectedLocation(null);
        postLoginRouteRef.current = null;
        setPostLoginRoute(null);
        setRoute('home');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (event === 'INITIAL_SESSION') {
        return;
      }

      if (event === 'TOKEN_REFRESHED') {
        const nextUserId = session?.user?.id ?? null;
        if (nextUserId && loadedUserIdRef.current === nextUserId && profileRef.current) {
          return;
        }
      }

      if (event === 'SIGNED_IN') {
        const nextUserId = session?.user?.id ?? null;
        if (
          nextUserId &&
          loadedUserIdRef.current === nextUserId &&
          profileRef.current &&
          routeRef.current !== 'login'
        ) {
          return;
        }
      }

      void loadAuthAndProfile({
        force: event === 'USER_UPDATED',
        allowSessionReuse: event === 'SIGNED_IN',
      }).then((me) => {
        cleanOAuthParamsFromUrl();
        if (event === 'SIGNED_IN') {
          setOauthLoginError(null);
          if (me?.role === 'admin') {
            postLoginRouteRef.current = null;
            setPostLoginRoute(null);
            setRoute('admin');
          } else if (me) {
            const pendingTarget = postLoginRouteRef.current;
            if (pendingTarget && pendingTarget !== 'login' && pendingTarget !== 'admin') {
              postLoginRouteRef.current = null;
              setPostLoginRoute(null);
              setRoute(pendingTarget);
            } else if (routeRef.current === 'login') {
              setRoute('home');
            }
          }
        }
      });
    });

    return () => {
      data.subscription.unsubscribe();
    };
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
    postLoginRouteRef.current = cleanReturn;
    setPostLoginRoute(cleanReturn);
    setRoute('login');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const clearPostLoginRoute = useCallback(() => {
    postLoginRouteRef.current = null;
    setPostLoginRoute(null);
  }, []);

  const handleNavigate = useCallback(
    (next: AppRoute) => {
      if (next === 'admin' && profileRef.current?.role !== 'admin') {
        setRoute('home');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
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
    if (!authChecked) return;
    if (!profile && route === 'checkout') {
      openLoginPage('checkout');
    } else if (route === 'admin' && profile?.role !== 'admin') {
      setRoute('home');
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
    if (!profile) {
      openLoginPage('orders');
      return;
    }
    void (async () => {
      try {
        const thread = await getOrCreateOrderThread(order, order.seller_id);
        setBuyerChatThreadId(thread.id);
        setBuyerChatMode('thread');
        setBuyerChatOpen(true);
      } catch (err) {
        showQuickCartToast(
          err instanceof Error
            ? err.message
            : 'Gagal membuka percakapan pesanan.'
        );
      }
    })();
  };

  if (!isSupabaseConfigured) {
    return (
      <div className="min-h-dvh bg-[#F8F8F6] text-zinc-900 flex items-center justify-center p-4">
        <div
          role="alert"
          className="w-full max-w-lg rounded-2xl border border-rose-200 bg-white p-6 sm:p-8 shadow-card space-y-4"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-700 border border-rose-200">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="space-y-1 min-w-0">
              <h1 className="font-display text-lg font-bold text-zinc-900">
                Konfigurasi Supabase Belum Lengkap
              </h1>
              <p className="text-[13px] text-zinc-600 leading-relaxed">
                {SUPABASE_CONFIG_ERROR_MESSAGE}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-stone-50 p-3.5 text-[12px] text-zinc-700 space-y-1.5">
            <p className="font-semibold text-zinc-900">
              Variabel lingkungan yang wajib diatur di Cloudflare / build Vite:
            </p>
            <ul className="list-disc pl-4 space-y-0.5 font-mono text-[11px] text-zinc-700">
              <li>VITE_SUPABASE_URL</li>
              <li>VITE_SUPABASE_ANON_KEY</li>
            </ul>
          </div>

          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-zinc-900 px-4 py-2.5 text-[13px] font-semibold text-white hover:bg-zinc-800 min-h-[44px]"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Muat Ulang Halaman</span>
          </button>
        </div>
      </div>
    );
  }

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
          initialError={oauthLoginError}
          onClearInitialError={() => setOauthLoginError(null)}
          backLabel={isCheckoutRedirect ? 'Kembali ke Keranjang' : 'Kembali ke Toko'}
          onBack={() => {
            const backTarget = isCheckoutRedirect ? 'cart' : 'home';
            setOauthLoginError(null);
            clearPostLoginRoute();
            handleNavigate(backTarget);
          }}
          onLoginSuccess={async () => {
            setOauthLoginError(null);
            const me = await loadAuthAndProfile({ allowSessionReuse: true });
            if (!initialCatalogDoneRef.current || catalogError) {
              await loadCatalogAndConfig();
            }
            const target =
              me?.role === 'admin'
                ? 'admin'
                : postLoginRoute && postLoginRoute !== 'login' && postLoginRoute !== 'admin'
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
            totalServerCount={productsTotal}
            hasMoreServer={productsHasMore}
            loadingMoreServer={loadingMoreProducts}
            onLoadMoreServer={loadMoreProducts}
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
            totalServerCount={productsTotal}
            hasMoreServer={productsHasMore}
            loadingMoreServer={loadingMoreProducts}
            onLoadMoreServer={loadMoreProducts}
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
              if (profileRef.current) {
                const addrs = await apiClient.listAddresses().catch(() => []);
                setAddresses(addrs);
              }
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
            storeConfig={storeConfig}
            addresses={addresses}
            detectedLocation={detectedLocation}
            initialView={accountTabMode}
            onViewChange={setAccountTabMode}
            onOpenLogin={() => openLoginPage('account')}
            onRefreshAuthAndData={async () => {
              await loadAuthAndProfile({ force: true });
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
          onUnreadCountChanged={() => void refreshBuyerUnreadChats(true)}
          onClose={() => {
            setBuyerChatOpen(false);
            void refreshBuyerUnreadChats(true);
          }}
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
