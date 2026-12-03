import {
  ChatMessage,
  ChatOrderItemPreview,
  ChatSenderRole,
  ChatThread,
  Order,
  Profile,
} from '../types/marketplace';
import { emitTransactionSyncEvent } from './externalNotifications';

export const CHAT_THREADS_STORAGE_KEY = 'pasar_lokal_chat_threads_v1';
const CHAT_SEED_INITIALIZED_KEY = 'pasar_lokal_chat_seed_v1';
export const CHAT_UPDATED_EVENT = 'pasar_lokal_chats_updated';

const INITIAL_DEMO_THREADS: ChatThread[] = [
  {
    id: 'thread-ord-demo-1',
    buyer_id: 'demo-buyer-1',
    buyer_name: 'Siti Aminah',
    buyer_phone: '081234567890',
    order_id: 'ord-demo-1',
    order_number: 'PL-261128-DEMO1',
    order_status: 'menunggu_konfirmasi',
    order_total_idr: 108000,
    order_items: [
      {
        product_id: 'prod-1',
        product_name: 'Beras Pandan Wangi Lokal 5 kg',
        quantity: 1,
        unit: 'karung',
        price_idr: 74500,
        image_url: '/src/assets/images/product_beras_pandan_wangi_1795863245736.jpg',
      },
      {
        product_id: 'prod-2',
        product_name: 'Bawang Merah Brebes Pilihan',
        quantity: 1,
        unit: '500 gr',
        price_idr: 18500,
        image_url: '/src/assets/images/product_bawang_merah_segar_1795863246008.jpg',
      },
    ],
    subject: 'Pesanan PL-261128-DEMO1',
    last_message_text:
      'Halo Kak Siti, pesanan PL-261128-DEMO1 sudah kami terima dan sedang disiapkan ya.',
    last_message_at: '2026-11-28T01:45:00Z',
    last_sender_role: 'admin',
    unread_for_buyer: 1,
    unread_for_admin: 0,
    messages: [
      {
        id: 'msg-demo-1',
        thread_id: 'thread-ord-demo-1',
        sender_role: 'buyer',
        sender_name: 'Siti Aminah',
        text: 'Permisi admin, untuk beras 5 kg apakah bisa diantar siang ini?',
        created_at: '2026-11-28T01:35:00Z',
        is_read: true,
        read_at: '2026-11-28T01:44:00Z',
      },
      {
        id: 'msg-demo-2',
        thread_id: 'thread-ord-demo-1',
        sender_role: 'admin',
        sender_name: 'Admin Toko',
        text: 'Halo Kak Siti, pesanan PL-261128-DEMO1 sudah kami terima dan sedang disiapkan ya.',
        created_at: '2026-11-28T01:45:00Z',
        is_read: false,
      },
    ],
  },
  {
    id: 'thread-ord-demo-selesai',
    buyer_id: 'demo-buyer-1',
    buyer_name: 'Siti Aminah',
    buyer_phone: '081234567890',
    order_id: 'ord-demo-selesai',
    order_number: 'PL-261124-SELESAI',
    order_status: 'selesai',
    order_total_idr: 110500,
    order_items: [
      {
        product_id: 'prod-1',
        product_name: 'Beras Pandan Wangi Lokal 5 kg',
        quantity: 1,
        unit: 'karung',
        price_idr: 74500,
        image_url: '/src/assets/images/product_beras_pandan_wangi_1795863245736.jpg',
      },
      {
        product_id: 'prod-3',
        product_name: 'Telur Ayam Negeri Segar Isi 10',
        quantity: 1,
        unit: 'pak',
        price_idr: 21000,
        image_url: '/src/assets/images/product_telur_ayam_kampung_1795863246054.jpg',
      },
    ],
    subject: 'Pesanan PL-261124-SELESAI',
    last_message_text:
      'Terima kasih sudah berbelanja COD bersama kami, Kak Siti!',
    last_message_at: '2026-11-24T07:30:00Z',
    last_sender_role: 'admin',
    unread_for_buyer: 0,
    unread_for_admin: 0,
    messages: [
      {
        id: 'msg-demo-3',
        thread_id: 'thread-ord-demo-selesai',
        sender_role: 'admin',
        sender_name: 'Admin Toko',
        text: 'Terima kasih sudah berbelanja COD bersama kami, Kak Siti!',
        created_at: '2026-11-24T07:30:00Z',
        is_read: true,
        read_at: '2026-11-24T07:35:00Z',
      },
    ],
  },
];

function buildOrderItemPreviews(
  order: Order,
  resolveProductImage?: (productId: string) => string | undefined
): ChatOrderItemPreview[] {
  if (!order.items || order.items.length === 0) return [];
  return order.items.map((item) => ({
    product_id: item.product_id,
    product_name: item.product_name_snapshot,
    variant_name: item.variant_name_snapshot,
    quantity: item.quantity,
    unit: item.unit_snapshot,
    price_idr: item.price_idr_snapshot,
    image_url:
      item.product_image_snapshot ||
      resolveProductImage?.(item.product_id) ||
      '',
  }));
}

function notifyChatUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(CHAT_UPDATED_EVENT));
  }
}

function readThreadsRaw(): ChatThread[] {
  try {
    const initialized = window.localStorage.getItem(CHAT_SEED_INITIALIZED_KEY);
    const raw = window.localStorage.getItem(CHAT_THREADS_STORAGE_KEY);
    if (!raw) {
      if (!initialized) {
        const seeded = INITIAL_DEMO_THREADS.map((t) => ({
          ...t,
          order_items: t.order_items ? t.order_items.map((i) => ({ ...i })) : undefined,
          messages: t.messages.map((m) => ({ ...m })),
        }));
        window.localStorage.setItem(
          CHAT_THREADS_STORAGE_KEY,
          JSON.stringify(seeded)
        );
        window.localStorage.setItem(CHAT_SEED_INITIALIZED_KEY, '1');
        return seeded;
      }
      return [];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ChatThread[]) : [];
  } catch {
    return INITIAL_DEMO_THREADS.map((t) => ({
      ...t,
      order_items: t.order_items ? t.order_items.map((i) => ({ ...i })) : undefined,
      messages: t.messages.map((m) => ({ ...m })),
    }));
  }
}

function saveThreadsRaw(threads: ChatThread[]): void {
  try {
    window.localStorage.setItem(
      CHAT_THREADS_STORAGE_KEY,
      JSON.stringify(threads)
    );
    window.localStorage.setItem(CHAT_SEED_INITIALIZED_KEY, '1');
  } catch {
    // Jika penyimpanan penuh, pangkas histori pesan pada utas lama yang sudah terbaca lalu coba simpan ulang sekali
    try {
      const sortedByRecent = [...threads].sort(
        (a, b) =>
          new Date(b.last_message_at).getTime() -
          new Date(a.last_message_at).getTime()
      );
      const pruned = sortedByRecent.map((t, idx) =>
        idx >= 10 &&
        t.unread_for_buyer === 0 &&
        t.unread_for_admin === 0 &&
        t.messages.length > 5
          ? { ...t, messages: t.messages.slice(-5) }
          : t
      );
      window.localStorage.setItem(
        CHAT_THREADS_STORAGE_KEY,
        JSON.stringify(pruned)
      );
      window.localStorage.setItem(CHAT_SEED_INITIALIZED_KEY, '1');
    } catch {
      // Abaikan bila kuota benar-benar habis
    }
  }
  notifyChatUpdated();
}

export function listChatThreads(
  viewerRole: ChatSenderRole,
  buyerId?: string
): ChatThread[] {
  const all = readThreadsRaw();
  const filtered =
    viewerRole === 'admin'
      ? all
      : all.filter((t) => !buyerId || t.buyer_id === buyerId);
  return [...filtered].sort(
    (a, b) =>
      new Date(b.last_message_at).getTime() -
      new Date(a.last_message_at).getTime()
  );
}

export function getChatThreadById(threadId: string): ChatThread | null {
  return readThreadsRaw().find((t) => t.id === threadId) || null;
}

export function getOrderThreadUnreadCount(
  orderId: string,
  viewerRole: ChatSenderRole
): number {
  const t = readThreadsRaw().find(
    (x) => x.order_id === orderId || x.id === `thread-${orderId}`
  );
  if (!t) return 0;
  return viewerRole === 'buyer' ? t.unread_for_buyer : t.unread_for_admin;
}

export function getUnreadChatCount(
  viewerRole: ChatSenderRole,
  buyerId?: string
): number {
  return listChatThreads(viewerRole, buyerId).reduce(
    (sum, t) =>
      sum + (viewerRole === 'buyer' ? t.unread_for_buyer : t.unread_for_admin),
    0
  );
}

export function getOrCreateOrderThread(
  order: Order,
  resolveProductImage?: (productId: string) => string | undefined
): ChatThread {
  const threads = readThreadsRaw();
  const existingIdx = threads.findIndex(
    (t) => t.order_id === order.id || t.id === `thread-${order.id}`
  );
  const itemPreviews = buildOrderItemPreviews(order, resolveProductImage);

  if (existingIdx !== -1) {
    const existing = threads[existingIdx];
    const existingMissingImages =
      !existing.order_items ||
      existing.order_items.length === 0 ||
      existing.order_items.some((item) => !item.image_url);
    const shouldSyncMeta =
      existing.order_status !== order.status ||
      existing.order_total_idr !== order.total_cod_idr ||
      existingMissingImages;

    if (shouldSyncMeta) {
      const mergedItems =
        itemPreviews.length > 0
          ? itemPreviews.map((fresh, i) => ({
              ...fresh,
              image_url:
                fresh.image_url || existing.order_items?.[i]?.image_url || '',
            }))
          : existing.order_items;
      const updated: ChatThread = {
        ...existing,
        order_number: order.order_number || existing.order_number,
        order_status: order.status,
        order_total_idr: order.total_cod_idr,
        order_items: mergedItems,
      };
      const next = [...threads];
      next[existingIdx] = updated;
      saveThreadsRaw(next);
      return updated;
    }
    return existing;
  }

  const now = new Date().toISOString();
  const created: ChatThread = {
    id: `thread-${order.id}`,
    buyer_id: order.user_id || 'demo-buyer-1',
    buyer_name: order.recipient_name || 'Pembeli',
    buyer_phone: order.recipient_phone || '',
    order_id: order.id,
    order_number: order.order_number,
    order_status: order.status,
    order_total_idr: order.total_cod_idr,
    order_items: itemPreviews,
    subject: `Pesanan ${order.order_number}`,
    last_message_text: 'Percakapan pesanan dimulai.',
    last_message_at: now,
    last_sender_role: 'buyer',
    unread_for_buyer: 0,
    unread_for_admin: 0,
    messages: [],
  };
  saveThreadsRaw([created, ...threads]);
  return created;
}

