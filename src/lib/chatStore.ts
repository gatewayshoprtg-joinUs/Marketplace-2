import { resolveImageUrl } from '../config/storeConfig';
import {
  ChatMessage,
  ChatOrderItemPreview,
  ChatSenderRole,
  ChatThread,
  Order,
  OrderStatus,
  Profile,
} from '../types/marketplace';
import { getSupabaseClient, translateSupabaseError } from './supabase';

const THREAD_COLS =
  'id,buyer_id,seller_id,order_id,subject,last_message_text,last_message_at,last_sender_role,unread_for_buyer,unread_for_admin,created_at,updated_at';

const MESSAGE_COLS =
  'id,thread_id,sender_id,sender_role,sender_name,body,is_read,read_at,created_at';

const THREAD_ORDER_COLS =
  'id,order_number,status,total_cod_idr,recipient_name,recipient_phone,seller_id,order_items(id,order_id,product_id,qty,product_name_snapshot,product_image_snapshot,unit_snapshot,variant_id,variant_name_snapshot,price_idr_snapshot)';

export const MAX_CHAT_MESSAGE_LENGTH = 2000;
const DEFAULT_THREAD_PAGE_SIZE = 20;
const DEFAULT_MESSAGE_PAGE_SIZE = 30;

export interface ChatThreadPageResult {
  items: ChatThread[];
  total: number;
  hasMore: boolean;
  page: number;
  pageSize: number;
}

export interface ChatMessagesPageResult {
  items: ChatMessage[];
  hasMore: boolean;
  oldestCreatedAt: string | null;
}

function normalizeSenderRole(raw: unknown): ChatSenderRole {
  return String(raw || '').toLowerCase() === 'buyer' ? 'buyer' : 'admin';
}

function normalizeOrderStatus(raw: unknown): OrderStatus | undefined {
  const val = String(raw || '').toLowerCase();
  if (
    val === 'baru' ||
    val === 'dikonfirmasi' ||
    val === 'diantar' ||
    val === 'selesai' ||
    val === 'dibatalkan'
  ) {
    return val;
  }
  return undefined;
}

function isDuplicateError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { code?: string; message?: string };
  const code = String(e.code || '').trim();
  const msg = String(e.message || '').toLowerCase();
  return (
    code === '23505' ||
    msg.includes('duplicate key') ||
    msg.includes('unique constraint')
  );
}

export function mapChatMessageRow(row: Record<string, any>): ChatMessage {
  return {
    id: String(row.id),
    thread_id: String(row.thread_id || ''),
    sender_id: row.sender_id ? String(row.sender_id) : undefined,
    sender_role: normalizeSenderRole(row.sender_role),
    sender_name: String(
      row.sender_name ||
        (normalizeSenderRole(row.sender_role) === 'admin'
          ? 'Admin Toko'
          : 'Pembeli')
    ),
    text: String(row.body ?? row.text ?? ''),
    created_at: String(row.created_at || new Date().toISOString()),
    is_read: typeof row.is_read === 'boolean' ? row.is_read : false,
    read_at: row.read_at ? String(row.read_at) : undefined,
  };
}

interface OrderMetaSummary {
  order_number?: string;
  order_status?: OrderStatus;
  order_total_idr?: number;
  recipient_name?: string;
  recipient_phone?: string;
  order_items: ChatOrderItemPreview[];
}

function mapOrderHintToMeta(order: Order): OrderMetaSummary {
  const items = order.items || order.order_items || [];
  return {
    order_number: order.order_number,
    order_status: order.status,
    order_total_idr: order.total_cod_idr,
    recipient_name: order.recipient_name,
    recipient_phone: order.recipient_phone,
    order_items: items.map((item) => ({
      product_id: item.product_id,
      product_name: item.product_name_snapshot,
      variant_name: item.variant_name_snapshot,
      quantity: item.quantity,
      unit: item.unit_snapshot,
      price_idr: item.price_idr_snapshot,
      image_url: item.product_image_snapshot
        ? resolveImageUrl(item.product_image_snapshot)
        : '',
    })),
  };
}

