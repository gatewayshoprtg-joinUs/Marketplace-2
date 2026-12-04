import { ChatMessage, ChatThread, Order } from '../types/marketplace';
import { ORDER_STATUS_META, formatRupiah } from './format';

export type NotificationPermissionState =
  | 'granted'
  | 'denied'
  | 'default'
  | 'unsupported';

export type NotificationTargetRole = 'buyer' | 'admin';

export interface ExternalNotificationPayload {
  title: string;
  body: string;
  tag: string;
  role: NotificationTargetRole;
  route: 'orders' | 'admin' | 'chat';
  orderId?: string;
  threadId?: string;
  requireInteraction?: boolean;
  soundTone?: 'buyer' | 'seller' | 'chat';
}

export interface TransactionSyncEvent {
  type:
    | 'order_created'
    | 'order_updated'
    | 'chat_message'
    | 'orders_changed';
  roleTarget?: NotificationTargetRole | 'all';
  orderId?: string;
  orderNumber?: string;
  threadId?: string;
  timestamp: number;
}

const TX_SYNC_CHANNEL_NAME = 'pasar_lokal_tx_sync_v1';
const TX_SYNC_LOCAL_EVENT = 'pasar_lokal_tx_sync_local';
const NOTIF_PREF_EVENT = 'pasar_lokal_notif_pref_changed';
export const NOTIFICATION_CLICK_EVENT = 'pasar_lokal_notification_click_action';

// State memori (tanpa localStorage)
let prefEnabledMemory = true;
let prefSoundMemory = true;
const autoPromptedScopesMemory = new Set<string>();
const buyerNotifiedMap = new Map<string, string>();
const adminNotifiedMap = new Map<string, string>();
const chatNotifiedMap = new Map<string, string>();
let lastChimeAt = 0;

export function getOrderSignature(order: Order): string {
  return `${order.status}|${order.tracking_number || ''}|${order.updated_at || order.created_at}`;
}

export function hasNativeAndroidNotificationBridge(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as Record<string, any>;
  return Boolean(
    w.AndroidBridge?.showNotification ||
      w.AndroidNotification?.notify ||
      w.Android?.showNotification ||
      w.ReactNativeWebView?.postMessage ||
      w.Capacitor?.Plugins?.LocalNotifications?.schedule
  );
}

export function isRunningInsideIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function getNotificationPermissionState(): NotificationPermissionState {
  if (typeof window === 'undefined') return 'unsupported';
  if (hasNativeAndroidNotificationBridge()) return 'granted';
  if (!('Notification' in window)) return 'unsupported';
  return window.Notification.permission;
}

export function isExternalNotificationEnabled(): boolean {
  return prefEnabledMemory;
}

export function setExternalNotificationEnabled(enabled: boolean): void {
  prefEnabledMemory = enabled;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NOTIF_PREF_EVENT));
  }
}

export function isExternalNotificationSoundEnabled(): boolean {
  return prefSoundMemory;
}

export function setExternalNotificationSoundEnabled(enabled: boolean): void {
  prefSoundMemory = enabled;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NOTIF_PREF_EVENT));
  }
}

export function subscribeNotificationPreferences(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(NOTIF_PREF_EVENT, cb);
  return () => {
    window.removeEventListener(NOTIF_PREF_EVENT, cb);
  };
}

export async function requestExternalNotificationPermission(): Promise<NotificationPermissionState> {
  if (typeof window === 'undefined') return 'unsupported';
  if (hasNativeAndroidNotificationBridge()) {
    const w = window as unknown as Record<string, any>;
    try {
      await w.Capacitor?.Plugins?.LocalNotifications?.requestPermissions?.();
    } catch {
      // Abaikan
    }
    setExternalNotificationEnabled(true);
    return 'granted';
  }
  if (!('Notification' in window)) return 'unsupported';

  let result: NotificationPermission = window.Notification.permission;
  if (result === 'default') {
    try {
      result = await new Promise<NotificationPermission>((resolve) => {
        const maybePromise = window.Notification.requestPermission((perm) => {
          resolve(perm);
        });
        if (maybePromise && typeof maybePromise.then === 'function') {
          maybePromise.then(resolve).catch(() => resolve(window.Notification.permission));
        }
      });
    } catch {
      result = window.Notification.permission;
    }
  }

  if (result === 'granted') {
    setExternalNotificationEnabled(true);
  } else {
    window.dispatchEvent(new CustomEvent(NOTIF_PREF_EVENT));
  }
  return result;
}

