import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Grid,
  LogOut,
  Package,
  Plus,
  RefreshCcw,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Store,
  Trash2,
} from 'lucide-react';
import {
  AdminDashboardSummary,
  Category,
  Order,
  OrderStatus,
  Product,
  Profile,
  StoreSettingsAdmin,
} from '../types/marketplace';
import { ApiError, apiClient, setDemoRole } from '../lib/apiClient';
import { ORDER_STATUS_META, formatRupiah, formatTanggalID } from '../lib/format';
import { MapPinPicker } from '../components/MapPinPicker';
import { StoreLogo } from '../components/StoreLogo';
import { ResolvedIndonesiaAddress } from '../lib/indonesiaRegions';
import { compressImageFile } from '../lib/imageCompression';
import { supabase } from '../lib/supabase';
import { IS_DEMO_MODE } from '../config/storeConfig';

interface AdminDashboardPageProps {
  profile: Profile | null;
  accessToken: string | null;
  categories: Category[];
  storeSettings: StoreSettingsAdmin;
  onDataUpdated: () => Promise<void>;
  onLoggedOut: () => void;
}

type AdminTab = 'orders' | 'products' | 'categories' | 'settings';

export const AdminDashboardPage: React.FC<AdminDashboardPageProps> = ({
  profile,
  accessToken,
  categories,
  storeSettings: initialStoreSettings,
  onDataUpdated,
  onLoggedOut,
}) => {
  const [tab, setTab] = useState<AdminTab>('orders');
  const [summary, setSummary] = useState<AdminDashboardSummary | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [adminCategories, setAdminCategories] = useState<Category[]>(categories);
  const [settings, setSettings] = useState<StoreSettingsAdmin | null>(initialStoreSettings);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Form produk baru/edit
  const [showProductForm, setShowProductForm] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [pName, setPName] = useState('');
  const [pCatId, setPCatId] = useState(categories[0]?.id || '');
  const [pDesc, setPDesc] = useState('');
  const [pPrice, setPPrice] = useState(10000);
  const [pStock, setPStock] = useState(10);
  const [pUnit, setPUnit] = useState('pcs');
  const [pImageUrl, setPImageUrl] = useState('');
  const [pFeatured, setPFeatured] = useState(false);
  const [pActive, setPActive] = useState(true);

  // Form kategori baru/edit
  const [catName, setCatName] = useState('');
  const [catIcon, setCatIcon] = useState('package');
  const [catActive, setCatActive] = useState(true);
  const [editingCatId, setEditingCatId] = useState<string | null>(null);

  // Ongkir final per order
  const [shippingInputs, setShippingInputs] = useState<Record<string, number>>({});
  const [storePinConfirmed, setStorePinConfirmed] = useState(true);

  const loadAdminData = async () => {
    if (!profile || profile.role !== 'admin') return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [sumRes, ordRes, prodRes, catRes, setRes] = await Promise.all([
        apiClient.adminDashboard(accessToken),
        apiClient.adminListOrders(accessToken),
        apiClient.adminListProducts(accessToken),
        apiClient.adminListCategories(accessToken),
        apiClient.adminGetStoreSettings(accessToken),
      ]);
      setSummary(sumRes);
      setOrders(ordRes);
      setProducts(prodRes);
      setAdminCategories(catRes);
      setSettings(setRes);
      const initShip: Record<string, number> = {};
      ordRes.forEach((o) => {
        initShip[o.id] = o.shipping_fee_idr;
      });
      setShippingInputs(initShip);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : 'Gagal memuat data konsol penjual.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAdminData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id, profile?.role]);

  if (!profile || profile.role !== 'admin') {
    return (
      <div className="mx-auto max-w-xl px-3.5 sm:px-4 pt-[max(2rem,env(safe-area-inset-top))] pb-28 text-center">
        <div className="rounded-2xl bg-rose-50 border border-rose-200 p-8 space-y-2">
          <ShieldCheck className="w-10 h-10 text-rose-600 mx-auto" />
          <h1 className="text-lg font-extrabold text-rose-900">
            Akses Khusus Konsol Penjual &amp; Admin
          </h1>
          <p className="text-sm text-rose-800">
            Halaman ini eksklusif untuk pemilik toko dan penjual tunggal.
          </p>
          <button
            type="button"
            onClick={onLoggedOut}
            className="mt-4 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold text-white min-h-[42px]"
          >
            Kembali ke Beranda / Login
          </button>
        </div>
      </div>
    );
  }

  const handleSetFinalShipping = async (orderId: string) => {
    setFeedback(null);
    setErrorMsg(null);
    const fee = shippingInputs[orderId] ?? 0;
    try {
      const updated = await apiClient.adminSetOrderShipping(
        orderId,
        fee,
        'Ongkir final dikonfirmasi admin',
        accessToken
      );
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
      setFeedback(`Ongkir final untuk ${updated.order_number} berhasil ditetapkan.`);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : 'Gagal memperbarui ongkir.'
      );
    }
  };

  const handleUpdateOrderStatus = async (orderId: string, status: OrderStatus) => {
    setFeedback(null);
    setErrorMsg(null);
    try {
      const updated = await apiClient.adminUpdateOrderStatus(
        orderId,
        status,
        `Status diperbarui oleh penjual menjadi ${ORDER_STATUS_META[status].label}`,
        accessToken
      );
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
      await loadAdminData();
      await onDataUpdated();
      setFeedback(
        `Status pesanan ${updated.order_number} diperbarui menjadi ${ORDER_STATUS_META[status].label}.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : 'Gagal memperbarui status.'
      );
    }
  };

  const openEditProduct = (p: Product) => {
    setEditingProductId(p.id);
    setPName(p.name);
    setPCatId(p.category_id || categories[0]?.id || '');
    setPDesc(p.description);
    setPPrice(p.price_idr);
    setPStock(p.stock);
    setPUnit(p.unit);
    setPImageUrl(p.image_url);
    setPFeatured(p.is_featured);
    setPActive(p.is_active);
    setShowProductForm(true);
  };

  const resetProductForm = () => {
    setEditingProductId(null);
    setPName('');
    setPCatId(categories[0]?.id || '');
    setPDesc('');
    setPPrice(10000);
    setPStock(10);
    setPUnit('pcs');
    setPImageUrl('');
    setPFeatured(false);
    setPActive(true);
    setShowProductForm(false);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    const payload = {
      category_id: pCatId || null,
      name: pName.trim(),
      slug: pName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      description: pDesc.trim(),
      price_idr: Number(pPrice),
      stock: Number(pStock),
      unit: pUnit.trim() || 'pcs',
      image_url: pImageUrl.trim(),
      is_featured: pFeatured,
      is_active: pActive,
    };
    try {
      if (editingProductId) {
        await apiClient.adminUpdateProduct(editingProductId, payload, accessToken);
        setFeedback('Produk berhasil diperbarui.');
      } else {
        await apiClient.adminCreateProduct(payload, accessToken);
        setFeedback('Produk baru berhasil ditambahkan.');
      }
      resetProductForm();
      await loadAdminData();
      await onDataUpdated();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : 'Gagal menyimpan produk.'
      );
    }
  };

  const handleDeleteProduct = async (id: string) => {
    try {
      await apiClient.adminDeleteProduct(id, accessToken);
      setFeedback('Produk berhasil dihapus atau dinonaktifkan.');
      await loadAdminData();
      await onDataUpdated();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : 'Gagal menghapus produk.'
      );
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    const existingCat = editingCatId ? adminCategories.find((c) => c.id === editingCatId) : null;
    const payload = {
      name: catName.trim(),
      slug: catName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      icon_name: catIcon,
      sort_order: existingCat?.sort_order ?? adminCategories.length + 1,
      is_active: catActive,
    };
    try {
      if (editingCatId) {
        await apiClient.adminUpdateCategory(editingCatId, payload, accessToken);
        setFeedback(`Kategori "${payload.name}" berhasil diperbarui.`);
      } else {
        await apiClient.adminCreateCategory(payload, accessToken);
        setFeedback(`Kategori baru "${payload.name}" berhasil ditambahkan.`);
      }
      setEditingCatId(null);
      setCatName('');
      setCatIcon('package');
      setCatActive(true);
      await loadAdminData();
      await onDataUpdated();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : 'Gagal menyimpan kategori.'
      );
    }
  };

  const handleDeleteCategory = async (id: string) => {
    setFeedback(null);
    setErrorMsg(null);
    try {
      await apiClient.adminDeleteCategory(id, accessToken);
      setFeedback('Kategori berhasil dihapus.');
      await loadAdminData();
      await onDataUpdated();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : 'Gagal menghapus kategori.'
      );
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setFeedback(null);
    setErrorMsg(null);
    try {
      const updated = await apiClient.adminUpdateStoreSettings(
        settings,
        accessToken
      );
      setSettings(updated);
      await onDataUpdated();
      setFeedback('Pengaturan toko berhasil disimpan. Kembali ke konsol pesanan...');
      window.setTimeout(() => {
        setTab('orders');
      }, 800);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : 'Gagal menyimpan pengaturan toko.'
      );
    }
  };

  const handleLogout = async () => {
    if (IS_DEMO_MODE) {
      setDemoRole('guest');
      onLoggedOut();
      return;
    }
    if (supabase) {
      await supabase.auth.signOut();
    }
    onLoggedOut();
  };

  return (
    <div className="min-h-dvh flex flex-col bg-[#0F172A] text-slate-100 font-sans antialiased overflow-x-clip">
      {/* Konsol Penjual & Admin Header (Kesatuan Terpisah dari Pembeli) */}
      <header className="sticky top-0 z-40 bg-slate-900 border-b border-slate-800 shadow-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 h-16">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-600 text-white font-bold shadow-inner">
              <Store className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-extrabold text-white tracking-tight truncate">
                Konsol Penjual &amp; Admin {settings?.store_name || 'Pasar Lokal'}
              </h1>
              <p className="text-[11px] text-slate-400 truncate">
                {profile.email} · Mode Monitoring &amp; Manajemen Toko
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={loadAdminData}
              disabled={loading}
              aria-label="Muat Ulang Data"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white transition-colors"
            >
              <RefreshCcw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600/20 border border-rose-500/30 px-3.5 py-2 text-xs font-bold text-rose-300 hover:bg-rose-600 hover:text-white transition-colors min-h-[40px]"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Keluar</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-7xl px-3.5 sm:px-4 md:px-6 pt-5 pb-28 md:pb-12 space-y-6 text-slate-950">
        {/* Segmented Admin Tabs */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl p-3 shadow-sm">
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-slate-900">
              Panel Monitoring Penjual
            </h2>
            <p className="text-xs text-slate-500">
              Pantau omset, kelola pesanan COD, produk, dan titik koordinat toko.
            </p>
          </div>

          <div className="flex overflow-x-auto no-scrollbar max-w-full sm:flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1">
            {[
              { id: 'orders' as AdminTab, label: 'Pesanan & COD', icon: ShoppingBag },
              { id: 'products' as AdminTab, label: 'Produk & Stok', icon: Package },
              { id: 'categories' as AdminTab, label: 'Kategori', icon: Grid },
              { id: 'settings' as AdminTab, label: 'Pengaturan & GPS Toko', icon: Settings },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors min-h-[40px] whitespace-nowrap shrink-0 ${
                    tab === t.id
                      ? 'bg-[#EA580C] text-white shadow-sm'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {feedback && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs font-semibold text-emerald-800 break-words shadow-xs">
            {feedback}
          </div>
        )}
        {errorMsg && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-xs font-semibold text-rose-800 break-words shadow-xs">
            {errorMsg}
          </div>
        )}

        {/* SUMMARY STATS MONITORING CARDS */}
        {summary && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-xs space-y-1">
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                Pesanan Masuk
              </p>
              <p className="text-2xl font-extrabold text-amber-600 tabular-nums">
                {summary.pending_orders_count}
              </p>
              <p className="text-[11px] text-slate-400">Menunggu konfirmasi</p>
            </div>
            <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-xs space-y-1">
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                Pesanan Aktif
              </p>
              <p className="text-2xl font-extrabold text-blue-600 tabular-nums">
                {summary.active_orders_count}
              </p>
              <p className="text-[11px] text-slate-400">Diproses / dikirim</p>
            </div>
            <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-xs space-y-1">
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                Omset Selesai
              </p>
              <p className="text-xl sm:text-2xl font-extrabold text-emerald-600 tabular-nums truncate">
                {formatRupiah(summary.completed_sales_idr)}
              </p>
              <p className="text-[11px] text-slate-400">Total COD diterima</p>
            </div>
            <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-xs space-y-1">
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                Stok Menipis
              </p>
              <p className="text-2xl font-extrabold text-rose-600 tabular-nums">
                {summary.low_stock_count}
              </p>
              <p className="text-[11px] text-slate-400">&le; 5 item tersisa</p>
            </div>
          </div>
        )}

        {/* TAB 1: ORDERS & COD MONITORING */}
        {tab === 'orders' ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-slate-900">
                Monitoring Pesanan Masuk &amp; Pengantaran COD ({orders.length})
              </h2>
            </div>

            {orders.length === 0 ? (
              <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center space-y-1">
                <p className="text-base font-bold text-slate-900">Belum ada pesanan masuk</p>
                <p className="text-xs text-slate-500">
                  Pesanan COD yang dibuat pembeli kabupaten akan muncul di sini secara real-time.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {orders.map((ord) => {
                  const meta = ORDER_STATUS_META[ord.status] || {
                    label: ord.status,
                    color: 'bg-slate-100 text-slate-800 border-slate-200',
                  };
                  return (
                    <div
                      key={ord.id}
                      className="rounded-2xl bg-white border border-slate-200 p-4 sm:p-5 space-y-4 shadow-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm font-extrabold text-slate-900">
                              {ord.order_number}
                            </span>
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${meta.colorClass}`}
                            >
                              {meta.label}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {formatTanggalID(ord.created_at)} · Pembeli: <strong className="text-slate-800">{ord.recipient_name}</strong> ({ord.recipient_phone})
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-xs text-slate-500">Total COD</p>
                          <p className="text-base font-extrabold text-[#EA580C] tabular-nums">
                            {formatRupiah(ord.total_cod_idr)}
                          </p>
                        </div>
                      </div>

                      {/* Alamat & Jarak Rute */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs bg-slate-50 border border-slate-200/80 rounded-xl p-3.5">
                        <div className="space-y-1">
                          <p className="font-bold text-slate-800">Alamat Pengantaran Tujuan:</p>
                          <p className="text-slate-700 leading-relaxed">
                            {ord.street_address}, Kel/Desa {ord.village}, Kec. {ord.district}, {ord.regency}, {ord.province}
                          </p>
                          {ord.landmark && (
                            <p className="text-slate-500">Patokan: {ord.landmark}</p>
                          )}
                          {ord.courier_note && (
                            <p className="text-slate-500 italic">Catatan: &ldquo;{ord.courier_note}&rdquo;</p>
                          )}
                        </div>
                        <div className="space-y-1.5 md:border-l md:border-slate-200 md:pl-4 flex flex-col justify-between">
                          <div>
                            <p className="font-bold text-slate-800">Kalkulasi Jarak &amp; Ongkir:</p>
                            <p className="text-slate-700">
                              Jarak Rute Jalan:{' '}
                              <strong className="font-mono text-slate-900">
                                {ord.route_distance_km !== null ? `${ord.route_distance_km} km` : 'Menghitung...'}
                              </strong>
                            </p>
                            <p className="text-slate-700">
                              Status Ongkir:{' '}
                              <span className="font-semibold text-amber-700">
                                {ord.shipping_status}
                              </span>
                            </p>
                          </div>

                          {/* Atur Ongkir Final oleh Penjual */}
                          <div className="flex items-center gap-2 pt-2 border-t border-slate-200/60">
                            <input
                              type="number"
                              min="0"
                              step="500"
                              value={shippingInputs[ord.id] ?? ord.shipping_fee_idr}
                              onChange={(e) =>
                                setShippingInputs({
                                  ...shippingInputs,
                                  [ord.id]: Number(e.target.value),
                                })
                              }
                              className="w-28 h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-mono tabular-nums"
                            />
                            <button
                              type="button"
                              onClick={() => handleSetFinalShipping(ord.id)}
                              className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800 min-h-[36px]"
                            >
                              Set Ongkir
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Item Pesanan */}
                      <div className="space-y-2">
                        <p className="text-xs font-bold text-slate-800">Item Produk Dipesan:</p>
                        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
                          {(ord.items || []).map((it) => (
                            <div key={it.id} className="flex items-center justify-between gap-3 p-3 text-xs">
                              <div>
                                <p className="font-bold text-slate-900">{it.product_name_snapshot}</p>
                                <p className="text-slate-500">
                                  {it.quantity} {it.unit_snapshot} &times; {formatRupiah(it.price_idr_snapshot)}
                                </p>
                              </div>
                              <span className="font-bold text-slate-800 font-mono tabular-nums">
                                {formatRupiah(it.subtotal_idr)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Tombol Aksi Status Pesanan oleh Penjual */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-slate-600 mr-1">Ubah Status:</span>
                          {[
                            { id: 'dikonfirmasi' as OrderStatus, label: 'Konfirmasi' },
                            { id: 'disiapkan' as OrderStatus, label: 'Siapkan' },
                            { id: 'dalam_pengantaran' as OrderStatus, label: 'Antar Kurir' },
                            { id: 'selesai' as OrderStatus, label: 'Selesai (COD Lunas)' },
                            { id: 'dibatalkan' as OrderStatus, label: 'Batalkan' },
                          ].map((st) => (
                            <button
                              key={st.id}
                              type="button"
                              disabled={ord.status === st.id}
                              onClick={() => handleUpdateOrderStatus(ord.id, st.id)}
                              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors min-h-[36px] ${
                                ord.status === st.id
                                  ? 'bg-slate-900 text-white cursor-default'
                                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                              }`}
                            >
                              {st.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : tab === 'products' ? (
          /* TAB 2: PRODUCTS & STOCK */
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-extrabold text-slate-900">
                Kelola Produk &amp; Stok Kabupaten ({products.length})
              </h2>
              <button
                type="button"
                onClick={() => {
                  resetProductForm();
                  setShowProductForm(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#EA580C] px-4 py-2 text-xs font-bold text-white hover:bg-[#D9480F] min-h-[42px]"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Produk Baru</span>
              </button>
            </div>

            {showProductForm && (
              <form
                onSubmit={handleSaveProduct}
                className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4 shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-extrabold text-slate-900">
                    {editingProductId ? 'Ubah Detail Produk' : 'Tambah Produk Baru'}
                  </h3>
                  <button
                    type="button"
                    onClick={resetProductForm}
                    className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                  >
                    Batal
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Nama Produk *
                    </label>
                    <input
                      required
                      value={pName}
                      onChange={(e) => setPName(e.target.value)}
                      placeholder="Contoh: Beras Organik"
                      className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Kategori *
                    </label>
                    <select
                      value={pCatId}
                      onChange={(e) => setPCatId(e.target.value)}
                      className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm bg-white"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Harga (Rp) *
                    </label>
                    <input
                      required
                      type="number"
                      min="100"
                      step="500"
                      value={pPrice}
                      onChange={(e) => setPPrice(Number(e.target.value))}
                      className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Stok Tersedia *
                    </label>
                    <input
                      required
                      type="number"
                      min="0"
                      value={pStock}
                      onChange={(e) => setPStock(Number(e.target.value))}
                      className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Satuan (pcs/kg/karung/pak) *
                    </label>
                    <input
                      required
                      value={pUnit}
                      onChange={(e) => setPUnit(e.target.value)}
                      className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      URL Gambar Produk
                    </label>
                    <input
                      value={pImageUrl}
                      onChange={(e) => setPImageUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Deskripsi Produk
                  </label>
                  <textarea
                    rows={2}
                    value={pDesc}
                    onChange={(e) => setPDesc(e.target.value)}
                    placeholder="Informasi asal petani, kesegaran, dll..."
                    className="w-full rounded-lg border border-slate-300 p-3 text-sm"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-2">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pFeatured}
                      onChange={(e) => setPFeatured(e.target.checked)}
                      className="h-4 w-4 rounded accent-[#EA580C]"
                    />
                    <span>Produk Unggulan</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pActive}
                      onChange={(e) => setPActive(e.target.checked)}
                      className="h-4 w-4 rounded accent-[#EA580C]"
                    />
                    <span>Aktif (Tampil di Katalog)</span>
                  </label>
                </div>

                <div className="flex gap-2 pt-2">
                  <button
                    type="submit"
                    className="rounded-xl bg-[#EA580C] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#D9480F] min-h-[40px]"
                  >
                    Simpan Produk
                  </button>
                  <button
                    type="button"
                    onClick={resetProductForm}
                    className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700 min-h-[40px]"
                  >
                    Batal
                  </button>
                </div>
              </form>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {products.map((p) => (
                <div
                  key={p.id}
                  className="rounded-2xl bg-white border border-slate-200 p-4 space-y-3 shadow-xs flex flex-col justify-between"
                >
                  <div className="flex items-start gap-3">
                    <div className="h-14 w-14 shrink-0 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden">
                      {p.image_url ? (
                        <img src={p.image_url} alt={p.name} className="h-full w-full object-cover" />
                      ) : (
                        <Package className="h-full w-full p-3 text-slate-400" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-slate-900 truncate">{p.name}</p>
                      <p className="text-xs font-bold text-[#EA580C]">
                        {formatRupiah(p.price_idr)} / {p.unit}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Stok: <strong className="text-slate-800">{p.stock}</strong> · Terjual: {p.sold_count || 0}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                    <span className={`font-semibold ${p.is_active ? 'text-emerald-700' : 'text-slate-400'}`}>
                      {p.is_active ? 'Aktif' : 'Nonaktif'}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditProduct(p)}
                        className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 min-h-[36px]"
                      >
                        Ubah
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteProduct(p.id)}
                        aria-label={`Hapus ${p.name}`}
                        className="flex h-9 w-9 items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : tab === 'categories' ? (
          /* TAB 3: CATEGORIES */
          <div className="space-y-4">
            <form
              onSubmit={handleSaveCategory}
              className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4 shadow-sm"
            >
              <h2 className="text-base font-extrabold text-slate-900">
                {editingCatId ? 'Ubah Nama &amp; Atribut Kategori' : 'Tambah Kategori Baru'}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nama Kategori *
                  </label>
                  <input
                    required
                    minLength={2}
                    value={catName}
                    onChange={(e) => setCatName(e.target.value)}
                    placeholder="Contoh: Sayur Segar"
                    className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ikon Tampilan
                  </label>
                  <select
                    value={catIcon}
                    onChange={(e) => setCatIcon(e.target.value)}
                    className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm bg-white"
                  >
                    <option value="wheat">Bahan Pokok (Gandum)</option>
                    <option value="drumstick">Daging & Ayam</option>
                    <option value="leaf">Sayur & Buah</option>
                    <option value="flame">Bumbu Dapur</option>
                    <option value="egg">Telur & Susu</option>
                    <option value="package">Lainnya</option>
                  </select>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={catActive}
                      onChange={(e) => setCatActive(e.target.checked)}
                      className="h-4 w-4 rounded accent-[#EA580C]"
                    />
                    <span>Aktif</span>
                  </label>
                  <button
                    type="submit"
                    className="rounded-xl bg-[#EA580C] px-4 py-2 text-xs font-bold text-white hover:bg-[#D9480F] min-h-[40px]"
                  >
                    {editingCatId ? 'Simpan Perubahan' : 'Tambah Kategori'}
                  </button>
                  {editingCatId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCatId(null);
                        setCatName('');
                      }}
                      className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 min-h-[40px]"
                    >
                      Batal
                    </button>
                  )}
                </div>
              </div>
            </form>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {adminCategories.map((c) => (
                <div
                  key={c.id}
                  className="rounded-2xl bg-white border border-slate-200 p-4 flex items-center justify-between gap-3 shadow-xs"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 truncate">{c.name}</p>
                    <p className="text-xs font-mono text-slate-500 truncate">
                      {c.slug} · <span className={c.is_active ? 'text-emerald-700 font-semibold' : 'text-slate-400'}>{c.is_active ? 'Aktif' : 'Nonaktif'}</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCatId(c.id);
                        setCatName(c.name);
                        setCatIcon(c.icon_name);
                        setCatActive(c.is_active);
                      }}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 min-h-[36px]"
                    >
                      Ubah
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCategory(c.id)}
                      aria-label={`Hapus ${c.name}`}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : tab === 'settings' ? (
          /* TAB 4: STORE SETTINGS & GPS */
          settings && (
            <form
              onSubmit={handleSaveSettings}
              className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 space-y-5 shadow-sm"
            >
              <h2 className="text-base font-extrabold text-slate-900">
                Pengaturan Toko, Koordinat GPS &amp; Tarif Ongkir Rute
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nama Toko
                  </label>
                  <input
                    required
                    value={settings.store_name}
                    onChange={(e) =>
                      setSettings({ ...settings, store_name: e.target.value })
                    }
                    className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Logo Teks
                  </label>
                  <input
                    required
                    value={settings.logo_text}
                    onChange={(e) =>
                      setSettings({ ...settings, logo_text: e.target.value })
                    }
                    className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Warna Utama (Hex)
                  </label>
                  <input
                    required
                    value={settings.primary_color}
                    onChange={(e) =>
                      setSettings({ ...settings, primary_color: e.target.value })
                    }
                    className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm font-mono"
                  />
                </div>

                {/* Logo Toko File Upload & URL */}
                <div className="sm:col-span-2 lg:col-span-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-slate-800">
                        Logo Aplikasi &amp; Halaman Login
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Unggah gambar logo dari perangkat (dikompresi otomatis) atau tempel URL gambar.
                      </p>
                    </div>
                    {settings.logo_url && (
                      <button
                        type="button"
                        onClick={() => setSettings({ ...settings, logo_url: '' })}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 min-h-[34px]"
                      >
                        Gunakan Logo Bawaan
                      </button>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                    <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-slate-200 bg-white p-2 shadow-xs">
                      <StoreLogo
                        size="md"
                        logoUrl={settings.logo_url}
                        logoText={settings.logo_text}
                        primaryColor={settings.primary_color}
                        className="!w-14 !h-14"
                      />
                    </div>
                    <div className="flex-1 w-full space-y-2">
                      <input
                        type="text"
                        value={settings.logo_url || ''}
                        onChange={(e) =>
                          setSettings({ ...settings, logo_url: e.target.value })
                        }
                        placeholder="https://.../logo.png"
                        className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs"
                      />
                      <label className="inline-flex items-center gap-2 rounded-lg border border-orange-200 bg-white px-3 py-2 text-xs font-semibold text-[#C2410C] hover:bg-orange-50 cursor-pointer">
                        <span>Pilih Gambar Logo dari Perangkat</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="sr-only"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            if (file.size > 5 * 1024 * 1024) {
                              setErrorMsg('Ukuran file logo maksimal 5MB.');
                              return;
                            }
                            try {
                              setErrorMsg(null);
                              const compressed = await compressImageFile(file, 400, 0.85);
                              setSettings({ ...settings, logo_url: compressed });
                              setFeedback('Logo berhasil dimuat.');
                            } catch {
                              setErrorMsg('Gagal memproses gambar logo.');
                            } finally {
                              e.target.value = '';
                            }
                          }}
                        />
                      </label>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nomor WhatsApp Toko
                  </label>
                  <input
                    value={settings.whatsapp_number}
                    onChange={(e) =>
                      setSettings({ ...settings, whatsapp_number: e.target.value })
                    }
                    placeholder="0812..."
                    className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nama Kabupaten Layanan
                  </label>
                  <input
                    value={settings.regency_name}
                    onChange={(e) =>
                      setSettings({ ...settings, regency_name: e.target.value })
                    }
                    className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Alamat Lengkap Toko
                  </label>
                  <input
                    value={settings.store_address}
                    onChange={(e) =>
                      setSettings({ ...settings, store_address: e.target.value })
                    }
                    className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Radius Layanan (km)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    value={settings.service_radius_km}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        service_radius_km: Number(e.target.value),
                      })
                    }
                    className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tarif Dasar Ongkir (Rp)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="500"
                    value={settings.base_shipping_fee_idr}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        base_shipping_fee_idr: Number(e.target.value),
                      })
                    }
                    className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tarif per Kilometer (Rp)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="500"
                    value={settings.per_km_fee_idr}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        per_km_fee_idr: Number(e.target.value),
                      })
                    }
                    className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Titik Lokasi Toko pada Peta (Klik GPS untuk Isi Otomatis)
                </h3>
                <MapPinPicker
                  latitude={settings.latitude}
                  longitude={settings.longitude}
                  confirmed={storePinConfirmed}
                  onChangeCoords={(lat, lng) => {
                    setSettings({ ...settings, latitude: lat, longitude: lng });
                    setStorePinConfirmed(false);
                  }}
                  onConfirmCoords={() => setStorePinConfirmed(true)}
                  onAutoFillAddress={(resolved: ResolvedIndonesiaAddress) => {
                    const fullAddr = [
                      resolved.streetAddress,
                      resolved.village && `Kel/Desa ${resolved.village}`,
                      resolved.district && `Kec. ${resolved.district}`,
                      resolved.regency,
                      resolved.province,
                    ]
                      .filter(Boolean)
                      .join(', ');
                    setSettings({
                      ...settings,
                      store_address: fullAddr,
                      regency_name: resolved.regency || settings.regency_name,
                    });
                  }}
                />
              </div>

              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-xl bg-[#EA580C] hover:bg-[#D9480F] px-6 py-3 text-sm font-bold text-white min-h-[44px]"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Simpan Pengaturan Toko</span>
              </button>
            </form>
          )
        ) : null}
      </main>
    </div>
  );
};
