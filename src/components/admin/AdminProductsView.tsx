import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  Edit3,
  Layers,
  LayoutGrid,
  List,
  Package,
  Plus,
  Search,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  Category,
  Product,
  ProductVariant,
  ShoppingVenue,
} from '../../types/marketplace';
import { formatRupiah } from '../../lib/format';
import {
  MAX_RAW_IMAGE_BYTES,
  compressDataUrlIfOversized,
  compressProductImage,
  formatBytesCompact,
} from '../../lib/imageCompression';
import { BatchedProductFooter } from '../BatchedProductFooter';
import { useIncrementalBatch } from '../../hooks/useIncrementalBatch';
import {
  DEFAULT_VENUE_SLUG,
  resolveCategoryVenueSlug,
  resolveProductVenueSlug,
} from '../../lib/venues';
import {
  getActiveVariants,
  getProductDisplayPrice,
  getProductTotalStock,
  hasProductVariants,
  normalizeVariantsForSave,
  syncProductFromVariants,
} from '../../lib/variants';

export interface ProductFormPayload {
  category_id: string | null;
  venue_slug?: string;
  name: string;
  slug: string;
  description: string;
  price_idr: number;
  cost_price_idr: number;
  stock: number;
  unit: string;
  image_url: string;
  estimated_delivery_text: string;
  is_featured: boolean;
  is_active: boolean;
  variant_group_name?: string;
  variants?: ProductVariant[];
}

interface AdminProductsViewProps {
  venues: ShoppingVenue[];
  products: Product[];
  categories: Category[];
  accentColor: string;
  showFormExternal?: boolean;
  onCloseFormExternal?: () => void;
  onSaveProduct: (
    editingId: string | null,
    payload: ProductFormPayload
  ) => Promise<void>;
  onDeleteProduct: (id: string) => Promise<void>;
  onQuickUpdateProduct: (
    product: Product,
    patch: Partial<ProductFormPayload>
  ) => Promise<void>;
}

type StockFilter = 'all' | 'low' | 'out' | 'inactive';