export function setupAutoNotificationPrompt(): () => void {
  if (typeof window === 'undefined') return () => {};
  if (isRunningInsideIframe()) return () => {};
  if (getNotificationPermissionState() !== 'default') return () => {};

  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;

  const scopeKey = isStandalone ? 'pwa' : 'web';
  if (autoPromptedScopesMemory.has(scopeKey)) {
    return () => {};
  }

  let finished = false;
  const cleanup = () => {
    window.removeEventListener('pointerdown', handleFirstInteraction, true);
    window.removeEventListener('keydown', handleFirstInteraction, true);
  };

  const attemptAutoRequest = async (fromInteraction: boolean) => {
    if (finished) return;
    if (getNotificationPermissionState() !== 'default') {
      finished = true;
      cleanup();
      return;
    }
    if (fromInteraction) {
      finished = true;
      cleanup();
      autoPromptedScopesMemory.add(scopeKey);
    }
    const perm = await requestExternalNotificationPermission();
    if (perm !== 'default') {
      finished = true;
      cleanup();
      autoPromptedScopesMemory.add(scopeKey);
    }
  };

  const handleFirstInteraction = () => {
    void attemptAutoRequest(true);
  };

  if (isStandalone || hasNativeAndroidNotificationBridge()) {
    const timer = window.setTimeout(() => {
      if (getNotificationPermissionState() === 'default') {
        void attemptAutoRequest(false);
      }
    }, 650);

    window.addEventListener('pointerdown', handleFirstInteraction, {
      once: true,
      capture: true,
    });
    window.addEventListener('keydown', handleFirstInteraction, {
      once: true,
      capture: true,
    });

    return () => {
      window.clearTimeout(timer);
      cleanup();
    };
  }

  window.addEventListener('pointerdown', handleFirstInteraction, {
    once: true,
    capture: true,
  });
  window.addEventListener('keydown', handleFirstInteraction, {
    once: true,
    capture: true,
  });

  return cleanup;
}

export function playTransactionChime(tone: 'buyer' | 'seller' | 'chat' = 'buyer'): void {
  if (typeof window === 'undefined') return;
  if (!isExternalNotificationSoundEnabled()) return;

  const nowMs = Date.now();
  if (nowMs - lastChimeAt < 900) return;
  lastChimeAt = nowMs;

  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate?.(tone === 'seller' ? [220, 90, 220] : [160, 70, 160]);
    }
  } catch {
    // Abaikan jika vibrasi tidak tersedia
  }

  try {
    const w = window as unknown as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    const AudioCtx = w.AudioContext || w.webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const notes =
      tone === 'seller'
        ? [659.25, 987.77]
        : tone === 'chat'
        ? [523.25, 783.99]
        : [587.33, 880];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const startAt = ctx.currentTime + idx * 0.12;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, startAt);

      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.exponentialRampToValueAtTime(0.11, startAt + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.24);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startAt);
      osc.stop(startAt + 0.25);
    });

    window.setTimeout(() => {
      ctx.close().catch(() => undefined);
    }, 900);
  } catch {
    // Abaikan jika browser memblokir AudioContext
  }
}

export function updateAppNotificationBadge(count: number): void {
  if (typeof navigator === 'undefined') return;
  const nav = navigator as Navigator & {
    setAppBadge?: (n?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  try {
    if (count > 0 && typeof nav.setAppBadge === 'function') {
      void nav.setAppBadge(count);
    } else if (count <= 0 && typeof nav.clearAppBadge === 'function') {
      void nav.clearAppBadge();
    }
  } catch {
    // Abaikan jika Badge API tidak didukung
  }
}

export function dispatchNotificationClickAction(payload: {
  role?: NotificationTargetRole;
  route?: string;
  orderId?: string;
  threadId?: string;
}): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(NOTIFICATION_CLICK_EVENT, { detail: payload })
  );
}

async function getActiveServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    const direct =
      (await navigator.serviceWorker.getRegistration('/')) ||
      (await navigator.serviceWorker.getRegistration());
    if (direct && (direct.active || direct.waiting || direct.installing)) {
      return direct;
    }
    const raced = await Promise.race<ServiceWorkerRegistration | null>([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 800)),
    ]);
    return raced;
  } catch {
    return null;
  }
}