function mapRawOrderRowToMeta(row: Record<string, any>): OrderMetaSummary {
  const rawItems = Array.isArray(row.order_items) ? row.order_items : [];
  return {
    order_number: row.order_number ? String(row.order_number) : undefined,
    order_status: normalizeOrderStatus(row.status),
    order_total_idr:
      row.total_cod_idr !== undefined && row.total_cod_idr !== null
        ? Number(row.total_cod_idr)
        : undefined,
    recipient_name: row.recipient_name ? String(row.recipient_name) : undefined,
    recipient_phone: row.recipient_phone ? String(row.recipient_phone) : undefined,
    order_items: rawItems.map((it: Record<string, any>) => ({
      product_id: it.product_id ? String(it.product_id) : '',
      product_name: String(it.product_name_snapshot || 'Produk'),
      variant_name: it.variant_name_snapshot
        ? String(it.variant_name_snapshot)
        : undefined,
      quantity: Number(it.qty ?? it.quantity ?? 1),
      unit: it.unit_snapshot ? String(it.unit_snapshot) : 'pcs',
      price_idr:
        it.price_idr_snapshot !== undefined && it.price_idr_snapshot !== null
          ? Number(it.price_idr_snapshot)
          : undefined,
      image_url: it.product_image_snapshot
        ? resolveImageUrl(String(it.product_image_snapshot))
        : '',
    })),
  };
}

async function enrichThreadRows(
  rows: Record<string, any>[],
  options?: {
    ordersHint?: Order[];
    buyerProfileHint?: Profile | null;
  }
): Promise<ChatThread[]> {
  if (rows.length === 0) return [];
  const sb = getSupabaseClient();

  const orderMetaById = new Map<string, OrderMetaSummary>();
  (options?.ordersHint || []).forEach((ord) => {
    if (ord.id) {
      orderMetaById.set(ord.id, mapOrderHintToMeta(ord));
    }
  });

  const missingOrderIds = Array.from(
    new Set(
      rows
        .map((r) => (r.order_id ? String(r.order_id) : ''))
        .filter((id) => Boolean(id) && !orderMetaById.has(id))
    )
  );

  const profileById = new Map<string, { full_name: string; phone: string }>();
  if (options?.buyerProfileHint?.id) {
    profileById.set(options.buyerProfileHint.id, {
      full_name: options.buyerProfileHint.full_name || '',
      phone: options.buyerProfileHint.phone || '',
    });
  }

  const missingBuyerIds = Array.from(
    new Set(
      rows
        .map((r) => (r.buyer_id ? String(r.buyer_id) : ''))
        .filter((id) => Boolean(id) && !profileById.has(id))
    )
  );

  const [ordersRes, profilesRes] = await Promise.all([
    missingOrderIds.length > 0
      ? sb
          .from('orders')
          .select(THREAD_ORDER_COLS)
          .in('id', missingOrderIds)
      : Promise.resolve({ data: [] as Record<string, any>[], error: null }),
    missingBuyerIds.length > 0
      ? sb
          .from('profiles')
          .select('id,full_name,phone')
          .in('id', missingBuyerIds)
      : Promise.resolve({ data: [] as Record<string, any>[], error: null }),
  ]);

  if (!ordersRes.error && Array.isArray(ordersRes.data)) {
    for (const ordRow of ordersRes.data as Record<string, any>[]) {
      if (ordRow.id) {
        orderMetaById.set(String(ordRow.id), mapRawOrderRowToMeta(ordRow));
      }
    }
  }

  if (!profilesRes.error && Array.isArray(profilesRes.data)) {
    for (const profRow of profilesRes.data as Record<string, any>[]) {
      if (profRow.id) {
        profileById.set(String(profRow.id), {
          full_name: String(profRow.full_name || ''),
          phone: String(profRow.phone || ''),
        });
      }
    }
  }

  return rows.map((row) => {
    const buyerId = String(row.buyer_id || '');
    const orderId = row.order_id ? String(row.order_id) : null;
    const ordMeta = orderId ? orderMetaById.get(orderId) : undefined;
    const profMeta = profileById.get(buyerId);

    const buyerName =
      profMeta?.full_name?.trim() ||
      ordMeta?.recipient_name?.trim() ||
      'Pembeli';
    const buyerPhone =
      profMeta?.phone?.trim() || ordMeta?.recipient_phone?.trim() || '';

    return {
      id: String(row.id),
      buyer_id: buyerId,
      seller_id: row.seller_id ? String(row.seller_id) : null,
      buyer_name: buyerName,
      buyer_phone: buyerPhone,
      order_id: orderId,
      order_number: ordMeta?.order_number,
      order_status: ordMeta?.order_status,
      order_total_idr: ordMeta?.order_total_idr,
      order_items: ordMeta?.order_items || [],
      subject: String(
        row.subject ||
          (ordMeta?.order_number
            ? `Pesanan ${ordMeta.order_number}`
            : 'Chat Umum & Tanya Penjual')
      ),
      last_message_text: String(row.last_message_text || ''),
      last_message_at: String(
        row.last_message_at || row.updated_at || row.created_at || ''
      ),
      last_sender_role: normalizeSenderRole(row.last_sender_role),
      unread_for_buyer: Math.max(0, Number(row.unread_for_buyer ?? 0)),
      unread_for_admin: Math.max(0, Number(row.unread_for_admin ?? 0)),
      messages: [],
    };
  });
}

