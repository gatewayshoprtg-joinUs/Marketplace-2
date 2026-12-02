import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ExternalLink,
  MessageCircle,
  MessageSquarePlus,
  Search,
  Send,
  Store,
  User,
} from 'lucide-react';
import {
  ChatSenderRole,
  ChatThread,
  Profile,
} from '../types/marketplace';
import {
  getOrCreateGeneralBuyerThread,
  listChatThreads,
  markChatThreadRead,
  sendChatMessage,
  subscribeChatUpdates,
} from '../lib/chatStore';
import { formatTanggalID } from '../lib/format';

interface ChatInboxPanelProps {
  viewerRole: ChatSenderRole;
  viewerName: string;
  buyerId?: string;
  buyerProfile?: Profile | null;
  storeName: string;
  accentColor: string;
  activeThreadId: string | null;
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

export const ChatInboxPanel: React.FC<ChatInboxPanelProps> = ({
  viewerRole,
  viewerName,
  buyerId,
  buyerProfile,
  storeName,
  accentColor,
  activeThreadId,
  onSelectThread,
  onOpenOrder,
  mode = 'inbox',
  onSwitchToInbox,
}) => {
  const accent = accentColor || '#0F4C46';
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

  // Sinkronkan tampilan mobile ketika activeThreadId berubah dari luar
  useEffect(() => {
    if (activeThreadId) {
      setMobileShowConversation(true);
    }
  }, [activeThreadId]);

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
    if (unread > 0) {
      markChatThreadRead(activeThread.id, viewerRole);
    }
  }, [
    activeThread?.id,
    activeThread?.unread_for_buyer,
    activeThread?.unread_for_admin,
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
      return (
        t.buyer_name.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        (t.order_number || '').toLowerCase().includes(q) ||
        t.last_message_text.toLowerCase().includes(q)
      );
    });
  }, [threads, viewerRole, filterUnreadOnly, searchQuery]);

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
                ? 'Cari pembeli atau no. pesanan...'
                : 'Cari pesan atau no. pesanan...'
            }
            className="w-full h-10 rounded-lg border border-zinc-200 bg-stone-50 pl-8 pr-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:border-teal-800 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-lg bg-stone-200/70 p-0.5 text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => setFilterUnreadOnly(false)}
            className={`rounded-md py-1.5 transition-colors ${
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
            className={`rounded-md py-1.5 transition-colors ${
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
                <div
                  className="h-9 w-9 rounded-full flex items-center justify-center shrink-0 text-white text-xs font-bold mt-0.5"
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

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-xs truncate ${
                        unread > 0
                          ? 'font-bold text-zinc-950'
                          : 'font-semibold text-zinc-900'
                      }`}
                    >
                      {title}
                    </span>
                    <span className="text-[10px] text-zinc-400 shrink-0 tabular-nums">
                      {formatShortTime(t.last_message_at)}
                    </span>
                  </div>

                  <p className="text-[11px] font-mono font-medium text-teal-800 truncate mt-0.5">
                    {t.order_number
                      ? `Pesanan ${t.order_number}`
                      : t.subject}
                  </p>

                  <div className="flex items-center justify-between gap-2 mt-1">
                    <p
                      className={`text-[11px] truncate ${
                        unread > 0
                          ? 'font-semibold text-zinc-800'
                          : 'text-zinc-500'
                      }`}
                    >
                      {t.last_sender_role === viewerRole ? 'Anda: ' : ''}
                      {t.last_message_text}
                    </p>
                    {unread > 0 && (
                      <span className="shrink-0 min-w-[18px] h-[18px] rounded-full bg-rose-600 px-1.5 text-[10px] font-mono font-bold text-white flex items-center justify-center tabular-nums">
                        {unread > 99 ? '99+' : unread}
                      </span>
                    )}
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
                className="md:hidden flex h-9 w-9 items-center justify-center -ml-1 rounded-lg text-zinc-600 hover:bg-stone-100 shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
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
              <p className="text-xs sm:text-sm font-bold text-zinc-900 truncate">
                {counterpartTitle}
              </p>
              <p className="text-[11px] text-zinc-500 truncate">
                {activeThread.order_number ? (
                  <span className="font-mono font-medium text-teal-800">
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
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-stone-50 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-700 hover:bg-stone-100 whitespace-nowrap min-h-[36px]"
              >
                <span className="sm:hidden">Pesanan</span>
                <span className="hidden sm:inline">Detail Pesanan</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </button>
            )}
            {isSingleThreadMode && onSwitchToInbox && (
              <button
                type="button"
                onClick={onSwitchToInbox}
                className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-[11px] font-semibold text-teal-900 hover:bg-teal-100 whitespace-nowrap min-h-[36px]"
              >
                <span>Inbox</span>
                {totalUnread > 0 && (
                  <span className="rounded-full bg-rose-600 px-1.5 text-[10px] font-mono text-white">
                    {totalUnread}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>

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
            activeThread.messages.map((msg) => {
              const isMine = msg.sender_role === viewerRole;
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    isMine ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-xs ${
                      isMine
                        ? 'text-white rounded-br-sm'
                        : 'bg-white text-zinc-900 border border-zinc-200 rounded-bl-sm'
                    }`}
                    style={isMine ? { backgroundColor: accent } : undefined}
                  >
                    <p
                      className={`text-[10px] font-semibold mb-0.5 ${
                        isMine ? 'text-white/75' : 'text-zinc-500'
                      }`}
                    >
                      {isMine ? 'Anda' : msg.sender_name}
                    </p>
                    <p className="whitespace-pre-wrap break-words">
                      {msg.text}
                    </p>
                    <p
                      className={`mt-1 text-[10px] text-right tabular-nums ${
                        isMine ? 'text-white/70' : 'text-zinc-400'
                      }`}
                      title={formatTanggalID(msg.created_at)}
                    >
                      {formatBubbleTime(msg.created_at)}
                    </p>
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
              className="shrink-0 rounded-lg border border-zinc-200 bg-stone-50 px-3 py-1.5 text-[11px] font-medium text-zinc-700 hover:bg-stone-100 hover:text-zinc-900 transition-colors whitespace-nowrap min-h-[34px]"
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
            className="flex-1 min-w-0 h-11 rounded-xl border border-zinc-200 bg-stone-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:border-teal-800 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!draftText.trim()}
            aria-label="Kirim pesan"
            style={{ backgroundColor: accent }}
            className="inline-flex items-center justify-center gap-1.5 h-11 px-4 rounded-xl text-xs font-semibold text-white hover:opacity-95 disabled:opacity-45 disabled:cursor-not-allowed transition-opacity shrink-0"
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