function trySendNativeAndroidNotification(
  payload: ExternalNotificationPayload
): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as Record<string, any>;
  try {
    if (typeof w.AndroidBridge?.showNotification === 'function') {
      w.AndroidBridge.showNotification(
        payload.title,
        payload.body,
        JSON.stringify({
          role: payload.role,
          route: payload.route,
          orderId: payload.orderId || '',
          threadId: payload.threadId || '',
          tag: payload.tag,
        })
      );
      return true;
    }
    if (typeof w.AndroidNotification?.notify === 'function') {
      w.AndroidNotification.notify(payload.title, payload.body, payload.tag);
      return true;
    }
    if (typeof w.Android?.showNotification === 'function') {
      w.Android.showNotification(payload.title, payload.body);
      return true;
    }
    if (typeof w.ReactNativeWebView?.postMessage === 'function') {
      w.ReactNativeWebView.postMessage(
        JSON.stringify({
          type: 'SHOW_NOTIFICATION',
          payload,
        })
      );
      return true;
    }
    if (typeof w.Capacitor?.Plugins?.LocalNotifications?.schedule === 'function') {
      void w.Capacitor.Plugins.LocalNotifications.schedule({
        notifications: [
          {
            id: Math.floor(Math.random() * 2147483000),
            title: payload.title,
            body: payload.body,
            extra: {
              role: payload.role,
              route: payload.route,
              orderId: payload.orderId,
              threadId: payload.threadId,
            },
          },
        ],
      });
      return true;
    }
  } catch {
    // Abaikan kegagalan bridge opsional
  }
  return false;
}

export async function showExternalNotification(
  payload: ExternalNotificationPayload
): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (!isExternalNotificationEnabled()) return false;

  const soundTone = payload.soundTone || (payload.role === 'admin' ? 'seller' : 'buyer');
  const nativeDelivered = trySendNativeAndroidNotification(payload);
  if (nativeDelivered) {
    playTransactionChime(soundTone);
    return true;
  }

  if (!('Notification' in window) || window.Notification.permission !== 'granted') {
    return false;
  }

  const params = new URLSearchParams();
  params.set('notif_role', payload.role);
  params.set('notif_route', payload.route);
  if (payload.orderId) params.set('notif_order_id', payload.orderId);
  if (payload.threadId) params.set('notif_thread_id', payload.threadId);
  const url = `/?${params.toString()}`;

  const notifOptions: NotificationOptions & {
    vibrate?: number[];
    renotify?: boolean;
  } = {
    body: payload.body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: payload.tag,
    renotify: true,
    vibrate: [200, 90, 200],
    requireInteraction: Boolean(payload.requireInteraction),
    data: {
      role: payload.role,
      route: payload.route,
      orderId: payload.orderId,
      threadId: payload.threadId,
      url,
    },
  };

  try {
    const reg = await getActiveServiceWorkerRegistration();
    if (reg && typeof reg.showNotification === 'function') {
      await reg.showNotification(payload.title, notifOptions);
      playTransactionChime(soundTone);
      return true;
    }
  } catch {
    // Lanjut ke fallback Notification API standar
  }

  try {
    const notif = new window.Notification(payload.title, notifOptions);
    notif.onclick = () => {
      try {
        window.focus();
      } catch {
        // Abaikan
      }
      dispatchNotificationClickAction({
        role: payload.role,
        route: payload.route,
        orderId: payload.orderId,
        threadId: payload.threadId,
      });
      notif.close();
    };
    playTransactionChime(soundTone);
    return true;
  } catch {
    return false;
  }
}

export function emitTransactionSyncEvent(
  event: Omit<TransactionSyncEvent, 'timestamp'>
): void {
  if (typeof window === 'undefined') return;
  const fullEvent: TransactionSyncEvent = {
    ...event,
    timestamp: Date.now(),
  };

  try {
    window.dispatchEvent(
      new CustomEvent<TransactionSyncEvent>(TX_SYNC_LOCAL_EVENT, {
        detail: fullEvent,
      })
    );
  } catch {
    // Abaikan
  }

  try {
    if ('BroadcastChannel' in window) {
      const ch = new BroadcastChannel(TX_SYNC_CHANNEL_NAME);
      ch.postMessage(fullEvent);
      ch.close();
    }
  } catch {
    // Abaikan jika BroadcastChannel dibatasi
  }
}

