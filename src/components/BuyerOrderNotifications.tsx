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
            ? 'relative flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 hover:bg-white/25 text-white transition-colors'
            : 'relative min-w-[40px] min-h-[40px] inline-flex items-center justify-center p-2 text-zinc-700 hover:text-zinc-900 hover:bg-stone-100 rounded-xl transition-colors'
        }
      >
        <Bell className="w-[20px] h-[20px]" />
        {unreadCount > 0 && (
          <span
            className={`absolute top-1 right-1 min-w-[17px] h-[17px] rounded-full bg-rose-700 px-1 text-[10px] font-mono font-semibold text-white flex items-center justify-center tabular-nums ${
              variant === 'dark' ? 'ring-2 ring-[#0F4C46]' : 'ring-2 ring-white'
            }`}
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
            className="fixed inset-x-3 top-16 z-50 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 w-auto sm:w-96 rounded-2xl bg-white text-zinc-900 border border-zinc-200 shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-zinc-200 bg-stone-50">
              <div>
                <p className="font-display text-sm font-bold text-zinc-900">
                  Notifikasi Pesanan
                </p>
                <p className="text-[11px] text-zinc-500">
                  {sortedOrders.length > 0
                    ? `${sortedOrders.length} pesanan tercatat · ${unreadCount} belum dibaca`
                    : 'Pembaruan status semua pesanan Anda'}
                </p>
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-teal-800 hover:bg-teal-50 transition-colors shrink-0"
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
                <p className="text-xs font-semibold text-zinc-700">
                  Belum ada notifikasi pesanan
                </p>
                <p className="text-[11px] text-zinc-500">
                  Setiap pesanan baru maupun perubahan status dari toko akan muncul di sini.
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
                      className={`w-full text-left px-4 py-3 transition-colors hover:bg-stone-50 flex items-start gap-2.5 ${
                        isUnread ? 'bg-teal-50/50' : 'bg-white'
                      }`}
                    >
                      <span
                        className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${
                          isUnread ? 'bg-teal-800' : 'bg-zinc-200'
                        }`}
                      />
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-zinc-900 truncate">
                            {ord.order_number}
                          </span>
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold shrink-0 ${meta.colorClass}`}
                          >
                            {meta.label}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-600 line-clamp-2 leading-snug">
                          {latestHistoryNote || meta.description}
                        </p>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400">
                          <span>{formatTanggalID(ord.updated_at || ord.created_at)}</span>
                          <span className="font-mono font-semibold text-zinc-700 tabular-nums">
                            {formatRupiah(ord.total_cod_idr)}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="border-t border-zinc-200 bg-stone-50 px-4 py-2.5">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onViewAllOrders();
                }}
                style={{ color: accentColor || '#0F4C46' }}
                className="w-full inline-flex items-center justify-center gap-1 text-xs font-bold hover:underline py-1"
              >
                <span>Lihat Semua Pesanan</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
