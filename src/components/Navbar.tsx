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
  const accent = primaryColor || '#EA580C';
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
      label: 'Kategori',
      renderIcon: (a) => <NavCategoryIcon active={a} className="w-4 h-4" />,
    },
    {
      id: 'orders',
      label: 'Pesanan',
      renderIcon: (a) => <NavOrderIcon active={a} className="w-4 h-4" />,
    },
    {
      id: 'account',
      label: 'Akun',
      renderIcon: (a) => <NavAccountIcon active={a} className="w-4 h-4" />,
    },
  ];

  return (
    <>
      {/* Desktop Top Bar — 3-zone contract */}
      <header
        style={{ backgroundColor: accent }}
        className="hidden md:block sticky top-0 z-30 h-[68px] text-white border-b border-white/10"
      >
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-8 px-6">
          {/* Zone 1: Brand logo & wordmark */}
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="inline-flex items-center gap-2.5 font-display text-xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            {logoUrl && logoUrl.trim() && (
              <img
                src={logoUrl.trim()}
                alt={logoText}
                className="w-8 h-8 rounded-lg object-contain bg-white p-0.5 shrink-0"
              />
            )}
            <span>{logoText}</span>
          </button>

          {/* Zone 2: Concise single-line nav links */}
          <nav className="flex items-center gap-6 text-sm font-medium text-white/90">
            {navItems.map((item) => {
              const active = route === item.id;
              const badge = item.id === 'orders' ? unreadOrderCount : 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 py-1.5 transition-colors hover:text-white ${
                    active ? 'text-white underline underline-offset-8 decoration-2 font-semibold' : ''
                  }`}
                >
                  {item.renderIcon(active)}
                  <span>{item.label}</span>
                  {badge > 0 && (
                    <span className="min-w-[18px] h-[18px] rounded-full bg-slate-900 px-1 text-[10px] font-bold text-white flex items-center justify-center tabular-nums">
                      {badge > 99 ? '99+' : badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action (Keranjang) + order notification bell + optional PWA install */}
          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton variant="header" />
            <BuyerOrderNotifications
              orders={orders}
              seenSignatures={seenOrderSignatures}
              accentColor={accent}
              onMarkRead={onMarkOrderNotifRead}
              onMarkAllRead={onMarkAllOrderNotifsRead}
              onSelectOrder={onSelectOrderNotif}
              onViewAllOrders={() => onNavigate('orders')}
            />
            <button
              type="button"
              onClick={() => onNavigate('cart')}
              className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-sm font-bold text-slate-900 shadow-sm hover:bg-orange-50 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <span style={{ color: accent }}>
                <NavCartIcon active className="w-4 h-4" />
              </span>
              <span>Keranjang</span>
              <span
                style={{ color: accent }}
                className="tabular-nums font-mono text-xs font-bold"
              >
                ({cartCount})
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Fixed Bottom Navigation — Modern Duotone Touch Buttons */}
      <nav
        aria-label="Navigasi utama"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 rounded-t-2xl bg-white/95 backdrop-blur-md border-t border-slate-200/90 shadow-[0_-6px_24px_rgba(15,23,42,0.06)] pb-safe"
      >
        <div className="grid grid-cols-5 h-[64px] items-center px-1">
          {[
            {
              id: 'home' as AppRoute,
              label: 'Beranda',
              render: (a: boolean) => <NavHomeIcon active={a} />,
            },
            {
              id: 'categories' as AppRoute,
              label: 'Kategori',
              render: (a: boolean) => <NavCategoryIcon active={a} />,
            },
            {
              id: 'cart' as AppRoute,
              label: 'Keranjang',
              badge: cartCount,
              render: (a: boolean) => <NavCartIcon active={a} />,
            },
            {
              id: 'orders' as AppRoute,
              label: 'Pesanan',
              badge: unreadOrderCount,
              render: (a: boolean) => <NavOrderIcon active={a} />,
            },
            {
              id: 'account' as AppRoute,
              label: 'Akun',
              render: (a: boolean) => <NavAccountIcon active={a} />,
            },
          ].map((tab) => {
            const active =
              route === tab.id ||
              (tab.id === 'cart' && route === 'checkout');
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onNavigate(tab.id)}
                className="group relative flex min-w-0 flex-col items-center justify-center min-h-[48px] py-1 text-[10px] font-semibold tracking-tight transition-transform duration-150 active:scale-95"
                style={active ? { color: accent } : { color: '#64748B' }}
              >
                <div
                  className={`relative flex h-8 w-10 sm:w-12 items-center justify-center rounded-xl transition-colors duration-150 ${
                    active ? 'bg-orange-50' : 'group-hover:bg-slate-100/70'
                  }`}
                >
                  {tab.render(active)}
                  {typeof tab.badge === 'number' && tab.badge > 0 && (
                    <span
                      style={{ backgroundColor: accent }}
                      className="absolute -top-1 right-0.5 sm:right-1 min-w-[18px] h-[18px] rounded-full px-1 text-[10px] font-bold text-white ring-2 ring-white flex items-center justify-center tabular-nums"
                    >
                      {tab.badge > 99 ? '99+' : tab.badge}
                    </span>
                  )}
                </div>
                <span
                  className={`mt-0.5 truncate max-w-full px-0.5 leading-tight ${
                    active ? 'font-bold' : 'font-medium'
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