export function subscribeTransactionSync(
  callback: (event: TransactionSyncEvent) => void
): () => void {
  if (typeof window === 'undefined') return () => {};

  const handleLocal = (e: Event) => {
    const ce = e as CustomEvent<TransactionSyncEvent>;
    if (ce.detail) callback(ce.detail);
  };

  window.addEventListener(TX_SYNC_LOCAL_EVENT, handleLocal);

  let channel: BroadcastChannel | null = null;
  try {
    if ('BroadcastChannel' in window) {
      channel = new BroadcastChannel(TX_SYNC_CHANNEL_NAME);
      channel.onmessage = (ev) => {
        if (ev.data) {
          callback(ev.data as TransactionSyncEvent);
        }
      };
    }
  } catch {
    channel = null;
  }

  return () => {
    window.removeEventListener(TX_SYNC_LOCAL_EVENT, handleLocal);
    try {
      channel?.close();
    } catch {
      // Abaikan
    }
  };
}

export async function notifyBuyerOrderCreated(order: Order): Promise<void> {
  const sig = getOrderSignature(order);
  const key = `${order.user_id || 'buyer'}::${order.id}`;
  if (buyerNotifiedMap.get(key) === sig) return;
  buyerNotifiedMap.set(key, sig);

  await showExternalNotification({
    title: `Pesanan COD Terkirim · ${order.order_number}`,
    body: `Total ${formatRupiah(order.total_cod_idr)}. Menunggu konfirmasi dari penjual.`,
    tag: `buyer-order-${order.id}-${order.status}`,
    role: 'buyer',
    route: 'orders',
    orderId: order.id,
    soundTone: 'buyer',
  });
}

let buyerInitialSynced = false;

export async function syncAndNotifyBuyerOrders(
  buyerId: string,
  orders: Order[],
  storeName = 'Pasar Lokal'
): Promise<void> {
  if (!buyerId || !Array.isArray(orders)) return;

  const isFirstHydration = !buyerInitialSynced;
  buyerInitialSynced = true;

  const toNotify: Order[] = [];

  for (const ord of orders) {
    const key = `${buyerId}::${ord.id}`;
    const sig = getOrderSignature(ord);
    const prevSig = buyerNotifiedMap.get(key);

    if (prevSig === sig) continue;
    buyerNotifiedMap.set(key, sig);

    if (!isFirstHydration) {
      toNotify.push(ord);
    }
  }

  for (const ord of toNotify.slice(0, 2)) {
    const meta = ORDER_STATUS_META[ord.status];
    const label = meta?.label || ord.status;
    const title =
      ord.status === 'baru'
        ? `Pesanan ${ord.order_number} Terkirim`
        : `${storeName}: Pesanan ${ord.order_number} · ${label}`;

    const body =
      meta?.description ||
      `Total COD ${formatRupiah(ord.total_cod_idr)}.`;

    await showExternalNotification({
      title,
      body: `${body} (${formatRupiah(ord.total_cod_idr)})`,
      tag: `buyer-order-${ord.id}-${ord.status}`,
      role: 'buyer',
      route: 'orders',
      orderId: ord.id,
      requireInteraction: ord.status === 'diantar',
      soundTone: 'buyer',
    });
  }
}

let adminInitialSynced = false;

export async function syncAndNotifyAdminOrders(orders: Order[]): Promise<void> {
  if (!Array.isArray(orders)) return;

  const isFirstHydration = !adminInitialSynced;
  adminInitialSynced = true;

  const toNotify: { order: Order; kind: 'new' | 'cancelled_by_buyer' }[] = [];

  for (const ord of orders) {
    const sig = getOrderSignature(ord);
    const prevSig = adminNotifiedMap.get(ord.id);
    if (prevSig === sig) continue;

    adminNotifiedMap.set(ord.id, sig);

    if (!isFirstHydration) {
      if (!prevSig && ord.status === 'baru') {
        toNotify.push({ order: ord, kind: 'new' });
      } else if (ord.status === 'dibatalkan') {
        toNotify.push({ order: ord, kind: 'cancelled_by_buyer' });
      }
    }
  }

  const pendingCount = orders.filter((o) => o.status === 'baru').length;
  updateAppNotificationBadge(pendingCount);

  for (const entry of toNotify.slice(0, 2)) {
    const ord = entry.order;
    const items = ord.items || ord.order_items || [];
    const firstItem = items[0]?.product_name_snapshot;
    const itemCount = items.reduce((s, it) => s + it.quantity, 0);
    const itemSummary = firstItem
      ? `${firstItem}${itemCount > 1 ? ` (+${itemCount - 1} item)` : ''}`
      : `${itemCount} item`;

    if (entry.kind === 'cancelled_by_buyer') {
      await showExternalNotification({
        title: `Pesanan Dibatalkan · ${ord.order_number}`,
        body: `${ord.recipient_name} membatalkan pesanan.`,
        tag: `admin-order-cancel-${ord.id}`,
        role: 'admin',
        route: 'admin',
        orderId: ord.id,
        soundTone: 'seller',
      });
      continue;
    }

    await showExternalNotification({
      title: `Pesanan Baru Masuk · ${ord.order_number}`,
      body: `${ord.recipient_name} pesan ${itemSummary} · COD ${formatRupiah(
        ord.total_cod_idr
      )}`,
      tag: `admin-order-${ord.id}`,
      role: 'admin',
      route: 'admin',
      orderId: ord.id,
      requireInteraction: true,
      soundTone: 'seller',
    });
  }
}

