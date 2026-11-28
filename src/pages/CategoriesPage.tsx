import React from 'react';
import { ChevronRight, Grid } from 'lucide-react';
import { Category, Product, PublicStoreConfig } from '../types/marketplace';
import { ProductCard } from '../components/ProductCard';

interface CategoriesPageProps {
  storeConfig: PublicStoreConfig;
  categories: Category[];
  products: Product[];
  selectedCategory: string;
  cartQuantities: Record<string, number>;
  onSelectCategory: (slug: string) => void;
  onSelectProduct: (p: Product) => void;
  onAddToCart: (p: Product) => void;
  onChangeCartQty: (productId: string, qty: number) => void;
}

export const CategoriesPage: React.FC<CategoriesPageProps> = ({
  storeConfig,
  categories,
  products,
  selectedCategory,
  cartQuantities,
  onSelectCategory,
  onSelectProduct,
  onAddToCart,
  onChangeCartQty,
}) => {
  const filtered = selectedCategory
    ? products.filter((p) => {
        const cat = categories.find((c) => c.slug === selectedCategory);
        return cat ? p.category_id === cat.id : true;
      })
    : products;

  return (
    <div className="mx-auto max-w-7xl px-3.5 sm:px-4 md:px-6 py-5 sm:py-6 pt-[max(1.25rem,env(safe-area-inset-top))] md:pt-6 pb-28 md:pb-12 space-y-6">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900">Kategori Produk</h1>
        <p className="mt-1 text-sm text-slate-500">
          Pilih kategori kebutuhan harian yang tersedia untuk pengantaran COD.
        </p>
      </div>

      {/* Interactive Filter Segmented Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onSelectCategory('')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 sm:px-4 py-2.5 text-xs font-semibold transition-colors min-h-[44px] ${
            selectedCategory === ''
              ? 'bg-[#EA580C] text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Grid className="w-4 h-4" />
          <span>Semua ({products.length})</span>
        </button>

        {categories.map((cat) => {
          const active = selectedCategory === cat.slug;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => onSelectCategory(cat.slug)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 sm:px-4 py-2.5 text-xs font-semibold transition-colors min-h-[44px] ${
                active
                  ? 'bg-[#EA580C] text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span>{cat.name}</span>
              <ChevronRight className="w-3.5 h-3.5 opacity-60" />
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center">
          <p className="text-base font-semibold text-slate-900">
            Belum ada produk tersedia pada kategori ini
          </p>
          <p className="mt-1 text-sm text-slate-500">
            Pilih kategori lain untuk melihat stok produk yang siap diantar.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4 md:gap-5">
          {filtered.map((p) => (
            <ProductCard
              key={p.id}
              product={p}
              cartQuantity={cartQuantities[p.id] || 0}
              primaryColor={storeConfig.primary_color}
              onSelect={onSelectProduct}
              onAdd={onAddToCart}
              onChangeQty={onChangeCartQty}
            />
          ))}
        </div>
      )}
    </div>
  );
};
