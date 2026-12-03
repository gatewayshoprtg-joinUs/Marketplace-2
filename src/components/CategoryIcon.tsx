import React from 'react';
import {
  Building2,
  Coffee,
  Cookie,
  CupSoda,
  Drumstick,
  Egg,
  Flame,
  Leaf,
  Package,
  Shirt,
  ShoppingBag,
  ShoppingBasket,
  Smartphone,
  Sparkles,
  Store,
  Tag,
  Utensils,
  Wheat,
} from 'lucide-react';

export interface CategoryTheme {
  from: string;
  to: string;
  ink: string;
}

// Setiap kategori punya warna sendiri agar thumbnail & ikon mudah dikenali sekilas.
const THEMES: Record<string, CategoryTheme> = {
  wheat: { from: '#F4EAD2', to: '#DFBE7E', ink: '#6B4D1C' },
  drumstick: { from: '#F5E0E3', to: '#DC9EA7', ink: '#783641' },
  leaf: { from: '#DCEEE4', to: '#9DC9B3', ink: '#295742' },
  flame: { from: '#F5E5D8', to: '#DFAA84', ink: '#734022' },
  egg: { from: '#F4EED2', to: '#DDD08B', ink: '#61551E' },
  shirt: { from: '#E5E7F5', to: '#B0B8DF', ink: '#39406E' },
  smartphone: { from: '#E1EAF4', to: '#A6C0DF', ink: '#2D486B' },
  sparkles: { from: '#F3E3EC', to: '#D8A7C3', ink: '#6F3457' },
  tag: { from: '#F4ECD9', to: '#D6B97D', ink: '#694F1E' },
  'shopping-bag': { from: '#ECE4F3', to: '#C1ACDB', ink: '#4D376B' },
  'cup-soda': { from: '#DFF0F2', to: '#9CCCD4', ink: '#27555E' },
  cookie: { from: '#F4E6DC', to: '#D8AD90', ink: '#6D4227' },
  coffee: { from: '#EAE8E4', to: '#C2BDB4', ink: '#3D3934' },
  utensils: { from: '#F4E2E5', to: '#D9A4AE', ink: '#703540' },
  store: { from: '#DFECEA', to: '#9CC6BF', ink: '#2B5650' },
  building: { from: '#E6E9EE', to: '#B3BCC9', ink: '#333D4B' },
  'shopping-basket': { from: '#E1EFE4', to: '#A2CBAE', ink: '#2B5738' },
  package: { from: '#E1EEEC', to: '#A2C8C2', ink: '#2D5852' },
};

export function getCategoryTheme(iconName?: string): CategoryTheme {
  return THEMES[iconName || ''] || THEMES.package;
}

const ICONS: Record<string, React.ComponentType<{ className?: string; strokeWidth?: number }>> = {
  wheat: Wheat,
  drumstick: Drumstick,
  leaf: Leaf,
  flame: Flame,
  egg: Egg,
  shirt: Shirt,
  smartphone: Smartphone,
  sparkles: Sparkles,
  tag: Tag,
  'shopping-bag': ShoppingBag,
  'cup-soda': CupSoda,
  cookie: Cookie,
  coffee: Coffee,
  utensils: Utensils,
  store: Store,
  building: Building2,
  'shopping-basket': ShoppingBasket,
  package: Package,
};

interface CategoryIconProps {
  iconName?: string;
  className?: string;
  strokeWidth?: number;
}

/** Ikon kategori polos (mengikuti warna teks induk). */
export const CategoryIcon: React.FC<CategoryIconProps> = ({
  iconName,
  className = 'w-5 h-5',
  strokeWidth = 2,
}) => {
  const Icon = ICONS[iconName || ''] || Package;
  return <Icon className={className} strokeWidth={strokeWidth} />;
};

interface CategoryTileProps {
  iconName?: string;
  size?: number;
  round?: boolean;
  className?: string;
}

/** Ubin gradasi berisi ikon kategori — dipakai sebagai thumbnail cadangan & penanda kategori. */
export const CategoryTile: React.FC<CategoryTileProps> = ({
  iconName,
  size = 48,
  round = false,
  className = '',
}) => {
  const t = getCategoryTheme(iconName);
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        backgroundImage: `linear-gradient(145deg, ${t.from}, ${t.to})`,
        color: t.ink,
        boxShadow: '0 4px 12px -6px rgb(24 24 27 / 0.14)',
      }}
      className={`inline-flex shrink-0 items-center justify-center ${round ? 'rounded-full' : 'rounded-2xl'} ${className}`}
    >
      <CategoryIcon iconName={iconName} className="w-1/2 h-1/2" strokeWidth={2.2} />
    </span>
  );
};