async function requireAuthenticatedUserId(): Promise<string> {
  const sb = getSupabaseClient();
  const { data, error } = await sb.auth.getSession();
  if (error || !data.session?.user?.id) {
    throw new Error('Silakan masuk terlebih dahulu untuk menggunakan fitur chat.');
  }
  return data.session.user.id;
}

async function resolveDefaultSellerId(): Promise<string | null> {
  const sb = getSupabaseClient();
  const { data } = await sb
    .from('products')
    .select('seller_id')
    .eq('is_active', true)
    .not('seller_id', 'is', null)
    .limit(1)
    .maybeSingle();

  return data?.seller_id ? String(data.seller_id) : null;
}

export async function listChatThreadsPage(params: {
  viewerRole: ChatSenderRole;
  buyerId?: string;
  page?: number;
  pageSize?: number;
  ordersHint?: Order[];
  buyerProfileHint?: Profile | null;
}): Promise<ChatThreadPageResult> {
  const sb = getSupabaseClient();
  const page = Math.max(0, params.page ?? 0);
  const pageSize = Math.min(
    30,
    Math.max(1, params.pageSize ?? DEFAULT_THREAD_PAGE_SIZE)
  );
  const from = page * pageSize;
  const to = from + pageSize - 1;

  if (params.viewerRole === 'buyer' && !params.buyerId) {
    return { items: [], total: 0, hasMore: false, page, pageSize };
  }

  let query = sb
    .from('chat_threads')
    .select(THREAD_COLS, { count: 'exact' })
    .order('last_message_at', { ascending: false })
    .range(from, to);

  if (params.viewerRole === 'buyer' && params.buyerId) {
    query = query.eq('buyer_id', params.buyerId);
  }

  const { data, count, error } = await query;
  if (error) {
    throw new Error(
      translateSupabaseError(error, { fallback: 'Gagal memuat daftar chat.' })
    );
  }

  const rows = (data || []) as Record<string, any>[];
  const enriched = await enrichThreadRows(rows, {
    ordersHint: params.ordersHint,
    buyerProfileHint: params.buyerProfileHint,
  });
  const total = typeof count === 'number' ? count : from + enriched.length;

  return {
    items: enriched,
    total,
    hasMore: from + enriched.length < total,
    page,
    pageSize,
  };
}

export async function getChatThreadById(
  threadId: string,
  options?: { ordersHint?: Order[]; buyerProfileHint?: Profile | null }
): Promise<ChatThread | null> {
  if (!threadId) return null;
  const sb = getSupabaseClient();
  const { data, error } = await sb
    .from('chat_threads')
    .select(THREAD_COLS)
    .eq('id', threadId)
    .maybeSingle();

  if (error) {
    throw new Error(
      translateSupabaseError(error, { fallback: 'Gagal memuat percakapan.' })
    );
  }
  if (!data) return null;

  const list = await enrichThreadRows([data as Record<string, any>], options);
  return list[0] || null;
}

export async function getUnreadChatThreadsCount(
  viewerRole: ChatSenderRole,
  buyerId?: string
): Promise<number> {
  const sb = getSupabaseClient();
  if (viewerRole === 'buyer' && !buyerId) return 0;

  let query = sb.from('chat_threads').select('id', { count: 'exact', head: true });

  if (viewerRole === 'buyer' && buyerId) {
    query = query.eq('buyer_id', buyerId).gt('unread_for_buyer', 0);
  } else {
    query = query.gt('unread_for_admin', 0);
  }

  const { count, error } = await query;
  if (error) return 0;
  return count ?? 0;
}

export async function getUnreadAdminMessagesTotal(): Promise<number> {
  const sb = getSupabaseClient();
  const { data, error } = await sb
    .from('chat_threads')
    .select('unread_for_admin')
    .gt('unread_for_admin', 0);

  if (error || !Array.isArray(data)) return 0;
  return (data as { unread_for_admin?: number | null }[]).reduce(
    (sum, row) => sum + Math.max(0, Number(row.unread_for_admin ?? 0)),
    0
  );
}

