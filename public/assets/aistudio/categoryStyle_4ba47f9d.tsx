import React from 'react';
import {
  Apple,
  Beef,
  Carrot,
  Coffee,
  Cookie,
  Drumstick,
  Egg,
  Fish,
  Flame,
  Leaf,
  Milk,
  Package,
  ShoppingBasket,
  Sprout,
  Wheat,
} from 'lucide-react';

export interface CategoryTheme {
  /** Gradasi untuk tile ikon (CSS background-image) */
  gradient: string;
  /** Warna bayangan lembut untuk tile */
  glow: string;
  /** Gradasi sangat muda untuk latar thumbnail produk */
  soft: string;
  /** Warna teks/ikon pada chip */
  ink: string;
}

type IconComponent = React.ComponentType<{ className?: string; strokeWidth?: number }>;

interface CategoryIconDef {
  id: string;
  label: string;
  Icon: IconComponent;
  theme: CategoryTheme;
}

const theme = (from: string, to: string, softFrom: string, softTo: string, ink: string): CategoryTheme => ({
  gradient: `linear-gradient(145deg, ${from} 0%, ${to} 100%)`,
  glow: `${to}66`,
  soft: `linear-gradient(160deg, ${softFrom} 0%, ${softTo} 100%)`,
  ink,
});

export const CATEGORY_ICONS: CategoryIconDef[] = [
  { id: 'wheat', label: 'Bahan Pokok', Icon: Wheat, theme: theme('#ffc766', '#f08a00', '#fff4dc', '#ffe3a8', '#9a5b00') },
  { id: 'drumstick', label: 'Daging & Ayam', Icon: Drumstick, theme: theme('#ff8f8f', '#e5484d', '#ffe9e9', '#ffcfcf', '#a3262b') },
  { id: 'beef', label: 'Daging Sapi', Icon: Beef, theme: theme('#ff7a7a', '#c92a3a', '#ffe4e6', '#ffc7cb', '#8f1c2a') },
  { id: 'fish', label: 'Ikan & Seafood', Icon: Fish, theme: theme('#6fd0ff', '#1e88e5', '#e3f5ff', '#bfe6ff', '#12609f') },
  { id: 'leaf', label: 'Sayur Segar', Icon: Leaf, theme: theme('#5fe3a1', '#13a869', '#e1faee', '#b9f0d5', '#0a7a4b') },
  { id: 'sprout', label: 'Hidroponik', Icon: Sprout, theme: theme('#9be564', '#4caf2a', '#effbe2', '#d3f3b4', '#33801a') },
  { id: 'apple', label: 'Buah', Icon: Apple, theme: theme('#ff8aa1', '#e0305a', '#ffe6ec', '#ffc8d5', '#a01a3c') },
  { id: 'carrot', label: 'Umbi & Wortel', Icon: Carrot, theme: theme('#ffa65c', '#ef6c00', '#fff0e0', '#ffd7ae', '#a64900') },
  { id: 'flame', label: 'Bumbu Dapur', Icon: Flame, theme: theme('#ff9b5e', '#e8470b', '#ffeadf', '#ffcdb3', '#a8300a') },
  { id: 'egg', label: 'Telur & Susu', Icon: Egg, theme: theme('#ffe27a', '#f5b400', '#fff9d9', '#ffee9f', '#8a6500') },
  { id: 'milk', label: 'Susu & Olahan', Icon: Milk, theme: theme('#8fb8ff', '#3f6fe0', '#e8f0ff', '#c9dbff', '#26479e') },
  { id: 'cookie', label: 'Camilan', Icon: Cookie, theme: theme('#d9a56b', '#a8682a', '#f8ecdc', '#ecd2ae', '#6f4217') },
  { id: 'coffee', label: 'Minuman', Icon: Coffee, theme: theme('#b98a68', '#7a4a2b', '#f3e8e0', '#e1ccbc', '#55311b') },
  { id: 'basket', label: 'Serba-serbi', Icon: ShoppingBasket, theme: theme('#7be0d0', '#0f9d8a', '#e1f9f5', '#b7efe6', '#0a6f60') },
  { id: 'package', label: 'Lainnya', Icon: Package, theme: theme('#6fe2bb', '#0c8e6e', '#e6faf2', '#c3f1de', '#0a6a52') },
];

const BY_ID = new Map(CATEGORY_ICONS.map((d) => [d.id, d]));
const FALLBACK = BY_ID.get('package')!;

export function getCategoryDef(iconName?: string): CategoryIconDef {
  return BY_ID.get((iconName || '').trim().toLowerCase()) ?? FALLBACK;
}

export function getCategoryTheme(iconName?: string): CategoryTheme {
  return getCategoryDef(iconName).theme;
}

export const CategoryIcon: React.FC<{ iconName?: string; className?: string; strokeWidth?: number }> = ({
  iconName,
  className = 'w-6 h-6',
  strokeWidth = 2.1,
}) => {
  const { Icon } = getCategoryDef(iconName);
  return <Icon className={className} strokeWidth={strokeWidth} />;
};

/** Tile ikon bergradasi dengan glow — dipakai di strip kategori & chip. */
export const CategoryTile: React.FC<{
  iconName?: string;
  size?: number;
  className?: string;
}> = ({ iconName, size = 56, className = '' }) => {
  const t = getCategoryTheme(iconName);
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        backgroundImage: t.gradient,
        boxShadow: `0 10px 20px -8px ${t.glow}, inset 0 1px 0 rgb(255 255 255 / 0.4)`,
      }}
      className={`relative inline-flex shrink-0 items-center justify-center rounded-[1.1rem] text-white ${className}`}
    >
      <span className="pointer-events-none absolute inset-x-1.5 top-1 h-1/2 rounded-full bg-white/20 blur-[2px]" />
      <CategoryIcon iconName={iconName} className="relative h-1/2 w-1/2 drop-shadow-sm" />
    </span>
  );
};
