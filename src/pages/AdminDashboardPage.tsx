import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ExternalLink,
  Grid,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  Package,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Users,
  X,
} from 'lucide-react';
import {
  AdminDashboardSummary,
  Category,
  Order,
  OrderStatus,
  Product,
  Profile,
  ShoppingVenue,
  StoreSettingsAdmin,
} from '../types/marketplace';
import { ApiError, apiClient } from '../lib/apiClient';
import {
  getOrCreateOrderThread,
  getOrderThreadsUnreadMap,
  getUnreadAdminMessagesTotal,
  listChatThreadsPage,
} from '../lib/chatStore';
import {
  NOTIFICATION_CLICK_EVENT,
  playTransactionChime,
  showExternalNotification,
  syncAndNotifyAdminOrders,
  syncAndNotifyUnreadChats,
} from '../lib/externalNotifications';
import { useAdminPresence } from '../lib/adminPresence';
import { getProductTotalStock } from '../lib/variants';
import { ORDER_STATUS_META } from '../lib/format';
import { getSupabaseClient, supabase, translateSupabaseError } from '../lib/supabase';
import { StoreLogo } from '../components/StoreLogo';
import { NotificationPermissionControl } from '../components/NotificationPermissionControl';
import { ChatInboxPanel } from '../components/ChatInboxPanel';
import { ChatPopupModal } from '../components/ChatPopupModal';
import { AdminOverviewView } from '../components/admin/AdminOverviewView';
import { AdminOrdersView } from '../components/admin/AdminOrdersView';
import {
  AdminProductsView,
  ProductFormPayload,
} from '../components/admin/AdminProductsView';
import { AdminCategoriesView } from '../components/admin/AdminCategoriesView';
import { AdminSettingsView } from '../components/admin/AdminSettingsView';

interface AdminDashboardPageProps {
  profile: Profile | null;
  venues?: ShoppingVenue[];
  categories: Category[];
  storeSettings: StoreSettingsAdmin;
  onDataUpdated: () => Promise<void>;
  onPreviewStorefront?: () => void;
  onLoggedOut: () => void;
}

type AdminTab =
  | 'overview'
  | 'orders'
  | 'chat'
  | 'products'
  | 'categories'
  | 'settings';

const NAV_ITEMS: {
  id: AdminTab;
  label: string;
  description: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'overview',
    label: 'Ringkasan',
    description: 'Omset, grafik & prioritas harian',
    Icon: LayoutDashboard,
  },
  {
    id: 'orders',
    label: 'Pesanan & COD',
    description: 'Antrean pesanan, ongkir & kurir',
    Icon: ShoppingBag,
  },
  {
    id: 'chat',
    label: 'Chat & Inbox',
    description: 'Pesan langsung dengan pembeli',
    Icon: MessageCircle,
  },
  {
    id: 'products',
    label: 'Produk & Stok',
    description: 'Katalog, harga & restok barang',
    Icon: Package,
  },
  {
    id: 'categories',
    label: 'Kategori',
    description: 'Pengelompokan etalase toko',
    Icon: Grid,
  },
  {
    id: 'settings',
    label: 'Pengaturan Toko',
    description: 'Identitas, GPS & tarif ongkir',
    Icon: Settings,
  },
];

