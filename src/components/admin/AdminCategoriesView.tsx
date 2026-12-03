import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Coffee,
  Cookie,
  CupSoda,
  Drumstick,
  Edit3,
  Egg,
  Flame,
  Leaf,
  Package,
  Plus,
  Shirt,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Tag,
  Trash2,
  Utensils,
  Wheat,
} from 'lucide-react';
import { Category, Product, ShoppingVenue } from '../../types/marketplace';
import {
  DEFAULT_VENUE_SLUG,
  VENUE_ICON_OPTIONS,
  VenueIcon,
  getVenueTheme,
  resolveCategoryVenueSlug,
} from '../../lib/venues';

interface AdminCategoriesViewProps {
  venues: ShoppingVenue[];
  categories: Category[];
  products: Product[];
  accentColor: string;
  onSaveCategory: (
    editingId: string | null,
    payload: Omit<Category, 'id'>
  ) => Promise<void>;
  onDeleteCategory: (id: string) => Promise<void>;
  onSaveVenue: (
    editingId: string | null,
    payload: Omit<ShoppingVenue, 'id'>
  ) => Promise<void>;
  onDeleteVenue: (id: string) => Promise<void>;
}

const ICON_OPTIONS = [
  { id: 'wheat', label: 'Bahan Pokok', Icon: Wheat },
  { id: 'drumstick', label: 'Daging & Ayam', Icon: Drumstick },
  { id: 'leaf', label: 'Sayur & Buah', Icon: Leaf },
  { id: 'flame', label: 'Bumbu Dapur', Icon: Flame },
  { id: 'egg', label: 'Telur & Susu', Icon: Egg },
  { id: 'shirt', label: 'Fashion / Thrift', Icon: Shirt },
  { id: 'smartphone', label: 'Elektronik / HP', Icon: Smartphone },
  { id: 'sparkles', label: 'Kecantikan', Icon: Sparkles },
  { id: 'tag', label: 'Preloved / Promo', Icon: Tag },
  { id: 'shopping-bag', label: 'Tas & Sepatu', Icon: ShoppingBag },
  { id: 'cup-soda', label: 'Minuman Dingin', Icon: CupSoda },
  { id: 'cookie', label: 'Snack & Kue', Icon: Cookie },
  { id: 'coffee', label: 'Kopi & Sachet', Icon: Coffee },
  { id: 'utensils', label: 'Kuliner & Lauk', Icon: Utensils },
  { id: 'package', label: 'Lainnya', Icon: Package },
];

