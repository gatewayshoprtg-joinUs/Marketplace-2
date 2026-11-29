import React from 'react';
import { Order } from '../types/marketplace';
import { PWAInstallButton } from './PWAInstallButton';
import {
  BuyerOrderNotifications,
  getOrderNotificationSignature,
} from './BuyerOrderNotifications';

export type AppRoute =
  | 'home'
  | 'categories'
  | 'product'
  | 'cart'
  | 'checkout'
  | 'orders'
  | 'account'
  | 'admin';

interface NavbarProps {
  route: AppRoute;
  logoText: string;
  logoUrl?: string;
  primaryColor: string;
  cartCount: number;
  orders?: Order[];
  seenOrderSignatures?: Record<string, string>;
  onMarkOrderNotifRead?: (order: Order) => void;
  onMarkAllOrderNotifsRead?: () => void;
  onSelectOrderNotif?: (order: Order) => void;
  onNavigate: (route: AppRoute) => void;
}

const NavHomeIcon: React.FC<{ active?: boolean; className?: string }> = ({
  active,
  className = 'w-[22px] h-[22px]',
}) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M3.75 10.25L12 3.5l8.25 6.75v8.5a1.75 1.75 0 0 1-1.75 1.75h-3.75v-5.25a1.75 1.75 0 0 0-1.75-1.75h-2a1.75 1.75 0 0 0-1.75 1.75v5.25H5.5a1.75 1.75 0 0 1-1.75-1.75v-8.5Z"
      fill={active ? 'currentColor' : 'none'}
      fillOpacity={active ? 0.16 : 0}
      stroke="currentColor"
      strokeWidth={active ? 2.1 : 1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M9.5 20.5v-5.25a1.5 1.5 0 0 1 1.5-1.5h2a1.5 1.5 0 0 1 1.5 1.5v5.25"
      stroke="currentColor"
      strokeWidth={active ? 2.1 : 1.75}
      strokeLinecap="round"
    />
  </svg>
);

const NavCategoryIcon: React.FC<{ active?: boolean; className?: string }> = ({
  active,
  className = 'w-[22px] h-[22px]',
}) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect
      x="3.5"
      y="3.5"
      width="7.25"
      height="7.25"
      rx="2.25"
      fill={active ? 'currentColor' : 'none'}
      fillOpacity={active ? 0.22 : 0}
      stroke="currentColor"
      strokeWidth={active ? 2.1 : 1.75}
    />
    <rect
      x="13.25"
      y="3.5"
      width="7.25"
      height="7.25"
      rx="2.25"
      stroke="currentColor"
      strokeWidth={active ? 2.1 : 1.75}
    />
    <rect
      x="3.5"
      y="13.25"
      width="7.25"
      height="7.25"
      rx="2.25"
      stroke="currentColor"
      strokeWidth={active ? 2.1 : 1.75}
    />
    <rect
      x="13.25"
      y="13.25"
      width="7.25"
      height="7.25"
      rx="3.6"
      fill={active ? 'currentColor' : 'none'}
      fillOpacity={active ? 0.22 : 0}
      stroke="currentColor"
      strokeWidth={active ? 2.1 : 1.75}
    />
  </svg>
);

const NavCartIcon: React.FC<{ active?: boolean; className?: string }> = ({
  active,
  className = 'w-[22px] h-[22px]',
}) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M5.25 8.5h13.5l-1.15 9.25a2.25 2.25 0 0 1-2.23 1.97H8.63a2.25 2.25 0 0 1-2.23-1.97L5.25 8.5Z"
      fill={active ? 'currentColor' : 'none'}
      fillOpacity={active ? 0.16 : 0}
      stroke="currentColor"
      strokeWidth={active ? 2.1 : 1.75}
      strokeLinejoin="round"
    />
    <path
      d="M8.75 8.5V7a3.25 3.25 0 0 1 6.5 0v1.5"
      stroke="currentColor"
      strokeWidth={active ? 2.1 : 1.75}
      strokeLinecap="round"
    />
    <path
      d="M9.5 13h5"
      stroke="currentColor"
      strokeWidth={active ? 2.1 : 1.75}
      strokeLinecap="round"
    />
  </svg>
);