export async function getOrderThreadsUnreadMap(
  orderIds: string[],
  viewerRole: ChatSenderRole
): Promise<Record<string, number>> {
  const uniqueIds = Array.from(new Set(orderIds.filter(Boolean))).slice(0, 50);
  if (uniqueIds.length === 0) return {};

  const sb = getSupabaseClient();
  const { data, error } = await sb
    .from('chat_threads')
    .select('order_id,unread_for_buyer,unread_for_admin')
    .in('order_id', uniqueIds);

  if (error || !Array.isArray(data)) return {};

  const map: Record<string, number> = {};
  for (const row of data as Record<string, any>[]) {
    const oid = row.order_id ? String(row.order_id) : '';
    if (!oid) continue;
    map[oid] =
      viewerRole === 'buyer'
        ? Math.max(0, Number(row.unread_for_buyer ?? 0))
        : Math.max(0, Number(row.unread_for_admin ?? 0));
  }
  return map;
}

export async function getOrCreateOrderThread(
  order: Order,
  sellerIdHint?: string | null
): Promise<ChatThread> {
  const sb = getSupabaseClient();

  const { data: existingRow, error: selectErr } = await sb
    .from('chat_threads')
    .select(THREAD_COLS)
    .eq('order_id', order.id)
    .maybeSingle();

  if (selectErr) {
    throw new Error(
      translateSupabaseError(selectErr, {
        fallback: 'Gagal memeriksa percakapan pesanan.',
      })
    );
  }

  if (existingRow) {
    const enriched = await enrichThreadRows([existingRow as Record<string, any>], {
      ordersHint: [order],
    });
    return enriched[0];
  }

  const buyerId = order.user_id || (await requireAuthenticatedUserId());
  const sellerId = order.seller_id || sellerIdHint || null;

  // Hak INSERT kolom chat_threads: hanya buyer_id, seller_id, order_id, subject
  const insertPayload = {
    buyer_id: buyerId,
    seller_id: sellerId,
    order_id: order.id,
    subject: order.order_number
      ? `Pesanan ${order.order_number}`
      : 'Percakapan Pesanan',
  };

  const { data: insertedRow, error: insertErr } = await sb
    .from('chat_threads')
    .insert(insertPayload)
    .select(THREAD_COLS)
    .single();

  if (insertErr || !insertedRow) {
    if (isDuplicateError(insertErr)) {
      const { data: dupRow, error: dupErr } = await sb
        .from('chat_threads')
        .select(THREAD_COLS)
        .eq('order_id', order.id)
        .maybeSingle();
      if (!dupErr && dupRow) {
        const enriched = await enrichThreadRows([dupRow as Record<string, any>], {
          ordersHint: [order],
        });
        return enriched[0];
      }
    }
    throw new Error(
      translateSupabaseError(insertErr, {
        fallback: 'Gagal membuka percakapan pesanan.',
      })
    );
  }

  const enriched = await enrichThreadRows([insertedRow as Record<string, any>], {
    ordersHint: [order],
  });
  return enriched[0];
}

export async function getOrCreateGeneralBuyerThread(
  profile: Profile,
  sellerIdHint?: string | null
): Promise<ChatThread> {
  const sb = getSupabaseClient();

  const { data: existingRow, error: selectErr } = await sb
    .from('chat_threads')
    .select(THREAD_COLS)
    .eq('buyer_id', profile.id)
    .is('order_id', null)
    .order('last_message_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (selectErr) {
    throw new Error(
      translateSupabaseError(selectErr, {
        fallback: 'Gagal membuka chat umum.',
      })
    );
  }

  if (existingRow) {
    const enriched = await enrichThreadRows([existingRow as Record<string, any>], {
      buyerProfileHint: profile,
    });
    return enriched[0];
  }

  const sellerId = sellerIdHint || (await resolveDefaultSellerId());

  // Hak INSERT kolom chat_threads: hanya buyer_id, seller_id, order_id, subject
  const insertPayload = {
    buyer_id: profile.id,
    seller_id: sellerId,
    order_id: null,
    subject: 'Chat Umum & Tanya Penjual',
  };

  const { data: insertedRow, error: insertErr } = await sb
    .from('chat_threads')
    .insert(insertPayload)
    .select(THREAD_COLS)
    .single();

  if (insertErr || !insertedRow) {
    if (isDuplicateError(insertErr)) {
      const { data: dupRow, error: dupErr } = await sb
        .from('chat_threads')
        .select(THREAD_COLS)
        .eq('buyer_id', profile.id)
        .is('order_id', null)
        .order('last_message_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!dupErr && dupRow) {
        const enriched = await enrichThreadRows([dupRow as Record<string, any>], {
          buyerProfileHint: profile,
        });
        return enriched[0];
      }
    }
    throw new Error(
      translateSupabaseError(insertErr, {
        fallback: 'Gagal memulai obrolan baru dengan penjual.',
      })
    );
  }

  const enriched = await enrichThreadRows([insertedRow as Record<string, any>], {
    buyerProfileHint: profile,
  });
  return enriched[0];
}

