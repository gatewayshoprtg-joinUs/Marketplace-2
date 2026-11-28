import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, CheckCheck, ChevronRight, PackageCheck } from 'lucide-react';
import { Order } from '../types/marketplace';
import { ORDER_STATUS_META, formatRupiah, formatTanggalID } from '../lib/format';

export function getOrderNotificationSignature(order: Order): string {
  return `${order.status}|${order.shipping_status}|${order.updated_at}`;
}

interface BuyerOrderNotificationsProps {
  orders: Order[];
  seenSignatures: Record<string, string>;
  accentColor: string;
  onMarkRead: (order: Order) => void;
  onMarkAllRead: () => void;
  onSelectOrder: (order: Order) => void;
  onViewAllOrders: () => void;
}

export const BuyerOrderNotifications: React.FC<BuyerOrderNotificationsProps> = ({
  orders,
  seenSignatures,
  accentColor,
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
        className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 hover:bg-white/25 text-white transition-colors"
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span
            style={{ borderColor: accentColor || '#EA580C' }}
            className="absolute -top-1 -right-1 min-w-[18px] h-[18px] rounded-full bg-slate-900 border-2 px-1 text-[10px] font-bold text-white flex items-center justify-center tabular-nums"
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-40 bg-slate-900/20 sm:bg-transparent"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-label="Notifikasi Pesanan"
            className="fixed inset-x-3 top-16 z-50 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 w-auto sm:w-96 rounded-2xl bg-white text-slate-900 border border-slate-200 shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-100 bg-slate-50/70">
              <div>
                <p className="text-sm font-bold text-slate-900">
                  Notifikasi Pesanan
                </p>
                <p className="text-[11px] text-slate-500">
                  {sortedOrders.length > 0
                    ? `${sortedOrders.length} pesanan tercatat · ${unreadCount} belum dibaca`
                    : 'Pembaruan status semua pesanan Anda'}
                </p>
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-200/70 transition-colors shrink-0"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Tandai dibaca</span>
                </button>
              )}
            </div>

            {sortedOrders.length === 0 ? (
              <div className="p-6 text-center space-y-2">
                <PackageCheck className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-xs font-semibold text-slate-700">
                  Belum ada notifikasi pesanan
                </p>
                <p className="text-[11px] text-slate-500">
                  Setiap pesanan baru maupun perubahan status dari toko akan muncul di sini.
                </p>
              </div>
            ) : (
              <div className="max-h-[60vh] overflow-y-auto divide-y divide-slate-100">
                {sortedOrders.map((ord) => {
                  const meta = ORDER_STATUS_META[ord.status] || {
                    label: ord.status,
                    description: 'Pembaruan status pesanan.',
                    colorClass: 'text-slate-700 bg-slate-100 border-slate-200',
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
                      className={`w-full text-left px-4 py-3 transition-colors hover:bg-slate-50 flex items-start gap-2.5 ${
                        isUnread ? 'bg-orange-50/45' : 'bg-white'
                      }`}
                    >
                      <span
                        className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${
                          isUnread ? 'bg-[#EA580C]' : 'bg-slate-200'
                        }`}
                      />
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-bold text-slate-900 truncate">
                            {ord.order_number}
                          </span>
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold shrink-0 ${meta.colorClass}`}
                          >
                            {meta.label}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 line-clamp-2 leading-snug">
                          {latestHistoryNote || meta.description}
                        </p>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                          <span>{formatTanggalID(ord.updated_at || ord.created_at)}</span>
                          <span className="font-mono font-semibold text-slate-700 tabular-nums">
                            {formatRupiah(ord.total_cod_idr)}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-2.5">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onViewAllOrders();
                }}
                style={{ color: accentColor || '#EA580C' }}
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