const NavOrderIcon: React.FC<{ active?: boolean; className?: string }> = ({
  active,
  className = 'w-[22px] h-[22px]',
}) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M6.5 3.75h11a1.75 1.75 0 0 1 1.75 1.75v14.75l-2.6-1.6-2.32 1.6-2.33-1.6-2.32 1.6-2.6-1.6-2.33 1.6V5.5A1.75 1.75 0 0 1 6.5 3.75Z"
      fill={active ? 'currentColor' : 'none'}
      fillOpacity={active ? 0.16 : 0}
      stroke="currentColor"
      strokeWidth={active ? 2.1 : 1.75}
      strokeLinejoin="round"
    />
    <path
      d="M9 9h6M9 12.75h4"
      stroke="currentColor"
      strokeWidth={active ? 2.1 : 1.75}
      strokeLinecap="round"
    />
  </svg>
);

const NavAccountIcon: React.FC<{ active?: boolean; className?: string }> = ({
  active,
  className = 'w-[22px] h-[22px]',
}) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle
      cx="12"
      cy="8.25"
      r="3.5"
      fill={active ? 'currentColor' : 'none'}
      fillOpacity={active ? 0.18 : 0}
      stroke="currentColor"
      strokeWidth={active ? 2.1 : 1.75}
    />
    <path
      d="M5 19.25c0-3.04 3.13-5.25 7-5.25s7 2.21 7 5.25"
      fill={active ? 'currentColor' : 'none'}
      fillOpacity={active ? 0.14 : 0}
      stroke="currentColor"
      strokeWidth={active ? 2.1 : 1.75}
      strokeLinecap="round"
    />
  </svg>
);