export const AdminProductsView: React.FC<AdminProductsViewProps> = ({
  venues,
  products,
  categories,
  accentColor,
  showFormExternal,
  onCloseFormExternal,
  onSaveProduct,
  onDeleteProduct,
  onQuickUpdateProduct,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [venueFilter, setVenueFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [catId, setCatId] = useState(categories[0]?.id || '');
  const [desc, setDesc] = useState('');
  const [price, setPrice] = useState(10000);
  const [costPrice, setCostPrice] = useState(0);
  const [stock, setStock] = useState(10);
  const [unit, setUnit] = useState('pcs');
  const [imageUrl, setImageUrl] = useState('');
  const [estimatedDelivery, setEstimatedDelivery] = useState('');
  const [featured, setFeatured] = useState(false);
  const [active, setActive] = useState(true);
  const [variantGroupName, setVariantGroupName] = useState('Varian');
  const [variants, setVariants] = useState<ProductVariant[]>([]);
  const [imgError, setImgError] = useState<string | null>(null);
  const [compressingImg, setCompressingImg] = useState(false);
  const [imgCompressionInfo, setImgCompressionInfo] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyProductId, setBusyProductId] = useState<string | null>(null);

  const isDrawerOpen = showForm || Boolean(showFormExternal);

  useEffect(() => {
    if (showFormExternal) {
      setEditingId(null);
      setName('');
      setCatId(categories[0]?.id || '');
      setDesc('');
      setPrice(10000);
      setCostPrice(0);
      setStock(10);
      setUnit('pcs');
      setImageUrl('');
      setEstimatedDelivery('');
      setFeatured(false);
      setActive(true);
      setVariantGroupName('Varian');
      setVariants([]);
      setImgError(null);
      setImgCompressionInfo(null);
      setShowForm(true);
    }
  }, [showFormExternal, categories]);

  useEffect(() => {
    if (!catId && categories.length > 0) {
      setCatId(categories[0].id);
    }
  }, [catId, categories]);

  const openNewForm = () => {
    setEditingId(null);
    setName('');
    setCatId(categories[0]?.id || '');
    setDesc('');
    setPrice(10000);
    setCostPrice(0);
    setStock(10);
    setUnit('pcs');
    setImageUrl('');
    setEstimatedDelivery('');
    setFeatured(false);
    setActive(true);
    setVariantGroupName('Varian');
    setVariants([]);
    setImgError(null);
    setImgCompressionInfo(null);
    setShowForm(true);
  };

  const openEditForm = (p: Product) => {
    setEditingId(p.id);
    setName(p.name);
    setCatId(p.category_id || categories[0]?.id || '');
    setDesc(p.description);
    setPrice(p.price_idr);
    setCostPrice(p.cost_price_idr ?? 0);
    setStock(p.stock);
    setUnit(p.unit);
    setImageUrl(p.image_url);
    setEstimatedDelivery(p.estimated_delivery_text || '');
    setFeatured(p.is_featured);
    setActive(p.is_active);
    setVariantGroupName(p.variant_group_name || 'Varian');
    setVariants(Array.isArray(p.variants) ? p.variants.map((v) => ({ ...v })) : []);
    setImgError(null);
    setImgCompressionInfo(null);
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditingId(null);
    setImgError(null);
    setImgCompressionInfo(null);
    onCloseFormExternal?.();
  };

  const usingVariants = variants.length > 0;
  const activeDraftVariants = useMemo(
    () => variants.filter((v) => v.is_active !== false),
    [variants]
  );
  const variantMinPrice = useMemo(() => {
    if (variants.length === 0) return Number(price) || 0;
    const pool = activeDraftVariants.length > 0 ? activeDraftVariants : variants;
    return Math.min(...pool.map((v) => Math.max(100, Number(v.price_idr) || 0)));
  }, [variants, activeDraftVariants, price]);
  const variantTotalStock = useMemo(() => {
    if (variants.length === 0) return Number(stock) || 0;
    const pool = activeDraftVariants.length > 0 ? activeDraftVariants : variants;
    return pool.reduce((sum, v) => sum + Math.max(0, Number(v.stock) || 0), 0);
  }, [variants, activeDraftVariants, stock]);

  const handleAddVariantRow = () => {
    setVariants((prev) => [
      ...prev,
      {
        id: `var-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: '',
        price_idr: Math.max(100, Number(price) || 10000),
        cost_price_idr: Math.max(0, Number(costPrice) || 0),
        stock: prev.length === 0 ? Math.max(1, Number(stock) || 10) : 10,
        is_active: true,
      },
    ]);
  };

  const handleUpdateVariantRow = (
    idx: number,
    patch: Partial<ProductVariant>
  ) => {
    setVariants((prev) =>
      prev.map((v, i) => (i === idx ? { ...v, ...patch } : v))
    );
  };

  const handleRemoveVariantRow = (idx: number) => {
    setVariants((prev) => prev.filter((_, i) => i !== idx));
  };

  const venueNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    venues.forEach((v) => {
      map[v.slug] = v.name;
    });
    return map;
  }, [venues]);

  const filterableCategories = useMemo(() => {
    if (venueFilter === 'all') return categories;
    return categories.filter((c) => resolveCategoryVenueSlug(c) === venueFilter);
  }, [categories, venueFilter]);

  const deferredSearchQuery = useDeferredValue(searchQuery);

  const filteredProducts = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (venueFilter !== 'all' && resolveProductVenueSlug(p, categories) !== venueFilter) {
        return false;
      }
      if (categoryFilter !== 'all' && p.category_id !== categoryFilter) {
        return false;
      }
      const totalStock = getProductTotalStock(p);
      if (stockFilter === 'low' && !(p.is_active && totalStock > 0 && totalStock <= 5)) {
        return false;
      }
      if (stockFilter === 'out' && totalStock > 0) {
        return false;
      }
      if (stockFilter === 'inactive' && p.is_active) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        (p.category_name || '').toLowerCase().includes(q)
      );
    });
  }, [products, categories, deferredSearchQuery, venueFilter, categoryFilter, stockFilter]);

  const batch = useIncrementalBatch({
    totalItems: filteredProducts.length,
    initialCount: 12,
    stepCount: 12,
    resetKey: `${venueFilter}|${categoryFilter}|${stockFilter}|${deferredSearchQuery.trim().toLowerCase()}`,
    autoLoadOnScroll: true,
  });

  const visibleProducts = useMemo(
    () => filteredProducts.slice(0, batch.visibleCount),
    [filteredProducts, batch.visibleCount]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const selectedCat = categories.find((c) => c.id === catId);
      const normalizedVariants = normalizeVariantsForSave(variants);
      const safeCompressedImage = await compressDataUrlIfOversized(imageUrl.trim());
      const basePayload: ProductFormPayload = {
        category_id: catId || null,
        venue_slug: selectedCat
          ? resolveCategoryVenueSlug(selectedCat)
          : DEFAULT_VENUE_SLUG,
        name: name.trim(),
        slug: name
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, ''),
        description: desc.trim(),
        price_idr: Number(price),
        cost_price_idr: Math.max(0, Number(costPrice) || 0),
        stock: Number(stock),
        unit: unit.trim() || 'pcs',
        image_url: safeCompressedImage,
        estimated_delivery_text: estimatedDelivery.trim(),
        is_featured: featured,
        is_active: active,
        variant_group_name:
          normalizedVariants.length > 0
            ? variantGroupName.trim() || 'Varian'
            : undefined,
        variants: normalizedVariants.length > 0 ? normalizedVariants : undefined,
      };
      await onSaveProduct(editingId, syncProductFromVariants(basePayload));
      closeForm();
    } finally {
      setSaving(false);
    }
  };

  const handleQuickPatch = async (
    product: Product,
    patch: Partial<ProductFormPayload>
  ) => {
    setBusyProductId(product.id);
    try {
      await onQuickUpdateProduct(product, patch);
    } finally {
      setBusyProductId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar Pencarian, Filter & Tambah Produk */}
      <div className="rounded-xl bg-white border border-zinc-200 p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:flex lg:items-center gap-2.5 flex-1 min-w-0">
            <div className="relative flex-1 lg:max-w-xs min-w-0">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama produk atau deskripsi..."
                className="w-full h-10 rounded-lg border border-zinc-200 bg-stone-50 pl-9 pr-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:border-teal-800 focus:outline-none"
              />
            </div>

            <select
              value={venueFilter}
              onChange={(e) => {
                setVenueFilter(e.target.value);
                setCategoryFilter('all');
              }}
              className="w-full lg:w-auto min-w-0 max-w-full h-10 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 focus:border-teal-800 focus:outline-none"
            >
              <option value="all">Semua Tujuan Belanja</option>
              {venues.map((v) => (
                <option key={v.id} value={v.slug}>
                  {v.name}
                </option>
              ))}
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full lg:w-auto lg:max-w-[220px] min-w-0 max-w-full h-10 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 focus:border-teal-800 focus:outline-none"
            >
              <option value="all">Semua Kategori</option>
              {filterableCategories.map((c) => {
                const vName = venueNameMap[resolveCategoryVenueSlug(c)];
                return (
                  <option key={c.id} value={c.id}>
                    {vName ? `${vName} — ${c.name}` : c.name}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="flex items-center justify-between md:justify-end gap-2.5">
            <div className="hidden lg:inline-flex items-center rounded-lg bg-stone-200/70 p-1">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                aria-label="Tampilan Tabel"
                className={`p-1.5 rounded-md transition-colors ${
                  viewMode === 'table'
                    ? 'bg-white text-zinc-900 shadow-xs'
                    : 'text-zinc-500 hover:text-zinc-900'
                }`}
              >
                <List className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label="Tampilan Kartu"
                className={`p-1.5 rounded-md transition-colors ${
                  viewMode === 'grid'
                    ? 'bg-white text-zinc-900 shadow-xs'
                    : 'text-zinc-500 hover:text-zinc-900'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={openNewForm}
              style={{ backgroundColor: accentColor || '#0F4C46' }}
              className="w-full md:w-auto inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white hover:opacity-95 whitespace-nowrap shrink-0 min-h-[42px] md:min-h-[40px]"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Produk</span>
            </button>
          </div>
        </div>

        {/* Filter Kesehatan Stok */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 rounded-lg bg-stone-200/70 p-1 overflow-x-auto no-scrollbar max-w-full">
            {[
              { id: 'all' as StockFilter, label: 'Semua Produk' },
              { id: 'low' as StockFilter, label: 'Stok Menipis (1-5)' },
              { id: 'out' as StockFilter, label: 'Stok Habis (0)' },
              { id: 'inactive' as StockFilter, label: 'Nonaktif' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStockFilter(f.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  stockFilter === f.id
                    ? 'bg-white text-zinc-900 shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <span className="text-xs text-zinc-500 tabular-nums">
            Menampilkan {visibleProducts.length} dari {filteredProducts.length} produk
          </span>
        </div>
      </div>

      {/* Form Tambah / Ubah Produk */}
      {isDrawerOpen && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl bg-white border border-zinc-200 p-5 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
            <div>
              <h3 className="font-display text-base font-bold text-zinc-900">
                {editingId ? 'Ubah Detail Produk' : 'Tambah Produk Baru ke Katalog'}
              </h3>
              <p className="text-xs text-zinc-500">
                Produk aktif dengan stok &gt; 0 langsung tampil di etalase pembeli.
              </p>
            </div>
            <button
              type="button"
              onClick={closeForm}
              aria-label="Tutup form"
              className="p-2 rounded-lg text-zinc-400 hover:bg-stone-100 hover:text-zinc-700"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
            {/* Foto Produk Upload & Preview */}
            <div className="md:col-span-4 space-y-3">
              <label className="block text-xs font-semibold text-zinc-700">
                Foto Produk
              </label>
              <div className="aspect-[4/3] w-full rounded-xl border border-zinc-200 bg-stone-50 overflow-hidden flex items-center justify-center">
                {imageUrl ? (
                  <img
                    src={imageUrl}
                    alt={name || 'Preview produk'}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="text-center p-4 space-y-1.5">
                    <Package className="w-8 h-8 text-zinc-300 mx-auto" />
                    <p className="text-xs text-zinc-400">Belum ada foto</p>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <label
                  className={`w-full inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-stone-50 min-h-[38px] ${
                    compressingImg ? 'opacity-60 cursor-wait' : 'cursor-pointer'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {compressingImg ? 'Mengompres foto...' : 'Unggah dari Perangkat'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={compressingImg}
                    className="sr-only"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      if (file.size > MAX_RAW_IMAGE_BYTES) {
                        setImgError('Ukuran foto mentah maksimal 15 MB.');
                        return;
                      }
                      setCompressingImg(true);
                      setImgError(null);
                      setImgCompressionInfo(null);
                      try {
                        const result = await compressProductImage(file);
                        setImageUrl(result.dataUrl);
                        setImgCompressionInfo(
                          `Dikompres otomatis: ${formatBytesCompact(
                            result.originalSizeBytes
                          )} → ${formatBytesCompact(result.compressedSizeBytes)}${
                            result.savedPercent > 0
                              ? ` (hemat ${result.savedPercent}%)`
                              : ''
                          } · Ringan saat di-scroll pembeli`
                        );
                      } catch {
                        setImgError('Gagal memproses file gambar.');
                      } finally {
                        setCompressingImg(false);
                        e.target.value = '';
                      }
                    }}
                  />
                </label>
                <input
                  type="text"
                  value={imageUrl}
                  onChange={(e) => {
                    setImageUrl(e.target.value);
                    setImgCompressionInfo(null);
                  }}
                  placeholder="Atau tempel URL foto (https://...)"
                  className="w-full h-10 rounded-lg border border-zinc-300 bg-white px-3 text-sm focus:border-teal-800 focus:outline-none"
                />
                {imgCompressionInfo && (
                  <p className="text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                    {imgCompressionInfo}
                  </p>
                )}
                {imgError && <p className="text-xs text-rose-700">{imgError}</p>}
              </div>
            </div>

            {/* Field Detail Produk */}
            <div className="md:col-span-8 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Nama Produk *
                  </label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Contoh: Beras Pandan Wangi 5 kg"
                    className="w-full h-10 rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-900 focus:border-teal-800 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Tujuan &amp; Kategori *
                  </label>
                  <select
                    value={catId}
                    onChange={(e) => setCatId(e.target.value)}
                    className="w-full h-10 rounded-lg border border-zinc-300 px-3 text-sm bg-white text-zinc-900 focus:border-teal-800 focus:outline-none"
                  >
                    {categories.map((c) => {
                      const vName = venueNameMap[resolveCategoryVenueSlug(c)];
                      return (
                        <option key={c.id} value={c.id}>
                          {vName ? `${vName} — ${c.name}` : c.name}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Harga Jual {usingVariants ? 'Mulai (Otomatis)' : '(Rp) *'}
                  </label>
                  <input
                    required={!usingVariants}
                    disabled={usingVariants}
                    type="number"
                    min="100"
                    step="1"
                    value={usingVariants ? variantMinPrice : price}
                    onChange={(e) => setPrice(Number(e.target.value))}
                    className="w-full h-10 rounded-lg border border-zinc-300 bg-white px-3 text-sm font-mono tabular-nums text-zinc-900 focus:border-teal-800 focus:outline-none disabled:bg-stone-100 disabled:text-zinc-600"
                  />
                  {usingVariants && (
                    <p className="mt-1 text-[11px] text-zinc-500">
                      Mengikuti harga terendah dari daftar varian.
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Harga Modal / HPP (Rp)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    disabled={usingVariants}
                    value={costPrice}
                    onChange={(e) => setCostPrice(Number(e.target.value))}
                    className="w-full h-10 rounded-lg border border-zinc-300 bg-white px-3 text-sm font-mono tabular-nums text-zinc-900 focus:border-teal-800 focus:outline-none disabled:bg-stone-100 disabled:text-zinc-600"
                  />
                  {usingVariants ? (
                    <p className="mt-1 text-[11px] text-zinc-500">
                      Modal diatur pada masing-masing varian di bawah.
                    </p>
                  ) : (
                    Number(price) > 0 && (
                      <p
                        className={`mt-1 text-[11px] font-mono tabular-nums ${
                          Number(price) - Number(costPrice || 0) >= 0
                            ? 'text-teal-800'
                            : 'text-rose-700'
                        }`}
                      >
                        Profit per {unit || 'satuan'}:{' '}
                        <strong>
                          {Number(price) - Number(costPrice || 0) >= 0 ? '+' : ''}
                          {formatRupiah(Number(price) - Number(costPrice || 0))}
                        </strong>{' '}
                        (
                        {(
                          ((Number(price) - Number(costPrice || 0)) / Number(price)) *
                          100
                        ).toFixed(1)}
                        %)
                      </p>
                    )
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Stok {usingVariants ? 'Total Varian (Otomatis)' : 'Tersedia *'}
                  </label>
                  <input
                    required={!usingVariants}
                    disabled={usingVariants}
                    type="number"
                    min="0"
                    value={usingVariants ? variantTotalStock : stock}
                    onChange={(e) => setStock(Number(e.target.value))}
                    className="w-full h-10 rounded-lg border border-zinc-300 bg-white px-3 text-sm font-mono tabular-nums text-zinc-900 focus:border-teal-800 focus:outline-none disabled:bg-stone-100 disabled:text-zinc-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Satuan (pcs / kg / karung / ikat) *
                  </label>
                  <input
                    required
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full h-10 rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-900 focus:border-teal-800 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Estimasi Tiba Barang (Tampil Saat Pembeli Klik Produk)
                  </label>
                  <input
                    type="text"
                    value={estimatedDelivery}
                    onChange={(e) => setEstimatedDelivery(e.target.value)}
                    placeholder="Contoh: Tiba hari ini (1–2 jam), Besok pagi, atau Pre-order 2 hari"
                    className="w-full h-10 rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-900 focus:border-teal-800 focus:outline-none"
                  />
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {[
                      'Tiba hari ini (1–2 jam)',
                      'Tiba hari ini (2–4 jam)',
                      'Besok pagi (H+1)',
                      'Pre-order 2–3 hari',
                    ].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setEstimatedDelivery(preset)}
                        className="rounded-md border border-zinc-200 bg-stone-50 px-2 py-1 text-[11px] font-medium text-zinc-600 hover:bg-stone-100 hover:text-zinc-900"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Kelola Varian Produk (Opsional) */}
              <div className="rounded-xl border border-zinc-200 bg-stone-50/70 p-3.5 sm:p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-900">
                      <Layers className="w-4 h-4 text-teal-800" />
                      <span>Varian Produk (Opsional)</span>
                    </div>
                    <p className="text-[11px] text-zinc-500">
                      Tambahkan pilihan ukuran, kemasan, rasa, atau level dengan harga &amp; stok masing-masing.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddVariantRow}
                    className="inline-flex items-center gap-1 rounded-lg border border-teal-800/30 bg-white px-3 py-1.5 text-xs font-semibold text-teal-900 hover:bg-teal-50 min-h-[36px]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah Varian</span>
                  </button>
                </div>

                {variants.length > 0 && (
                  <div className="space-y-3 pt-1">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-700 mb-1">
                          Nama Grup Varian
                        </label>
                        <input
                          type="text"
                          value={variantGroupName}
                          onChange={(e) => setVariantGroupName(e.target.value)}
                          placeholder="Contoh: Ukuran, Kemasan, Rasa"
                          className="w-full h-9 rounded-lg border border-zinc-300 bg-white px-3 text-xs text-zinc-900 focus:border-teal-800 focus:outline-none"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {['Ukuran', 'Kemasan', 'Berat', 'Rasa', 'Warna'].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setVariantGroupName(preset)}
                            className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                              variantGroupName === preset
                                ? 'border-teal-800 bg-teal-50 text-teal-900'
                                : 'border-zinc-200 bg-white text-zinc-600 hover:bg-stone-100'
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      {variants.map((v, idx) => (
                        <div
                          key={v.id}
                          className="rounded-lg border border-zinc-200 bg-white p-3 space-y-2.5"
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                            <div className="sm:col-span-4">
                              <label className="block text-[11px] font-semibold text-zinc-700 mb-1">
                                Nama Varian #{idx + 1} *
                              </label>
                              <input
                                required
                                type="text"
                                value={v.name}
                                onChange={(e) =>
                                  handleUpdateVariantRow(idx, { name: e.target.value })
                                }
                                placeholder="Misal: Ukuran M / Kemasan 5 kg"
                                className="w-full h-9 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs text-zinc-900 focus:border-teal-800 focus:outline-none"
                              />
                            </div>
                            <div className="sm:col-span-3">
                              <label className="block text-[11px] font-semibold text-zinc-700 mb-1">
                                Harga Jual (Rp) *
                              </label>
                              <input
                                required
                                type="number"
                                min="100"
                                step="1"
                                value={v.price_idr}
                                onChange={(e) =>
                                  handleUpdateVariantRow(idx, {
                                    price_idr: Number(e.target.value),
                                  })
                                }
                                className="w-full h-9 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs font-mono tabular-nums text-zinc-900 focus:border-teal-800 focus:outline-none"
                              />
                            </div>
                            <div className="sm:col-span-3">
                              <label className="block text-[11px] font-semibold text-zinc-700 mb-1">
                                Modal/HPP (Rp)
                              </label>
                              <input
                                type="number"
                                min="0"
                                step="1"
                                value={v.cost_price_idr ?? 0}
                                onChange={(e) =>
                                  handleUpdateVariantRow(idx, {
                                    cost_price_idr: Number(e.target.value),
                                  })
                                }
                                className="w-full h-9 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs font-mono tabular-nums text-zinc-900 focus:border-teal-800 focus:outline-none"
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <label className="block text-[11px] font-semibold text-zinc-700 mb-1">
                                Stok *
                              </label>
                              <input
                                required
                                type="number"
                                min="0"
                                value={v.stock}
                                onChange={(e) =>
                                  handleUpdateVariantRow(idx, {
                                    stock: Number(e.target.value),
                                  })
                                }
                                className="w-full h-9 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs font-mono tabular-nums text-zinc-900 focus:border-teal-800 focus:outline-none"
                              />
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-1 border-t border-zinc-100 text-[11px]">
                            <label className="inline-flex items-center gap-1.5 font-medium text-zinc-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={v.is_active !== false}
                                onChange={(e) =>
                                  handleUpdateVariantRow(idx, {
                                    is_active: e.target.checked,
                                  })
                                }
                                className="h-3.5 w-3.5 rounded accent-teal-800"
                              />
                              <span>Varian aktif dijual</span>
                            </label>
                            <button
                              type="button"
                              onClick={() => handleRemoveVariantRow(idx)}
                              className="inline-flex items-center gap-1 text-rose-700 hover:text-rose-800 font-semibold"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Hapus Varian</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-teal-50/70 border border-teal-200/80 px-3 py-2 text-[11px] text-teal-900">
                      <span>
                        Ringkasan: <strong>{variants.length}</strong> varian · Harga mulai{' '}
                        <strong className="font-mono">{formatRupiah(variantMinPrice)}</strong>
                      </span>
                      <span className="font-mono font-semibold tabular-nums">
                        Total stok: {variantTotalStock} {unit || 'pcs'}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Deskripsi Produk
                </label>
                <textarea
                  rows={3}
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  placeholder="Jelaskan kualitas, asal petani/peternak, dan cara pengemasan..."
                  className="w-full rounded-lg border border-zinc-300 bg-white p-3 text-sm text-zinc-900 focus:border-teal-800 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={featured}
                    onChange={(e) => setFeatured(e.target.checked)}
                    className="h-4 w-4 rounded accent-teal-800"
                  />
                  <span>Tandai Produk Unggulan</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={(e) => setActive(e.target.checked)}
                    className="h-4 w-4 rounded accent-teal-800"
                  />
                  <span>Aktif (Tampil di Etalase Pembeli)</span>
                </label>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5 pt-3 border-t border-zinc-100">
            <button
              type="button"
              onClick={closeForm}
              className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-stone-50 min-h-[44px] sm:min-h-[40px]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              style={{ backgroundColor: accentColor || '#0F4C46' }}
              className="rounded-lg px-5 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50 min-h-[44px] sm:min-h-[40px]"
            >
              {saving
                ? 'Menyimpan...'
                : editingId
                ? 'Simpan Perubahan'
                : 'Tambahkan Produk'}
            </button>
          </div>
        </form>
      )}

      {/* Daftar / Tabel Produk */}
      {filteredProducts.length === 0 ? (
        <div className="rounded-xl bg-white border border-zinc-200 p-10 text-center space-y-2">
          <Package className="w-8 h-8 text-zinc-300 mx-auto" />
          <p className="text-sm font-bold text-zinc-900">
            Tidak ada produk ditemukan
          </p>
          <p className="text-xs text-zinc-500">
            Ubah kata kunci pencarian atau tambahkan produk baru ke toko.
          </p>
        </div>
      ) : viewMode === 'table' ? (
        <>
          {/* Kartu Produk Mobile & Tablet (1 col mobile, 2 col tablet agar bebas scroll horizontal) */}
          <div className="lg:hidden grid grid-cols-1 md:grid-cols-2 gap-3">
            {visibleProducts.map((p) => {
              const isBusy = busyProductId === p.id;
              const activeVariants = getActiveVariants(p);
              const isVariantProduct = hasProductVariants(p);
              const displayPrice = getProductDisplayPrice(p);
              const totalStock = getProductTotalStock(p);
              const lowStock = totalStock <= 5;
              const unitCost = p.cost_price_idr ?? 0;
              const unitProfit = displayPrice.minPrice - unitCost;
              const marginPct =
                displayPrice.minPrice > 0
                  ? Math.round((unitProfit / displayPrice.minPrice) * 100)
                  : 0;
              const venueLabel =
                venueNameMap[resolveProductVenueSlug(p, categories)] || 'Pasar Inpres';

              return (
                <div
                  key={p.id}
                  className="card-lazy rounded-xl bg-white border border-zinc-200 p-3.5 space-y-3"
                >
                  <div className="flex items-start gap-3">
                    <div className="h-16 w-16 shrink-0 rounded-lg border border-zinc-200 bg-stone-50 overflow-hidden flex items-center justify-center">
                      {p.image_url ? (
                        <img
                          src={p.image_url}
                          alt={p.name}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Package className="w-5 h-5 text-zinc-400" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <h4 className="text-sm font-bold text-zinc-900 truncate">
                            {p.name}
                          </h4>
                          {p.is_featured && (
                            <Star
                              className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0"
                              aria-label="Produk Unggulan"
                            />
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            handleQuickPatch(p, { is_active: !p.is_active })
                          }
                          className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold shrink-0 transition-colors ${
                            p.is_active
                              ? 'border-teal-200 bg-teal-50 text-teal-900'
                              : 'border-zinc-200 bg-stone-100 text-zinc-600'
                          }`}
                        >
                          {p.is_active ? 'Aktif' : 'Nonaktif'}
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-[11px] text-zinc-500 truncate">
                          {venueLabel} · {p.category_name || '-'} · per {p.unit}
                        </p>
                        {isVariantProduct && (
                          <span className="inline-flex items-center gap-1 rounded bg-teal-50 border border-teal-200 px-1.5 py-0.5 text-[10px] font-semibold text-teal-900">
                            <Layers className="w-2.5 h-2.5" />
                            {activeVariants.length} Varian
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 pt-0.5">
                        <span
                          className="text-sm font-mono font-bold tabular-nums"
                          style={{ color: accentColor || '#0F4C46' }}
                        >
                          {displayPrice.hasRange ? 'Mulai ' : ''}
                          {formatRupiah(displayPrice.minPrice)}
                        </span>
                        <span
                          className={`text-[11px] font-mono font-semibold tabular-nums ${
                            unitProfit >= 0 ? 'text-teal-800' : 'text-rose-700'
                          }`}
                        >
                          Profit {unitProfit >= 0 ? '+' : ''}
                          {formatRupiah(unitProfit)} ({marginPct}%)
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-zinc-100">
                    {/* Kontrol Stok Cepat */}
                    {isVariantProduct ? (
                      <div className="flex items-center gap-2">
                        <div className="text-left">
                          <span
                            className={`block text-xs font-mono font-bold tabular-nums ${
                              totalStock === 0
                                ? 'text-rose-700'
                                : lowStock
                                ? 'text-amber-700'
                                : 'text-zinc-900'
                            }`}
                          >
                            Total {totalStock} {p.unit}
                          </span>
                          <span className="block text-[10px] text-zinc-400 font-mono tabular-nums">
                            Terjual {p.sold_count || 0} · {activeVariants.length} varian
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => openEditForm(p)}
                          className="h-9 px-2.5 rounded-lg border border-teal-200 bg-teal-50 text-xs font-semibold text-teal-900 hover:bg-teal-100"
                        >
                          Atur Varian
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy || totalStock <= 0}
                          onClick={() =>
                            handleQuickPatch(p, {
                              stock: Math.max(0, totalStock - 1),
                            })
                          }
                          aria-label="Kurangi stok 1"
                          className="h-9 w-9 rounded-lg border border-zinc-200 bg-white text-zinc-700 hover:bg-stone-100 disabled:opacity-40 font-mono font-bold text-sm"
                        >
                          -
                        </button>
                        <div className="min-w-[54px] text-center">
                          <span
                            className={`block text-xs font-mono font-bold tabular-nums ${
                              totalStock === 0
                                ? 'text-rose-700'
                                : lowStock
                                ? 'text-amber-700'
                                : 'text-zinc-900'
                            }`}
                          >
                            {totalStock} {p.unit}
                          </span>
                          <span className="block text-[10px] text-zinc-400 font-mono tabular-nums">
                            Terjual {p.sold_count || 0}
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleQuickPatch(p, { stock: totalStock + 1 })}
                          aria-label="Tambah stok 1"
                          className="h-9 w-9 rounded-lg border border-zinc-200 bg-white text-zinc-700 hover:bg-stone-100 disabled:opacity-40 font-mono font-bold text-sm"
                        >
                          +
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleQuickPatch(p, { stock: totalStock + 5 })}
                          className="h-9 px-2.5 rounded-lg border border-zinc-200 bg-stone-50 text-xs font-mono font-semibold text-zinc-700 hover:bg-stone-100 disabled:opacity-40"
                        >
                          +5
                        </button>
                      </div>
                    )}

                    {/* Aksi Ubah & Hapus */}
                    {confirmDeleteId === p.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteProduct(p.id);
                            setConfirmDeleteId(null);
                          }}
                          className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800 min-h-[38px]"
                        >
                          Ya, Hapus
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg border border-zinc-300 px-2.5 py-1.5 text-xs font-medium text-zinc-600 min-h-[38px]"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditForm(p)}
                          className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-stone-50 min-h-[38px]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Ubah</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(p.id)}
                          aria-label={`Hapus ${p.name}`}
                          className="inline-flex h-[38px] w-[38px] items-center justify-center rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Tabel Desktop */}
          <div className="hidden lg:block rounded-xl bg-white border border-zinc-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 bg-stone-50 text-[11px] font-semibold text-zinc-500">
                    <th className="py-3 px-3 xl:px-4">Produk</th>
                    <th className="py-3 px-3 xl:px-4">Kategori</th>
                    <th className="py-3 px-3 xl:px-4 text-right">Harga Jual</th>
                    <th className="hidden xl:table-cell py-3 px-4 text-right">Modal &amp; Profit</th>
                    <th className="py-3 px-3 xl:px-4 text-center">Stok &amp; Penyesuaian</th>
                    <th className="hidden xl:table-cell py-3 px-4 text-right">Terjual</th>
                    <th className="py-3 px-3 xl:px-4">Status</th>
                    <th className="py-3 px-3 xl:px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 text-xs">
                  {visibleProducts.map((p) => {
                    const isBusy = busyProductId === p.id;
                    const activeVariants = getActiveVariants(p);
                    const isVariantProduct = hasProductVariants(p);
                    const displayPrice = getProductDisplayPrice(p);
                    const totalStock = getProductTotalStock(p);
                    const lowStock = totalStock <= 5;
                    const unitCost = p.cost_price_idr ?? 0;
                    const unitProfit = displayPrice.minPrice - unitCost;
                    const marginPct =
                      displayPrice.minPrice > 0
                        ? Math.round((unitProfit / displayPrice.minPrice) * 100)
                        : 0;
                    return (
                      <tr key={p.id} className="hover:bg-stone-50/70 transition-colors">
                        <td className="py-3 px-3 xl:px-4">
                          <div className="flex items-center gap-3 min-w-[165px] xl:min-w-[200px]">
                            <div className="h-11 w-11 rounded-lg border border-zinc-200 bg-stone-50 overflow-hidden shrink-0 flex items-center justify-center">
                              {p.image_url ? (
                                <img
                                  src={p.image_url}
                                  alt={p.name}
                                  loading="lazy"
                                  decoding="async"
                                  referrerPolicy="no-referrer"
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <Package className="w-4 h-4 text-zinc-400" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-semibold text-zinc-900 truncate max-w-[170px] xl:max-w-[220px]">
                                  {p.name}
                                </span>
                                {p.is_featured && (
                                  <Star
                                    className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0"
                                    aria-label="Produk Unggulan"
                                  />
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="text-[11px] text-zinc-500">
                                  per {p.unit}
                                  {p.estimated_delivery_text ? ` · ${p.estimated_delivery_text}` : ''}
                                </p>
                                {isVariantProduct && (
                                  <span className="inline-flex items-center gap-1 rounded bg-teal-50 border border-teal-200 px-1.5 py-0.5 text-[10px] font-semibold text-teal-900">
                                    <Layers className="w-2.5 h-2.5" />
                                    {activeVariants.length} Varian
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 xl:px-4 text-zinc-600 whitespace-nowrap">
                          <div className="font-medium text-zinc-900">
                            {p.category_name || '-'}
                          </div>
                          <div className="text-[11px] text-zinc-500">
                            {venueNameMap[resolveProductVenueSlug(p, categories)] || 'Pasar Inpres'}
                          </div>
                        </td>
                        <td className="py-3 px-3 xl:px-4 text-right font-mono font-semibold text-zinc-900 tabular-nums whitespace-nowrap">
                          <div>
                            {displayPrice.hasRange ? 'Mulai ' : ''}
                            {formatRupiah(displayPrice.minPrice)}
                          </div>
                          <div
                            className={`xl:hidden text-[10px] font-medium ${
                              unitProfit >= 0 ? 'text-teal-800' : 'text-rose-700'
                            }`}
                          >
                            {unitProfit >= 0 ? '+' : ''}
                            {formatRupiah(unitProfit)} ({marginPct}%)
                          </div>
                        </td>
                        <td className="hidden xl:table-cell py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                          <div className="text-zinc-500 text-[11px]">
                            Modal {formatRupiah(unitCost)}
                          </div>
                          <div
                            className={`text-[11px] font-semibold ${
                              unitProfit >= 0 ? 'text-teal-800' : 'text-rose-700'
                            }`}
                          >
                            {unitProfit >= 0 ? '+' : ''}
                            {formatRupiah(unitProfit)} ({marginPct}%)
                          </div>
                        </td>
                        <td className="py-3 px-3 xl:px-4 whitespace-nowrap">
                          {isVariantProduct ? (
                            <div className="flex items-center justify-center gap-2">
                              <span
                                className={`font-mono font-bold tabular-nums ${
                                  totalStock === 0
                                    ? 'text-rose-700'
                                    : lowStock
                                    ? 'text-amber-700'
                                    : 'text-zinc-900'
                                }`}
                              >
                                {totalStock}
                              </span>
                              <button
                                type="button"
                                onClick={() => openEditForm(p)}
                                className="h-7 px-2 rounded-md border border-teal-200 bg-teal-50 text-[11px] font-semibold text-teal-900 hover:bg-teal-100"
                              >
                                Atur Varian
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                disabled={isBusy || totalStock <= 0}
                                onClick={() =>
                                  handleQuickPatch(p, {
                                    stock: Math.max(0, totalStock - 1),
                                  })
                                }
                                aria-label="Kurangi stok 1"
                                className="h-7 w-7 rounded-md border border-zinc-200 bg-white text-zinc-700 hover:bg-stone-100 disabled:opacity-40 font-mono font-bold"
                              >
                                -
                              </button>
                              <span
                                className={`min-w-[44px] text-center font-mono font-bold tabular-nums ${
                                  totalStock === 0
                                    ? 'text-rose-700'
                                    : lowStock
                                    ? 'text-amber-700'
                                    : 'text-zinc-900'
                                }`}
                              >
                                {totalStock}
                              </span>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  handleQuickPatch(p, { stock: totalStock + 1 })
                                }
                                aria-label="Tambah stok 1"
                                className="h-7 w-7 rounded-md border border-zinc-200 bg-white text-zinc-700 hover:bg-stone-100 disabled:opacity-40 font-mono font-bold"
                              >
                                +
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  handleQuickPatch(p, { stock: totalStock + 5 })
                                }
                                className="h-7 px-2 rounded-md border border-zinc-200 bg-stone-50 text-[11px] font-mono font-semibold text-zinc-700 hover:bg-stone-100 disabled:opacity-40"
                              >
                                +5
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="hidden xl:table-cell py-3 px-4 text-right font-mono text-zinc-600 tabular-nums whitespace-nowrap">
                          {p.sold_count || 0}
                        </td>
                        <td className="py-3 px-3 xl:px-4 whitespace-nowrap">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleQuickPatch(p, { is_active: !p.is_active })
                            }
                            className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                              p.is_active
                                ? 'border-teal-200 bg-teal-50 text-teal-900 hover:bg-teal-100'
                                : 'border-zinc-200 bg-stone-100 text-zinc-600 hover:bg-stone-200'
                            }`}
                          >
                            {p.is_active ? 'Aktif' : 'Nonaktif'}
                          </button>
                        </td>
                        <td className="py-3 px-3 xl:px-4 text-right whitespace-nowrap">
                          {confirmDeleteId === p.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={async () => {
                                  await onDeleteProduct(p.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="rounded-md bg-rose-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-800"
                              >
                                Ya, Hapus
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded-md border border-zinc-300 px-2 py-1 text-[11px] font-medium text-zinc-600"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditForm(p)}
                                className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-stone-50"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>Ubah</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(p.id)}
                                aria-label={`Hapus ${p.name}`}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-rose-200 text-rose-700 hover:bg-rose-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {visibleProducts.map((p) => {
            const activeVariants = getActiveVariants(p);
            const isVariantProduct = hasProductVariants(p);
            const displayPrice = getProductDisplayPrice(p);
            const totalStock = getProductTotalStock(p);
            return (
            <div
              key={p.id}
              className="card-lazy rounded-xl bg-white border border-zinc-200 p-4 flex flex-col justify-between gap-3"
            >
              <div className="flex items-start gap-3">
                <div className="h-16 w-16 shrink-0 rounded-lg bg-stone-50 border border-zinc-200 overflow-hidden flex items-center justify-center">
                  {p.image_url ? (
                    <img
                      src={p.image_url}
                      alt={p.name}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <Package className="w-6 h-6 text-zinc-400" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-sm font-bold text-zinc-900 truncate">
                    {p.name}
                  </p>
                  <p
                    className="text-xs font-mono font-bold tabular-nums"
                    style={{ color: accentColor || '#0F4C46' }}
                  >
                    {displayPrice.hasRange ? 'Mulai ' : ''}
                    {formatRupiah(displayPrice.minPrice)} / {p.unit}
                  </p>
                  {isVariantProduct && (
                    <p className="inline-flex items-center gap-1 rounded bg-teal-50 border border-teal-200 px-1.5 py-0.5 text-[10px] font-semibold text-teal-900">
                      <Layers className="w-2.5 h-2.5" />
                      {activeVariants.length} Varian
                    </p>
                  )}
                  <p className="text-[11px] font-mono tabular-nums text-zinc-500">
                    Modal {formatRupiah(p.cost_price_idr ?? 0)} ·{' '}
                    <span
                      className={
                        displayPrice.minPrice - (p.cost_price_idr ?? 0) >= 0
                          ? 'text-teal-800 font-semibold'
                          : 'text-rose-700 font-semibold'
                      }
                    >
                      Profit {displayPrice.minPrice - (p.cost_price_idr ?? 0) >= 0 ? '+' : ''}
                      {formatRupiah(displayPrice.minPrice - (p.cost_price_idr ?? 0))}
                    </span>
                  </p>
                  <p className="text-xs text-zinc-500 font-mono tabular-nums">
                    Stok: <strong className="text-zinc-800">{totalStock}</strong> · Terjual:{' '}
                    {p.sold_count || 0}
                  </p>
                  {p.estimated_delivery_text && (
                    <p className="text-[11px] text-zinc-600 truncate">
                      Estimasi: {p.estimated_delivery_text}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-zinc-100 text-xs">
                <span
                  className={`font-semibold ${
                    p.is_active ? 'text-teal-800' : 'text-zinc-400'
                  }`}
                >
                  {p.is_active ? 'Aktif' : 'Nonaktif'}
                </span>
                <div className="flex items-center gap-2">
                  {confirmDeleteId === p.id ? (
                    <>
                      <button
                        type="button"
                        onClick={async () => {
                          await onDeleteProduct(p.id);
                          setConfirmDeleteId(null);
                        }}
                        className="rounded-lg bg-rose-700 px-3 py-1.5 font-semibold text-white hover:bg-rose-800 min-h-[34px]"
                      >
                        Ya, Hapus
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-lg border border-zinc-300 px-3 py-1.5 font-medium text-zinc-600 min-h-[34px]"
                      >
                        Batal
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditForm(p)}
                        className="rounded-lg border border-zinc-200 px-3 py-1.5 font-semibold text-zinc-700 hover:bg-stone-50 min-h-[34px]"
                      >
                        Ubah
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(p.id)}
                        aria-label={`Hapus ${p.name}`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          );
          })}
        </div>
      )}

      {filteredProducts.length > 0 && (
        <BatchedProductFooter
          visibleCount={batch.visibleCount}
          totalCount={filteredProducts.length}
          hasMore={batch.hasMore}
          nextBatchCount={batch.nextBatchCount}
          remainingCount={batch.remainingCount}
          isStepping={batch.isStepping}
          accentColor={accentColor || '#0F4C46'}
          onLoadMore={batch.loadMore}
          sentinelRef={batch.sentinelRef}
        />
      )}
    </div>
  );
};
