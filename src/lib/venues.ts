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
  from: '#14B8A6',
  to: '#0F766E',
  ink: '#0F766E',
  bgSoft: '#F0FDFA',
  border: '#99F6E4',
  borderActive: '#0D9488',
  shadowGlow: 'rgba(13, 148, 136, 0.28)',
};

const VENUE_THEMES: Record<string, VenueTheme> = {
  // Pasar Inpres: Botanical Emerald
  store: {
    from: '#10B981',
    to: '#047857',
    ink: '#047857',
    bgSoft: '#ECFDF5',
    border: '#A7F3D0',
    borderActive: '#059669',
    shadowGlow: 'rgba(5, 150, 105, 0.28)',
  },
  // Mall: Urban Indigo
  building: {
    from: '#6366F1',
    to: '#4338CA',
    ink: '#4338CA',
    bgSoft: '#EEF2FF',
    border: '#C7D2FE',
    borderActive: '#4F46E5',
    shadowGlow: 'rgba(79, 70, 229, 0.28)',
  },
  // Rombengan: Warm Ochre Amber
  tag: {
    from: '#F59E0B',
    to: '#B45309',
    ink: '#B45309',
    bgSoft: '#FFFBEB',
    border: '#FDE68A',
    borderActive: '#D97706',
    shadowGlow: 'rgba(217, 119, 6, 0.26)',
  },
  // Mini Market: Fresh Cerulean
  'shopping-basket': {
    from: '#0EA5E9',
    to: '#0369A1',
    ink: '#0369A1',
    bgSoft: '#F0F9FF',
    border: '#BAE6FD',
    borderActive: '#0284C7',
    shadowGlow: 'rgba(2, 132, 199, 0.26)',
  },
  // Kios: Warm Terracotta
  coffee: {
    from: '#F97316',
    to: '#C2410C',
    ink: '#C2410C',
    bgSoft: '#FFF7ED',
    border: '#FED7AA',
    borderActive: '#EA580C',
    shadowGlow: 'rgba(234, 88, 12, 0.26)',
  },
  // Kuliner & Jajanan: Coral Rose
  utensils: {
    from: '#F43F5E',
    to: '#BE123C',
    ink: '#BE123C',
    bgSoft: '#FFF1F2',
    border: '#FECDD3',
    borderActive: '#E11D48',
    shadowGlow: 'rgba(225, 29, 72, 0.26)',
  },
  // Lokasi Lainnya: Deep Teal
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