export const Navbar: React.FC<NavbarProps> = ({
  route,
  logoText,
  logoUrl,
  primaryColor,
  cartCount,
  orders = [],
  seenOrderSignatures = {},
  onMarkOrderNotifRead = () => {},
  onMarkAllOrderNotifsRead = () => {},
  onSelectOrderNotif = () => {},
  onNavigate,
}) => {
  const accent = primaryColor || '#0F4C46';
  const unreadOrderCount = orders.filter(
    (ord) => seenOrderSignatures[ord.id] !== getOrderNotificationSignature(ord)
  ).length;

  const navItems: {
    id: AppRoute;
    label: string;
    renderIcon: (active: boolean) => React.ReactNode;
  }[] = [
    {
      id: 'home',
      label: 'Beranda',
      renderIcon: (a) => <NavHomeIcon active={a} className="w-4 h-4" />,
    },
    {
      id: 'categories',
      label: 'Produk & Kategori',
      renderIcon: (a) => <NavCategoryIcon active={a} className="w-4 h-4" />,
    },
    {
      id: 'orders',
      label: 'Pesanan Saya',
      renderIcon: (a) => <NavOrderIcon active={a} className="w-4 h-4" />,
    },
    {
      id: 'account',
      label: 'Profil Saya',
      renderIcon: (a) => <NavAccountIcon active={a} className="w-4 h-4" />,
    },
  ];

  return (
    <>
      {/* Desktop Top Bar — Marketplace-New translucent white 3-zone contract */}
      <header className="hidden md:block fixed top-0 left-0 right-0 z-50 h-16 bg-white/95 backdrop-blur-md border-b border-zinc-200/90 no-print">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-6 px-6">
          {/* Zone 1: Brand logo & wordmark */}
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="inline-flex items-center gap-2.5 font-display text-xl font-bold tracking-tight text-zinc-900 hover:text-teal-800 transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
          >
            {logoUrl && logoUrl.trim() && (
              <img
                src={logoUrl.trim()}
                alt={logoText}
                className="w-8 h-8 rounded-lg object-contain border border-zinc-200 bg-white p-0.5 shrink-0"
              />
            )}
            <span>{logoText}</span>
          </button>

          {/* Zone 2: Concise single-line nav links */}
          <nav className="flex items-center gap-6 text-sm font-medium text-zinc-600">
            {navItems.map((item) => {
              const active =
                route === item.id ||
                (item.id === 'categories' && route === 'product');
              const badge = item.id === 'orders' ? unreadOrderCount : 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 py-1.5 transition-colors hover:text-zinc-900 ${
                    active
                      ? 'text-zinc-900 font-semibold underline underline-offset-8 decoration-teal-800 decoration-2'
                      : ''
                  }`}
                >
                  <span>{item.label}</span>
                  {badge > 0 && (
                    <span className="min-w-[18px] h-[18px] rounded-full bg-rose-700 px-1 text-[10px] font-mono font-semibold text-white flex items-center justify-center tabular-nums">
                      {badge > 99 ? '99+' : badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: PWA install + notification bell + Keranjang primary CTA */}
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton variant="header" />
            <BuyerOrderNotifications
              orders={orders}
              seenSignatures={seenOrderSignatures}
              accentColor={accent}
              variant="light"
              onMarkRead={onMarkOrderNotifRead}
              onMarkAllRead={onMarkAllOrderNotifsRead}
              onSelectOrder={onSelectOrderNotif}
              onViewAllOrders={() => onNavigate('orders')}
            />
            <button
              type="button"
              onClick={() => onNavigate('cart')}
              style={{ backgroundColor: accent }}
              className="inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-semibold text-white hover:opacity-95 transition-opacity whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <NavCartIcon active className="w-4 h-4 text-white" />
              <span>Keranjang</span>
              <span className="tabular-nums font-mono text-xs font-semibold text-white/95">
                ({cartCount})
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Fixed Bottom Navigation — Marketplace-New flat 5-col bar with top indicator */}
      <nav
        aria-label="Navigasi utama"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 pb-safe fixed-gpu bg-white/95 backdrop-blur-md border-t border-zinc-200/90 shadow-[0_-4px_18px_rgba(0,0,0,0.05)] select-none no-print"
      >
        <div className="grid grid-cols-5 h-[60px] max-w-xl mx-auto">
          {[
            {
              id: 'home' as AppRoute,
              label: 'Beranda',
              render: (a: boolean) => <NavHomeIcon active={a} className="w-[21px] h-[21px]" />,
            },
            {
              id: 'categories' as AppRoute,
              label: 'Produk',
              render: (a: boolean) => <NavCategoryIcon active={a} className="w-[21px] h-[21px]" />,
            },
            {
              id: 'cart' as AppRoute,
              label: 'Keranjang',
              badge: cartCount,
              render: (a: boolean) => <NavCartIcon active={a} className="w-[21px] h-[21px]" />,
            },
            {
              id: 'orders' as AppRoute,
              label: 'Pesanan',
              badge: unreadOrderCount,
              render: (a: boolean) => <NavOrderIcon active={a} className="w-[21px] h-[21px]" />,
            },
            {
              id: 'account' as AppRoute,
              label: 'Profil',
              render: (a: boolean) => <NavAccountIcon active={a} className="w-[21px] h-[21px]" />,
            },
          ].map((tab) => {
            const active =
              route === tab.id ||
              (tab.id === 'cart' && route === 'checkout') ||
              (tab.id === 'categories' && route === 'product');
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onNavigate(tab.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] px-1 transition-colors ${
                  active ? 'text-teal-800' : 'text-zinc-500 hover:text-zinc-800'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2.5px] rounded-b-full bg-teal-800"
                  />
                )}
                <div className="relative flex items-center justify-center">
                  {tab.render(active)}
                  {typeof tab.badge === 'number' && tab.badge > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[17px] h-[17px] rounded-full bg-rose-700 px-1 text-[10px] font-mono font-semibold text-white ring-2 ring-white flex items-center justify-center tabular-nums">
                      {tab.badge > 99 ? '99+' : tab.badge}
                    </span>
                  )}
                </div>
                <span
                  className={`text-[10.5px] leading-tight tracking-tight truncate max-w-full ${
                    active ? 'font-bold text-teal-900' : 'font-medium'
                  }`}
                >
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
