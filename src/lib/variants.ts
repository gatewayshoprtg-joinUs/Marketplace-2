import { CartItem, Product, ProductVariant } from '../types/marketplace';

export function getActiveVariants(product: Product): ProductVariant[] {
  if (!Array.isArray(product.variants)) return [];
  return product.variants.filter(
    (v) => v && v.is_active !== false && v.name.trim().length > 0
  );
}

export function hasProductVariants(product: Product): boolean {
  return getActiveVariants(product).length > 0;
}

export function getDefaultVariant(product: Product): ProductVariant | null {
  const active = getActiveVariants(product);
  if (active.length === 0) return null;
  return active.find((v) => v.stock > 0) || active[0];
}

export function getProductDisplayPrice(product: Product): {
  minPrice: number;
  maxPrice: number;
  hasRange: boolean;
} {
  const active = getActiveVariants(product);
  if (active.length === 0) {
    return {
      minPrice: product.price_idr,
      maxPrice: product.price_idr,
      hasRange: false,
    };
  }
  const prices = active.map((v) => Math.max(0, Number(v.price_idr) || 0));
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  return {
    minPrice,
    maxPrice,
    hasRange: maxPrice > minPrice,
  };
}

export function getProductTotalStock(product: Product): number {
  const active = getActiveVariants(product);
  if (active.length === 0) return Math.max(0, Number(product.stock) || 0);
  return active.reduce((sum, v) => sum + Math.max(0, Number(v.stock) || 0), 0);
}

export function getCartItemKey(productId: string, variantId?: string | null): string {
  return `${productId}::${variantId || ''}`;
}

export function getEffectiveCartPrice(item: CartItem): number {
  return item.variant ? item.variant.price_idr : item.product.price_idr;
}

export function getEffectiveCartStock(item: CartItem): number {
  return item.variant ? item.variant.stock : item.product.stock;
}

export function formatVariantDisplayLabel(
  groupName: string | undefined,
  variantName: string | undefined
): string {
  const name = (variantName || '').trim();
  if (!name) return '';
  const group = (groupName || '').trim();
  return group ? `${group}: ${name}` : name;
}

export function normalizeVariantsForSave(
  variants: ProductVariant[] | undefined
): ProductVariant[] {
  if (!Array.isArray(variants)) return [];
  return variants
    .map((v, idx) => ({
      id: (v.id || '').trim() || `var-${Date.now()}-${idx}`,
      name: (v.name || '').trim(),
      price_idr: Math.max(100, Math.round(Number(v.price_idr) || 0)),
      cost_price_idr: Math.max(0, Math.round(Number(v.cost_price_idr) || 0)),
      stock: Math.max(0, Math.floor(Number(v.stock) || 0)),
      sku: v.sku ? v.sku.trim() : undefined,
      is_active: v.is_active !== false,
    }))
    .filter((v) => v.name.length > 0);
}

export function syncProductFromVariants<
  T extends {
    price_idr: number;
    cost_price_idr?: number;
    stock: number;
    variant_group_name?: string;
    variants?: ProductVariant[];
  }
>(product: T): T {
  const cleanVariants = normalizeVariantsForSave(product.variants);
  if (cleanVariants.length === 0) {
    return {
      ...product,
      variant_group_name: undefined,
      variants: undefined,
    };
  }

  const active = cleanVariants.filter((v) => v.is_active !== false);
  const pool = active.length > 0 ? active : cleanVariants;

  const totalStock = pool.reduce((sum, v) => sum + Math.max(0, v.stock), 0);
  const cheapest = [...pool].sort((a, b) => a.price_idr - b.price_idr)[0];

  return {
    ...product,
    variant_group_name: (product.variant_group_name || '').trim() || 'Varian',
    variants: cleanVariants,
    price_idr: cheapest ? cheapest.price_idr : product.price_idr,
    cost_price_idr: cheapest ? cheapest.cost_price_idr ?? product.cost_price_idr : product.cost_price_idr,
    stock: totalStock,
  };
}
