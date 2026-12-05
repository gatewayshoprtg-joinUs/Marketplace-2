import React, { useEffect } from 'react';
import { Inbox, MessageCircle, X } from 'lucide-react';
import {
  ChatSenderRole,
  Order,
  Product,
  Profile,
} from '../types/marketplace';
import { ChatInboxPanel } from './ChatInboxPanel';

interface ChatPopupModalProps {
  isOpen: boolean;
  mode: 'inbox' | 'thread';
  onChangeMode: (mode: 'inbox' | 'thread') => void;
  viewerRole: ChatSenderRole;
  viewerName: string;
  buyerId?: string;
  buyerProfile?: Profile | null;
  storeName: string;
  accentColor: string;
  activeThreadId: string | null;
  orders?: Order[];
  products?: Product[];
  threadSyncRevision?: number;
  onSelectThread: (threadId: string | null) => void;
  onOpenOrder?: (orderId: string) => void;
  onUnreadCountChanged?: () => void;
  onClose: () => void;
}

export const ChatPopupModal: React.FC<ChatPopupModalProps> = ({
  isOpen,
  mode,
  onChangeMode,
  viewerRole,
  viewerName,
  buyerId,
  buyerProfile,
  storeName,
  accentColor,
  activeThreadId,
  orders,
  products,
  threadSyncRevision,
  onSelectThread,
  onOpenOrder,
  onUnreadCountChanged,
  onClose,
}) => {
  const accent = accentColor || '#356B65';

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isInbox = mode === 'inbox';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={
        isInbox
          ? 'Inbox Pesan'
          : viewerRole === 'buyer'
          ? 'Chat Penjual'
          : 'Chat Pembeli'
      }
    >
      <div
        className="fixed inset-0 bg-zinc-950/50 backdrop-blur-[2px]"
        onClick={onClose}
      />

      <div
        className={`relative z-10 w-full bg-white shadow-2xl border border-zinc-200 overflow-hidden flex flex-col rounded-t-3xl sm:rounded-2xl ${
          isInbox
            ? 'sm:max-w-4xl h-[90dvh] sm:h-[min(680px,88dvh)]'
            : 'sm:max-w-lg h-[86dvh] sm:h-[min(620px,84dvh)]'
        }`}
      >
        {/* Modal Top Bar */}
        <div
          className="px-4 py-3 text-white flex items-center justify-between gap-3 shrink-0"
          style={{ backgroundColor: accent }}
        >
          <div className="flex items-center gap-2 min-w-0">
            {isInbox ? (
              <Inbox className="w-4 h-4 shrink-0" />
            ) : (
              <MessageCircle className="w-4 h-4 shrink-0" />
            )}
            <span className="font-display text-sm font-bold truncate">
              {isInbox
                ? viewerRole === 'buyer'
                  ? `Inbox Pesan · ${storeName}`
                  : 'Inbox Pesan Pembeli'
                : viewerRole === 'buyer'
                ? `Chat Penjual · ${storeName}`
                : 'Chat Langsung dengan Pembeli'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {!isInbox && (
              <button
                type="button"
                onClick={() => onChangeMode('inbox')}
                className="rounded-lg bg-white/15 hover:bg-white/25 px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors min-h-[36px] whitespace-nowrap"
              >
                Semua Inbox
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup jendela chat"
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/15 hover:bg-white/25 text-white transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 flex flex-col">
          <ChatInboxPanel
            isOpen={isOpen}
            viewerRole={viewerRole}
            viewerName={viewerName}
            buyerId={buyerId}
            buyerProfile={buyerProfile}
            storeName={storeName}
            accentColor={accent}
            activeThreadId={activeThreadId}
            orders={orders}
            products={products}
            threadSyncRevision={threadSyncRevision}
            onSelectThread={onSelectThread}
            onOpenOrder={onOpenOrder}
            onUnreadCountChanged={onUnreadCountChanged}
            mode={mode}
            onSwitchToInbox={() => onChangeMode('inbox')}
            onClose={onClose}
          />
        </div>
      </div>
    </div>
  );
};
