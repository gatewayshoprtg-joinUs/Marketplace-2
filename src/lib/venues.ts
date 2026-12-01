import React from 'react';
import {
  Building2,
  Coffee,
  MapPin,
  ShoppingBasket,
  Store,
  Tag,
  Utensils,
} from 'lucide-react';
import { Category, Product, ShoppingVenue } from '../types/marketplace';

export const DEFAULT_VENUE_SLUG = 'pasar-inpres';

export const DEFAULT_VENUES: ShoppingVenue[] = [
  {
    id: 'venue-pasar-inpres',
    slug: 'pasar-inpres',
    name: 'Pasar Inpres',
    subtitle: 'Bahan pokok, sayur segar, daging & bumbu',
    icon_name: 'store',
    sort_order: 1,
    is_active: true,
  },
  {
    id: 'venue-mall',
    slug: 'mall',
    name: 'Mall',
    subtitle: 'Fashion, elektronik, skincare & gaya hidup',
    icon_name: 'building',
    sort_order: 2,
    is_active: true,
  },
  {
    id: 'venue-rombengan',
    slug: 'rombengan',
    name: 'Rombengan',
    subtitle: 'Barang preloved, thrift & koleksi hemat',
    icon_name: 'tag',
    sort_order: 3,
    is_active: true,
  },
  {
    id: 'venue-mini-market',
    slug: 'mini-market',
    name: 'Mini Market',
    subtitle: 'Minuman dingin, snack & kebutuhan harian',
    icon_name: 'shopping-basket',
    sort_order: 4,
    is_active: true,
  },
  {
    id: 'venue-kios',
    slug: 'kios',
    name: 'Kios',
    subtitle: 'Sembako eceran, kopi & keperluan cepat',
    icon_name: 'coffee',
    sort_order: 5,
    is_active: true,
  },
  {
    id: 'venue-kuliner',
    slug: 'kuliner',
    name: 'Kuliner & Jajanan',
    subtitle: 'Lauk matang, kue basah & minuman segar',
    icon_name: 'utensils',
    sort_order: 6,
    is_active: true,
  },
];

export interface VenueTheme {
  from: string;
  to: string;
  ink: string;
  bgSoft: string;
  borderActive: string;
}

const VENUE_THEMES: Record<string, VenueTheme> = {
  store: {
    from: '#CCFBF1',
    to: '#0F766E',
    ink: '#115E59',
    bgSoft: '#F0FDFA',
    borderActive: '#0F766E',
  },
  building: {
    from: '#E0E7FF',
    to: '#4338CA',
    ink: '#312E81',
    bgSoft: '#EEF2FF',
    borderActive: '#4338CA',
  },
  tag: {
    from: '#FEF3C7',
    to: '#B45309',
    ink: '#78350F',
    bgSoft: '#FFFBEB',
    borderActive: '#B45309',
  },
  'shopping-basket': {
    from: '#DBEAFE',
    to: '#1D4ED8',
    ink: '#1E3A8A',
    bgSoft: '#EFF6FF',
    borderActive: '#1D4ED8',
  },
  coffee: {
    from: '#FFEDD5',
    to: '#C2410C',
    ink: '#7C2D12',
    bgSoft: '#FFF7ED',
    borderActive: '#C2410C',
  },
  utensils: {
    from: '#FCE7F3',
    to: '#BE185D',
    ink: '#831843',
    bgSoft: '#FDF2F8',
    borderActive: '#BE185D',
  },
  'map-pin': {
    from: '#E4E4E7',
    to: '#3F3F46',
    ink: '#18181B',
    bgSoft: '#F4F4F5',
    borderActive: '#3F3F46',
  },
};

export function getVenueTheme(iconName?: string): VenueTheme {
  return VENUE_THEMES[iconName || ''] || VENUE_THEMES.store;
}

export const VENUE_ICON_OPTIONS: {
  id: string;
  label: string;
  Icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}[] = [
  { id: 'store', label: 'Pasar / Toko', Icon: Store },
  { id: 'building', label: 'Mall / Gedung', Icon: Building2 },
  { id: 'tag', label: 'Thrift / Rombengan', Icon: Tag },
  { id: 'shopping-basket', label: 'Mini Market', Icon: ShoppingBasket },
  { id: 'coffee', label: 'Kios / Warung', Icon: Coffee },
  { id: 'utensils', label: 'Kuliner & Jajanan', Icon: Utensils },
  { id: 'map-pin', label: 'Lokasi Lainnya', Icon: MapPin },
];

export const VenueIcon: React.FC<{
  iconName?: string;
  className?: string;
  strokeWidth?: number;
}> = ({ iconName, className = 'w-5 h-5', strokeWidth = 2 }) => {
  const matched = VENUE_ICON_OPTIONS.find((opt) => opt.id === iconName);
  const Icon = matched ? matched.Icon : Store;
  return React.createElement(Icon, { className, strokeWidth });
};

export function resolveCategoryVenueSlug(category: Category): string {
  return category.venue_slug?.trim() || DEFAULT_VENUE_SLUG;
}

export function resolveProductVenueSlug(
  product: Product,
  categories: Category[]
): string {
  if (product.venue_slug?.trim()) {
    return product.venue_slug.trim();
  }
  if (product.category_id) {
    const matched = categories.find((c) => c.id === product.category_id);
    if (matched) {
      return resolveCategoryVenueSlug(matched);
    }
  }
  return DEFAULT_VENUE_SLUG;
}
