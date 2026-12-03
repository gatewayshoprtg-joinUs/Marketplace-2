import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  ExternalLink,
  MessageCircle,
  MessageSquarePlus,
  Package,
  Search,
  Send,
  Store,
  User,
} from 'lucide-react';
import {
  ChatMessage,
  ChatOrderItemPreview,
  ChatSenderRole,
  ChatThread,
  Order,
  OrderStatus,
  Product,
  Profile,
} from '../types/marketplace';
import {
  getOrCreateGeneralBuyerThread,
  listChatThreads,
  markChatThreadRead,
  sendChatMessage,
  subscribeChatUpdates,
} from '../lib/chatStore';
import {
  ORDER_STATUS_META,
  formatRupiah,
  formatTanggalID,
} from '../lib/format';

interface ChatInboxPanelProps {
  viewerRole: ChatSenderRole;
  viewerName: string;
  buyerId?: string;
  buyerProfile?: Profile | null;
  storeName: string;
  accentColor: string;
  activeThreadId: string | null;
  orders?: Order[];
  products?: Product[];
  onSelectThread: (threadId: string | null) => void;
  onOpenOrder?: (orderId: string) => void;
  mode?: 'inbox' | 'thread';
  onSwitchToInbox?: () => void;
  onClose?: () => void;
}

const BUYER_QUICK_REPLIES = [
  'Apakah barang pesanan saya masih lengkap stoknya?',
  'Kira-kira kapan kurir berangkat mengantar?',
  'Tolong kabari saya saat kurir sudah di jalan ya.',
];

const ADMIN_QUICK_REPLIES = [
  'Halo Kak, pesanan sedang kami siapkan ya.',
  'Kurir kami sedang menuju alamat Anda sekarang.',
  'Terima kasih sudah berbelanja COD bersama kami!',
];

const formatShortTime = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) {
    return date.toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return date.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
  });
};

const formatBubbleTime = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });
};

const isMessageReadByRecipient = (
  msg: ChatMessage,
  thread: ChatThread,
  index: number
): boolean => {
  if (typeof msg.is_read === 'boolean') return msg.is_read;
  const unreadForRecipient =
    msg.sender_role === 'admin'
      ? thread.unread_for_buyer
      : thread.unread_for_admin;
  if (unreadForRecipient <= 0) return true;
  let newerFromSameSender = 0;
  for (let i = index + 1; i < thread.messages.length; i++) {
    if (thread.messages[i].sender_role === msg.sender_role) {
      newerFromSameSender += 1;
    }
  }
  return newerFromSameSender >= unreadForRecipient;
};

interface OrderProductThumbProps {
  src?: string;
  alt: string;
  sizeClass?: string;
}

const OrderProductThumb: React.FC<OrderProductThumbProps> = ({
  src,
  alt,
  sizeClass = 'h-10 w-10 rounded-lg',
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`${sizeClass} border border-zinc-200 bg-stone-100 flex items-center justify-center text-zinc-400 shrink-0`}
      >
        <Package className="w-4 h-4" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className={`${sizeClass} border border-zinc-200 bg-stone-100 object-cover shrink-0`}
    />
  );
};