export const AdminDashboardPage: React.FC<AdminDashboardPageProps> = ({
  profile,
  venues: initialVenues = [],
  categories,
  storeSettings: initialStoreSettings,
  onDataUpdated,
  onPreviewStorefront,
  onLoggedOut,
}) => {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openNewProductSignal, setOpenNewProductSignal] = useState(false);

  const [summary, setSummary] = useState<AdminDashboardSummary | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersPage, setOrdersPage] = useState(0);
  const [ordersTotal, setOrdersTotal] = useState(0);
  const [ordersHasMore, setOrdersHasMore] = useState(false);
  const [loadingMoreOrders, setLoadingMoreOrders] = useState(false);
  const [orderQuery, setOrderQuery] = useState<{
    status: 'all' | OrderStatus;
    search: string;
  }>({ status: 'all', search: '' });

  const [products, setProducts] = useState<Product[]>([]);
  const [productsPage, setProductsPage] = useState(0);
  const [productsTotal, setProductsTotal] = useState(0);
  const [productsHasMore, setProductsHasMore] = useState(false);
  const [loadingMoreProducts, setLoadingMoreProducts] = useState(false);
  const [productQuery, setProductQuery] = useState<{
    venueSlug: string;
    categoryId: string;
    stockFilter: 'all' | 'low' | 'out' | 'inactive';
    search: string;
  }>({ venueSlug: 'all', categoryId: 'all', stockFilter: 'all', search: '' });

  const [adminVenues, setAdminVenues] = useState<ShoppingVenue[]>(initialVenues);
  const [adminCategories, setAdminCategories] = useState<Category[]>(categories);
  const [settings, setSettings] = useState<StoreSettingsAdmin>(initialStoreSettings);

  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [unreadAdminChats, setUnreadAdminChats] = useState<number>(0);
  const [orderUnreadCounts, setOrderUnreadCounts] = useState<Record<string, number>>({});
  const [chatThreadsRevision, setChatThreadsRevision] = useState(0);
  const [openingChatOrderId, setOpeningChatOrderId] = useState<string | null>(null);
  const [chatPopupOpen, setChatPopupOpen] = useState(false);
  const [chatPopupMode, setChatPopupMode] = useState<'thread' | 'inbox'>('thread');
  const [activeChatThreadId, setActiveChatThreadId] = useState<string | null>(null);

  const adminPresence = useAdminPresence({
    enabled: Boolean(profile?.id && profile.role === 'admin'),
    adminId: profile?.id,
    adminName: profile?.full_name || 'Admin Toko',
    adminEmail: profile?.email,
  });

  const storeNameRef = useRef(settings.store_name);
  storeNameRef.current = settings.store_name;
  const ordersRef = useRef<Order[]>(orders);
  ordersRef.current = orders;

  const refreshAdminChatSummary = useCallback(async () => {
    if (!profile?.id || profile.role !== 'admin') {
      setUnreadAdminChats(0);
      setOrderUnreadCounts({});
      return;
    }
    try {
      const currentOrders = ordersRef.current;
      const orderIds = currentOrders.map((o) => o.id);
      const [unreadCount, unreadMap] = await Promise.all([
        getUnreadAdminMessagesTotal(),
        orderIds.length > 0
          ? getOrderThreadsUnreadMap(orderIds, 'admin')
          : Promise.resolve({} as Record<string, number>),
      ]);
      setUnreadAdminChats(unreadCount);
      setOrderUnreadCounts(unreadMap);

      if (unreadCount > 0) {
        const page0 = await listChatThreadsPage({
          viewerRole: 'admin',
          page: 0,
          pageSize: 20,
          ordersHint: currentOrders,
        });
        await syncAndNotifyUnreadChats(
          'admin',
          page0.items,
          storeNameRef.current || 'Pasar Lokal'
        );
      }
    } catch {
      // Abaikan gangguan sementara saat menyegarkan ringkasan chat admin
    }
  }, [profile?.id, profile?.role]);

  useEffect(() => {
    void refreshAdminChatSummary();
  }, [refreshAdminChatSummary]);

  useEffect(() => {
    if (!profile?.id || profile.role !== 'admin' || orders.length === 0) {
      setOrderUnreadCounts({});
      return;
    }
    let cancelled = false;
    void getOrderThreadsUnreadMap(
      orders.map((o) => o.id),
      'admin'
    )
      .then((map) => {
        if (!cancelled) setOrderUnreadCounts(map);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [profile?.id, profile?.role, orders]);

  const loadSeqRef = useRef(0);
  const orderQuerySeqRef = useRef(0);
  const productQuerySeqRef = useRef(0);
  const settingsDirtyRef = useRef(false);
  const onDataUpdatedRef = useRef(onDataUpdated);
  onDataUpdatedRef.current = onDataUpdated;
  const orderQueryRef = useRef(orderQuery);
  orderQueryRef.current = orderQuery;
  const productQueryRef = useRef(productQuery);
  productQueryRef.current = productQuery;

  const handleSettingsChange = useCallback<
    React.Dispatch<React.SetStateAction<StoreSettingsAdmin>>
  >((updater) => {
    settingsDirtyRef.current = true;
    setSettings(updater);
  }, []);

  const rawColor = (settings?.primary_color || '').trim();
  const accentColor = /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/.test(rawColor)
    ? rawColor
    : '#356B65';

  const loadAdminData = useCallback(
    async (opts: boolean | { manual?: boolean; silent?: boolean } = false) => {
      if (!profile || profile.role !== 'admin') return;
      const manual = typeof opts === 'boolean' ? opts : Boolean(opts.manual);
      const silent = typeof opts === 'object' ? Boolean(opts.silent) : false;

      const seq = ++loadSeqRef.current;
      if (!silent) {
        setLoading(true);
        setErrorMsg(null);
      }
      if (manual) {
        setFeedback(null);
      }

      try {
        const minSpinPromise = manual
          ? new Promise<void>((resolve) => window.setTimeout(resolve, 650))
          : Promise.resolve();

        const [sumRes, ordPageRes, prodPageRes, venueRes, catRes, setRes] = await Promise.all([
          apiClient.adminDashboard(),
          apiClient.adminListOrdersPage({
            page: 0,
            pageSize: 25,
            status: orderQueryRef.current.status,
            search: orderQueryRef.current.search,
          }),
          apiClient.adminListProductsPage({
            page: 0,
            pageSize: 24,
            venueSlug: productQueryRef.current.venueSlug,
            categoryId: productQueryRef.current.categoryId,
            stockFilter: productQueryRef.current.stockFilter,
            search: productQueryRef.current.search,
          }),
          apiClient.adminListVenues(manual),
          apiClient.adminListCategories(manual),
          apiClient.adminGetStoreSettings(manual),
          minSpinPromise,
        ]);
        if (seq !== loadSeqRef.current) return;

        setSummary(sumRes);
        setOrders(ordPageRes.items);
        setOrdersPage(ordPageRes.page);
        setOrdersTotal(ordPageRes.total);
        setOrdersHasMore(ordPageRes.hasMore);
        setProducts(prodPageRes.items);
        setProductsPage(prodPageRes.page);
        setProductsTotal(prodPageRes.total);
        setProductsHasMore(prodPageRes.hasMore);
        setAdminVenues(venueRes);
        setAdminCategories(catRes);
        if (!silent || !settingsDirtyRef.current) {
          setSettings(setRes);
          settingsDirtyRef.current = false;
        }
        setLastUpdated(new Date());

        void syncAndNotifyAdminOrders(ordPageRes.items);

        if (manual) {
          await onDataUpdatedRef.current().catch(() => undefined);
          if (seq !== loadSeqRef.current) return;
          setFeedback('Data dashboard berhasil dimuat ulang.');
        }
      } catch (err) {
        if (seq !== loadSeqRef.current) return;
        if (!silent) {
          setErrorMsg(
            err instanceof ApiError
              ? err.message
              : translateSupabaseError(err, {
                  fallback: 'Gagal memuat data konsol penjual.',
                })
          );
        }
      } finally {
        if (!silent && seq === loadSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [profile?.id, profile?.role]
  );

  const handleOrderQueryChange = useCallback(
    async (nextQuery: { status: 'all' | OrderStatus; search: string }) => {
      if (!profile || profile.role !== 'admin') return;
      setOrderQuery(nextQuery);
      orderQueryRef.current = nextQuery;
      const seq = ++orderQuerySeqRef.current;
      try {
        const res = await apiClient.adminListOrdersPage({
          page: 0,
          pageSize: 25,
          status: nextQuery.status,
          search: nextQuery.search,
        });
        if (seq !== orderQuerySeqRef.current) return;
        setOrders(res.items);
        setOrdersPage(res.page);
        setOrdersTotal(res.total);
        setOrdersHasMore(res.hasMore);
      } catch (err) {
        if (seq !== orderQuerySeqRef.current) return;
        setErrorMsg(
          err instanceof ApiError
            ? err.message
            : translateSupabaseError(err, { fallback: 'Gagal memuat daftar pesanan.' })
        );
      }
    },
    [profile?.id, profile?.role]
  );

  const loadMoreAdminOrders = useCallback(async () => {
    if (!profile || profile.role !== 'admin' || loadingMoreOrders || !ordersHasMore) {
      return;
    }
    const nextPage = ordersPage + 1;
    setLoadingMoreOrders(true);
    try {
      const res = await apiClient.adminListOrdersPage({
        page: nextPage,
        pageSize: 25,
        status: orderQueryRef.current.status,
        search: orderQueryRef.current.search,
      });
      setOrders((prev) => {
        const seen = new Set(prev.map((o) => o.id));
        return [...prev, ...res.items.filter((o) => !seen.has(o.id))];
      });
      setOrdersPage(res.page);
      setOrdersTotal(res.total);
      setOrdersHasMore(res.hasMore);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : translateSupabaseError(err, { fallback: 'Gagal memuat pesanan berikutnya.' })
      );
    } finally {
      setLoadingMoreOrders(false);
    }
  }, [profile?.id, profile?.role, loadingMoreOrders, ordersHasMore, ordersPage]);

  const handleProductQueryChange = useCallback(
    async (nextQuery: {
      venueSlug: string;
      categoryId: string;
      stockFilter: 'all' | 'low' | 'out' | 'inactive';
      search: string;
    }) => {
      if (!profile || profile.role !== 'admin') return;
      setProductQuery(nextQuery);
      productQueryRef.current = nextQuery;
      const seq = ++productQuerySeqRef.current;
      try {
        const res = await apiClient.adminListProductsPage({
          page: 0,
          pageSize: 24,
          venueSlug: nextQuery.venueSlug,
          categoryId: nextQuery.categoryId,
          stockFilter: nextQuery.stockFilter,
          search: nextQuery.search,
        });
        if (seq !== productQuerySeqRef.current) return;
        setProducts(res.items);
        setProductsPage(res.page);
        setProductsTotal(res.total);
        setProductsHasMore(res.hasMore);
      } catch (err) {
        if (seq !== productQuerySeqRef.current) return;
        setErrorMsg(
          err instanceof ApiError
            ? err.message
            : translateSupabaseError(err, { fallback: 'Gagal memuat daftar produk.' })
        );
      }
    },
    [profile?.id, profile?.role]
  );

  const loadMoreAdminProducts = useCallback(async () => {
    if (!profile || profile.role !== 'admin' || loadingMoreProducts || !productsHasMore) {
      return;
    }
    const nextPage = productsPage + 1;
    setLoadingMoreProducts(true);
    try {
      const res = await apiClient.adminListProductsPage({
        page: nextPage,
        pageSize: 24,
        venueSlug: productQueryRef.current.venueSlug,
        categoryId: productQueryRef.current.categoryId,
        stockFilter: productQueryRef.current.stockFilter,
        search: productQueryRef.current.search,
      });
      setProducts((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...res.items.filter((p) => !seen.has(p.id))];
      });
      setProductsPage(res.page);
      setProductsTotal(res.total);
      setProductsHasMore(res.hasMore);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : translateSupabaseError(err, { fallback: 'Gagal memuat produk berikutnya.' })
      );
    } finally {
      setLoadingMoreProducts(false);
    }
  }, [profile?.id, profile?.role, loadingMoreProducts, productsHasMore, productsPage]);

  useEffect(() => {
    void loadAdminData(false);
    return () => {
      loadSeqRef.current += 1;
    };
  }, [loadAdminData]);

  // Langganan Realtime admin: 3 channel terpisah (orders, chat_threads, notifications) + fallback visibilitas tab
  useEffect(() => {
    if (!profile?.id || profile.role !== 'admin') return;
    let lastVisibleSync = Date.now();
    let orderRefreshTimer: number | null = null;
    const sb = getSupabaseClient();

    const triggerBackgroundSync = (force = false) => {
      const now = Date.now();
      if (!force && now - lastVisibleSync < 15_000) return;
      lastVisibleSync = now;
      void loadAdminData({ silent: true });
      void refreshAdminChatSummary();
    };

    const scheduleOrdersRefresh = () => {
      if (orderRefreshTimer !== null) {
        window.clearTimeout(orderRefreshTimer);
      }
      orderRefreshTimer = window.setTimeout(() => {
        orderRefreshTimer = null;
        void loadAdminData({ silent: true });
      }, 350);
    };

    const ordersChannel = sb
      .channel(`admin-orders-realtime-${profile.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        () => {
          scheduleOrdersRefresh();
        }
      )
      .subscribe();

    const chatThreadsChannel = sb
      .channel(`admin-chat-threads-realtime-${profile.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'chat_threads' },
        () => {
          setChatThreadsRevision((n) => n + 1);
          void refreshAdminChatSummary();
        }
      )
      .subscribe();

    const notificationsChannel = sb
      .channel(`admin-notifications-realtime-${profile.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications' },
        (payload) => {
          const row = (payload.new || {}) as Record<string, unknown>;
          const rowUserId = row.user_id ? String(row.user_id) : '';
          const rowRole = String(row.role || row.target_role || '').toLowerCase();
          if (rowUserId && rowUserId !== profile.id && rowRole !== 'admin') {
            return;
          }
          const title = String(row.title || storeNameRef.current || 'Pasar Lokal');
          const body = String(row.body || row.message || '').trim();
          const threadId = row.thread_id ? String(row.thread_id) : undefined;
          const orderId = row.order_id ? String(row.order_id) : undefined;

          if (body) {
            void showExternalNotification({
              title,
              body,
              tag: `admin-notif-${String(row.id || Date.now())}`,
              role: 'admin',
              route: threadId ? 'chat' : 'admin',
              orderId,
              threadId,
              soundTone: threadId ? 'chat' : 'seller',
            });
          } else {
            playTransactionChime(threadId ? 'chat' : 'seller');
          }
        }
      )
      .subscribe();

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        triggerBackgroundSync(false);
      }
    };
    const onOnline = () => triggerBackgroundSync(false);

    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      if (orderRefreshTimer !== null) {
        window.clearTimeout(orderRefreshTimer);
      }
      void sb.removeChannel(ordersChannel);
      void sb.removeChannel(chatThreadsChannel);
      void sb.removeChannel(notificationsChannel);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [profile?.id, profile?.role, loadAdminData, refreshAdminChatSummary]);

  // Tangani klik notifikasi OS untuk Penjual
  useEffect(() => {
    if (!profile || profile.role !== 'admin') return;

    const applyTarget = (detail?: {
      role?: string;
      route?: string;
      orderId?: string;
      threadId?: string;
    }) => {
      if (!detail || (detail.role && detail.role !== 'admin')) return;
      if (detail.route === 'chat') {
        setTab('chat');
        if (detail.threadId) {
          setActiveChatThreadId(detail.threadId);
        }
        return;
      }
      if (detail.route === 'admin' || detail.orderId) {
        setTab('orders');
      }
    };

    if (typeof window !== 'undefined' && window.location.search) {
      const params = new URLSearchParams(window.location.search);
      const notifRoute = params.get('notif_route') || undefined;
      const notifOrderId = params.get('notif_order_id') || undefined;
      const notifThreadId = params.get('notif_thread_id') || undefined;
      const notifRole = params.get('notif_role') || undefined;
      if (notifRole === 'admin' && (notifRoute || notifOrderId || notifThreadId)) {
        applyTarget({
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

    const onCustom = (e: Event) => {
      const ce = e as CustomEvent<{
        role?: string;
        route?: string;
        orderId?: string;
        threadId?: string;
      }>;
      applyTarget(ce.detail);
    };
    const onSwMessage = (e: MessageEvent) => {
      if (e.data?.type === 'PASAR_LOKAL_NOTIFICATION_CLICK') {
        applyTarget(e.data.payload);
      }
    };

    window.addEventListener(NOTIFICATION_CLICK_EVENT, onCustom);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onSwMessage);
    }
    return () => {
      window.removeEventListener(NOTIFICATION_CLICK_EVENT, onCustom);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      }
    };
  }, [profile?.id, profile?.role]);

  if (!profile || profile.role !== 'admin') {
    return (
      <div className="min-h-dvh bg-[#F8F8F6] flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-xl bg-white border border-rose-200 p-8 text-center space-y-3">
          <ShieldCheck className="w-10 h-10 text-rose-700 mx-auto" />
          <h1 className="font-display text-lg font-bold text-zinc-900">
            Akses Khusus Penjual &amp; Admin
          </h1>
          <p className="text-xs text-zinc-600 leading-relaxed">
            Halaman konsol manajemen toko ini khusus untuk akun pemilik toko.
          </p>
          <button
            type="button"
            onClick={onLoggedOut}
            className="mt-2 rounded-lg bg-teal-800 hover:bg-teal-900 px-5 py-2.5 text-xs font-semibold text-white min-h-[40px]"
          >
            Kembali ke Beranda
          </button>
        </div>
      </div>
    );
  }

  const handleUpdateOrderStatus = async (
    orderId: string,
    status: OrderStatus,
    trackingNumber?: string | null
  ) => {
    setFeedback(null);
    setErrorMsg(null);
    try {
      const updated = await apiClient.adminUpdateOrderStatus(
        orderId,
        status,
        trackingNumber
      );
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
      const [sumRes, ordPageRes] = await Promise.all([
        apiClient.adminDashboard(),
        apiClient.adminListOrdersPage({
          page: 0,
          pageSize: 25,
          status: orderQueryRef.current.status,
          search: orderQueryRef.current.search,
        }),
      ]);
      setSummary(sumRes);
      setOrders(ordPageRes.items);
      setOrdersPage(ordPageRes.page);
      setOrdersTotal(ordPageRes.total);
      setOrdersHasMore(ordPageRes.hasMore);
      if (status === 'dibatalkan') {
        const prodRes = await apiClient.adminListProductsPage({
          page: 0,
          pageSize: 24,
          venueSlug: productQueryRef.current.venueSlug,
          categoryId: productQueryRef.current.categoryId,
          stockFilter: productQueryRef.current.stockFilter,
          search: productQueryRef.current.search,
        });
        setProducts(prodRes.items);
        setProductsPage(prodRes.page);
        setProductsTotal(prodRes.total);
        setProductsHasMore(prodRes.hasMore);
        await onDataUpdated();
      }
      setLastUpdated(new Date());
      setFeedback(
        `Pesanan ${updated.order_number} diperbarui menjadi ${ORDER_STATUS_META[status].label}.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : translateSupabaseError(err, {
              preserveBusinessMessage: true,
              fallback: 'Gagal memperbarui status pesanan.',
            })
      );
    }
  };

  const handleSaveProduct = async (
    editingId: string | null,
    payload: ProductFormPayload
  ) => {
    setFeedback(null);
    setErrorMsg(null);
    try {
      if (editingId) {
        await apiClient.adminUpdateProduct(editingId, payload);
        setFeedback(`Produk "${payload.name}" berhasil diperbarui.`);
      } else {
        await apiClient.adminCreateProduct(payload);
        setFeedback(`Produk baru "${payload.name}" berhasil ditambahkan.`);
      }
      await loadAdminData();
      await onDataUpdated();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : translateSupabaseError(err, { fallback: 'Gagal menyimpan produk.' })
      );
      throw err;
    }
  };

  const handleQuickUpdateProduct = async (
    product: Product,
    patch: Partial<ProductFormPayload>
  ) => {
    setFeedback(null);
    setErrorMsg(null);
    const payload: ProductFormPayload = {
      category_id: patch.category_id !== undefined ? patch.category_id : product.category_id,
      venue_slug: patch.venue_slug ?? product.venue_slug,
      name: patch.name ?? product.name,
      slug: patch.slug ?? product.slug,
      description: patch.description ?? product.description,
      price_idr: patch.price_idr ?? product.price_idr,
      cost_price_idr: patch.cost_price_idr ?? product.cost_price_idr ?? 0,
      stock: patch.stock ?? product.stock,
      weight_gram: patch.weight_gram ?? product.weight_gram ?? 0,
      unit: patch.unit ?? product.unit,
      image_paths: patch.image_paths ?? product.image_paths,
      image_url: patch.image_url ?? product.image_url,
      estimated_delivery_text:
        patch.estimated_delivery_text ?? product.estimated_delivery_text ?? '',
      is_featured: patch.is_featured ?? product.is_featured,
      is_active: patch.is_active ?? product.is_active,
      variant_group_name:
        patch.variant_group_name !== undefined
          ? patch.variant_group_name
          : product.variant_group_name,
      variant_note:
        patch.variant_note !== undefined
          ? patch.variant_note
          : product.variant_note,
      variants: patch.variants !== undefined ? patch.variants : product.variants,
    };
    try {
      const updated = await apiClient.adminUpdateProduct(product.id, payload);
      setProducts((prev) => prev.map((p) => (p.id === product.id ? updated : p)));
      const sumRes = await apiClient.adminDashboard();
      setSummary(sumRes);
      await onDataUpdated();
      setFeedback(`Stok/status "${updated.name}" diperbarui.`);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : translateSupabaseError(err, { fallback: 'Gagal memperbarui produk.' })
      );
    }
  };

  const handleDeleteProduct = async (id: string) => {
    setFeedback(null);
    setErrorMsg(null);
    try {
      await apiClient.adminDeleteProduct(id);
      setFeedback('Produk berhasil dihapus dari katalog.');
      await loadAdminData();
      await onDataUpdated();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : translateSupabaseError(err, { fallback: 'Gagal menghapus produk.' })
      );
    }
  };

  const handleSaveCategory = async (
    editingId: string | null,
    payload: Omit<Category, 'id'>
  ) => {
    setFeedback(null);
    setErrorMsg(null);
    try {
      if (editingId) {
        await apiClient.adminUpdateCategory(editingId, payload);
        setFeedback(`Kategori "${payload.name}" berhasil diperbarui.`);
      } else {
        await apiClient.adminCreateCategory(payload);
        setFeedback(`Kategori baru "${payload.name}" berhasil ditambahkan.`);
      }
      await loadAdminData();
      await onDataUpdated();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : translateSupabaseError(err, { fallback: 'Gagal menyimpan kategori.' })
      );
      throw err;
    }
  };

  const handleDeleteCategory = async (id: string) => {
    setFeedback(null);
    setErrorMsg(null);
    try {
      await apiClient.adminDeleteCategory(id);
      setFeedback('Kategori berhasil dihapus.');
      await loadAdminData();
      await onDataUpdated();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : translateSupabaseError(err, { fallback: 'Gagal menghapus kategori.' })
      );
    }
  };

  const handleSaveVenue = async (
    editingId: string | null,
    payload: Omit<ShoppingVenue, 'id'>
  ) => {
    setFeedback(null);
    setErrorMsg(null);
    try {
      if (editingId) {
        await apiClient.adminUpdateVenue(editingId, payload);
        setFeedback(`Tujuan belanja "${payload.name}" berhasil diperbarui.`);
      } else {
        await apiClient.adminCreateVenue(payload);
        setFeedback(`Tujuan belanja "${payload.name}" berhasil ditambahkan.`);
      }
      await loadAdminData();
      await onDataUpdated();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : translateSupabaseError(err, { fallback: 'Gagal menyimpan tujuan belanja.' })
      );
      throw err;
    }
  };

  const handleDeleteVenue = async (id: string) => {
    setFeedback(null);
    setErrorMsg(null);
    try {
      await apiClient.adminDeleteVenue(id);
      setFeedback('Tujuan belanja berhasil dihapus.');
      await loadAdminData();
      await onDataUpdated();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : translateSupabaseError(err, { fallback: 'Gagal menghapus tujuan belanja.' })
      );
    }
  };

  const handleSaveSettings = async (e: React.FormEvent): Promise<boolean> => {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    try {
      const updated = await apiClient.adminUpdateStoreSettings(settings);
      settingsDirtyRef.current = false;
      setSettings(updated);
      await onDataUpdated();
      setFeedback('Pengaturan toko (nama, logo, WhatsApp, warna & ongkir) berhasil disimpan.');
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return true;
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : translateSupabaseError(err, { fallback: 'Gagal menyimpan pengaturan toko.' })
      );
      return false;
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    onLoggedOut();
  };

  const activeNav = NAV_ITEMS.find((n) => n.id === tab) || NAV_ITEMS[0];
  const pendingCount =
    summary?.pending_orders_count ??
    orders.filter((o) => o.status === 'baru').length;
  const lowStockCount =
    summary?.low_stock_count ??
    products.filter((p) => p.is_active && getProductTotalStock(p) <= 5).length;

  const renderSidebarContent = (isMobile = false) => (
    <div className="flex flex-col h-full justify-between bg-white text-zinc-900">
      <div className="space-y-6 p-4">
        {/* Identitas Toko Penjual */}
        <div className="flex items-center justify-between gap-2 px-2 pt-1">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-lg bg-stone-50 border border-zinc-200 p-1 flex items-center justify-center shrink-0">
              <StoreLogo
                size="sm"
                logoUrl={settings.logo_url}
                logoText={settings.logo_text}
                primaryColor={accentColor}
                className="!w-7 !h-7"
              />
            </div>
            <div className="min-w-0">
              <p className="font-display text-sm font-bold text-zinc-900 truncate">
                {settings.store_name || 'Pasar Lokal'}
              </p>
              <p className="text-[11px] text-zinc-500 truncate">
                Pusat Penjual
              </p>
            </div>
          </div>
          {isMobile && (
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Tutup menu"
              className="p-2 rounded-lg text-zinc-500 hover:bg-stone-100 hover:text-zinc-900"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Menu Navigasi Workspace */}
        <nav aria-label="Menu Penjual" className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.Icon;
            const active = tab === item.id;
            const badgeCount =
              item.id === 'orders'
                ? pendingCount
                : item.id === 'chat'
                ? unreadAdminChats
                : item.id === 'products'
                ? lowStockCount
                : 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  if (isMobile) setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-xs transition-colors min-h-[40px] ${
                  active
                    ? 'bg-teal-50 text-teal-900 font-semibold border border-teal-200/70'
                    : 'text-zinc-600 font-medium hover:bg-stone-100 hover:text-zinc-900 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-teal-800' : 'text-zinc-500'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {badgeCount > 0 && (
                  <span
                    className={`font-mono text-[11px] tabular-nums rounded-md px-1.5 py-0.5 font-semibold ${
                      active
                        ? 'bg-teal-800 text-white'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Footer Sidebar: Pratinjau Etalase & Profil Keluar */}
      <div className="p-4 border-t border-zinc-200 space-y-2.5">
        {onPreviewStorefront && (
          <button
            type="button"
            onClick={() => {
              if (isMobile) setMobileMenuOpen(false);
              onPreviewStorefront();
            }}
            className="w-full flex items-center justify-between gap-2 rounded-lg border border-teal-800/20 bg-teal-50/70 px-3 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-50 transition-colors min-h-[38px]"
          >
            <span>Lihat Toko Pembeli</span>
            <ExternalLink className="w-3.5 h-3.5 text-teal-800 shrink-0" />
          </button>
        )}

        <div className="flex items-center justify-between gap-2 pt-1 px-1">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-zinc-900 truncate">
              {profile.full_name || 'Pemilik Toko'}
            </p>
            <p className="text-[11px] text-zinc-500 truncate">
              {profile.email}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Keluar dari akun penjual"
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-semibold text-zinc-600 hover:bg-rose-50 hover:text-rose-700 transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" />
            <span>Keluar</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh flex bg-[#F8F8F6] text-zinc-900 overflow-x-clip">
      {/* Sidebar Desktop Tetap (256px) */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-dvh border-r border-zinc-200 bg-white">
        {renderSidebarContent(false)}
      </aside>

      {/* Drawer Sidebar Mobile */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-zinc-950/40 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full border-r border-zinc-200 bg-white shadow-xl">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Kolom Konten Utama Penjual */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Workspace (3-zone contract) */}
        <header className="sticky top-0 z-30 min-h-[3.75rem] sm:min-h-16 pt-[env(safe-area-inset-top)] bg-white/95 backdrop-blur-md border-b border-zinc-200 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden inline-flex h-10 w-10 items-center justify-center -ml-1.5 rounded-lg text-zinc-600 hover:bg-stone-100 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-zinc-500">
                <span className="hidden sm:inline">Pusat Penjual</span>
                <span className="hidden sm:inline" aria-hidden="true">/</span>
                <span className="font-semibold text-zinc-900 truncate">
                  {activeNav.label}
                </span>
              </div>
              <p className="hidden sm:block text-[11px] text-zinc-500 truncate">
                {activeNav.description} · {settings.regency_name}
                {lastUpdated && (
                  <span className="text-zinc-400">
                    {' '}
                    · Diperbarui{' '}
                    {lastUpdated.toLocaleTimeString('id-ID', {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setTab('overview')}
              title={
                adminPresence.status === 'unavailable'
                  ? 'Presence tidak tersedia'
                  : adminPresence.otherAdminsCount > 0
                  ? `${adminPresence.otherAdminsCount} admin lain sedang online`
                  : 'Anda sedang online di konsol admin'
              }
              aria-label={
                adminPresence.status === 'unavailable'
                  ? 'Presence tidak tersedia'
                  : `Status admin online: ${adminPresence.totalOnline}`
              }
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors min-h-[40px] whitespace-nowrap ${
                adminPresence.status === 'unavailable'
                  ? 'border-zinc-200 bg-stone-50 text-zinc-600'
                  : adminPresence.connected
                  ? 'border-emerald-200/80 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-50'
                  : 'border-amber-200/80 bg-amber-50/70 text-amber-800'
              }`}
            >
              <span
                aria-hidden="true"
                className={`inline-block h-2 w-2 rounded-full shrink-0 ${
                  adminPresence.status === 'unavailable'
                    ? 'bg-zinc-400'
                    : adminPresence.connected
                    ? 'bg-emerald-500'
                    : 'bg-amber-400'
                }`}
              />
              <Users className="w-3.5 h-3.5 shrink-0 hidden sm:inline" />
              {adminPresence.status === 'unavailable' ? (
                <span>Presence tidak tersedia</span>
              ) : adminPresence.connected ? (
                <>
                  <span className="font-bold tabular-nums">
                    {adminPresence.totalOnline}
                  </span>
                  <span className="hidden md:inline">
                    {adminPresence.otherAdminsCount > 0
                      ? `admin online (${adminPresence.otherAdminsCount} lain)`
                      : 'admin online'}
                  </span>
                  <span className="hidden min-[390px]:inline md:hidden">admin</span>
                </>
              ) : (
                <span className="hidden sm:inline">Menghubungkan...</span>
              )}
            </button>

            <button
              type="button"
              onClick={() => void loadAdminData(true)}
              disabled={loading}
              aria-busy={loading}
              aria-label="Muat ulang data"
              title="Muat ulang data dashboard"
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 sm:px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-stone-50 disabled:opacity-60 disabled:cursor-wait min-h-[40px] min-w-[40px]"
            >
              <RefreshCw
                className={`w-4 h-4 sm:w-3.5 sm:h-3.5 ${loading ? 'animate-spin' : ''}`}
                style={loading ? { animationDuration: '650ms' } : undefined}
              />
              <span className="hidden sm:inline">
                {loading ? 'Memuat...' : 'Muat Ulang'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setTab('products');
                setOpenNewProductSignal(true);
              }}
              style={{ backgroundColor: accentColor }}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 sm:px-3.5 py-2 text-xs font-semibold text-white hover:opacity-95 whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span className="sm:hidden">Produk</span>
              <span className="hidden sm:inline">Tambah Produk</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 mx-auto w-full max-w-7xl px-3.5 sm:px-6 py-4 sm:py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4 sm:space-y-5">
          <NotificationPermissionControl
            role="admin"
            variant="banner"
            storeName={settings.store_name || 'Pasar Lokal'}
            accentColor={accentColor}
          />
          {feedback && (
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-3 flex items-center justify-between gap-3 text-xs font-medium text-emerald-900">
              <span>{feedback}</span>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                aria-label="Tutup pesan"
                className="text-emerald-700 hover:text-emerald-950"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-3 flex items-center justify-between gap-3 text-xs font-medium text-rose-900">
              <span>{errorMsg}</span>
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                aria-label="Tutup error"
                className="text-rose-700 hover:text-rose-950"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {loading && orders.length === 0 && products.length === 0 ? (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-28 rounded-xl bg-white border border-zinc-200 animate-pulse"
                  />
                ))}
              </div>
              <div className="h-72 rounded-xl bg-white border border-zinc-200 animate-pulse" />
            </div>
          ) : (
            <>
              {tab === 'overview' && (
                <AdminOverviewView
                  summary={summary}
                  orders={orders}
                  products={products}
                  accentColor={accentColor}
                  adminPresence={adminPresence}
                  unreadChatsCount={unreadAdminChats}
                  refreshing={loading}
                  onRefreshDashboard={() => {
                    void loadAdminData(true);
                    void refreshAdminChatSummary();
                  }}
                  onNavigateTab={(next) => setTab(next)}
                  onQuickUpdateOrderStatus={(id, status) =>
                    handleUpdateOrderStatus(id, status)
                  }
                  onQuickRestock={(prod, addQty) =>
                    handleQuickUpdateProduct(prod, { stock: prod.stock + addQty })
                  }
                  onOpenNewProduct={() => {
                    setTab('products');
                    setOpenNewProductSignal(true);
                  }}
                />
              )}

              {tab === 'orders' && (
                <AdminOrdersView
                  orders={orders}
                  products={products}
                  orderUnreadCounts={orderUnreadCounts}
                  openingChatOrderId={openingChatOrderId}
                  totalServerCount={ordersTotal}
                  hasMoreServer={ordersHasMore}
                  loadingMoreServer={loadingMoreOrders}
                  onLoadMoreServer={() => void loadMoreAdminOrders()}
                  onQueryChange={(q) => void handleOrderQueryChange(q)}
                  accentColor={accentColor}
                  onUpdateOrderStatus={handleUpdateOrderStatus}
                  onOpenOrderChat={(ord) => {
                    void (async () => {
                      setOpeningChatOrderId(ord.id);
                      setErrorMsg(null);
                      try {
                        const thread = await getOrCreateOrderThread(ord, ord.seller_id);
                        setActiveChatThreadId(thread.id);
                        setChatPopupMode('thread');
                        setChatPopupOpen(true);
                      } catch (err) {
                        setErrorMsg(
                          err instanceof Error
                            ? err.message
                            : 'Gagal membuka chat dengan pembeli.'
                        );
                      } finally {
                        setOpeningChatOrderId((prev) =>
                          prev === ord.id ? null : prev
                        );
                      }
                    })();
                  }}
                />
              )}

              {tab === 'chat' && (
                <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden shadow-xs h-[min(680px,calc(100dvh-7.5rem))] sm:h-[min(680px,calc(100dvh-10rem))]">
                  <ChatInboxPanel
                    isOpen={true}
                    viewerRole="admin"
                    viewerName={profile.full_name || 'Admin Toko'}
                    storeName={settings.store_name || 'Pasar Lokal'}
                    accentColor={accentColor}
                    activeThreadId={activeChatThreadId}
                    orders={orders}
                    products={products}
                    threadSyncRevision={chatThreadsRevision}
                    onSelectThread={setActiveChatThreadId}
                    onOpenOrder={() => setTab('orders')}
                    onUnreadCountChanged={() => void refreshAdminChatSummary()}
                  />
                </div>
              )}

              {tab === 'products' && (
                <AdminProductsView
                  venues={adminVenues}
                  products={products}
                  categories={adminCategories}
                  totalServerCount={productsTotal}
                  hasMoreServer={productsHasMore}
                  loadingMoreServer={loadingMoreProducts}
                  onLoadMoreServer={() => void loadMoreAdminProducts()}
                  onQueryChange={(q) => void handleProductQueryChange(q)}
                  accentColor={accentColor}
                  showFormExternal={openNewProductSignal}
                  onCloseFormExternal={() => setOpenNewProductSignal(false)}
                  onSaveProduct={handleSaveProduct}
                  onDeleteProduct={handleDeleteProduct}
                  onQuickUpdateProduct={handleQuickUpdateProduct}
                />
              )}

              {tab === 'categories' && (
                <AdminCategoriesView
                  venues={adminVenues}
                  categories={adminCategories}
                  products={products}
                  accentColor={accentColor}
                  onSaveCategory={handleSaveCategory}
                  onDeleteCategory={handleDeleteCategory}
                  onSaveVenue={handleSaveVenue}
                  onDeleteVenue={handleDeleteVenue}
                />
              )}

              {tab === 'settings' && (
                <AdminSettingsView
                  settings={settings}
                  onChangeSettings={handleSettingsChange}
                  onSaveSettings={handleSaveSettings}
                  onNotifyError={setErrorMsg}
                  onNotifySuccess={setFeedback}
                />
              )}
            </>
          )}
        </main>
      </div>

      <ChatPopupModal
        isOpen={chatPopupOpen}
        mode={chatPopupMode}
        onChangeMode={(nextMode) => {
          if (nextMode === 'inbox') {
            setChatPopupOpen(false);
            setTab('chat');
          } else {
            setChatPopupMode(nextMode);
          }
        }}
        viewerRole="admin"
        viewerName={profile.full_name || 'Admin Toko'}
        storeName={settings.store_name || 'Pasar Lokal'}
        accentColor={accentColor}
        activeThreadId={activeChatThreadId}
        orders={orders}
        products={products}
        threadSyncRevision={chatThreadsRevision}
        onSelectThread={setActiveChatThreadId}
        onOpenOrder={() => {
          setChatPopupOpen(false);
          setTab('orders');
        }}
        onUnreadCountChanged={() => void refreshAdminChatSummary()}
        onClose={() => {
          setChatPopupOpen(false);
          void refreshAdminChatSummary();
        }}
      />
    </div>
  );
};