export async function notifyIncomingChatOutside(
  thread: ChatThread,
  message: ChatMessage,
  storeName = 'Pasar Lokal'
): Promise<void> {
  const targetRole: NotificationTargetRole =
    message.sender_role === 'buyer' ? 'admin' : 'buyer';
  const key = `${targetRole}::${message.id}`;
  if (chatNotifiedMap.has(key)) return;
  chatNotifiedMap.set(key, message.created_at);

  const title =
    targetRole === 'admin'
      ? `Pesan Pembeli · ${thread.buyer_name}`
      : `Balasan ${storeName}`;

  const orderTag = thread.order_number ? `[${thread.order_number}] ` : '';

  await showExternalNotification({
    title,
    body: `${orderTag}${message.text}`,
    tag: `chat-${targetRole}-${thread.id}`,
    role: targetRole,
    route: 'chat',
    orderId: thread.order_id,
    threadId: thread.id,
    soundTone: 'chat',
  });
}

export async function syncAndNotifyUnreadChats(
  viewerRole: NotificationTargetRole,
  threads: ChatThread[],
  storeName = 'Pasar Lokal'
): Promise<void> {
  const toNotify: { thread: ChatThread; message: ChatMessage }[] = [];

  for (const thread of threads) {
    const unread =
      viewerRole === 'admin' ? thread.unread_for_admin : thread.unread_for_buyer;
    if (unread <= 0 || !thread.messages || thread.messages.length === 0) continue;

    const lastMsg = thread.messages[thread.messages.length - 1];
    const expectedSender = viewerRole === 'admin' ? 'buyer' : 'admin';
    if (lastMsg.sender_role !== expectedSender) continue;

    const key = `${viewerRole}::${lastMsg.id}`;
    if (chatNotifiedMap.has(key)) continue;

    chatNotifiedMap.set(key, lastMsg.created_at);
    toNotify.push({ thread, message: lastMsg });
  }

  for (const item of toNotify.slice(0, 2)) {
    const orderTag = item.thread.order_number
      ? `[${item.thread.order_number}] `
      : '';
    await showExternalNotification({
      title:
        viewerRole === 'admin'
          ? `Pesan Pembeli · ${item.thread.buyer_name}`
          : `Balasan ${storeName}`,
      body: `${orderTag}${item.message.text}`,
      tag: `chat-${viewerRole}-${item.thread.id}`,
      role: viewerRole,
      route: 'chat',
      orderId: item.thread.order_id,
      threadId: item.thread.id,
      soundTone: 'chat',
    });
  }
}

export async function sendTestExternalNotification(
  role: NotificationTargetRole,
  storeName = 'Pasar Lokal'
): Promise<boolean> {
  return showExternalNotification({
    title:
      role === 'admin'
        ? `Tes Notifikasi Penjual · ${storeName}`
        : `Tes Notifikasi Pembeli · ${storeName}`,
    body:
      role === 'admin'
        ? 'Notifikasi pesanan & pesan pembeli di luar aplikasi sudah aktif!'
        : 'Notifikasi status pesanan & balasan toko di luar aplikasi sudah aktif!',
    tag: `test-notif-${role}`,
    role,
    route: role === 'admin' ? 'admin' : 'orders',
    soundTone: role === 'admin' ? 'seller' : 'buyer',
  });
}
