import React from 'react';
import { Category, Product, ShoppingVenue } from '../types/marketplace';
import {
  MarketPavilionIcon,
  ModernCulinaryIcon,
  ModernKioskIcon,
  ModernMallIcon,
  ModernMiniMarketIcon,
  ModernPinIcon,
  ModernThriftTagIcon,
  ModernVenueIconProps,
} from '../components/VenueIcon';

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

const MODERN_NEUTRAL_THEME: VenueTheme = {
  from: '#F4F4F5',
  to: '#E4E4E7',
  ink: '#0F4C46',
  bgSoft: '#F0FDFA',
  borderActive: '#0F4C46',
};

const VENUE_THEMES: Record<string, VenueTheme> = {
  store: MODERN_NEUTRAL_THEME,
  building: MODERN_NEUTRAL_THEME,
  tag: MODERN_NEUTRAL_THEME,
  'shopping-basket': MODERN_NEUTRAL_THEME,
  coffee: MODERN_NEUTRAL_THEME,
  utensils: MODERN_NEUTRAL_THEME,
  'map-pin': MODERN_NEUTRAL_THEME,
};

export function getVenueTheme(iconName?: string): VenueTheme {
  return VENUE_THEMES[iconName || ''] || MODERN_NEUTRAL_THEME;
}

export const VENUE_ICON_OPTIONS: {
  id: string;
  label: string;
  Icon: React.ComponentType<ModernVenueIconProps>;
}[] = [
  { id: 'store', label: 'Pasar / Toko', Icon: MarketPavilionIcon },
  { id: 'building', label: 'Mall / Gedung', Icon: ModernMallIcon },
  { id: 'tag', label: 'Thrift / Rombengan', Icon: ModernThriftTagIcon },
  { id: 'shopping-basket', label: 'Mini Market', Icon: ModernMiniMarketIcon },
  { id: 'coffee', label: 'Kios / Warung', Icon: ModernKioskIcon },
  { id: 'utensils', label: 'Kuliner & Jajanan', Icon: ModernCulinaryIcon },
  { id: 'map-pin', label: 'Lokasi Lainnya', Icon: ModernPinIcon },
];

/** Nama ikon lain dari database yang dipetakan ke ikon venue. */
const ICON_ALIASES: Record<string, string> = {
  'shopping-bag': 'shopping-basket',
  'shopping-cart': 'shopping-basket',
  basket: 'shopping-basket',
  mall: 'building',
  building2: 'building',
  market: 'store',
  kiosk: 'coffee',
  food: 'utensils',
  pin: 'map-pin',
  location: 'map-pin',
};

export const VenueIcon: React.FC<{
  iconName?: string;
  className?: string;
  strokeWidth?: number;
}> = ({ iconName, className = 'w-5 h-5', strokeWidth = 1.75 }) => {
  const key = (iconName || '').trim();
  const resolvedId = ICON_ALIASES[key] || key;
  const matched = VENUE_ICON_OPTIONS.find((opt) => opt.id === resolvedId);
  const Icon = matched ? matched.Icon : MarketPavilionIcon;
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
