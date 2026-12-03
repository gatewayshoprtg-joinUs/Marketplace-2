import React from 'react';
import { MessageCircle } from 'lucide-react';
import { Order } from '../types/marketplace';
import { PWAInstallButton } from './PWAInstallButton';
import { StoreLogo } from './StoreLogo';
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
  | 'login'
  | 'admin';

interface NavbarProps {
  route: AppRoute;
  logoText: string;
  logoUrl?: string;
  primaryColor: string;
  cartCount: number;
  unreadChatCount?: number;
  orders?: Order[];
  seenOrderSignatures?: Record<string, string>;
  onMarkOrderNotifRead?: (order: Order) => void;
  onMarkAllOrderNotifsRead?: () => void;
  onSelectOrderNotif?: (order: Order) => void;
  onOpenInbox?: () => void;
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
  unreadChatCount = 0,
  orders = [],
  seenOrderSignatures = {},
  onMarkOrderNotifRead = () => {},
  onMarkAllOrderNotifsRead = () => {},
  onSelectOrderNotif = () => {},
  onOpenInbox,
  onNavigate,
}) => {
  const accent = primaryColor || '#0F4C46';
  const unreadOrderCount = orders.filter(
    (ord) => seenOrderSignatures[ord.id] !== getOrderNotificationSignature(ord)
  ).length;

  const desktopItems: {
    id: AppRoute;
    label: string;
    renderIcon: (active: boolean) => React.ReactNode;
  }[] = [
    { id: 'home', label: 'Beranda', renderIcon: (a) => <NavHomeIcon active={a} className="w-[18px] h-[18px]" /> },
    { id: 'categories', label: 'Produk', renderIcon: (a) => <NavCategoryIcon active={a} className="w-[18px] h-[18px]" /> },
    { id: 'orders', label: 'Pesanan', renderIcon: (a) => <NavOrderIcon active={a} className="w-[18px] h-[18px]" /> },
    { id: 'account', label: 'Profil', renderIcon: (a) => <NavAccountIcon active={a} className="w-[18px] h-[18px]" /> },
  ];

  const mobileTabs: {
    id: AppRoute;
    label: string;
    badge?: number;
    render: (a: boolean) => React.ReactNode;
  }[] = [
    { id: 'home', label: 'Beranda', render: (a) => <NavHomeIcon active={a} className="w-[22px] h-[22px]" /> },
    { id: 'categories', label: 'Produk', render: (a) => <NavCategoryIcon active={a} className="w-[22px] h-[22px]" /> },
    { id: 'cart', label: 'Keranjang', badge: cartCount, render: (a) => <NavCartIcon active={a} className="w-[22px] h-[22px]" /> },
    { id: 'orders', label: 'Pesanan', badge: unreadOrderCount, render: (a) => <NavOrderIcon active={a} className="w-[22px] h-[22px]" /> },
    { id: 'account', label: 'Profil', render: (a) => <NavAccountIcon active={a} className="w-[22px] h-[22px]" /> },
  ];

  return (
    <>
      {/* ============ Desktop & Tablet: bilah atas ============ */}
      <header className="hidden md:block fixed top-0 left-0 right-0 z-50 h-16 bg-white/90 backdrop-blur-lg border-b border-black/[0.06] shadow-[0_2px_10px_-4px_rgba(16,24,40,0.08)] no-print">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-2.5 lg:gap-6 px-4 lg:px-6">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            aria-label={`${logoText} — ke Beranda`}
            className="inline-flex min-h-[44px] min-w-0 max-w-[165px] lg:max-w-[230px] xl:max-w-none shrink items-center gap-2 lg:gap-2.5 whitespace-nowrap font-display text-base lg:text-lg font-bold tracking-tight text-zinc-900 transition-opacity duration-150 hover:opacity-80"
          >
            <StoreLogo size="md" logoUrl={logoUrl} logoText={logoText} primaryColor={accent} className="shrink-0" />
            <span className="truncate">{logoText}</span>
          </button>

          <nav aria-label="Navigasi utama" className="flex shrink-0 items-center gap-0.5 lg:gap-1 rounded-full bg-black/[0.04] p-1 text-xs lg:text-sm font-semibold text-zinc-600">
            {desktopItems.map((item) => {
              const active =
                route === item.id || (item.id === 'categories' && route === 'product');
              const badge = item.id === 'orders' ? unreadOrderCount : 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`relative inline-flex min-h-[40px] items-center gap-1.5 lg:gap-2 whitespace-nowrap rounded-full px-3 lg:px-4 py-1.5 transition-all duration-150 ${
                    active
                      ? 'bg-white text-brand-deep shadow-xs'
                      : 'hover:bg-white/60 hover:text-zinc-900'
                  }`}
                >
                  {item.renderIcon(active)}
                  <span>{item.label}</span>
                  {badge > 0 && (
                    <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-600 px-1 text-[11px] font-bold text-white tabular-nums">
                      {badge > 99 ? '99+' : badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 lg:gap-2">
            <PWAInstallButton variant="header" />
            {onOpenInbox && (
              <button
                type="button"
                onClick={onOpenInbox}
                aria-label={`Inbox Pesan${unreadChatCount > 0 ? `, ${unreadChatCount} pesan baru` : ''}`}
                title="Inbox Pesan Penjual"
                className="relative after:absolute after:-inset-0.5 flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-700 hover:bg-stone-100 active:scale-95 transition-all duration-150"
              >
                <MessageCircle className="w-5 h-5" />
                {unreadChatCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-600 px-1 text-[11px] font-bold text-white ring-2 ring-white tabular-nums">
                    {unreadChatCount > 99 ? '99+' : unreadChatCount}
                  </span>
                )}
              </button>
            )}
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
            {(() => {
              const isCartActive = route === 'cart' || route === 'checkout';
              return (
                <button
                  type="button"
                  onClick={() => onNavigate('cart')}
                  aria-current={isCartActive ? 'page' : undefined}
                  aria-label={`Keranjang, ${cartCount} barang`}
                  className={`relative inline-flex min-h-[44px] items-center gap-1.5 lg:gap-2 whitespace-nowrap rounded-full py-1.5 pl-3.5 pr-2.5 lg:pl-4 lg:pr-3 text-sm font-semibold transition-all duration-150 active:scale-[0.98] ${
                    isCartActive
                      ? 'bg-brand-grad text-white shadow-brand'
                      : 'border border-zinc-200 bg-white text-zinc-700 hover:bg-stone-100 hover:text-zinc-900'
                  }`}
                >
                  <NavCartIcon
                    active={isCartActive}
                    className={`h-[18px] w-[18px] ${isCartActive ? 'text-white' : ''}`}
                  />
                  <span className="hidden lg:inline">Keranjang</span>
                  <span
                    className={`flex h-6 min-w-[24px] items-center justify-center rounded-full px-1.5 text-xs font-bold tabular-nums ${
                      isCartActive
                        ? 'bg-white text-brand-deep'
                        : cartCount > 0
                        ? 'bg-rose-600 text-white'
                        : 'bg-zinc-100 text-zinc-600'
                    }`}
                  >
                    {cartCount}
                  </span>
                </button>
              );
            })()}
          </div>
        </div>
      </header>

      {/* ============ Mobile: bilah bawah melayang ============ */}
      <nav
        aria-label="Navigasi utama"
        className="md:hidden fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.55rem,env(safe-area-inset-bottom))] pt-1 select-none no-print pointer-events-none"
      >
        <div className="glass pointer-events-auto mx-auto grid h-[62px] max-w-md grid-cols-5 items-center rounded-[1.4rem] px-1.5 shadow-[0_18px_40px_-14px_rgba(13,36,33,0.45)]">
          {mobileTabs.map((tab) => {
            const active =
              route === tab.id ||
              (tab.id === 'cart' && route === 'checkout') ||
              (tab.id === 'categories' && route === 'product');
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onNavigate(tab.id)}
                aria-current={active ? 'page' : undefined}
                className="relative flex h-full flex-col items-center justify-center gap-0.5 rounded-2xl px-1 transition-colors"
              >
                <span
                  className={`relative flex h-8 w-12 items-center justify-center rounded-full transition-all duration-300 ${
                    active ? 'bg-brand-grad text-white shadow-brand' : 'text-zinc-500'
                  }`}
                >
                  {tab.render(active)}
                  {typeof tab.badge === 'number' && tab.badge > 0 && (
                    <span
                      key={tab.badge}
                      className="absolute -right-0.5 -top-1 flex h-[17px] min-w-[17px] animate-bump items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[10px] font-semibold text-white ring-2 ring-white tabular-nums"
                    >
                      {tab.badge > 99 ? '99+' : tab.badge}
                    </span>
                  )}
                </span>
                <span
                  className={`max-w-full truncate text-[10.5px] leading-tight tracking-tight ${
                    active ? 'font-bold text-brand-deep' : 'font-medium text-zinc-500'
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
