import React from 'react';
import { Drumstick, Egg, Flame, Leaf, Package, Wheat } from 'lucide-react';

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
