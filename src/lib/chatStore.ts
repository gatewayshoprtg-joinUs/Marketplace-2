import {
  ChatMessage,
  ChatOrderItemPreview,
  ChatSenderRole,
  ChatThread,
  Order,
  Profile,
} from '../types/marketplace';
import { emitTransactionSyncEvent } from './externalNotifications';

export const CHAT_UPDATED_EVENT = 'pasar_lokal_chats_updated';

// Penyimpanan chat in-memory (tanpa localStorage)
let threadsStore: ChatThread[] = [];

function buildOrderItemPreviews(
  order: Order,
  resolveProductImage?: (productId: string) => string | undefined
): ChatOrderItemPreview[] {
  const items = order.items || order.order_items || [];
  if (items.length === 0) return [];
  return items.map((item) => ({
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

export function listChatThreads(
  viewerRole: ChatSenderRole,
  buyerId?: string
): ChatThread[] {
  const filtered =
    viewerRole === 'admin'
      ? threadsStore
      : threadsStore.filter((t) => !buyerId || t.buyer_id === buyerId);
  return [...filtered].sort(
    (a, b) =>
      new Date(b.last_message_at).getTime() -
      new Date(a.last_message_at).getTime()
  );
}

export function getChatThreadById(threadId: string): ChatThread | null {
  return threadsStore.find((t) => t.id === threadId) || null;
}

export function getOrderThreadUnreadCount(
  orderId: string,
  viewerRole: ChatSenderRole
): number {
  const t = threadsStore.find(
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
  const existingIdx = threadsStore.findIndex(
    (t) => t.order_id === order.id || t.id === `thread-${order.id}`
  );
  const itemPreviews = buildOrderItemPreviews(order, resolveProductImage);

  if (existingIdx !== -1) {
    const existing = threadsStore[existingIdx];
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
      threadsStore = threadsStore.map((t, i) => (i === existingIdx ? updated : t));
      notifyChatUpdated();
      return updated;
    }
    return existing;
  }

  const now = new Date().toISOString();
  const created: ChatThread = {
    id: `thread-${order.id}`,
    buyer_id: order.user_id,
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
  threadsStore = [created, ...threadsStore];
  notifyChatUpdated();
  return created;
}

export function getOrCreateGeneralBuyerThread(profile: Profile): ChatThread {
  const generalId = `thread-general-${profile.id}`;
  const existing = threadsStore.find((t) => t.id === generalId);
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
  threadsStore = [created, ...threadsStore];
  notifyChatUpdated();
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

  const idx = threadsStore.findIndex((t) => t.id === threadId);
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

  const current = threadsStore[idx];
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

  threadsStore = threadsStore.map((t, i) => (i === idx ? updated : t));
  notifyChatUpdated();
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
  const idx = threadsStore.findIndex((t) => t.id === threadId);
  if (idx === -1) return;

  const t = threadsStore[idx];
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

  const updated: ChatThread = {
    ...t,
    unread_for_buyer: viewerRole === 'buyer' ? 0 : t.unread_for_buyer,
    unread_for_admin: viewerRole === 'admin' ? 0 : t.unread_for_admin,
    messages: updatedMessages,
  };
  threadsStore = threadsStore.map((item, i) => (i === idx ? updated : item));
  notifyChatUpdated();
}

export function subscribeChatUpdates(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};

  const handleCustom = () => callback();
  window.addEventListener(CHAT_UPDATED_EVENT, handleCustom);
  return () => {
    window.removeEventListener(CHAT_UPDATED_EVENT, handleCustom);
  };
}
