import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, CheckCheck, ChevronRight, PackageCheck } from 'lucide-react';
import { Order } from '../types/marketplace';
import { ORDER_STATUS_META, formatRupiah, formatTanggalID } from '../lib/format';
import { NotificationPermissionControl } from './NotificationPermissionControl';

export function getOrderNotificationSignature(order: Order): string {
  return `${order.status}|${order.shipping_status}|${order.updated_at}`;
}

interface BuyerOrderNotificationsProps {
  orders: Order[];
  seenSignatures: Record<string, string>;
  accentColor: string;
  variant?: 'light' | 'dark';
  onMarkRead: (order: Order) => void;
  onMarkAllRead: () => void;
  onSelectOrder: (order: Order) => void;
  onViewAllOrders: () => void;
}

export const BuyerOrderNotifications: React.FC<BuyerOrderNotificationsProps> = ({
  orders,
  seenSignatures,
  accentColor,
  variant = 'light',
  onMarkRead,
  onMarkAllRead,
  onSelectOrder,
  onViewAllOrders,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const sortedOrders = useMemo(
    () =>
      [...orders].sort(
        (a, b) =>
          new Date(b.updated_at || b.created_at).getTime() -
          new Date(a.updated_at || a.created_at).getTime()
      ),
    [orders]
  );

  const unreadCount = useMemo(
    () =>
      sortedOrders.filter(
        (ord) => seenSignatures[ord.id] !== getOrderNotificationSignature(ord)
      ).length,
    [sortedOrders, seenSignatures]
  );

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Notifikasi pesanan (${unreadCount} belum dibaca)`}
        aria-expanded={open}
        className={
          variant === 'dark'
            ? 'relative after:absolute after:-inset-0.5 flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 hover:bg-white/25 text-white transition-colors duration-150'
            : 'relative after:absolute after:-inset-0.5 h-10 w-10 inline-flex items-center justify-center p-2 text-zinc-700 hover:text-zinc-900 hover:bg-stone-100 rounded-xl transition-colors duration-150'
        }
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span
            className="absolute top-0.5 right-0.5 min-w-[17px] h-[17px] rounded-full bg-rose-600 px-1 text-[11px] font-bold leading-none text-white flex items-center justify-center tabular-nums ring-2"
            style={{
              ['--tw-ring-color' as string]:
                variant === 'dark' ? accentColor || 'var(--brand)' : '#ffffff',
            }}
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-40 bg-zinc-950/20 sm:bg-transparent"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-label="Notifikasi Pesanan"
            className="fixed inset-x-4 top-16 z-50 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 w-auto sm:w-96 rounded-2xl bg-white text-zinc-900 border border-zinc-200 shadow-lift overflow-hidden"
          >
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-zinc-200 bg-stone-50">
              <div>
                <p className="font-display text-[15px] font-semibold text-zinc-900">
                  Notifikasi Pesanan
                </p>
                <p className="text-[11px] text-zinc-500">
                  {sortedOrders.length > 0
                    ? `${sortedOrders.length} pesanan · ${unreadCount} belum dibaca`
                    : 'Pembaruan status semua pesanan Anda'}
                </p>
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-lg px-2.5 py-1.5 text-[12px] font-semibold text-brand-deep hover:bg-brand-soft transition-colors duration-150 shrink-0"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Tandai dibaca</span>
                </button>
              )}
            </div>

            <NotificationPermissionControl
              role="buyer"
              variant="popover-strip"
              accentColor={accentColor}
            />

            {sortedOrders.length === 0 ? (
              <div className="p-6 text-center space-y-2">
                <PackageCheck className="w-8 h-8 text-zinc-300 mx-auto" />
                <p className="text-[14px] font-semibold text-zinc-700">
                  Belum ada notifikasi pesanan
                </p>
                <p className="text-[13px] text-zinc-500">
                  Pembaruan status pesanan Anda akan muncul di sini.
                </p>
              </div>
            ) : (
              <div className="max-h-[60vh] overflow-y-auto divide-y divide-zinc-100">
                {sortedOrders.map((ord) => {
                  const meta = ORDER_STATUS_META[ord.status] || {
                    label: ord.status,
                    description: 'Pembaruan status pesanan.',
                    colorClass: 'text-zinc-700 bg-stone-100 border-zinc-200',
                  };
                  const isUnread =
                    seenSignatures[ord.id] !== getOrderNotificationSignature(ord);
                  const latestHistoryNote =
                    ord.history && ord.history.length > 0
                      ? ord.history[ord.history.length - 1].note
                      : '';
                  return (
                    <button
                      key={ord.id}
                      type="button"
                      onClick={() => {
                        onMarkRead(ord);
                        setOpen(false);
                        onSelectOrder(ord);
                      }}
                      className={`w-full text-left px-4 py-3 transition-colors duration-150 hover:bg-stone-50 flex items-start gap-2.5 ${
                        isUnread ? 'bg-brand-soft/60' : 'bg-white'
                      }`}
                    >
                      <span
                        className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${
                          isUnread ? 'bg-[var(--brand)]' : 'bg-zinc-200'
                        }`}
                      />
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13px] font-semibold text-zinc-900 truncate tabular-nums">
                            {ord.order_number}
                          </span>
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold shrink-0 ${meta.colorClass}`}
                          >
                            {meta.label}
                          </span>
                        </div>
                        <p className="text-[13px] text-zinc-600 line-clamp-2 leading-snug">
                          {latestHistoryNote || meta.description}
                        </p>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500">
                          <span>{formatTanggalID(ord.updated_at || ord.created_at)}</span>
                          <span className="font-bold text-zinc-800 tabular-nums">
                            {formatRupiah(ord.total_cod_idr)}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="border-t border-zinc-200 bg-stone-50 px-4 py-2">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onViewAllOrders();
                }}
                style={{ color: accentColor || 'var(--brand)' }}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-1 text-[13px] font-bold hover:underline"
              >
                <span>Lihat Semua Pesanan</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
