import React, { useMemo, useState } from 'react';
import {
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
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [venueSlug, setVenueSlug] = useState(
    venues[0]?.slug || DEFAULT_VENUE_SLUG
  );
  const [iconName, setIconName] = useState('package');
  const [sortOrder, setSortOrder] = useState(categories.length + 1);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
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
  const [confirmDeleteVenueId, setConfirmDeleteVenueId] = useState<string | null>(
    null
  );

  const venueNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    venues.forEach((v) => {
      map[v.slug] = v.name;
    });
    return map;
  }, [venues]);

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
      .sort((a, b) => a.sort_order - b.sort_order);
  }, [categories, filterVenueSlug]);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setVenueSlug(venues[0]?.slug || DEFAULT_VENUE_SLUG);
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
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const cleanName = name.trim();
      const baseSlug = cleanName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      await onSaveCategory(editingId, {
        name: cleanName,
        slug: baseSlug,
        icon_name: iconName,
        venue_slug: venueSlug || DEFAULT_VENUE_SLUG,
        sort_order: Number(sortOrder) || 1,
        is_active: isActive,
      });
      resetForm();
    } finally {
      setSaving(false);
    }
  };

  const handleVenueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!venueName.trim()) return;
    setSavingVenue(true);
    try {
      const clean = venueName.trim();
      const slug = clean
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      await onSaveVenue(editingVenueId, {
        name: clean,
        slug,
        subtitle: venueSubtitle.trim() || `Produk pilihan di ${clean}`,
        icon_name: venueIcon,
        sort_order: Number(venueSort) || 1,
        is_active: venueActive,
      });
      resetVenueForm();
    } finally {
      setSavingVenue(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Kiri: Form Tambah / Ubah Kategori */}
        <form
          onSubmit={handleSubmit}
          className="xl:col-span-5 rounded-xl bg-white border border-slate-200 p-4 sm:p-5 space-y-4"
        >
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              {editingId ? 'Ubah Kategori Toko' : 'Tambah Kategori Baru'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tempatkan setiap kategori ke tujuan belanja seperti Pasar Inpres, Mall, Rombengan, Mini Market, atau Kios.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Tujuan Belanja *
            </label>
            <select
              value={venueSlug}
              onChange={(e) => setVenueSlug(e.target.value)}
              className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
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
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Fashion Pria, Minuman Dingin, atau Bumbu Dapur"
              className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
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
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs font-medium text-left transition-colors ${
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
                className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer pt-5">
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
              className="flex-1 rounded-lg px-4 py-2.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 min-h-[40px]"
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
                className="rounded-lg border border-slate-300 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 min-h-[40px]"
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
              onChange={(e) => setFilterVenueSlug(e.target.value)}
              className="w-full sm:w-auto max-w-full h-10 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700"
            >
              <option value="all">Semua Tujuan ({categories.length})</option>
              {venues.map((v) => (
                <option key={v.id} value={v.slug}>
                  {v.name}
                </option>
              ))}
            </select>
          </div>

          {filteredCategories.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Belum ada kategori pada tujuan ini. Tambahkan kategori baru di sebelah kiri.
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
                  return (
                    <div key={c.id} className="p-4 space-y-2.5 text-xs">
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="h-9 w-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                            <CatIcon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900 truncate">
                              {c.name}
                            </p>
                            <p className="text-[11px] font-mono text-slate-400 truncate">
                              /{c.slug}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-semibold shrink-0 ${
                            c.is_active
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border-slate-200 bg-slate-100 text-slate-500'
                          }`}
                        >
                          {c.is_active ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                          <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                            {venueNameMap[cVenueSlug] || cVenueSlug}
                          </span>
                          <span className="font-mono font-semibold tabular-nums text-slate-600">
                            · {count} produk
                          </span>
                        </div>

                        {confirmDeleteId === c.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                await onDeleteCategory(c.id);
                                setConfirmDeleteId(null);
                              }}
                              className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white min-h-[38px]"
                            >
                              Hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs min-h-[38px]"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(c.id);
                                setName(c.name);
                                setVenueSlug(resolveCategoryVenueSlug(c));
                                setIconName(c.icon_name || 'package');
                                setSortOrder(c.sort_order || 1);
                                setIsActive(c.is_active);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 min-h-[38px]"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Ubah</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(c.id)}
                              aria-label={`Hapus ${c.name}`}
                              className="inline-flex h-[38px] w-[38px] items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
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
                      return (
                        <tr key={c.id} className="hover:bg-slate-50/60">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              <div className="h-8 w-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                                <CatIcon className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <p className="font-semibold text-slate-900 truncate">
                                  {c.name}
                                </p>
                                <p className="text-[11px] font-mono text-slate-400 truncate">
                                  /{c.slug}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-slate-700 font-medium whitespace-nowrap">
                            {venueNameMap[cVenueSlug] || cVenueSlug}
                          </td>
                          <td className="py-3 px-4 text-center font-mono font-semibold text-slate-700 tabular-nums">
                            {count}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                                c.is_active
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                  : 'border-slate-200 bg-slate-100 text-slate-500'
                              }`}
                            >
                              {c.is_active ? 'Aktif' : 'Nonaktif'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {confirmDeleteId === c.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await onDeleteCategory(c.id);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="rounded-md bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                                >
                                  Hapus
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="rounded-md border border-slate-300 px-2 py-1 text-[11px]"
                                >
                                  Batal
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingId(c.id);
                                    setName(c.name);
                                    setVenueSlug(resolveCategoryVenueSlug(c));
                                    setIconName(c.icon_name || 'package');
                                    setSortOrder(c.sort_order || 1);
                                    setIsActive(c.is_active);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>Ubah</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(c.id)}
                                  aria-label={`Hapus ${c.name}`}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-rose-200 text-rose-600 hover:bg-rose-50"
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
              onSubmit={handleVenueSubmit}
              className="xl:col-span-5 space-y-3"
            >
              <p className="text-xs font-bold text-slate-900">
                {editingVenueId ? 'Ubah Tujuan Belanja' : 'Tambah Tujuan Belanja Baru'}
              </p>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Tujuan *
                </label>
                <input
                  required
                  minLength={2}
                  value={venueName}
                  onChange={(e) => setVenueName(e.target.value)}
                  placeholder="Contoh: Pasar Malam, Apotek, atau Toko Bangunan"
                  className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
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
                  className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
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
                    className="w-full h-10 rounded-lg border border-slate-300 bg-white px-2.5 text-sm"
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
                    className="w-full h-10 rounded-lg border border-slate-300 px-2.5 text-sm font-mono tabular-nums"
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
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
                  className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 min-h-[38px]"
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
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 min-h-[38px]"
                  >
                    Batal
                  </button>
                )}
              </div>
            </form>

            <div className="xl:col-span-7 divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
              {venues.map((v) => {
                const theme = getVenueTheme(v.icon_name);
                return (
                <div
                  key={v.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 px-4 py-3 text-xs bg-white hover:bg-slate-50/60"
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
                            setConfirmDeleteVenueId(null);
                          }}
                          className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white min-h-[36px]"
                        >
                          Hapus
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteVenueId(null)}
                          className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs min-h-[36px]"
                        >
                          Batal
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingVenueId(v.id);
                            setVenueName(v.name);
                            setVenueSubtitle(v.subtitle);
                            setVenueIcon(v.icon_name);
                            setVenueSort(v.sort_order);
                            setVenueActive(v.is_active);
                          }}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 min-h-[36px]"
                        >
                          Ubah
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteVenueId(v.id)}
                          aria-label={`Hapus ${v.name}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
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
