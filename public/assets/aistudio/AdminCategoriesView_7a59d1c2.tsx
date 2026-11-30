import React, { useMemo, useState } from 'react';
import {
  Drumstick,
  Edit3,
  Egg,
  Flame,
  Leaf,
  Package,
  Trash2,
  Wheat,
} from 'lucide-react';
import { Category, Product } from '../../types/marketplace';

interface AdminCategoriesViewProps {
  categories: Category[];
  products: Product[];
  accentColor: string;
  onSaveCategory: (
    editingId: string | null,
    payload: Omit<Category, 'id'>
  ) => Promise<void>;
  onDeleteCategory: (id: string) => Promise<void>;
}

const ICON_OPTIONS = [
  { id: 'wheat', label: 'Bahan Pokok (Gandum)', Icon: Wheat },
  { id: 'drumstick', label: 'Daging & Ayam', Icon: Drumstick },
  { id: 'leaf', label: 'Sayur & Buah', Icon: Leaf },
  { id: 'flame', label: 'Bumbu Dapur', Icon: Flame },
  { id: 'egg', label: 'Telur & Susu', Icon: Egg },
  { id: 'package', label: 'Lainnya', Icon: Package },
];

export const AdminCategoriesView: React.FC<AdminCategoriesViewProps> = ({
  categories,
  products,
  accentColor,
  onSaveCategory,
  onDeleteCategory,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [iconName, setIconName] = useState('package');
  const [sortOrder, setSortOrder] = useState(categories.length + 1);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const productCountMap = useMemo(() => {
    const map: Record<string, number> = {};
    products.forEach((p) => {
      if (p.category_id) {
        map[p.category_id] = (map[p.category_id] || 0) + 1;
      }
    });
    return map;
  }, [products]);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setIconName('package');
    setSortOrder(categories.length + 1);
    setIsActive(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveCategory(editingId, {
        name: name.trim(),
        slug: name
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, ''),
        icon_name: iconName,
        sort_order: Number(sortOrder) || 1,
        is_active: isActive,
      });
      resetForm();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Kiri: Form Tambah / Ubah Kategori */}
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-5 rounded-xl bg-white border border-slate-200 p-5 space-y-4"
      >
        <div>
          <h2 className="font-display text-base font-bold text-slate-900">
            {editingId ? 'Ubah Kategori Toko' : 'Tambah Kategori Baru'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Kelompokkan produk agar pembeli lebih cepat menemukan kebutuhan harian.
          </p>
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
            placeholder="Contoh: Minuman & Kopi"
            className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-slate-700">
            Ikon Kategori
          </label>
          <div className="grid grid-cols-2 gap-2">
            {ICON_OPTIONS.map(({ id, label, Icon }) => {
              const selected = iconName === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setIconName(id)}
                  className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium text-left transition-colors ${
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

      {/* Kanan: Tabel Daftar Kategori */}
      <div className="lg:col-span-7 rounded-xl bg-white border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Daftar Kategori ({categories.length})
            </h2>
            <p className="text-xs text-slate-500">
              Kelola urutan dan status aktif kategori etalase
            </p>
          </div>
        </div>

        {categories.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Belum ada kategori. Tambahkan kategori pertama di sebelah kiri.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">Kategori</th>
                  <th className="py-2.5 px-4 text-center">Produk</th>
                  <th className="py-2.5 px-4 text-center">Urutan</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[...categories]
                  .sort((a, b) => a.sort_order - b.sort_order)
                  .map((c) => {
                    const matchedIcon =
                      ICON_OPTIONS.find((i) => i.id === c.icon_name) ||
                      ICON_OPTIONS[ICON_OPTIONS.length - 1];
                    const CatIcon = matchedIcon.Icon;
                    const count = productCountMap[c.id] || 0;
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
                        <td className="py-3 px-4 text-center font-mono font-semibold text-slate-700 tabular-nums">
                          {count}
                        </td>
                        <td className="py-3 px-4 text-center font-mono text-slate-500 tabular-nums">
                          {c.sort_order}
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
        )}
      </div>
    </div>
  );
};