export async function listThreadMessagesPage(
  threadId: string,
  options?: { beforeCreatedAt?: string | null; limit?: number }
): Promise<ChatMessagesPageResult> {
  const sb = getSupabaseClient();
  const safeLimit = Math.min(
    50,
    Math.max(1, options?.limit ?? DEFAULT_MESSAGE_PAGE_SIZE)
  );

  let query = sb
    .from('chat_messages')
    .select(MESSAGE_COLS)
    .eq('thread_id', threadId)
    .order('created_at', { ascending: false })
    .limit(safeLimit + 1);

  if (options?.beforeCreatedAt) {
    query = query.lt('created_at', options.beforeCreatedAt);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(
      translateSupabaseError(error, { fallback: 'Gagal memuat riwayat pesan.' })
    );
  }

  const rows = (data || []) as Record<string, any>[];
  const hasMore = rows.length > safeLimit;
  const pageRows = hasMore ? rows.slice(0, safeLimit) : rows;
  const items = pageRows.map((row) => mapChatMessageRow(row)).reverse();

  return {
    items,
    hasMore,
    oldestCreatedAt: items.length > 0 ? items[0].created_at : null,
  };
}

export async function sendChatMessage(params: {
  threadId: string;
  senderRole: ChatSenderRole;
  senderName: string;
  text: string;
}): Promise<ChatMessage> {
  const cleanText = params.text.trim();
  if (!cleanText) {
    throw new Error('Pesan tidak boleh kosong.');
  }
  if (cleanText.length > MAX_CHAT_MESSAGE_LENGTH) {
    throw new Error(`Pesan maksimal ${MAX_CHAT_MESSAGE_LENGTH} karakter.`);
  }

  const sb = getSupabaseClient();
  const senderId = await requireAuthenticatedUserId();
  const cleanName =
    params.senderName.trim() ||
    (params.senderRole === 'admin' ? 'Admin Toko' : 'Pembeli');

  // Hak INSERT kolom chat_messages: hanya thread_id, sender_id, sender_role, sender_name, body
  const insertPayload = {
    thread_id: params.threadId,
    sender_id: senderId,
    sender_role: params.senderRole,
    sender_name: cleanName,
    body: cleanText,
  };

  const { data, error } = await sb
    .from('chat_messages')
    .insert(insertPayload)
    .select(MESSAGE_COLS)
    .single();

  if (error || !data) {
    throw new Error(
      translateSupabaseError(error, { fallback: 'Gagal mengirim pesan.' })
    );
  }

  return mapChatMessageRow(data as Record<string, any>);
}

export async function markChatThreadRead(threadId: string): Promise<void> {
  if (!threadId) return;
  const sb = getSupabaseClient();
  const { error } = await sb.rpc('mark_thread_read', {
    p_thread_id: threadId,
  });
  if (error) {
    throw new Error(
      translateSupabaseError(error, {
        fallback: 'Gagal memperbarui status baca pesan.',
      })
    );
  }
}

export function subscribeThreadMessagesRealtime(
  threadId: string,
  handlers: {
    onInsert?: (message: ChatMessage) => void;
    onUpdate?: (message: ChatMessage) => void;
  }
): () => void {
  if (!threadId) return () => {};
  const sb = getSupabaseClient();
  const channelName = `chat-messages-${threadId}`;

  const channel = sb
    .channel(channelName)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'chat_messages',
        filter: `thread_id=eq.${threadId}`,
      },
      (payload) => {
        if (payload.eventType === 'INSERT' && payload.new) {
          handlers.onInsert?.(
            mapChatMessageRow(payload.new as Record<string, any>)
          );
        } else if (payload.eventType === 'UPDATE' && payload.new) {
          handlers.onUpdate?.(
            mapChatMessageRow(payload.new as Record<string, any>)
          );
        }
      }
    )
    .subscribe();

  return () => {
    void sb.removeChannel(channel);
  };
}