export const ChatInboxPanel: React.FC<ChatInboxPanelProps> = ({
  viewerRole,
  viewerName,
  buyerId,
  buyerProfile,
  storeName,
  accentColor,
  activeThreadId,
  orders,
  products,
  onSelectThread,
  onOpenOrder,
  mode = 'inbox',
  onSwitchToInbox,
}) => {
  const accent = accentColor || '#356B65';
  const [threads, setThreads] = useState<ChatThread[]>(() =>
    listChatThreads(viewerRole, buyerId)
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [filterUnreadOnly, setFilterUnreadOnly] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [mobileShowConversation, setMobileShowConversation] = useState(
    Boolean(activeThreadId)
  );

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const sync = () => {
      setThreads(listChatThreads(viewerRole, buyerId));
    };
    sync();
    return subscribeChatUpdates(sync);
  }, [viewerRole, buyerId]);

  useEffect(() => {
    if (activeThreadId) {
      setMobileShowConversation(true);
    }
  }, [activeThreadId]);

  const productImageById = useMemo(() => {
    const map = new Map<string, string>();
    (products || []).forEach((p) => {
      if (p.id && p.image_url) {
        map.set(p.id, p.image_url);
      }
    });
    return map;
  }, [products]);

  const orderByIdOrNumber = useMemo(() => {
    const map = new Map<string, Order>();
    (orders || []).forEach((ord) => {
      if (ord.id) map.set(ord.id, ord);
      if (ord.order_number) map.set(ord.order_number, ord);
    });
    return map;
  }, [orders]);

  const resolveThreadOrderMeta = (
    thread: ChatThread
  ): {
    items: ChatOrderItemPreview[];
    totalIdr?: number;
    status?: OrderStatus;
  } => {
    const matchedOrder =
      (thread.order_id && orderByIdOrNumber.get(thread.order_id)) ||
      (thread.order_number && orderByIdOrNumber.get(thread.order_number)) ||
      undefined;

    const rawItems: ChatOrderItemPreview[] =
      matchedOrder && matchedOrder.items && matchedOrder.items.length > 0
        ? matchedOrder.items.map((item) => ({
            product_id: item.product_id,
            product_name: item.product_name_snapshot,
            variant_name: item.variant_name_snapshot,
            quantity: item.quantity,
            unit: item.unit_snapshot,
            price_idr: item.price_idr_snapshot,
            image_url:
              item.product_image_snapshot ||
              productImageById.get(item.product_id) ||
              '',
          }))
        : (thread.order_items || []).map((item) => ({
            ...item,
            image_url:
              item.image_url || productImageById.get(item.product_id) || '',
          }));

    return {
      items: rawItems,
      totalIdr: matchedOrder?.total_cod_idr ?? thread.order_total_idr,
      status: matchedOrder?.status ?? thread.order_status,
    };
  };

  const activeThread = useMemo(() => {
    if (activeThreadId) {
      return threads.find((t) => t.id === activeThreadId) || null;
    }
    if (mode === 'inbox' && threads.length > 0) {
      return threads[0];
    }
    return null;
  }, [threads, activeThreadId, mode]);

  // Tandai pesan sudah dibaca saat thread dibuka atau ada pesan masuk baru
  useEffect(() => {
    if (!activeThread) return;
    const unread =
      viewerRole === 'buyer'
        ? activeThread.unread_for_buyer
        : activeThread.unread_for_admin;
    const hasUnreadCounterpartyMsg = activeThread.messages.some(
      (m) => m.sender_role !== viewerRole && m.is_read !== true
    );
    if (unread > 0 || hasUnreadCounterpartyMsg) {
      markChatThreadRead(activeThread.id, viewerRole);
    }
  }, [
    activeThread?.id,
    activeThread?.unread_for_buyer,
    activeThread?.unread_for_admin,
    activeThread?.messages.length,
    viewerRole,
  ]);

  // Gulir otomatis ke pesan terbaru
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeThread?.id, activeThread?.messages.length]);

  const totalUnread = useMemo(
    () =>
      threads.reduce(
        (sum, t) =>
          sum +
          (viewerRole === 'buyer' ? t.unread_for_buyer : t.unread_for_admin),
        0
      ),
    [threads, viewerRole]
  );

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return threads.filter((t) => {
      const unread =
        viewerRole === 'buyer' ? t.unread_for_buyer : t.unread_for_admin;
      if (filterUnreadOnly && unread === 0) return false;
      if (!q) return true;
      const meta = resolveThreadOrderMeta(t);
      const itemMatch = meta.items.some((item) =>
        item.product_name.toLowerCase().includes(q)
      );
      return (
        itemMatch ||
        t.buyer_name.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        (t.order_number || '').toLowerCase().includes(q) ||
        t.last_message_text.toLowerCase().includes(q)
      );
    });
  }, [
    threads,
    viewerRole,
    filterUnreadOnly,
    searchQuery,
    orderByIdOrNumber,
    productImageById,
  ]);

  const handleSend = (textToSend?: string) => {
    if (!activeThread) return;
    const content = (textToSend ?? draftText).trim();
    if (!content) return;

    sendChatMessage(activeThread.id, viewerRole, viewerName, content);
    if (textToSend === undefined) {
      setDraftText('');
    }
    inputRef.current?.focus();
  };

  const handleStartGeneralChat = () => {
    if (!buyerProfile) return;
    const thread = getOrCreateGeneralBuyerThread(buyerProfile);
    setThreads(listChatThreads(viewerRole, buyerId));
    onSelectThread(thread.id);
    setMobileShowConversation(true);
  };

  const quickReplies =
    viewerRole === 'buyer' ? BUYER_QUICK_REPLIES : ADMIN_QUICK_REPLIES;
  const isSingleThreadMode = mode === 'thread';

  const renderThreadList = () => (
    <div className="flex flex-col h-full bg-stone-50/70 border-r border-zinc-200 min-h-0">
      <div className="p-3.5 border-b border-zinc-200 bg-white space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-bold text-zinc-900">
              {viewerRole === 'admin' ? 'Inbox Pembeli' : 'Inbox Pesan'}
            </h3>
            <p className="text-[11px] text-zinc-500">
              {totalUnread > 0
                ? `${totalUnread} pesan belum dibaca`
                : `${threads.length} percakapan aktif`}
            </p>
          </div>
          {viewerRole === 'buyer' && buyerProfile && (
            <button
              type="button"
              onClick={handleStartGeneralChat}
              style={{ color: accent, borderColor: `${accent}44` }}
              className="inline-flex items-center gap-1.5 rounded-lg border bg-white px-2.5 py-1.5 text-[11px] font-semibold hover:bg-stone-50 transition-colors whitespace-nowrap shrink-0 min-h-[34px]"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              <span>Tanya Penjual</span>
            </button>
          )}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              viewerRole === 'admin'
                ? 'Cari pembeli, produk, atau pesanan...'
                : 'Cari produk, pesan, atau pesanan...'
            }
            className="w-full h-11 rounded-xl border border-zinc-200 bg-stone-50 pl-8 pr-3 text-[13px] text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:border-[var(--brand)] focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-xl bg-stone-200/70 p-0.5 text-[12px] font-semibold">
          <button
            type="button"
            onClick={() => setFilterUnreadOnly(false)}
            className={`min-h-[38px] rounded-lg py-1.5 transition-colors duration-150 ${
              !filterUnreadOnly
                ? 'bg-white text-zinc-900 shadow-xs'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            Semua ({threads.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterUnreadOnly(true)}
            className={`min-h-[38px] rounded-lg py-1.5 transition-colors duration-150 ${
              filterUnreadOnly
                ? 'bg-white text-zinc-900 shadow-xs'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            Belum Dibaca ({totalUnread > 0 ? totalUnread : 0})
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-zinc-100">
        {filteredThreads.length === 0 ? (
          <div className="p-6 text-center space-y-2">
            <MessageCircle className="w-8 h-8 text-zinc-300 mx-auto" />
            <p className="text-xs font-semibold text-zinc-700">
              {filterUnreadOnly
                ? 'Semua pesan sudah dibaca'
                : 'Belum ada percakapan'}
            </p>
            <p className="text-[11px] text-zinc-500">
              {viewerRole === 'buyer'
                ? 'Klik "Chat Penjual" di pesanan Anda atau "Tanya Penjual" untuk mulai mengobrol.'
                : 'Percakapan dari pembeli atau tombol Chat Pembeli di pesanan akan muncul di sini.'}
            </p>
          </div>
        ) : (
          filteredThreads.map((t) => {
            const isSelected = activeThread?.id === t.id;
            const unread =
              viewerRole === 'buyer'
                ? t.unread_for_buyer
                : t.unread_for_admin;
            const title =
              viewerRole === 'buyer' ? storeName : t.buyer_name || 'Pembeli';
            const orderMeta = resolveThreadOrderMeta(t);
            const firstItem = orderMeta.items[0];
            const isLastFromMe =
              t.last_sender_role === viewerRole && t.messages.length > 0;
            const lastMsgIdx = t.messages.length - 1;
            const lastMsgRead =
              isLastFromMe && lastMsgIdx >= 0
                ? isMessageReadByRecipient(
                    t.messages[lastMsgIdx],
                    t,
                    lastMsgIdx
                  )
                : false;

            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  onSelectThread(t.id);
                  setMobileShowConversation(true);
                }}
                className={`w-full text-left px-3.5 py-3 transition-colors flex items-start gap-2.5 ${
                  isSelected
                    ? 'bg-white border-l-2'
                    : 'hover:bg-white/80 border-l-2 border-l-transparent'
                }`}
                style={isSelected ? { borderLeftColor: accent } : undefined}
              >
                {firstItem ? (
                  <div className="relative shrink-0 mt-0.5">
                    <OrderProductThumb
                      src={firstItem.image_url}
                      alt={firstItem.product_name}
                      sizeClass="h-10 w-10 rounded-xl"
                    />
                    {orderMeta.items.length > 1 && (
                      <span className="absolute -bottom-1 -right-1 rounded-md bg-zinc-900 text-white px-1 py-0.5 text-[11px] font-bold leading-none border border-white tabular-nums">
                        +{orderMeta.items.length - 1}
                      </span>
                    )}
                  </div>
                ) : (
                  <div
                    className="h-10 w-10 rounded-full flex items-center justify-center shrink-0 text-white text-[13px] font-bold mt-0.5"
                    style={{
                      backgroundColor:
                        viewerRole === 'buyer' ? accent : '#3F3F46',
                    }}
                  >
                    {viewerRole === 'buyer' ? (
                      <Store className="w-4 h-4" />
                    ) : (
                      <User className="w-4 h-4" />
                    )}
                  </div>
                )}

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-[13px] truncate ${
                        unread > 0
                          ? 'font-bold text-zinc-950'
                          : 'font-semibold text-zinc-900'
                      }`}
                    >
                      {title}
                    </span>
                    <span className="text-[11px] text-zinc-400 shrink-0 tabular-nums">
                      {formatShortTime(t.last_message_at)}
                    </span>
                  </div>

                  <p className="text-[12px] font-medium text-brand-deep truncate mt-0.5 tabular-nums">
                    {t.order_number
                      ? `Pesanan ${t.order_number}`
                      : t.subject}
                  </p>

                  {firstItem && (
                    <p className="text-[11px] text-zinc-500 truncate mt-0.5">
                      {firstItem.product_name}
                      {orderMeta.items.length > 1
                        ? ` (+${orderMeta.items.length - 1} produk)`
                        : ''}
                    </p>
                  )}

                  <div className="flex items-center justify-between gap-2 mt-1">
                    <div className="flex items-center gap-1 min-w-0">
                      {isLastFromMe &&
                        (lastMsgRead ? (
                          <CheckCheck
                            className="w-3.5 h-3.5 text-sky-600 shrink-0"
                            aria-label="Dibaca"
                          />
                        ) : (
                          <Check
                            className="w-3.5 h-3.5 text-zinc-400 shrink-0"
                            aria-label="Belum dibaca"
                          />
                        ))}
                      <p
                        className={`text-[12px] truncate ${
                          unread > 0
                            ? 'font-semibold text-zinc-800'
                            : 'text-zinc-500'
                        }`}
                      >
                        {t.last_sender_role === viewerRole ? 'Anda: ' : ''}
                        {t.last_message_text}
                      </p>
                    </div>

                    {unread > 0 ? (
                      <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                        <span className="font-bold tabular-nums">
                          {unread > 99 ? '99+' : unread}
                        </span>
                        <span>Baru</span>
                      </span>
                    ) : isLastFromMe ? (
                      <span
                        className={`shrink-0 text-[11px] font-medium whitespace-nowrap ${
                          lastMsgRead ? 'text-sky-700' : 'text-zinc-500'
                        }`}
                      >
                        {lastMsgRead ? 'Dibaca' : 'Terkirim'}
                      </span>
                    ) : null}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );

  const renderConversation = () => {
    if (!activeThread) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-white">
          <div className="h-14 w-14 rounded-2xl bg-stone-100 flex items-center justify-center text-zinc-400 mb-3">
            <MessageCircle className="w-7 h-7" />
          </div>
          <p className="text-sm font-bold text-zinc-900">
            Pilih percakapan untuk membaca pesan
          </p>
          <p className="mt-1 text-xs text-zinc-500 max-w-xs">
            Semua pesan tersimpan di Inbox sehingga Anda dan{' '}
            {viewerRole === 'buyer' ? 'penjual' : 'pembeli'} dapat
            berkomunikasi lebih cepat dan dekat.
          </p>
        </div>
      );
    }

    const counterpartTitle =
      viewerRole === 'buyer'
        ? storeName
        : activeThread.buyer_name || 'Pembeli';
    const orderMeta = resolveThreadOrderMeta(activeThread);
    const hasOrderContext =
      Boolean(activeThread.order_number) || orderMeta.items.length > 0;
    const statusMeta = orderMeta.status
      ? ORDER_STATUS_META[orderMeta.status]
      : null;

    return (
      <div className="flex-1 flex flex-col h-full bg-white min-w-0 min-h-0">
        {/* Header Percakapan */}
        <div className="px-3 sm:px-4 py-2.5 sm:py-3 border-b border-zinc-200 bg-white flex items-center justify-between gap-2 sm:gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {!isSingleThreadMode && (
              <button
                type="button"
                onClick={() => setMobileShowConversation(false)}
                aria-label="Kembali ke daftar inbox"
                className="md:hidden flex h-10 w-10 after:relative after:-inset-0.5 items-center justify-center -ml-1 rounded-xl text-zinc-600 hover:bg-stone-100 shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <div
              className="h-9 w-9 rounded-full flex items-center justify-center text-white shrink-0"
              style={{
                backgroundColor:
                  viewerRole === 'buyer' ? accent : '#3F3F46',
              }}
            >
              {viewerRole === 'buyer' ? (
                <Store className="w-4 h-4" />
              ) : (
                <User className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-[14px] font-bold text-zinc-900 truncate">
                {counterpartTitle}
              </p>
              <p className="text-[11px] text-zinc-500 truncate">
                {activeThread.order_number ? (
                  <span className="font-semibold text-brand-deep tabular-nums">
                    {activeThread.order_number}
                  </span>
                ) : (
                  activeThread.subject
                )}
                {viewerRole === 'admin' && activeThread.buyer_phone
                  ? ` · ${activeThread.buyer_phone}`
                  : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {activeThread.order_id && onOpenOrder && (
              <button
                type="button"
                onClick={() => onOpenOrder(activeThread.order_id!)}
                className="inline-flex items-center gap-1 rounded-xl border border-zinc-200 bg-stone-50 px-3 py-1.5 text-[12px] font-semibold text-zinc-700 hover:bg-stone-100 whitespace-nowrap min-h-[40px]"
              >
                <span className="sm:hidden">Pesanan</span>
                <span className="hidden sm:inline">Detail Pesanan</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              </button>
            )}
            {isSingleThreadMode && onSwitchToInbox && (
              <button
                type="button"
                onClick={onSwitchToInbox}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--brand)]/25 bg-brand-soft px-3 py-1.5 text-[12px] font-semibold text-brand-deep hover:brightness-95 whitespace-nowrap min-h-[40px]"
              >
                <span>Inbox</span>
                {totalUnread > 0 && (
                  <span className="rounded-full bg-rose-600 px-1.5 text-[11px] font-bold text-white tabular-nums">
                    {totalUnread}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Kartu Produk Terkait Pesanan */}
        {hasOrderContext && (
          <div className="px-3 sm:px-4 py-2.5 border-b border-zinc-200 bg-stone-50/95 shrink-0 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-semibold text-zinc-700">
                  Pesanan Terkait
                </span>
                {activeThread.order_number && (
                  <span className="font-bold text-brand-deep tabular-nums">
                    {activeThread.order_number}
                  </span>
                )}
                {statusMeta && (
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${statusMeta.colorClass}`}
                  >
                    {statusMeta.label}
                  </span>
                )}
              </div>
              {typeof orderMeta.totalIdr === 'number' && orderMeta.totalIdr > 0 && (
                <span className="font-bold text-zinc-900 tabular-nums">
                  Total COD {formatRupiah(orderMeta.totalIdr)}
                </span>
              )}
            </div>

            {orderMeta.items.length > 0 && (
              <div className="flex items-stretch gap-2 overflow-x-auto no-scrollbar pb-0.5">
                {orderMeta.items.map((item, idx) => (
                  <div
                    key={`${item.product_id}-${item.variant_name || idx}`}
                    className={`flex items-center gap-2.5 rounded-xl border border-zinc-200 bg-white p-2 shrink-0 ${
                      orderMeta.items.length === 1
                        ? 'w-full'
                        : 'min-w-[210px] max-w-[260px]'
                    }`}
                  >
                    <OrderProductThumb
                      src={item.image_url}
                      alt={item.product_name}
                      sizeClass="h-11 w-11 rounded-lg"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-semibold text-zinc-900 truncate">
                        {item.product_name}
                      </p>
                      {item.variant_name && (
                        <p className="text-[11px] text-brand-deep font-medium truncate">
                          Varian: {item.variant_name}
                        </p>
                      )}
                      <p className="text-[11px] text-zinc-500 mt-0.5 tabular-nums truncate">
                        {item.quantity} {item.unit || 'pcs'}
                        {typeof item.price_idr === 'number'
                          ? ` × ${formatRupiah(item.price_idr)}`
                          : ''}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Daftar Pesan */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F7F7F5]">
          <div className="text-center">
            <span className="inline-block rounded-lg bg-white border border-zinc-200 px-3 py-1 text-[11px] text-zinc-500">
              {activeThread.order_number
                ? `Obrolan terkait Pesanan ${activeThread.order_number}`
                : activeThread.subject}
            </span>
          </div>

          {activeThread.messages.length === 0 ? (
            <div className="rounded-2xl bg-white border border-zinc-200 p-5 text-center space-y-1.5 max-w-sm mx-auto mt-6">
              <p className="text-xs font-bold text-zinc-900">
                Belum ada pesan di obrolan ini
              </p>
              <p className="text-[11px] text-zinc-500 leading-relaxed">
                Kirim pesan pertama atau pilih salah satu pesan cepat di bawah
                untuk mulai berkomunikasi.
              </p>
            </div>
          ) : (
            activeThread.messages.map((msg, msgIdx) => {
              const isMine = msg.sender_role === viewerRole;
              const isRead = isMessageReadByRecipient(
                msg,
                activeThread,
                msgIdx
              );
              const statusTitle = isMine
                ? isRead
                  ? msg.read_at
                    ? `Dibaca pada ${formatTanggalID(msg.read_at)}`
                    : 'Dibaca oleh penerima'
                  : 'Terkirim · Belum dibaca penerima'
                : formatTanggalID(msg.created_at);

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    isMine ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed shadow-xs ${
                      isMine
                        ? 'text-white rounded-br-sm'
                        : 'bg-white text-zinc-900 border border-zinc-200 rounded-bl-sm'
                    }`}
                    style={isMine ? { backgroundColor: accent } : undefined}
                  >
                    <p
                      className={`text-[11px] font-semibold mb-0.5 ${
                        isMine ? 'text-white/80' : 'text-zinc-500'
                      }`}
                    >
                      {isMine ? 'Anda' : msg.sender_name}
                    </p>
                    <p className="whitespace-pre-wrap break-words">
                      {msg.text}
                    </p>
                    <div
                      className={`mt-1.5 flex items-center justify-end gap-1.5 text-[11px] tabular-nums ${
                        isMine ? 'text-white/80' : 'text-zinc-400'
                      }`}
                      title={statusTitle}
                    >
                      <span>{formatBubbleTime(msg.created_at)}</span>
                      {isMine && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`inline-flex items-center gap-1 font-medium ${
                              isRead ? 'text-sky-200' : 'text-white/80'
                            }`}
                          >
                            {isRead ? (
                              <CheckCheck className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <Check className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>{isRead ? 'Dibaca' : 'Terkirim'}</span>
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Balasan Cepat */}
        <div className="px-3.5 pt-2.5 pb-1.5 bg-white border-t border-zinc-100 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          {quickReplies.map((reply) => (
            <button
              key={reply}
              type="button"
              onClick={() => handleSend(reply)}
              className="shrink-0 rounded-xl border border-zinc-200 bg-stone-50 px-3 py-1.5 text-[12px] font-medium text-zinc-700 hover:bg-stone-100 hover:text-zinc-900 transition-colors duration-150 whitespace-nowrap min-h-[38px]"
            >
              {reply}
            </button>
          ))}
        </div>

        {/* Form Kirim Pesan */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-white border-t border-zinc-200 flex items-center gap-2 shrink-0"
        >
          <input
            ref={inputRef}
            type="text"
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            placeholder={`Tulis pesan ke ${
              viewerRole === 'buyer' ? 'penjual' : 'pembeli'
            }...`}
            className="flex-1 min-w-0 h-11 rounded-xl border border-zinc-200 bg-stone-50 px-3.5 text-[14px] text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:border-[var(--brand)] focus:outline-none"
          />
          <button
            type="submit"
            disabled={!draftText.trim()}
            aria-label="Kirim pesan"
            style={{ backgroundColor: accent }}
            className="inline-flex items-center justify-center gap-1.5 h-11 min-w-[44px] px-4 rounded-xl text-[13px] font-semibold text-white hover:opacity-95 disabled:opacity-45 disabled:cursor-not-allowed transition-opacity duration-150 shrink-0"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Kirim</span>
          </button>
        </form>
      </div>
    );
  };

  if (isSingleThreadMode) {
    return (
      <div className="flex flex-col h-full min-h-0">{renderConversation()}</div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 h-full min-h-0 overflow-hidden bg-white">
      <div
        className={`md:col-span-5 lg:col-span-4 min-h-0 h-full ${
          mobileShowConversation ? 'hidden md:flex md:flex-col' : 'flex flex-col'
        }`}
      >
        {renderThreadList()}
      </div>
      <div
        className={`md:col-span-7 lg:col-span-8 min-h-0 h-full ${
          mobileShowConversation ? 'flex flex-col' : 'hidden md:flex md:flex-col'
        }`}
      >
        {renderConversation()}
      </div>
    </div>
  );
};