export function getOrCreateGeneralBuyerThread(profile: Profile): ChatThread {
  const threads = readThreadsRaw();
  const generalId = `thread-general-${profile.id}`;
  const existing = threads.find((t) => t.id === generalId);
  if (existing) return existing;

  const now = new Date().toISOString();
  const created: ChatThread = {
    id: generalId,
    buyer_id: profile.id,
    buyer_name: profile.full_name || 'Pembeli',
    buyer_phone: profile.phone || '',
    subject: 'Chat Umum & Tanya Penjual',
    last_message_text: 'Mulai obrolan langsung dengan penjual.',
    last_message_at: now,
    last_sender_role: 'buyer',
    unread_for_buyer: 0,
    unread_for_admin: 0,
    messages: [],
  };
  saveThreadsRaw([created, ...threads]);
  return created;
}

export function sendChatMessage(
  threadId: string,
  senderRole: ChatSenderRole,
  senderName: string,
  rawText: string
): ChatThread | null {
  const text = rawText.trim();
  if (!text) return null;

  const threads = readThreadsRaw();
  const idx = threads.findIndex((t) => t.id === threadId);
  if (idx === -1) return null;

  const now = new Date().toISOString();
  const newMsg: ChatMessage = {
    id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    thread_id: threadId,
    sender_role: senderRole,
    sender_name: senderName || (senderRole === 'admin' ? 'Admin Toko' : 'Pembeli'),
    text,
    created_at: now,
    is_read: false,
  };

  const current = threads[idx];
  const syncedMessages = current.messages.map((m) =>
    m.sender_role !== senderRole && !m.is_read
      ? { ...m, is_read: true, read_at: m.read_at || now }
      : m
  );

  const updated: ChatThread = {
    ...current,
    last_message_text: text,
    last_message_at: now,
    last_sender_role: senderRole,
    unread_for_buyer:
      senderRole === 'admin' ? current.unread_for_buyer + 1 : 0,
    unread_for_admin:
      senderRole === 'buyer' ? current.unread_for_admin + 1 : 0,
    messages: [...syncedMessages, newMsg],
  };

  const next = [...threads];
  next[idx] = updated;
  saveThreadsRaw(next);
  emitTransactionSyncEvent({
    type: 'chat_message',
    roleTarget: senderRole === 'buyer' ? 'admin' : 'buyer',
    threadId: updated.id,
    orderId: updated.order_id,
    orderNumber: updated.order_number,
  });
  return updated;
}

export function markChatThreadRead(
  threadId: string,
  viewerRole: ChatSenderRole
): void {
  const threads = readThreadsRaw();
  const idx = threads.findIndex((t) => t.id === threadId);
  if (idx === -1) return;

  const t = threads[idx];
  const hasUnreadCount =
    viewerRole === 'buyer' ? t.unread_for_buyer > 0 : t.unread_for_admin > 0;
  const hasUnreadMessages = t.messages.some(
    (m) => m.sender_role !== viewerRole && m.is_read !== true
  );
  if (!hasUnreadCount && !hasUnreadMessages) return;

  const now = new Date().toISOString();
  const updatedMessages = t.messages.map((m) =>
    m.sender_role !== viewerRole && m.is_read !== true
      ? { ...m, is_read: true, read_at: m.read_at || now }
      : m
  );

  const next = [...threads];
  next[idx] = {
    ...t,
    unread_for_buyer: viewerRole === 'buyer' ? 0 : t.unread_for_buyer,
    unread_for_admin: viewerRole === 'admin' ? 0 : t.unread_for_admin,
    messages: updatedMessages,
  };
  saveThreadsRaw(next);
}

export function subscribeChatUpdates(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};

  const handleStorage = (e: StorageEvent) => {
    if (e.key === CHAT_THREADS_STORAGE_KEY) {
      callback();
    }
  };
  const handleCustom = () => callback();

  window.addEventListener('storage', handleStorage);
  window.addEventListener(CHAT_UPDATED_EVENT, handleCustom);
  return () => {
    window.removeEventListener('storage', handleStorage);
    window.removeEventListener(CHAT_UPDATED_EVENT, handleCustom);
  };
}
