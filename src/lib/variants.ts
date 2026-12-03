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

export function parseVariantGroupLabels(groupName?: string): {
  primaryGroup: string;
  secondaryGroup: string;
  isTwoLevel: boolean;
} {
  const raw = (groupName || '').trim();
  if (!raw) {
    return { primaryGroup: 'Varian', secondaryGroup: '', isTwoLevel: false };
  }
  const parts = raw
    .split(/\s*(?:&|\/|\||×|,|\+)\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    return {
      primaryGroup: parts[0],
      secondaryGroup: parts.slice(1).join(' & '),
      isTwoLevel: true,
    };
  }
  return {
    primaryGroup: raw,
    secondaryGroup: '',
    isTwoLevel: false,
  };
}

export function formatVariantGroupLabels(
  primaryGroup: string,
  secondaryGroup?: string
): string {
  const p = primaryGroup.trim() || 'Varian';
  const s = (secondaryGroup || '').trim();
  return s ? `${p} & ${s}` : p;
}

/**
 * Mengurai nama varian tunggal/kombinasi bila `primary_value`/`secondary_value` belum diisi eksplisit.
 */
export function resolveVariantParts(variant: ProductVariant): {
  primary: string;
  secondary: string;
} {
  const explicitPrimary = (variant.primary_value || '').trim();
  const explicitSecondary = (variant.secondary_value || '').trim();
  if (explicitPrimary || explicitSecondary) {
    return {
      primary: explicitPrimary || variant.name.trim(),
      secondary: explicitSecondary,
    };
  }

  const raw = (variant.name || '').trim();
  if (!raw) return { primary: '', secondary: '' };

  const dashParts = raw
    .split(/\s*(?:—|–|\s-\s|\/|\|)\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (dashParts.length >= 2) {
    return {
      primary: dashParts[0],
      secondary: dashParts.slice(1).join(' - '),
    };
  }

  return { primary: raw, secondary: '' };
}

export interface VariantPrimaryOption {
  value: string;
  imageUrl?: string;
  totalStock: number;
  inStock: boolean;
}

export interface VariantSecondaryOption {
  value: string;
  totalStock: number;
  inStock: boolean;
}

export interface VariantMatrixInfo {
  isTwoLevel: boolean;
  primaryGroup: string;
  secondaryGroup: string;
  primaryOptions: VariantPrimaryOption[];
  secondaryOptions: VariantSecondaryOption[];
  recommendationNote: string;
  findVariant: (
    primaryVal: string,
    secondaryVal?: string
  ) => ProductVariant | null;
}

export function extractVariantMatrix(product: Product): VariantMatrixInfo {
  const active = getActiveVariants(product);
  const groupInfo = parseVariantGroupLabels(product.variant_group_name);

  const primaryMap = new Map<string, VariantPrimaryOption>();
  const secondaryMap = new Map<string, VariantSecondaryOption>();
  let anySecondary = false;
  let note = (product.variant_note || '').trim();

  const parsedEntries = active.map((variant) => {
    if (!note && variant.recommendation_note?.trim()) {
      note = variant.recommendation_note.trim();
    }
    const parts = resolveVariantParts(variant);
    if (parts.secondary) anySecondary = true;
    return { variant, ...parts };
  });

  const isTwoLevel =
    parsedEntries.some((e) => e.secondary.length > 0) &&
    parsedEntries.every((e) => e.primary.length > 0);

  if (isTwoLevel) {
    for (const entry of parsedEntries) {
      const existingP = primaryMap.get(entry.primary);
      const stock = Math.max(0, Number(entry.variant.stock) || 0);
      const img = entry.variant.image_url?.trim() || undefined;
      if (!existingP) {
        primaryMap.set(entry.primary, {
          value: entry.primary,
          imageUrl: img,
          totalStock: stock,
          inStock: stock > 0,
        });
      } else {
        existingP.totalStock += stock;
        if (stock > 0) existingP.inStock = true;
        if (!existingP.imageUrl && img) existingP.imageUrl = img;
      }

      if (entry.secondary) {
        const existingS = secondaryMap.get(entry.secondary);
        if (!existingS) {
          secondaryMap.set(entry.secondary, {
            value: entry.secondary,
            totalStock: stock,
            inStock: stock > 0,
          });
        } else {
          existingS.totalStock += stock;
          if (stock > 0) existingS.inStock = true;
        }
      }
    }

    const findVariant = (
      primaryVal: string,
      secondaryVal?: string
    ): ProductVariant | null => {
      if (!primaryVal) return null;
      if (secondaryVal) {
        const exact = parsedEntries.find(
          (e) => e.primary === primaryVal && e.secondary === secondaryVal
        );
        if (exact) return exact.variant;
      }
      const fallback = parsedEntries.find((e) => e.primary === primaryVal);
      return fallback ? fallback.variant : null;
    };

    return {
      isTwoLevel: true,
      primaryGroup:
        groupInfo.primaryGroup || (anySecondary ? 'Pilihan' : 'Varian'),
      secondaryGroup: groupInfo.secondaryGroup || 'Ukuran',
      primaryOptions: Array.from(primaryMap.values()),
      secondaryOptions: Array.from(secondaryMap.values()),
      recommendationNote: note,
      findVariant,
    };
  }

  for (const variant of active) {
    const stock = Math.max(0, Number(variant.stock) || 0);
    const label = variant.name.trim();
    const img = variant.image_url?.trim() || undefined;
    if (!primaryMap.has(label)) {
      primaryMap.set(label, {
        value: label,
        imageUrl: img,
        totalStock: stock,
        inStock: stock > 0,
      });
    }
  }

  return {
    isTwoLevel: false,
    primaryGroup: (product.variant_group_name || '').trim() || 'Pilihan Varian',
    secondaryGroup: '',
    primaryOptions: Array.from(primaryMap.values()),
    secondaryOptions: [],
    recommendationNote: note,
    findVariant: (primaryVal: string) =>
      active.find((v) => v.name.trim() === primaryVal) || null,
  };
}

export function normalizeVariantsForSave(
  variants: ProductVariant[] | undefined,
  recommendationNote?: string
): ProductVariant[] {
  if (!Array.isArray(variants)) return [];
  const cleanNote = (recommendationNote || '').trim();
  const mapped = variants
    .map((v, idx) => {
      const primary = (v.primary_value || '').trim();
      const secondary = (v.secondary_value || '').trim();
      const computedName =
        primary && secondary
          ? `${primary} — ${secondary}`
          : primary || (v.name || '').trim();
      const noteVal = cleanNote || (v.recommendation_note || '').trim();
      const imgUrl = (v.image_url || '').trim();

      return {
        id: (v.id || '').trim() || `var-${Date.now()}-${idx}`,
        name: computedName,
        ...(primary ? { primary_value: primary } : {}),
        ...(secondary ? { secondary_value: secondary } : {}),
        ...(imgUrl ? { image_url: imgUrl } : {}),
        ...(noteVal ? { recommendation_note: noteVal } : {}),
        price_idr: Math.max(100, Math.round(Number(v.price_idr) || 0)),
        cost_price_idr: Math.max(0, Math.round(Number(v.cost_price_idr) || 0)),
        stock: Math.max(0, Math.floor(Number(v.stock) || 0)),
        sku: v.sku ? v.sku.trim() : undefined,
        is_active: v.is_active !== false,
      };
    })
    .filter((v) => v.name.length > 0);

  return mapped.map((v, idx) => {
    if (idx === 0) return v;
    const { recommendation_note: _drop, ...rest } = v;
    return rest;
  });
}

export function syncProductFromVariants<
  T extends {
    price_idr: number;
    cost_price_idr?: number;
    stock: number;
    variant_group_name?: string;
    variant_note?: string;
    variants?: ProductVariant[];
  }
>(product: T): T {
  const cleanVariants = normalizeVariantsForSave(
    product.variants,
    product.variant_note
  );
  if (cleanVariants.length === 0) {
    return {
      ...product,
      variant_group_name: undefined,
      variant_note: undefined,
      variants: undefined,
    };
  }

  const active = cleanVariants.filter((v) => v.is_active !== false);
  const pool = active.length > 0 ? active : cleanVariants;

  const totalStock = pool.reduce((sum, v) => sum + Math.max(0, v.stock), 0);
  const cheapest = [...pool].sort((a, b) => a.price_idr - b.price_idr)[0];

  const resolvedNote =
    (product.variant_note || '').trim() ||
    cleanVariants.find((v) => v.recommendation_note?.trim())?.recommendation_note?.trim() ||
    undefined;

  return {
    ...product,
    variant_group_name: (product.variant_group_name || '').trim() || 'Varian',
    variant_note: resolvedNote,
    variants: cleanVariants,
    price_idr: cheapest ? cheapest.price_idr : product.price_idr,
    cost_price_idr: cheapest
      ? cheapest.cost_price_idr ?? product.cost_price_idr
      : product.cost_price_idr,
    stock: totalStock,
  };
}
