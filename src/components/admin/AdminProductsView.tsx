import React, {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertCircle,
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
import { uploadImageDetailed } from '../../services/imageUploadService';
import { resolveImageUrl, toRelativeImagePath } from '../../config/storeConfig';
import { BatchedProductFooter } from '../BatchedProductFooter';
import { useIncrementalBatch } from '../../hooks/useIncrementalBatch';
import {
  DEFAULT_VENUE_SLUG,
  resolveCategoryVenueSlug,
  resolveProductVenueSlug,
} from '../../lib/venues';
import {
  extractVariantMatrix,
  formatVariantGroupLabels,
  getActiveVariants,
  getProductDisplayPrice,
  getProductTotalStock,
  hasProductVariants,
  normalizeVariantsForSave,
  parseVariantGroupLabels,
  resolveVariantParts,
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
  weight_gram?: number;
  unit: string;
  image_paths?: string[];
  image_url: string;
  estimated_delivery_text: string;
  is_featured: boolean;
  is_active: boolean;
  variant_group_name?: string;
  variant_note?: string;
  variants?: ProductVariant[];
}

interface AdminProductsViewProps {
  venues: ShoppingVenue[];
  products: Product[];
  categories: Category[];
  totalServerCount?: number;
  hasMoreServer?: boolean;
  loadingMoreServer?: boolean;
  onLoadMoreServer?: () => void;
  onQueryChange?: (query: {
    venueSlug: string;
    categoryId: string;
    stockFilter: StockFilter;
    search: string;
  }) => void;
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

const MAX_RAW_IMAGE_BYTES = 15 * 1024 * 1024;

function createVariantId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `var-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `var-${Date.now().toString(36)}`;
}

function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function slugifyText(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export const AdminProductsView: React.FC<AdminProductsViewProps> = ({
  venues,
  products,
  categories,
  totalServerCount,
  hasMoreServer = false,
  loadingMoreServer = false,
  onLoadMoreServer,
  onQueryChange,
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
  const [formVenueSlug, setFormVenueSlug] = useState(
    venues[0]?.slug || DEFAULT_VENUE_SLUG
  );
  const [catId, setCatId] = useState(categories[0]?.id || '');
  const [desc, setDesc] = useState('');
  const [price, setPrice] = useState(10000);
  const [costPrice, setCostPrice] = useState(0);
  const [stock, setStock] = useState(10);
  const [weightGram, setWeightGram] = useState(500);
  const [unit, setUnit] = useState('pcs');
  const [imageUrl, setImageUrl] = useState('');
  const [estimatedDelivery, setEstimatedDelivery] = useState('');
  const [featured, setFeatured] = useState(false);
  const [active, setActive] = useState(true);
  const [variantModel, setVariantModel] = useState<'single' | 'double'>('single');
  const [variantGroupPrimary, setVariantGroupPrimary] = useState('Varian');
  const [variantGroupSecondary, setVariantGroupSecondary] = useState('Ukuran');
  const [variantNote, setVariantNote] = useState('');
  const [comboInputPrimary, setComboInputPrimary] = useState('');
  const [comboInputSecondary, setComboInputSecondary] = useState('');
  const [variants, setVariants] = useState<ProductVariant[]>([]);
  const [compressingVariantIdx, setCompressingVariantIdx] = useState<number | null>(null);
  const [imgError, setImgError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [compressingImg, setCompressingImg] = useState(false);
  const [imgCompressionInfo, setImgCompressionInfo] = useState<string | null>(
    null
  );
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyProductId, setBusyProductId] = useState<string | null>(null);

  const openNewForm = useCallback(() => {
    const defaultVenue =
      venueFilter !== 'all'
        ? venueFilter
        : venues[0]?.slug || DEFAULT_VENUE_SLUG;
    const defaultCat =
      categories.find((c) => resolveCategoryVenueSlug(c) === defaultVenue) ||
      categories[0];

    setEditingId(null);
    setName('');
    setFormVenueSlug(defaultVenue);
    setCatId(defaultCat?.id || '');
    setDesc('');
    setPrice(10000);
    setCostPrice(0);
    setStock(10);
    setWeightGram(500);
    setUnit('pcs');
    setImageUrl('');
    setEstimatedDelivery('');
    setFeatured(false);
    setActive(true);
    setVariantModel('single');
    setVariantGroupPrimary('Varian');
    setVariantGroupSecondary('Ukuran');
    setVariantNote('');
    setComboInputPrimary('');
    setComboInputSecondary('');
    setVariants([]);
    setCompressingVariantIdx(null);
    setImgError(null);
    setFormError(null);
    setImgCompressionInfo(null);
    setShowForm(true);
  }, [venueFilter, venues, categories]);

  const openEditForm = useCallback(
    (p: Product) => {
      onCloseFormExternal?.();
      const matchedCat = categories.find((c) => c.id === p.category_id);
      const resolvedVenue = matchedCat
        ? resolveCategoryVenueSlug(matchedCat)
        : resolveProductVenueSlug(p, categories);

      setEditingId(p.id);
      setName(p.name);
      setFormVenueSlug(resolvedVenue);
      setCatId(matchedCat ? matchedCat.id : '');
      setDesc(p.description || '');
      setPrice(Number.isFinite(Number(p.price_idr)) ? p.price_idr : 1000);
      setCostPrice(Number(p.cost_price_idr ?? 0) || 0);
      setStock(Number.isFinite(Number(p.stock)) ? p.stock : 0);
      setWeightGram(Number.isFinite(Number(p.weight_gram)) ? Number(p.weight_gram) : 0);
      setUnit(p.unit || 'pcs');
      setImageUrl(
        p.image_paths?.[0] || toRelativeImagePath(p.image_url) || p.image_url || ''
      );
      setEstimatedDelivery(p.estimated_delivery_text || '');
      setFeatured(Boolean(p.is_featured));
      setActive(p.is_active !== false);

      const matrix = extractVariantMatrix(p);
      const groupLabels = parseVariantGroupLabels(p.variant_group_name);
      const isDouble = matrix.isTwoLevel || groupLabels.isTwoLevel;

      setVariantModel(isDouble ? 'double' : 'single');
      setVariantGroupPrimary(
        isDouble
          ? groupLabels.primaryGroup || 'Warna'
          : p.variant_group_name || 'Varian'
      );
      setVariantGroupSecondary(groupLabels.secondaryGroup || 'Ukuran');
      setVariantNote(matrix.recommendationNote || '');
      setComboInputPrimary('');
      setComboInputSecondary('');
      setVariants(
        Array.isArray(p.variants)
          ? p.variants.map((v) => {
              if (!isDouble) return { ...v };
              const parts = resolveVariantParts(v);
              return {
                ...v,
                primary_value: parts.primary,
                secondary_value: parts.secondary,
              };
            })
          : []
      );
      setCompressingVariantIdx(null);
      setImgError(null);
      setFormError(null);
      setImgCompressionInfo(null);
      setShowForm(true);
    },
    [categories, onCloseFormExternal]
  );

  const closeForm = useCallback(() => {
    if (saving) return;
    setShowForm(false);
    setEditingId(null);
    setImgError(null);
    setFormError(null);
    setImgCompressionInfo(null);
    onCloseFormExternal?.();
  }, [saving, onCloseFormExternal]);

  // Tangani tombol "+ Produk" dari header dashboard tanpa menimpa mode Ubah
  useEffect(() => {
    if (!showFormExternal) return;
    openNewForm();
    onCloseFormExternal?.();
  }, [showFormExternal, openNewForm, onCloseFormExternal]);

  // Tutup modal dengan Escape & kunci scroll latar saat modal terbuka
  useEffect(() => {
    if (!showForm) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        closeForm();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showForm, saving, closeForm]);

  const usingVariants = variants.length > 0;
  const activeDraftVariants = useMemo(
    () => variants.filter((v) => v.is_active !== false),
    [variants]
  );
  const variantMinPrice = useMemo(() => {
    if (variants.length === 0) return Number(price) || 0;
    const pool = activeDraftVariants.length > 0 ? activeDraftVariants : variants;
    return Math.min(
      ...pool.map((v) => Math.max(100, Number(v.price_idr) || 0))
    );
  }, [variants, activeDraftVariants, price]);
  const variantTotalStock = useMemo(() => {
    if (variants.length === 0) return Number(stock) || 0;
    const pool = activeDraftVariants.length > 0 ? activeDraftVariants : variants;
    return pool.reduce((sum, v) => sum + Math.max(0, Number(v.stock) || 0), 0);
  }, [variants, activeDraftVariants, stock]);

  const handleSwitchVariantModel = (nextModel: 'single' | 'double') => {
    setVariantModel(nextModel);
    if (nextModel === 'double') {
      if (!variantGroupPrimary || variantGroupPrimary === 'Varian') {
        setVariantGroupPrimary('Warna');
      }
      if (!variantGroupSecondary) {
        setVariantGroupSecondary('Ukuran');
      }
      setVariants((prev) =>
        prev.map((v) => {
          const parts = resolveVariantParts(v);
          return {
            ...v,
            primary_value: v.primary_value || parts.primary || v.name,
            secondary_value: v.secondary_value || parts.secondary || '',
          };
        })
      );
    } else {
      setVariants((prev) =>
        prev.map((v) => {
          const pVal = (v.primary_value || '').trim();
          const sVal = (v.secondary_value || '').trim();
          return {
            ...v,
            name:
              pVal && sVal ? `${pVal} — ${sVal}` : pVal || v.name,
            primary_value: undefined,
            secondary_value: undefined,
          };
        })
      );
    }
  };

  const handleAddVariantRow = () => {
    setFormError(null);
    setVariants((prev) => [
      ...prev,
      {
        id: createVariantId(),
        name: '',
        ...(variantModel === 'double'
          ? { primary_value: '', secondary_value: '' }
          : {}),
        price_idr: Math.max(100, Number(price) || 10000),
        cost_price_idr: Math.max(0, Number(costPrice) || 0),
        stock: prev.length === 0 ? Math.max(1, Number(stock) || 10) : 10,
        is_active: true,
      },
    ]);
  };

  const handleGenerateCombinations = () => {
    const primaryList = comboInputPrimary
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const secondaryList = comboInputSecondary
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (primaryList.length === 0 || secondaryList.length === 0) {
      setFormError(
        `Isi pilihan ${variantGroupPrimary || 'Grup 1'} dan ${
          variantGroupSecondary || 'Grup 2'
        } (pisahkan dengan koma) untuk membuat kombinasi.`
      );
      return;
    }
    setFormError(null);
    const nextRows: ProductVariant[] = [];
    for (const pVal of primaryList) {
      const existingColorPhoto = variants.find(
        (v) =>
          (v.primary_value || '').trim().toLowerCase() ===
            pVal.toLowerCase() && v.image_url
      )?.image_url;

      for (const sVal of secondaryList) {
        const match = variants.find(
          (v) =>
            (v.primary_value || '').trim().toLowerCase() ===
              pVal.toLowerCase() &&
            (v.secondary_value || '').trim().toLowerCase() ===
              sVal.toLowerCase()
        );
        if (match) {
          nextRows.push({
            ...match,
            primary_value: pVal,
            secondary_value: sVal,
            name: `${pVal} — ${sVal}`,
          });
        } else {
          nextRows.push({
            id: createVariantId(),
            name: `${pVal} — ${sVal}`,
            primary_value: pVal,
            secondary_value: sVal,
            ...(existingColorPhoto ? { image_url: existingColorPhoto } : {}),
            price_idr: Math.max(100, Number(price) || 10000),
            cost_price_idr: Math.max(0, Number(costPrice) || 0),
            stock: 10,
            is_active: true,
          });
        }
      }
    }
    setVariants(nextRows);
  };

  const handleApplyImageToSamePrimary = (
    primaryVal: string,
    imgUrl: string
  ) => {
    const clean = primaryVal.trim().toLowerCase();
    if (!clean) return;
    setVariants((prev) =>
      prev.map((v) =>
        (v.primary_value || '').trim().toLowerCase() === clean
          ? { ...v, image_url: imgUrl }
          : v
      )
    );
  };

  const handleUpdateVariantRow = (
    idx: number,
    patch: Partial<ProductVariant>
  ) => {
    if (formError) setFormError(null);
    setVariants((prev) =>
      prev.map((v, i) => {
        if (i !== idx) return v;
        const next = { ...v, ...patch };
        if (variantModel === 'double') {
          const pVal = (next.primary_value || '').trim();
          const sVal = (next.secondary_value || '').trim();
          if (pVal && sVal) {
            next.name = `${pVal} — ${sVal}`;
          } else if (pVal || sVal) {
            next.name = pVal || sVal;
          }
        }
        return next;
      })
    );
  };

  const handleRemoveVariantRow = (idx: number) => {
    if (formError) setFormError(null);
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
    if (venueFilter === 'all') return [];
    return [...categories]
      .filter((c) => resolveCategoryVenueSlug(c) === venueFilter)
      .sort((a, b) => a.sort_order - b.sort_order);
  }, [categories, venueFilter]);

  const formVenueCategories = useMemo(() => {
    return [...categories]
      .filter((c) => resolveCategoryVenueSlug(c) === formVenueSlug)
      .sort((a, b) => a.sort_order - b.sort_order);
  }, [categories, formVenueSlug]);

  const handleFormVenueChange = (nextVenueSlug: string) => {
    setFormVenueSlug(nextVenueSlug);
    const matching = categories
      .filter((c) => resolveCategoryVenueSlug(c) === nextVenueSlug)
      .sort((a, b) => a.sort_order - b.sort_order);
    if (!matching.some((c) => c.id === catId)) {
      setCatId(matching[0]?.id || '');
    }
  };

  const deferredSearchQuery = useDeferredValue(searchQuery);

  const filteredProducts = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (
        venueFilter !== 'all' &&
        resolveProductVenueSlug(p, categories) !== venueFilter
      ) {
        return false;
      }
      if (
        venueFilter !== 'all' &&
        categoryFilter !== 'all' &&
        p.category_id !== categoryFilter
      ) {
        return false;
      }
      const totalStock = getProductTotalStock(p);
      if (
        stockFilter === 'low' &&
        !(p.is_active && totalStock > 0 && totalStock <= 5)
      ) {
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
  }, [
    products,
    categories,
    deferredSearchQuery,
    venueFilter,
    categoryFilter,
    stockFilter,
  ]);

  const didMountQueryRef = useRef(false);
  const onQueryChangeRef = useRef(onQueryChange);
  onQueryChangeRef.current = onQueryChange;

  useEffect(() => {
    if (!didMountQueryRef.current) {
      didMountQueryRef.current = true;
      return;
    }
    const timer = window.setTimeout(() => {
      onQueryChangeRef.current?.({
        venueSlug: venueFilter,
        categoryId: categoryFilter,
        stockFilter,
        search: searchQuery.trim(),
      });
    }, searchQuery.trim() ? 280 : 0);
    return () => window.clearTimeout(timer);
  }, [venueFilter, categoryFilter, stockFilter, searchQuery]);

  const batch = useIncrementalBatch({
    totalItems: filteredProducts.length,
    initialCount: 12,
    stepCount: 12,
    resetKey: `${venueFilter}|${categoryFilter}|${stockFilter}|${deferredSearchQuery
      .trim()
      .toLowerCase()}`,
    autoLoadOnScroll: true,
  });

  const wasLoadingMoreRef = useRef(false);
  useEffect(() => {
    if (loadingMoreServer) {
      wasLoadingMoreRef.current = true;
      return;
    }
    if (wasLoadingMoreRef.current) {
      wasLoadingMoreRef.current = false;
      if (batch.visibleCount < filteredProducts.length) {
        batch.loadMore();
      }
    }
  }, [loadingMoreServer, batch.visibleCount, filteredProducts.length, batch.loadMore]);

  const visibleProducts = useMemo(
    () => filteredProducts.slice(0, batch.visibleCount),
    [filteredProducts, batch.visibleCount]
  );

  const effectiveTotalCount =
    totalServerCount !== undefined
      ? Math.max(filteredProducts.length, totalServerCount)
      : filteredProducts.length;
  const combinedHasMore = batch.hasMore || Boolean(hasMoreServer);
  const combinedRemainingCount = Math.max(
    0,
    effectiveTotalCount - visibleProducts.length
  );
  const combinedNextBatchCount = batch.hasMore
    ? batch.nextBatchCount
    : Math.min(24, Math.max(1, combinedRemainingCount));
  const handleCombinedLoadMore = useCallback(() => {
    if (batch.hasMore) {
      batch.loadMore();
    } else if (hasMoreServer && onLoadMoreServer && !loadingMoreServer) {
      onLoadMoreServer();
    }
  }, [batch, hasMoreServer, onLoadMoreServer, loadingMoreServer]);

  const buildUniqueProductSlug = (
    rawName: string,
    ignoreId: string | null
  ): string => {
    const existing = products.find((x) => x.id === ignoreId);
    if (
      existing &&
      existing.name.trim().toLowerCase() === rawName.trim().toLowerCase() &&
      existing.slug
    ) {
      return existing.slug;
    }
    const base = slugifyText(rawName) || `produk-${Date.now().toString(36)}`;
    const usedSlugs = new Set(
      products
        .filter((x) => x.id !== ignoreId)
        .map((x) => (x.slug || '').toLowerCase())
    );
    if (!usedSlugs.has(base)) return base;
    let counter = 2;
    while (usedSlugs.has(`${base}-${counter}`)) {
      counter += 1;
    }
    return `${base}-${counter}`;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanName = name.trim();
    if (cleanName.length < 2 || cleanName.length > 120) {
      setFormError('Nama produk harus terdiri dari 2–120 karakter.');
      return;
    }

    if (usingVariants) {
      for (let i = 0; i < variants.length; i += 1) {
        const v = variants[i];
        if (variantModel === 'double') {
          if (!(v.primary_value || '').trim() || !(v.secondary_value || '').trim()) {
            setFormError(
              `Lengkapi ${variantGroupPrimary || 'Grup 1'} dan ${
                variantGroupSecondary || 'Grup 2'
              } pada varian #${i + 1}.`
            );
            return;
          }
        } else if (!v.name.trim()) {
          setFormError(`Nama varian #${i + 1} tidak boleh kosong.`);
          return;
        }
        if (!Number.isFinite(Number(v.price_idr)) || Number(v.price_idr) < 100) {
          setFormError(
            `Harga jual varian "${v.name.trim() || `#${i + 1}`}" minimal Rp100.`
          );
          return;
        }
        if (!Number.isFinite(Number(v.stock)) || Number(v.stock) < 0) {
          setFormError(
            `Stok varian "${v.name.trim() || `#${i + 1}`}" tidak boleh negatif.`
          );
          return;
        }
      }
    } else {
      if (!Number.isFinite(Number(price)) || Number(price) < 100) {
        setFormError('Harga jual produk minimal Rp100.');
        return;
      }
      if (!Number.isFinite(Number(stock)) || Number(stock) < 0) {
        setFormError('Stok produk tidak boleh negatif.');
        return;
      }
    }

    setSaving(true);
    try {
      const selectedCat = categories.find((c) => c.id === catId);
      const resolvedVenueSlug =
        formVenueSlug ||
        (selectedCat ? resolveCategoryVenueSlug(selectedCat) : DEFAULT_VENUE_SLUG);
      const preparedVariants = variants.map((v) =>
        variantModel === 'double'
          ? v
          : { ...v, primary_value: undefined, secondary_value: undefined }
      );
      const normalizedVariants = normalizeVariantsForSave(
        preparedVariants,
        variantNote
      );
      const resolvedGroupName =
        variantModel === 'double'
          ? formatVariantGroupLabels(
              variantGroupPrimary || 'Warna',
              variantGroupSecondary || 'Ukuran'
            )
          : variantGroupPrimary.trim() || 'Varian';
      const trimmedImg = imageUrl.trim();
      const relativeImagePath = toRelativeImagePath(trimmedImg);
      const imagePaths = relativeImagePath
        ? [relativeImagePath]
        : trimmedImg
        ? [trimmedImg]
        : [];
      const uniqueSlug = buildUniqueProductSlug(cleanName, editingId);
      const basePayload: ProductFormPayload = {
        category_id: catId || null,
        venue_slug: resolvedVenueSlug,
        name: cleanName,
        slug: uniqueSlug,
        description: desc.trim(),
        price_idr: Math.max(100, Math.round(Number(price) || 100)),
        cost_price_idr: Math.max(0, Math.round(Number(costPrice) || 0)),
        stock: Math.max(0, Math.floor(Number(stock) || 0)),
        weight_gram: Math.max(0, Math.floor(Number(weightGram) || 0)),
        unit: unit.trim() || 'pcs',
        image_paths: imagePaths,
        image_url: resolveImageUrl(relativeImagePath || trimmedImg),
        estimated_delivery_text: estimatedDelivery.trim(),
        is_featured: featured,
        is_active: active,
        variant_group_name:
          normalizedVariants.length > 0 ? resolvedGroupName : undefined,
        variant_note:
          normalizedVariants.length > 0 && variantNote.trim()
            ? variantNote.trim()
            : undefined,
        variants: normalizedVariants.length > 0 ? normalizedVariants : undefined,
      };
      await onSaveProduct(editingId, syncProductFromVariants(basePayload));
      setShowForm(false);
      setEditingId(null);
      setImgError(null);
      setFormError(null);
      setImgCompressionInfo(null);
      onCloseFormExternal?.();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Gagal menyimpan perubahan produk.'
      );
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

  const accent = accentColor || '#356B65';

  return (
    <div className="space-y-5">
      {/* Toolbar Pencarian, Filter & Tambah Produk */}
      <div className="rounded-xl bg-white border border-zinc-200 p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:items-center gap-2.5 flex-1 min-w-0">
            <div className="relative flex-1 lg:max-w-xs min-w-0 sm:col-span-2 lg:col-span-1">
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
              aria-label="Filter tujuan belanja"
              className="w-full lg:w-auto min-w-0 max-w-full h-10 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 focus:border-teal-800 focus:outline-none"
            >
              <option value="all">Semua Tujuan Belanja</option>
              {venues.map((v) => (
                <option key={v.id} value={v.slug}>
                  {v.name}
                </option>
              ))}
            </select>

            {/* Filter kategori terkait hanya muncul setelah memilih jenis market tertentu */}
            {venueFilter !== 'all' && (
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter kategori terkait"
                className="w-full lg:w-auto lg:max-w-[220px] min-w-0 max-w-full h-10 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 focus:border-teal-800 focus:outline-none"
              >
                <option value="all">
                  Semua {venueNameMap[venueFilter] || 'Kategori'}
                </option>
                {filterableCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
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
              style={{ backgroundColor: accent }}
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
            Menampilkan {visibleProducts.length} dari {effectiveTotalCount} produk
          </span>
        </div>
      </div>

      {/* Modal / Bottom-Sheet Tambah & Ubah Produk (selalu tampil di depan layar dari posisi scroll mana pun) */}
      {showForm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="product-form-modal-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            onClick={closeForm}
            className="fixed inset-0 bg-zinc-950/55 backdrop-blur-[2px]"
          />

          <form
            onSubmit={handleSubmit}
            className="relative z-10 flex flex-col w-full sm:max-w-4xl max-h-[92dvh] rounded-t-2xl sm:rounded-2xl bg-white border border-zinc-200 shadow-2xl overflow-hidden"
          >
            {/* Header Modal Tetap */}
            <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-zinc-200 bg-white shrink-0">
              <div className="min-w-0">
                <h3
                  id="product-form-modal-title"
                  className="font-display text-base sm:text-lg font-bold text-zinc-900 truncate"
                >
                  {editingId
                    ? 'Ubah Detail Produk'
                    : 'Tambah Produk Baru ke Katalog'}
                </h3>
                <p className="text-xs text-zinc-500 truncate">
                  {editingId && name
                    ? `Mengedit: ${name}`
                    : 'Produk aktif dengan stok > 0 langsung tampil di etalase pembeli.'}
                </p>
              </div>
              <button
                type="button"
                onClick={closeForm}
                disabled={saving}
                aria-label="Tutup form"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-zinc-500 hover:bg-stone-100 hover:text-zinc-800 disabled:opacity-40"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Isi Form Dapat Di-scroll */}
            <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-5">
              {formError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
                {/* Foto Produk Upload & Preview */}
                <div className="md:col-span-4 space-y-3">
                  <label className="block text-xs font-semibold text-zinc-700">
                    Foto Produk
                  </label>
                  <div className="aspect-[4/3] w-full rounded-xl border border-zinc-200 bg-stone-50 overflow-hidden flex items-center justify-center">
                    {imageUrl ? (
                      <img
                        src={resolveImageUrl(imageUrl)}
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
                      className={`w-full inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-stone-50 min-h-[40px] ${
                        compressingImg
                          ? 'opacity-60 cursor-wait'
                          : 'cursor-pointer'
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {compressingImg
                          ? 'Mengunggah foto...'
                          : 'Unggah dari Perangkat'}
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
                            const result = await uploadImageDetailed(file, {
                              folder: 'products',
                            });
                            setImageUrl(result.path);
                            const savedPct =
                              result.originalSizeBytes > 0
                                ? Math.max(
                                    0,
                                    Math.round(
                                      (1 -
                                        result.compressedSizeBytes /
                                          result.originalSizeBytes) *
                                        100
                                    )
                                  )
                                : 0;
                            setImgCompressionInfo(
                              `Dikompres otomatis: ${formatBytesCompact(
                                result.originalSizeBytes
                              )} → ${formatBytesCompact(
                                result.compressedSizeBytes
                              )}${
                                savedPct > 0 ? ` (hemat ${savedPct}%)` : ''
                              } · Path: ${result.path}`
                            );
                          } catch (err) {
                            setImgError(
                              err instanceof Error
                                ? err.message
                                : 'Gagal memproses file gambar.'
                            );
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
                      placeholder="Path foto (misal: products/foto.webp)"
                      className="w-full h-10 rounded-lg border border-zinc-300 bg-white px-3 text-sm focus:border-teal-800 focus:outline-none"
                    />
                    {imgCompressionInfo && (
                      <p className="text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5 break-all">
                        {imgCompressionInfo}
                      </p>
                    )}
                    {imgError && (
                      <p className="text-xs text-rose-700">{imgError}</p>
                    )}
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
                        minLength={2}
                        maxLength={120}
                        value={name}
                        onChange={(e) => {
                          setName(e.target.value);
                          if (formError) setFormError(null);
                        }}
                        placeholder="Contoh: Beras Pandan Wangi 5 kg"
                        className="w-full h-10 rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-900 focus:border-teal-800 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-zinc-700 mb-1">
                        Tujuan Belanja (Jenis Market) *
                      </label>
                      <select
                        value={formVenueSlug}
                        onChange={(e) => handleFormVenueChange(e.target.value)}
                        className="w-full h-10 rounded-lg border border-zinc-300 px-3 text-sm bg-white text-zinc-900 focus:border-teal-800 focus:outline-none"
                      >
                        {venues.map((v) => (
                          <option key={v.id} value={v.slug}>
                            {v.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-zinc-700 mb-1">
                        Kategori di {venueNameMap[formVenueSlug] || 'Market'}
                      </label>
                      <select
                        value={catId}
                        onChange={(e) => setCatId(e.target.value)}
                        className="w-full h-10 rounded-lg border border-zinc-300 px-3 text-sm bg-white text-zinc-900 focus:border-teal-800 focus:outline-none"
                      >
                        {formVenueCategories.length === 0 ? (
                          <option value="">Belum ada kategori di tujuan ini</option>
                        ) : (
                          <>
                            {!catId && <option value="">Tanpa Kategori</option>}
                            {formVenueCategories.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                                {!c.is_active ? ' (Nonaktif)' : ''}
                              </option>
                            ))}
                          </>
                        )}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-zinc-700 mb-1">
                        Harga Jual{' '}
                        {usingVariants ? 'Mulai (Otomatis)' : '(Rp) *'}
                      </label>
                      <input
                        required={!usingVariants}
                        disabled={usingVariants}
                        type="number"
                        min="100"
                        step="1"
                        value={usingVariants ? variantMinPrice : price}
                        onChange={(e) => {
                          setPrice(Number(e.target.value));
                          if (formError) setFormError(null);
                        }}
                        className="w-full h-10 rounded-lg border border-zinc-300 bg-white px-3 text-sm tabular-nums text-zinc-900 focus:border-teal-800 focus:outline-none disabled:bg-stone-100 disabled:text-zinc-600"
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
                        className="w-full h-10 rounded-lg border border-zinc-300 bg-white px-3 text-sm tabular-nums text-zinc-900 focus:border-teal-800 focus:outline-none disabled:bg-stone-100 disabled:text-zinc-600"
                      />
                      {usingVariants ? (
                        <p className="mt-1 text-[11px] text-zinc-500">
                          Modal diatur pada masing-masing varian di bawah.
                        </p>
                      ) : (
                        Number(price) > 0 && (
                          <p
                            className={`mt-1 text-[11px] tabular-nums ${
                              Number(price) - Number(costPrice || 0) >= 0
                                ? 'text-teal-800'
                                : 'text-rose-700'
                            }`}
                          >
                            Profit per {unit || 'satuan'}:{' '}
                            <strong>
                              {Number(price) - Number(costPrice || 0) >= 0
                                ? '+'
                                : ''}
                              {formatRupiah(
                                Number(price) - Number(costPrice || 0)
                              )}
                            </strong>{' '}
                            (
                            {(
                              ((Number(price) - Number(costPrice || 0)) /
                                Number(price)) *
                              100
                            ).toFixed(1)}
                            %)
                          </p>
                        )
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-zinc-700 mb-1">
                        Stok{' '}
                        {usingVariants
                          ? 'Total Varian (Otomatis)'
                          : 'Tersedia *'}
                      </label>
                      <input
                        required={!usingVariants}
                        disabled={usingVariants}
                        type="number"
                        min="0"
                        value={usingVariants ? variantTotalStock : stock}
                        onChange={(e) => {
                          setStock(Number(e.target.value));
                          if (formError) setFormError(null);
                        }}
                        className="w-full h-10 rounded-lg border border-zinc-300 bg-white px-3 text-sm tabular-nums text-zinc-900 focus:border-teal-800 focus:outline-none disabled:bg-stone-100 disabled:text-zinc-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-zinc-700 mb-1">
                        Berat Produk (gram)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={weightGram}
                        onChange={(e) => setWeightGram(Number(e.target.value))}
                        placeholder="500"
                        className="w-full h-10 rounded-lg border border-zinc-300 bg-white px-3 text-sm tabular-nums text-zinc-900 focus:border-teal-800 focus:outline-none"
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
                            className="rounded-md border border-zinc-200 bg-stone-50 px-2.5 py-1 text-[11px] font-medium text-zinc-600 hover:bg-stone-100 hover:text-zinc-900"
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
                          <span>Model Varian Produk (Opsional)</span>
                        </div>
                        <p className="text-[11px] text-zinc-500">
                          Pembeli akan diarahkan ke pop-up pilihan varian sebelum masuk keranjang atau beli langsung.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleAddVariantRow}
                        className="inline-flex items-center gap-1 rounded-lg border border-teal-800/30 bg-white px-3 py-1.5 text-xs font-semibold text-teal-900 hover:bg-teal-50 min-h-[38px]"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Tambah Varian</span>
                      </button>
                    </div>

                    {/* Pilih Model Varian (1 Pilihan vs 2 Pilihan Kombinasi) */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleSwitchVariantModel('single')}
                        className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                          variantModel === 'single'
                            ? 'border-teal-800 bg-teal-50/80 text-teal-950'
                            : 'border-zinc-200 bg-white text-zinc-700 hover:bg-stone-50'
                        }`}
                      >
                        <p className="text-xs font-bold">Model 1 Pilihan</p>
                        <p className="text-[11px] opacity-75">
                          Contoh: Kemasan, Berat, Rasa, atau Level Pedas
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSwitchVariantModel('double')}
                        className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                          variantModel === 'double'
                            ? 'border-teal-800 bg-teal-50/80 text-teal-950'
                            : 'border-zinc-200 bg-white text-zinc-700 hover:bg-stone-50'
                        }`}
                      >
                        <p className="text-xs font-bold">
                          Model 2 Pilihan (Kombinasi)
                        </p>
                        <p className="text-[11px] opacity-75">
                          Contoh: Warna &amp; Ukuran baju, Motif &amp; Kapasitas
                        </p>
                      </button>
                    </div>

                    {variants.length > 0 && (
                      <div className="space-y-3 pt-1">
                        {variantModel === 'single' ? (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
                            <div>
                              <label className="block text-[11px] font-semibold text-zinc-700 mb-1">
                                Nama Grup Varian
                              </label>
                              <input
                                type="text"
                                value={variantGroupPrimary}
                                onChange={(e) =>
                                  setVariantGroupPrimary(e.target.value)
                                }
                                placeholder="Contoh: Ukuran, Kemasan, Rasa"
                                className="w-full h-9 rounded-lg border border-zinc-300 bg-white px-3 text-xs text-zinc-900 focus:border-teal-800 focus:outline-none"
                              />
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {['Ukuran', 'Kemasan', 'Berat', 'Rasa', 'Warna'].map(
                                (preset) => (
                                  <button
                                    key={preset}
                                    type="button"
                                    onClick={() => setVariantGroupPrimary(preset)}
                                    className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                                      variantGroupPrimary === preset
                                        ? 'border-teal-800 bg-teal-50 text-teal-900'
                                        : 'border-zinc-200 bg-white text-zinc-600 hover:bg-stone-100'
                                    }`}
                                  >
                                    {preset}
                                  </button>
                                )
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-2.5">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[11px] font-semibold text-zinc-700 mb-1">
                                  Nama Grup 1 (dengan foto opsional)
                                </label>
                                <input
                                  type="text"
                                  value={variantGroupPrimary}
                                  onChange={(e) =>
                                    setVariantGroupPrimary(e.target.value)
                                  }
                                  placeholder="Contoh: Warna / Motif"
                                  className="w-full h-9 rounded-lg border border-zinc-300 bg-white px-3 text-xs text-zinc-900 focus:border-teal-800 focus:outline-none"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-zinc-700 mb-1">
                                  Nama Grup 2 (Kombinasi)
                                </label>
                                <input
                                  type="text"
                                  value={variantGroupSecondary}
                                  onChange={(e) =>
                                    setVariantGroupSecondary(e.target.value)
                                  }
                                  placeholder="Contoh: Ukuran / Kemasan"
                                  className="w-full h-9 rounded-lg border border-zinc-300 bg-white px-3 text-xs text-zinc-900 focus:border-teal-800 focus:outline-none"
                                />
                              </div>
                            </div>

                            {/* Generator Kombinasi Cepat 2 Dimensi */}
                            <div className="rounded-lg border border-dashed border-zinc-300 bg-white p-2.5 space-y-2">
                              <p className="text-[11px] font-semibold text-zinc-700">
                                Generator Kombinasi Cepat (Opsional)
                              </p>
                              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                                <div className="sm:col-span-5">
                                  <input
                                    type="text"
                                    value={comboInputPrimary}
                                    onChange={(e) =>
                                      setComboInputPrimary(e.target.value)
                                    }
                                    placeholder={`${
                                      variantGroupPrimary || 'Warna'
                                    }: Putih, Hijau Sage, Hitam`}
                                    className="w-full h-8 rounded-md border border-zinc-300 px-2.5 text-xs text-zinc-900 focus:border-teal-800 focus:outline-none"
                                  />
                                </div>
                                <div className="sm:col-span-4">
                                  <input
                                    type="text"
                                    value={comboInputSecondary}
                                    onChange={(e) =>
                                      setComboInputSecondary(e.target.value)
                                    }
                                    placeholder={`${
                                      variantGroupSecondary || 'Ukuran'
                                    }: S, M, L, XL`}
                                    className="w-full h-8 rounded-md border border-zinc-300 px-2.5 text-xs text-zinc-900 focus:border-teal-800 focus:outline-none"
                                  />
                                </div>
                                <div className="sm:col-span-3">
                                  <button
                                    type="button"
                                    onClick={handleGenerateCombinations}
                                    className="w-full h-8 rounded-md bg-zinc-900 text-white text-[11px] font-semibold hover:bg-zinc-800 transition-colors"
                                  >
                                    Buat Kombinasi
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Catatan / Rekomendasi Varian */}
                        <div>
                          <label className="block text-[11px] font-semibold text-zinc-700 mb-1">
                            Catatan / Rekomendasi Pilihan (Opsional, tampil di pop-up pembeli)
                          </label>
                          <input
                            type="text"
                            value={variantNote}
                            onChange={(e) => setVariantNote(e.target.value)}
                            placeholder="Contoh: Rekomendasi Ukuran: M (BB 50–60 kg) · Potongan Regular Fit"
                            className="w-full h-9 rounded-lg border border-zinc-300 bg-white px-3 text-xs text-zinc-900 focus:border-teal-800 focus:outline-none"
                          />
                        </div>

                        <div className="space-y-2.5">
                          {variants.map((v, idx) => (
                            <div
                              key={v.id}
                              className="rounded-lg border border-zinc-200 bg-white p-3 space-y-2.5"
                            >
                              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                                {variantModel === 'double' ? (
                                  <>
                                    <div className="sm:col-span-3">
                                      <label className="block text-[11px] font-semibold text-zinc-700 mb-1">
                                        {variantGroupPrimary || 'Grup 1'} *
                                      </label>
                                      <input
                                        required
                                        type="text"
                                        value={v.primary_value || ''}
                                        onChange={(e) =>
                                          handleUpdateVariantRow(idx, {
                                            primary_value: e.target.value,
                                          })
                                        }
                                        placeholder="Misal: Putih"
                                        className="w-full h-9 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs text-zinc-900 focus:border-teal-800 focus:outline-none"
                                      />
                                    </div>
                                    <div className="sm:col-span-2">
                                      <label className="block text-[11px] font-semibold text-zinc-700 mb-1">
                                        {variantGroupSecondary || 'Grup 2'} *
                                      </label>
                                      <input
                                        required
                                        type="text"
                                        value={v.secondary_value || ''}
                                        onChange={(e) =>
                                          handleUpdateVariantRow(idx, {
                                            secondary_value: e.target.value,
                                          })
                                        }
                                        placeholder="Misal: XL"
                                        className="w-full h-9 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs text-zinc-900 focus:border-teal-800 focus:outline-none"
                                      />
                                    </div>
                                  </>
                                ) : (
                                  <div className="sm:col-span-5">
                                    <label className="block text-[11px] font-semibold text-zinc-700 mb-1">
                                      Nama Varian #{idx + 1} *
                                    </label>
                                    <input
                                      required
                                      type="text"
                                      value={v.name}
                                      onChange={(e) =>
                                        handleUpdateVariantRow(idx, {
                                          name: e.target.value,
                                        })
                                      }
                                      placeholder="Misal: Ukuran M / Kemasan 5 kg"
                                      className="w-full h-9 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs text-zinc-900 focus:border-teal-800 focus:outline-none"
                                    />
                                  </div>
                                )}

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
                                    className="w-full h-9 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs tabular-nums text-zinc-900 focus:border-teal-800 focus:outline-none"
                                  />
                                </div>
                                <div className="sm:col-span-2">
                                  <label className="block text-[11px] font-semibold text-zinc-700 mb-1">
                                    Modal/HPP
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
                                    className="w-full h-9 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs tabular-nums text-zinc-900 focus:border-teal-800 focus:outline-none"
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
                                    className="w-full h-9 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs tabular-nums text-zinc-900 focus:border-teal-800 focus:outline-none"
                                  />
                                </div>
                              </div>

                              {/* Foto Varian (Opsional) + Status + Hapus */}
                              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-100 text-[11px]">
                                <div className="flex flex-wrap items-center gap-2 min-w-0">
                                  <div className="h-8 w-8 shrink-0 rounded-md border border-zinc-200 bg-stone-50 overflow-hidden flex items-center justify-center">
                                    {v.image_url ? (
                                      <img
                                        src={resolveImageUrl(v.image_url)}
                                        alt={v.name || `Varian ${idx + 1}`}
                                        referrerPolicy="no-referrer"
                                        className="h-full w-full object-cover"
                                      />
                                    ) : (
                                      <Package className="w-3.5 h-3.5 text-zinc-400" />
                                    )}
                                  </div>
                                  <label className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-stone-50 px-2 py-1 font-medium text-zinc-700 hover:bg-stone-100 cursor-pointer">
                                    <Upload className="w-3 h-3" />
                                    <span>
                                      {compressingVariantIdx === idx
                                        ? 'Memproses...'
                                        : v.image_url
                                        ? 'Ganti Foto'
                                        : 'Foto Varian'}
                                    </span>
                                    <input
                                      type="file"
                                      accept="image/*"
                                      disabled={compressingVariantIdx === idx}
                                      className="sr-only"
                                      onChange={async (e) => {
                                        const file = e.target.files?.[0];
                                        if (!file) return;
                                        if (file.size > MAX_RAW_IMAGE_BYTES) {
                                          setFormError(
                                            'Ukuran foto varian mentah maksimal 15 MB.'
                                          );
                                          return;
                                        }
                                        setCompressingVariantIdx(idx);
                                        try {
                                          const uploaded =
                                            await uploadImageDetailed(file, {
                                              folder: 'variants',
                                            });
                                          handleUpdateVariantRow(idx, {
                                            image_url: uploaded.url,
                                          });
                                        } catch (err) {
                                          setFormError(
                                            err instanceof Error
                                              ? err.message
                                              : 'Gagal memproses foto varian.'
                                          );
                                        } finally {
                                          setCompressingVariantIdx(null);
                                          e.target.value = '';
                                        }
                                      }}
                                    />
                                  </label>
                                  {v.image_url && (
                                    <>
                                      {variantModel === 'double' &&
                                        v.primary_value?.trim() && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleApplyImageToSamePrimary(
                                                v.primary_value || '',
                                                v.image_url || ''
                                              )
                                            }
                                            className="text-teal-800 hover:underline font-medium"
                                          >
                                            Samakan untuk {v.primary_value}
                                          </button>
                                        )}
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleUpdateVariantRow(idx, {
                                            image_url: '',
                                          })
                                        }
                                        className="text-zinc-500 hover:text-zinc-800"
                                      >
                                        Hapus Foto
                                      </button>
                                    </>
                                  )}
                                </div>

                                <div className="flex items-center gap-3 ml-auto">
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
                                    <span>Aktif</span>
                                  </label>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveVariantRow(idx)}
                                    className="inline-flex items-center gap-1 text-rose-700 hover:text-rose-800 font-semibold"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>Hapus</span>
                                  </button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-teal-50/70 border border-teal-200/80 px-3 py-2 text-[11px] text-teal-900">
                          <span>
                            Ringkasan: <strong>{variants.length}</strong> varian (
                            {variantModel === 'double'
                              ? 'Kombinasi 2 Pilihan'
                              : '1 Pilihan'}
                            ) · Harga mulai{' '}
                            <strong className="tabular-nums">
                              {formatRupiah(variantMinPrice)}
                            </strong>
                          </span>
                          <span className="font-semibold tabular-nums">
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
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-700 cursor-pointer min-h-[36px]">
                      <input
                        type="checkbox"
                        checked={featured}
                        onChange={(e) => setFeatured(e.target.checked)}
                        className="h-4 w-4 rounded accent-teal-800"
                      />
                      <span>Tandai Produk Unggulan</span>
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-700 cursor-pointer min-h-[36px]">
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
            </div>

            {/* Footer Aksi Tetap */}
            <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5 px-4 sm:px-6 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-zinc-200 bg-stone-50 shrink-0">
              <button
                type="button"
                onClick={closeForm}
                disabled={saving}
                className="rounded-xl border border-zinc-300 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-stone-50 min-h-[44px] disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                style={{ backgroundColor: accent }}
                className="rounded-xl px-5 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50 min-h-[44px]"
              >
                {saving
                  ? 'Menyimpan...'
                  : editingId
                  ? 'Simpan Perubahan'
                  : 'Tambahkan Produk'}
              </button>
            </div>
          </form>
        </div>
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
                venueNameMap[resolveProductVenueSlug(p, categories)] ||
                'Pasar Inpres';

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
                          className="text-sm font-bold tabular-nums"
                          style={{ color: accent }}
                        >
                          {displayPrice.hasRange ? 'Mulai ' : ''}
                          {formatRupiah(displayPrice.minPrice)}
                        </span>
                        <span
                          className={`text-[11px] font-semibold tabular-nums ${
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
                            className={`block text-xs font-bold tabular-nums ${
                              totalStock === 0
                                ? 'text-rose-700'
                                : lowStock
                                ? 'text-amber-700'
                                : 'text-zinc-900'
                            }`}
                          >
                            Total {totalStock} {p.unit}
                          </span>
                          <span className="block text-[10px] text-zinc-400 tabular-nums">
                            Terjual {p.sold_count || 0} · {activeVariants.length}{' '}
                            varian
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
                          className="h-9 w-9 rounded-lg border border-zinc-200 bg-white text-zinc-700 hover:bg-stone-100 disabled:opacity-40 font-bold text-sm"
                        >
                          -
                        </button>
                        <div className="min-w-[54px] text-center">
                          <span
                            className={`block text-xs font-bold tabular-nums ${
                              totalStock === 0
                                ? 'text-rose-700'
                                : lowStock
                                ? 'text-amber-700'
                                : 'text-zinc-900'
                            }`}
                          >
                            {totalStock} {p.unit}
                          </span>
                          <span className="block text-[10px] text-zinc-400 tabular-nums">
                            Terjual {p.sold_count || 0}
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            handleQuickPatch(p, { stock: totalStock + 1 })
                          }
                          aria-label="Tambah stok 1"
                          className="h-9 w-9 rounded-lg border border-zinc-200 bg-white text-zinc-700 hover:bg-stone-100 disabled:opacity-40 font-bold text-sm"
                        >
                          +
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            handleQuickPatch(p, { stock: totalStock + 5 })
                          }
                          className="h-9 px-2.5 rounded-lg border border-zinc-200 bg-stone-50 text-xs font-semibold text-zinc-700 hover:bg-stone-100 disabled:opacity-40 tabular-nums"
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
                          className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800 min-h-[40px]"
                        >
                          Ya, Hapus
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg border border-zinc-300 px-2.5 py-1.5 text-xs font-medium text-zinc-600 min-h-[40px]"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditForm(p)}
                          className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-stone-50 min-h-[40px]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Ubah</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(p.id)}
                          aria-label={`Hapus ${p.name}`}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50"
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
                    <th className="hidden xl:table-cell py-3 px-4 text-right">
                      Modal &amp; Profit
                    </th>
                    <th className="py-3 px-3 xl:px-4 text-center">
                      Stok &amp; Penyesuaian
                    </th>
                    <th className="hidden xl:table-cell py-3 px-4 text-right">
                      Terjual
                    </th>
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
                      <tr
                        key={p.id}
                        className="hover:bg-stone-50/70 transition-colors"
                      >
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
                                  {p.estimated_delivery_text
                                    ? ` · ${p.estimated_delivery_text}`
                                    : ''}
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
                            {venueNameMap[
                              resolveProductVenueSlug(p, categories)
                            ] || 'Pasar Inpres'}
                          </div>
                        </td>
                        <td className="py-3 px-3 xl:px-4 text-right font-semibold text-zinc-900 tabular-nums whitespace-nowrap">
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
                        <td className="hidden xl:table-cell py-3 px-4 text-right tabular-nums whitespace-nowrap">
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
                                className={`font-bold tabular-nums ${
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
                                className="h-7 w-7 rounded-md border border-zinc-200 bg-white text-zinc-700 hover:bg-stone-100 disabled:opacity-40 font-bold"
                              >
                                -
                              </button>
                              <span
                                className={`min-w-[44px] text-center font-bold tabular-nums ${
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
                                className="h-7 w-7 rounded-md border border-zinc-200 bg-white text-zinc-700 hover:bg-stone-100 disabled:opacity-40 font-bold"
                              >
                                +
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  handleQuickPatch(p, { stock: totalStock + 5 })
                                }
                                className="h-7 px-2 rounded-md border border-zinc-200 bg-stone-50 text-[11px] font-semibold text-zinc-700 hover:bg-stone-100 disabled:opacity-40 tabular-nums"
                              >
                                +5
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="hidden xl:table-cell py-3 px-4 text-right text-zinc-600 tabular-nums whitespace-nowrap">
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
                      className="text-xs font-bold tabular-nums"
                      style={{ color: accent }}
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
                    <p className="text-[11px] tabular-nums text-zinc-500">
                      Modal {formatRupiah(p.cost_price_idr ?? 0)} ·{' '}
                      <span
                        className={
                          displayPrice.minPrice - (p.cost_price_idr ?? 0) >= 0
                            ? 'text-teal-800 font-semibold'
                            : 'text-rose-700 font-semibold'
                        }
                      >
                        Profit{' '}
                        {displayPrice.minPrice - (p.cost_price_idr ?? 0) >= 0
                          ? '+'
                          : ''}
                        {formatRupiah(
                          displayPrice.minPrice - (p.cost_price_idr ?? 0)
                        )}
                      </span>
                    </p>
                    <p className="text-xs text-zinc-500 tabular-nums">
                      Stok: <strong className="text-zinc-800">{totalStock}</strong>{' '}
                      · Terjual: {p.sold_count || 0}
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
                          className="rounded-lg bg-rose-700 px-3 py-1.5 font-semibold text-white hover:bg-rose-800 min-h-[36px]"
                        >
                          Ya, Hapus
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg border border-zinc-300 px-3 py-1.5 font-medium text-zinc-600 min-h-[36px]"
                        >
                          Batal
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditForm(p)}
                          className="rounded-lg border border-zinc-200 px-3 py-1.5 font-semibold text-zinc-700 hover:bg-stone-50 min-h-[36px]"
                        >
                          Ubah
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(p.id)}
                          aria-label={`Hapus ${p.name}`}
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50"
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
          visibleCount={visibleProducts.length}
          totalCount={effectiveTotalCount}
          hasMore={combinedHasMore}
          nextBatchCount={combinedNextBatchCount}
          remainingCount={combinedRemainingCount}
          isStepping={batch.isStepping || loadingMoreServer}
          accentColor={accent}
          onLoadMore={handleCombinedLoadMore}
          sentinelRef={batch.sentinelRef}
        />
      )}
    </div>
  );
};