function slugifyText(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export const AdminCategoriesView: React.FC<AdminCategoriesViewProps> = ({
  venues,
  categories,
  products,
  accentColor,
  onSaveCategory,
  onDeleteCategory,
  onSaveVenue,
  onDeleteVenue,
}) => {
  const categoryFormRef = useRef<HTMLFormElement>(null);
  const categoryNameInputRef = useRef<HTMLInputElement>(null);
  const venueFormRef = useRef<HTMLFormElement>(null);
  const venueNameInputRef = useRef<HTMLInputElement>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [venueSlug, setVenueSlug] = useState(
    venues[0]?.slug || DEFAULT_VENUE_SLUG
  );
  const [iconName, setIconName] = useState('package');
  const [sortOrder, setSortOrder] = useState(categories.length + 1);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [busyCategoryId, setBusyCategoryId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [filterVenueSlug, setFilterVenueSlug] = useState('all');

  // Pengelolaan Tujuan Belanja (Pasar Inpres, Mall, Rombengan, Mini Market, Kios, dll)
  const [showVenueManager, setShowVenueManager] = useState(false);
  const [editingVenueId, setEditingVenueId] = useState<string | null>(null);
  const [venueName, setVenueName] = useState('');
  const [venueSubtitle, setVenueSubtitle] = useState('');
  const [venueIcon, setVenueIcon] = useState('store');
  const [venueSort, setVenueSort] = useState(venues.length + 1);
  const [venueActive, setVenueActive] = useState(true);
  const [savingVenue, setSavingVenue] = useState(false);
  const [venueFormError, setVenueFormError] = useState<string | null>(null);
  const [confirmDeleteVenueId, setConfirmDeleteVenueId] = useState<string | null>(
    null
  );

  // Pastikan venueSlug selalu sinkron saat daftar tujuan belanja dimuat/berubah
  useEffect(() => {
    if (venues.length === 0) return;
    if (!editingId && !venues.some((v) => v.slug === venueSlug)) {
      setVenueSlug(venues[0].slug);
    }
  }, [venues, venueSlug, editingId]);

  useEffect(() => {
    if (!editingId && !name.trim()) {
      setSortOrder(categories.length + 1);
    }
  }, [categories.length, editingId, name]);

  useEffect(() => {
    if (!editingVenueId && !venueName.trim()) {
      setVenueSort(venues.length + 1);
    }
  }, [venues.length, editingVenueId, venueName]);

  const venueNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    venues.forEach((v) => {
      map[v.slug] = v.name;
    });
    return map;
  }, [venues]);

  const categoryCountByVenue = useMemo(() => {
    const map: Record<string, number> = {};
    categories.forEach((c) => {
      const slug = resolveCategoryVenueSlug(c);
      map[slug] = (map[slug] || 0) + 1;
    });
    return map;
  }, [categories]);

  const productCountMap = useMemo(() => {
    const map: Record<string, number> = {};
    products.forEach((p) => {
      if (p.category_id) {
        map[p.category_id] = (map[p.category_id] || 0) + 1;
      }
    });
    return map;
  }, [products]);

  const filteredCategories = useMemo(() => {
    return [...categories]
      .filter((c) => {
        if (filterVenueSlug === 'all') return true;
        return resolveCategoryVenueSlug(c) === filterVenueSlug;
      })
      .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
  }, [categories, filterVenueSlug]);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setFormError(null);
    setVenueSlug(
      filterVenueSlug !== 'all'
        ? filterVenueSlug
        : venues[0]?.slug || DEFAULT_VENUE_SLUG
    );
    setIconName('package');
    setSortOrder(categories.length + 1);
    setIsActive(true);
  };

  const resetVenueForm = () => {
    setEditingVenueId(null);
    setVenueName('');
    setVenueSubtitle('');
    setVenueIcon('store');
    setVenueSort(venues.length + 1);
    setVenueActive(true);
    setVenueFormError(null);
  };

  const startEditCategory = (c: Category) => {
    setConfirmDeleteId(null);
    setFormError(null);
    setEditingId(c.id);
    setName(c.name);
    setVenueSlug(resolveCategoryVenueSlug(c));
    setIconName(c.icon_name || 'package');
    setSortOrder(c.sort_order || 1);
    setIsActive(c.is_active);
    window.requestAnimationFrame(() => {
      categoryFormRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
      categoryNameInputRef.current?.focus();
    });
  };

  const startEditVenue = (v: ShoppingVenue) => {
    setConfirmDeleteVenueId(null);
    setVenueFormError(null);
    setEditingVenueId(v.id);
    setVenueName(v.name);
    setVenueSubtitle(v.subtitle);
    setVenueIcon(v.icon_name);
    setVenueSort(v.sort_order);
    setVenueActive(v.is_active);
    window.requestAnimationFrame(() => {
      venueFormRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
      venueNameInputRef.current?.focus();
    });
  };

  const buildUniqueCategorySlug = (
    rawName: string,
    targetVenueSlug: string,
    ignoreId: string | null
  ): string => {
    const existing = categories.find((c) => c.id === ignoreId);
    const cleaned = slugifyText(rawName);
    if (existing && existing.name.trim().toLowerCase() === rawName.trim().toLowerCase()) {
      return existing.slug;
    }
    const base = cleaned || `kategori-${Date.now().toString(36)}`;
    const usedSlugs = new Set(
      categories
        .filter((c) => c.id !== ignoreId)
        .map((c) => c.slug.toLowerCase())
    );
    if (!usedSlugs.has(base)) return base;

    const withVenue = `${base}-${slugifyText(targetVenueSlug) || 'market'}`;
    if (!usedSlugs.has(withVenue)) return withVenue;

    let counter = 2;
    while (usedSlugs.has(`${withVenue}-${counter}`)) {
      counter += 1;
    }
    return `${withVenue}-${counter}`;
  };

  const buildUniqueVenueSlug = (
    rawName: string,
    ignoreId: string | null
  ): string => {
    const existing = venues.find((v) => v.id === ignoreId);
    if (existing && existing.name.trim().toLowerCase() === rawName.trim().toLowerCase()) {
      return existing.slug;
    }
    const base = slugifyText(rawName) || `tujuan-${Date.now().toString(36)}`;
    const usedSlugs = new Set(
      venues.filter((v) => v.id !== ignoreId).map((v) => v.slug.toLowerCase())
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
    if (cleanName.length < 2 || cleanName.length > 60) {
      setFormError('Nama kategori harus terdiri dari 2–60 karakter.');
      return;
    }

    const targetVenueSlug = venueSlug || venues[0]?.slug || DEFAULT_VENUE_SLUG;
    const uniqueSlug = buildUniqueCategorySlug(
      cleanName,
      targetVenueSlug,
      editingId
    );
    const parsedOrder = Number.isFinite(Number(sortOrder))
      ? Math.max(1, Math.floor(Number(sortOrder)))
      : 1;

    setSaving(true);
    try {
      await onSaveCategory(editingId, {
        name: cleanName,
        slug: uniqueSlug,
        icon_name: iconName || 'package',
        venue_slug: targetVenueSlug,
        sort_order: parsedOrder,
        is_active: isActive,
      });
      resetForm();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Gagal menyimpan kategori.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleCategoryActive = async (c: Category) => {
    setBusyCategoryId(c.id);
    try {
      await onSaveCategory(c.id, {
        name: c.name,
        slug: c.slug,
        icon_name: c.icon_name || 'package',
        venue_slug: resolveCategoryVenueSlug(c),
        sort_order: c.sort_order || 1,
        is_active: !c.is_active,
      });
      if (editingId === c.id) {
        setIsActive(!c.is_active);
      }
    } catch {
      // Error banner ditangani oleh parent dashboard
    } finally {
      setBusyCategoryId(null);
    }
  };

  const handleVenueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setVenueFormError(null);
    const clean = venueName.trim();
    if (clean.length < 2) {
      setVenueFormError('Nama tujuan belanja minimal 2 karakter.');
      return;
    }
    const slug = buildUniqueVenueSlug(clean, editingVenueId);
    const parsedSort = Number.isFinite(Number(venueSort))
      ? Math.max(1, Math.floor(Number(venueSort)))
      : 1;

    setSavingVenue(true);
    try {
      await onSaveVenue(editingVenueId, {
        name: clean,
        slug,
        subtitle: venueSubtitle.trim() || `Produk pilihan di ${clean}`,
        icon_name: venueIcon,
        sort_order: parsedSort,
        is_active: venueActive,
      });
      resetVenueForm();
    } catch (err) {
      setVenueFormError(
        err instanceof Error ? err.message : 'Gagal menyimpan tujuan belanja.'
      );
    } finally {
      setSavingVenue(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Kiri: Form Tambah / Ubah Kategori */}
        <form
          ref={categoryFormRef}
          onSubmit={handleSubmit}
          className={`scroll-mt-20 xl:col-span-5 rounded-xl bg-white border p-4 sm:p-5 space-y-4 transition-shadow ${
            editingId
              ? 'border-amber-300 ring-2 ring-amber-400/35'
              : 'border-slate-200'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base font-bold text-slate-900">
                  {editingId ? 'Ubah Kategori Toko' : 'Tambah Kategori Baru'}
                </h2>
                {editingId && (
                  <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                    Mode Ubah
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Tempatkan setiap kategori ke tujuan belanja seperti Pasar Inpres, Mall, Rombengan, Mini Market, Kios, atau Kuliner.
              </p>
            </div>
          </div>

          {formError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-800"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Tujuan Belanja *
            </label>
            <select
              value={venueSlug}
              onChange={(e) => setVenueSlug(e.target.value)}
              className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-teal-800 focus:outline-none"
            >
              {venues.map((v) => (
                <option key={v.id} value={v.slug}>
                  {v.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nama Kategori *
            </label>
            <input
              ref={categoryNameInputRef}
              required
              minLength={2}
              maxLength={60}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (formError) setFormError(null);
              }}
              placeholder="Contoh: Fashion Pria, Minuman Dingin, atau Bumbu Dapur"
              className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-teal-800 focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              Ikon Kategori
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {ICON_OPTIONS.map(({ id, label, Icon }) => {
                const selected = iconName === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setIconName(id)}
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs font-medium text-left transition-colors min-h-[40px] ${
                      selected
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 items-center">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Urutan Tampil
              </label>
              <input
                type="number"
                min="1"
                value={sortOrder}
                onChange={(e) => setSortOrder(Number(e.target.value))}
                className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm tabular-nums text-slate-900 focus:border-teal-800 focus:outline-none"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer pt-5 min-h-[40px]">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded accent-[#EA580C]"
              />
              <span>Kategori Aktif</span>
            </label>
          </div>

          <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
            <button
              type="submit"
              disabled={saving}
              style={{ backgroundColor: accentColor }}
              className="flex-1 rounded-lg px-4 py-2.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 min-h-[44px]"
            >
              {saving
                ? 'Menyimpan...'
                : editingId
                ? 'Simpan Perubahan'
                : 'Tambah Kategori'}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="rounded-lg border border-slate-300 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 min-h-[44px]"
              >
                Batal
              </button>
            )}
          </div>
        </form>

        {/* Kanan: Tabel / Kartu Daftar Kategori */}
        <div className="xl:col-span-7 rounded-xl bg-white border border-slate-200 overflow-hidden">
          <div className="px-4 sm:px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Daftar Kategori ({filteredCategories.length})
              </h2>
              <p className="text-xs text-slate-500">
                Kelola sub-kategori di tiap tujuan belanja
              </p>
            </div>
            <select
              value={filterVenueSlug}
              onChange={(e) => {
                const next = e.target.value;
                setFilterVenueSlug(next);
                if (next !== 'all' && !editingId && !name.trim()) {
                  setVenueSlug(next);
                }
              }}
              aria-label="Filter kategori menurut tujuan belanja"
              className="w-full sm:w-auto max-w-full h-10 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 focus:border-teal-800 focus:outline-none"
            >
              <option value="all">Semua Tujuan ({categories.length})</option>
              {venues.map((v) => (
                <option key={v.id} value={v.slug}>
                  {v.name} ({categoryCountByVenue[v.slug] || 0})
                </option>
              ))}
            </select>
          </div>

          {filteredCategories.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-xs text-slate-500">
                Belum ada kategori pada tujuan ini. Tambahkan kategori baru di formulir sebelah.
              </p>
              {filterVenueSlug !== 'all' && (
                <button
                  type="button"
                  onClick={() => setFilterVenueSlug('all')}
                  className="inline-flex min-h-[38px] items-center rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Tampilkan Semua Tujuan
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Daftar Kartu Mobile */}
              <div className="md:hidden divide-y divide-slate-100">
                {filteredCategories.map((c) => {
                  const matchedIcon =
                    ICON_OPTIONS.find((i) => i.id === c.icon_name) ||
                    ICON_OPTIONS[ICON_OPTIONS.length - 1];
                  const CatIcon = matchedIcon.Icon;
                  const count = productCountMap[c.id] || 0;
                  const cVenueSlug = resolveCategoryVenueSlug(c);
                  const isEditingThis = editingId === c.id;
                  const isBusy = busyCategoryId === c.id;
                  return (
                    <div
                      key={c.id}
                      className={`p-4 space-y-2.5 text-xs transition-colors ${
                        isEditingThis ? 'bg-amber-50/70' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="h-9 w-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                            <CatIcon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900 truncate">
                              {c.name}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate tabular-nums">
                              Urutan #{c.sort_order} · /{c.slug}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleCategoryActive(c)}
                          className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold shrink-0 transition-colors min-h-[32px] disabled:opacity-50 ${
                            c.is_active
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                              : 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {c.is_active ? 'Aktif' : 'Nonaktif'}
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                          <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                            {venueNameMap[cVenueSlug] || cVenueSlug}
                          </span>
                          <span className="font-semibold tabular-nums text-slate-600">
                            · {count} produk
                          </span>
                        </div>

                        {confirmDeleteId === c.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                await onDeleteCategory(c.id);
                                if (editingId === c.id) resetForm();
                                setConfirmDeleteId(null);
                              }}
                              className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white min-h-[40px]"
                            >
                              Hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs min-h-[40px]"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => startEditCategory(c)}
                              className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 font-semibold min-h-[40px] ${
                                isEditingThis
                                  ? 'border-amber-400 bg-amber-100 text-amber-950'
                                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>{isEditingThis ? 'Sedang Diubah' : 'Ubah'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(c.id)}
                              aria-label={`Hapus ${c.name}`}
                              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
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
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500">
                      <th className="py-2.5 px-4">Kategori</th>
                      <th className="py-2.5 px-4">Tujuan Belanja</th>
                      <th className="py-2.5 px-4 text-center">Produk</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredCategories.map((c) => {
                      const matchedIcon =
                        ICON_OPTIONS.find((i) => i.id === c.icon_name) ||
                        ICON_OPTIONS[ICON_OPTIONS.length - 1];
                      const CatIcon = matchedIcon.Icon;
                      const count = productCountMap[c.id] || 0;
                      const cVenueSlug = resolveCategoryVenueSlug(c);
                      const isEditingThis = editingId === c.id;
                      const isBusy = busyCategoryId === c.id;
                      return (
                        <tr
                          key={c.id}
                          className={
                            isEditingThis
                              ? 'bg-amber-50/70'
                              : 'hover:bg-slate-50/60'
                          }
                        >
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              <div className="h-8 w-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                                <CatIcon className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <p className="font-semibold text-slate-900 truncate">
                                  {c.name}
                                </p>
                                <p className="text-[11px] text-slate-400 truncate tabular-nums">
                                  Urutan #{c.sort_order} · /{c.slug}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-slate-700 font-medium whitespace-nowrap">
                            {venueNameMap[cVenueSlug] || cVenueSlug}
                          </td>
                          <td className="py-3 px-4 text-center font-semibold text-slate-700 tabular-nums">
                            {count}
                          </td>
                          <td className="py-3 px-4">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggleCategoryActive(c)}
                              className={`inline-block rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                                c.is_active
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                  : 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200'
                              }`}
                            >
                              {c.is_active ? 'Aktif' : 'Nonaktif'}
                            </button>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {confirmDeleteId === c.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await onDeleteCategory(c.id);
                                    if (editingId === c.id) resetForm();
                                    setConfirmDeleteId(null);
                                  }}
                                  className="rounded-md bg-rose-600 px-2.5 py-1.5 text-[11px] font-semibold text-white"
                                >
                                  Hapus
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="rounded-md border border-slate-300 px-2.5 py-1.5 text-[11px]"
                                >
                                  Batal
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => startEditCategory(c)}
                                  className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 font-semibold min-h-[34px] ${
                                    isEditingThis
                                      ? 'border-amber-400 bg-amber-100 text-amber-950'
                                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                                  }`}
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>{isEditingThis ? 'Diubah' : 'Ubah'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(c.id)}
                                  aria-label={`Hapus ${c.name}`}
                                  className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-md border border-rose-200 text-rose-600 hover:bg-rose-50"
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
            </>
          )}
        </div>
      </div>

      {/* Pengelolaan Daftar Tujuan Belanja (Pasar Inpres, Mall, Rombengan, Mini Market, Kios, dll) */}
      <div className="rounded-xl bg-white border border-slate-200 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowVenueManager((v) => !v)}
          className="w-full px-4 sm:px-5 py-4 flex items-center justify-between text-left hover:bg-slate-50/70 transition-colors"
        >
          <div>
            <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
              Kelola Tujuan Belanja Khusus ({venues.length})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Tambah atau ubah pilihan tujuan seperti Pasar Inpres, Mall, Rombengan, Mini Market, Kios, dan lainnya
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 shrink-0">
            <span>{showVenueManager ? 'Tutup' : 'Kelola'}</span>
            {showVenueManager ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </span>
        </button>

        {showVenueManager && (
          <div className="p-4 sm:p-5 border-t border-slate-200 grid grid-cols-1 xl:grid-cols-12 gap-5">
            <form
              ref={venueFormRef}
              onSubmit={handleVenueSubmit}
              className={`scroll-mt-20 xl:col-span-5 space-y-3 rounded-lg ${
                editingVenueId ? 'bg-amber-50/50 p-3 border border-amber-200' : ''
              }`}
            >
              <p className="text-xs font-bold text-slate-900">
                {editingVenueId ? 'Ubah Tujuan Belanja' : 'Tambah Tujuan Belanja Baru'}
              </p>

              {venueFormError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{venueFormError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Tujuan *
                </label>
                <input
                  ref={venueNameInputRef}
                  required
                  minLength={2}
                  value={venueName}
                  onChange={(e) => {
                    setVenueName(e.target.value);
                    if (venueFormError) setVenueFormError(null);
                  }}
                  placeholder="Contoh: Pasar Malam, Apotek, atau Toko Bangunan"
                  className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Deskripsi Singkat
                </label>
                <input
                  value={venueSubtitle}
                  onChange={(e) => setVenueSubtitle(e.target.value)}
                  placeholder="Contoh: Obat-obatan, vitamin & alat kesehatan"
                  className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ikon
                  </label>
                  <select
                    value={venueIcon}
                    onChange={(e) => setVenueIcon(e.target.value)}
                    className="w-full h-10 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900"
                  >
                    {VENUE_ICON_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Urutan
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={venueSort}
                    onChange={(e) => setVenueSort(Number(e.target.value))}
                    className="w-full h-10 rounded-lg border border-slate-300 bg-white px-2.5 text-sm tabular-nums text-slate-900"
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer min-h-[36px]">
                <input
                  type="checkbox"
                  checked={venueActive}
                  onChange={(e) => setVenueActive(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#EA580C]"
                />
                <span>Tampilkan di Etalase Pembeli</span>
              </label>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={savingVenue}
                  style={{ backgroundColor: accentColor }}
                  className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 min-h-[40px]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>
                    {savingVenue
                      ? 'Menyimpan...'
                      : editingVenueId
                      ? 'Simpan Tujuan'
                      : 'Tambah Tujuan'}
                  </span>
                </button>
                {editingVenueId && (
                  <button
                    type="button"
                    onClick={resetVenueForm}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 min-h-[40px]"
                  >
                    Batal
                  </button>
                )}
              </div>
            </form>

            <div className="xl:col-span-7 divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
              {venues.map((v) => {
                const theme = getVenueTheme(v.icon_name);
                const isEditingVenue = editingVenueId === v.id;
                return (
                  <div
                    key={v.id}
                    className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 px-4 py-3 text-xs ${
                      isEditingVenue ? 'bg-amber-50/70' : 'bg-white hover:bg-slate-50/60'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        style={{
                          backgroundColor: theme.bgSoft,
                          borderColor: theme.border,
                          color: theme.ink,
                        }}
                        className="w-9 h-9 rounded-lg border flex items-center justify-center shrink-0"
                      >
                        <VenueIcon iconName={v.icon_name} className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 truncate">
                          {v.name} {!v.is_active && '(Nonaktif)'}
                        </p>
                        <p className="text-[11px] text-slate-500 line-clamp-2 sm:truncate">
                          {v.subtitle}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-1.5 shrink-0">
                      {confirmDeleteVenueId === v.id ? (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              await onDeleteVenue(v.id);
                              if (editingVenueId === v.id) resetVenueForm();
                              setConfirmDeleteVenueId(null);
                            }}
                            className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white min-h-[38px]"
                          >
                            Hapus
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteVenueId(null)}
                            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs min-h-[38px]"
                          >
                            Batal
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => startEditVenue(v)}
                            className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 min-h-[38px]"
                          >
                            {isEditingVenue ? 'Diubah' : 'Ubah'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteVenueId(v.id)}
                            aria-label={`Hapus ${v.name}`}
                            className="inline-flex h-[38px] w-[38px] items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
