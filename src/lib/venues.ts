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
  border: string;
  borderActive: string;
  shadowGlow: string;
}

const DEFAULT_VENUE_THEME: VenueTheme = {
  from: '#4B8880',
  to: '#356B65',
  ink: '#2F605A',
  bgSoft: '#F3F8F7',
  border: '#CFE1DF',
  borderActive: '#356B65',
  shadowGlow: 'rgba(53, 107, 101, 0.14)',
};

const VENUE_THEMES: Record<string, VenueTheme> = {
  // Pasar Inpres: Soft Botanical Sage
  store: {
    from: '#4B8B74',
    to: '#356B57',
    ink: '#2F614E',
    bgSoft: '#F3F8F6',
    border: '#CFE3DA',
    borderActive: '#4B8B74',
    shadowGlow: 'rgba(53, 107, 87, 0.14)',
  },
  // Mall: Muted Slate Indigo
  building: {
    from: '#636CA6',
    to: '#4A5286',
    ink: '#444C7E',
    bgSoft: '#F4F5FA',
    border: '#D5D9EE',
    borderActive: '#636CA6',
    shadowGlow: 'rgba(74, 82, 134, 0.14)',
  },
  // Rombengan: Warm Muted Ochre
  tag: {
    from: '#BD8B48',
    to: '#966A31',
    ink: '#855C27',
    bgSoft: '#FAF7F0',
    border: '#EADBC0',
    borderActive: '#B4823F',
    shadowGlow: 'rgba(150, 106, 49, 0.14)',
  },
  // Mini Market: Calm Slate Cerulean
  'shopping-basket': {
    from: '#4B88A6',
    to: '#366984',
    ink: '#2F5E77',
    bgSoft: '#F2F7FA',
    border: '#CBE0EC',
    borderActive: '#4B88A6',
    shadowGlow: 'rgba(54, 105, 132, 0.14)',
  },
  // Kios: Soft Warm Clay
  coffee: {
    from: '#BA7550',
    to: '#965938',
    ink: '#874E2F',
    bgSoft: '#FAF5F2',
    border: '#EAD3C7',
    borderActive: '#B26E4A',
    shadowGlow: 'rgba(150, 89, 56, 0.14)',
  },
  // Kuliner & Jajanan: Dusty Rose
  utensils: {
    from: '#B66373',
    to: '#934857',
    ink: '#853F4E',
    bgSoft: '#FAF3F5',
    border: '#E9CED4',
    borderActive: '#AF5D6D',
    shadowGlow: 'rgba(147, 72, 87, 0.14)',
  },
  // Lokasi Lainnya: Calm Sage Teal
  'map-pin': DEFAULT_VENUE_THEME,
};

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

export function resolveVenueIconId(iconName?: string): string {
  const key = (iconName || '').trim();
  return ICON_ALIASES[key] || key;
}

export function getVenueTheme(iconName?: string): VenueTheme {
  const resolved = resolveVenueIconId(iconName);
  return VENUE_THEMES[resolved] || DEFAULT_VENUE_THEME;
}

export const VenueIcon: React.FC<{
  iconName?: string;
  className?: string;
  strokeWidth?: number;
  style?: React.CSSProperties;
}> = ({ iconName, className = 'w-5 h-5', strokeWidth = 1.75, style }) => {
  const resolvedId = resolveVenueIconId(iconName);
  const matched = VENUE_ICON_OPTIONS.find((opt) => opt.id === resolvedId);
  const Icon = matched ? matched.Icon : MarketPavilionIcon;
  return React.createElement(Icon, { className, strokeWidth, style });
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
