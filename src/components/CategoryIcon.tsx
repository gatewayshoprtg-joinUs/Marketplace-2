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
  wheat: { from: '#FDE68A', to: '#F59E0B', ink: '#78430a' },
  drumstick: { from: '#FECDD3', to: '#F43F5E', ink: '#881337' },
  leaf: { from: '#A7F3D0', to: '#10B981', ink: '#065f46' },
  flame: { from: '#FED7AA', to: '#F97316', ink: '#7c2d12' },
  egg: { from: '#FEF08A', to: '#EAB308', ink: '#713f12' },
  shirt: { from: '#E0E7FF', to: '#6366F1', ink: '#312E81' },
  smartphone: { from: '#DBEAFE', to: '#3B82F6', ink: '#1E3A8A' },
  sparkles: { from: '#FCE7F3', to: '#EC4899', ink: '#831843' },
  tag: { from: '#FEF3C7', to: '#D97706', ink: '#78350F' },
  'shopping-bag': { from: '#F3E8FF', to: '#9333EA', ink: '#581C87' },
  'cup-soda': { from: '#CFFAFE', to: '#06B6D4', ink: '#164E63' },
  cookie: { from: '#FFEDD5', to: '#EA580C', ink: '#7C2D12' },
  coffee: { from: '#E7E5E4', to: '#78716C', ink: '#292524' },
  utensils: { from: '#FFE4E6', to: '#E11D48', ink: '#881337' },
  store: { from: '#CCFBF1', to: '#0D9488', ink: '#134E4A' },
  building: { from: '#E2E8F0', to: '#475569', ink: '#0F172A' },
  'shopping-basket': { from: '#DCFCE7', to: '#16A34A', ink: '#14532D' },
  package: { from: '#99F6E4', to: '#14B8A6', ink: '#115e59' },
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
        boxShadow: `0 8px 18px -8px ${t.to}`,
      }}
      className={`inline-flex shrink-0 items-center justify-center ${round ? 'rounded-full' : 'rounded-2xl'} ${className}`}
    >
      <CategoryIcon iconName={iconName} className="w-1/2 h-1/2" strokeWidth={2.2} />
    </span>
  );
};
