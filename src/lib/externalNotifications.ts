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

const PREF_ENABLED_KEY = 'pasar_lokal_ext_notif_enabled_v1';
const PREF_SOUND_KEY = 'pasar_lokal_ext_notif_sound_v1';
const AUTO_PROMPTED_KEY = 'pasar_lokal_auto_notif_prompted_v1';
const BUYER_NOTIFIED_MAP_KEY = 'pasar_lokal_notified_buyer_orders_v1';
const ADMIN_NOTIFIED_MAP_KEY = 'pasar_lokal_notified_admin_orders_v1';
const CHAT_NOTIFIED_MAP_KEY = 'pasar_lokal_notified_chats_v1';
const TX_SYNC_STORAGE_KEY = 'pasar_lokal_tx_sync_ping_v1';
const TX_SYNC_CHANNEL_NAME = 'pasar_lokal_tx_sync_v1';
const TX_SYNC_LOCAL_EVENT = 'pasar_lokal_tx_sync_local';
const NOTIF_PREF_EVENT = 'pasar_lokal_notif_pref_changed';
export const NOTIFICATION_CLICK_EVENT = 'pasar_lokal_notification_click_action';

// Order demo bawaan agar tidak memicu spam notifikasi saat pertama kali buka aplikasi
const SEEDED_DEMO_ORDER_SIGNATURES: Record<string, string> = {
  'ord-demo-1': 'menunggu_konfirmasi|pending_confirmation|2026-11-28T01:30:00Z',
  'ord-demo-selesai': 'selesai|calculated|2026-11-24T07:20:00Z',
};

let lastChimeAt = 0;

function readBoolStorage(key: string, defaultValue: boolean): boolean {
  if (typeof window === 'undefined') return defaultValue;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return defaultValue;
    return raw === '1' || raw === 'true';
  } catch {
    return defaultValue;
  }
}

function writeBoolStorage(key: string, val: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, val ? '1' : '0');
  } catch {
    // Abaikan jika penyimpanan penuh
  }
}

function readJsonMap<T extends Record<string, string>>(key: string): T {
  if (typeof window === 'undefined') return {} as T;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return {} as T;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as T) : ({} as T);
  } catch {
    return {} as T;
  }
}

function writeJsonMap(key: string, map: Record<string, string>): void {
  if (typeof window === 'undefined') return;
  try {
    const entries = Object.entries(map);
    const trimmed =
      entries.length > 200 ? Object.fromEntries(entries.slice(-200)) : map;
    window.localStorage.setItem(key, JSON.stringify(trimmed));
  } catch {
    // Abaikan jika penyimpanan penuh
  }
}

export function getOrderSignature(order: Order): string {
  return `${order.status}|${order.shipping_status}|${order.updated_at || order.created_at}`;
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
  return readBoolStorage(PREF_ENABLED_KEY, true);
}

export function setExternalNotificationEnabled(enabled: boolean): void {
  writeBoolStorage(PREF_ENABLED_KEY, enabled);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NOTIF_PREF_EVENT));
  }
}

export function isExternalNotificationSoundEnabled(): boolean {
  return readBoolStorage(PREF_SOUND_KEY, true);
}

export function setExternalNotificationSoundEnabled(enabled: boolean): void {
  writeBoolStorage(PREF_SOUND_KEY, enabled);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NOTIF_PREF_EVENT));
  }
}

export function subscribeNotificationPreferences(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handleStorage = (e: StorageEvent) => {
    if (e.key === PREF_ENABLED_KEY || e.key === PREF_SOUND_KEY) {
      cb();
    }
  };
  window.addEventListener(NOTIF_PREF_EVENT, cb);
  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener(NOTIF_PREF_EVENT, cb);
    window.removeEventListener('storage', handleStorage);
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

  const scopeKey = `${AUTO_PROMPTED_KEY}_${isStandalone ? 'pwa' : 'web'}`;
  if (readBoolStorage(scopeKey, false)) {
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
      writeBoolStorage(scopeKey, true);
    }
    const perm = await requestExternalNotificationPermission();
    if (perm !== 'default') {
      finished = true;
      cleanup();
      writeBoolStorage(scopeKey, true);
    }
  };

  const handleFirstInteraction = () => {
    void attemptAutoRequest(true);
  };

  // Di mode aplikasi terpasang (PWA/APK), coba langsung saat dibuka;
  // jika browser mewajibkan sentuhan pertama, otomatis minta izin saat sentuhan pertama.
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
    // Abaikan jika browser memblokir AudioContext sebelum interaksi pengguna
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

  try {
    window.localStorage.setItem(TX_SYNC_STORAGE_KEY, JSON.stringify(fullEvent));
  } catch {
    // Abaikan jika storage penuh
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

  const handleStorage = (e: StorageEvent) => {
    if (e.key === TX_SYNC_STORAGE_KEY && e.newValue) {
      try {
        const parsed = JSON.parse(e.newValue) as TransactionSyncEvent;
        callback(parsed);
      } catch {
        callback({ type: 'orders_changed', timestamp: Date.now() });
      }
    } else if (e.key === 'pasar_lokal_orders_v1') {
      callback({ type: 'orders_changed', timestamp: Date.now() });
    }
  };

  window.addEventListener(TX_SYNC_LOCAL_EVENT, handleLocal);
  window.addEventListener('storage', handleStorage);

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
    window.removeEventListener('storage', handleStorage);
    try {
      channel?.close();
    } catch {
      // Abaikan
    }
  };
}

export async function notifyBuyerOrderCreated(order: Order): Promise<void> {
  const sig = getOrderSignature(order);
  const map = readJsonMap(BUYER_NOTIFIED_MAP_KEY);
  const key = `${order.user_id || 'buyer'}::${order.id}`;
  if (map[key] === sig) return;
  map[key] = sig;
  writeJsonMap(BUYER_NOTIFIED_MAP_KEY, map);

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

export async function syncAndNotifyBuyerOrders(
  buyerId: string,
  orders: Order[],
  storeName = 'Pasar Lokal'
): Promise<void> {
  if (!buyerId || !Array.isArray(orders)) return;
  const map = readJsonMap(BUYER_NOTIFIED_MAP_KEY);
  let changed = false;

  const toNotify: Order[] = [];

  for (const ord of orders) {
    const key = `${buyerId}::${ord.id}`;
    const sig = getOrderSignature(ord);
    const prevSig = map[key];

    if (prevSig === sig) continue;

    // Jangan spam demo fixture statis selama belum pernah berubah dari bawaan
    const seededSig = SEEDED_DEMO_ORDER_SIGNATURES[ord.id];
    if (!prevSig && seededSig && seededSig === sig) {
      map[key] = sig;
      changed = true;
      continue;
    }

    map[key] = sig;
    changed = true;
    toNotify.push(ord);
  }

  if (changed) {
    writeJsonMap(BUYER_NOTIFIED_MAP_KEY, map);
  }

  // Batasi maksimal 2 pop-up sekaligus agar tray notifikasi HP tetap rapi
  for (const ord of toNotify.slice(0, 2)) {
    const meta = ORDER_STATUS_META[ord.status];
    const label = meta?.label || ord.status;
    const latestNote =
      ord.history && ord.history.length > 0
        ? ord.history[ord.history.length - 1].note
        : '';

    const title =
      ord.status === 'menunggu_konfirmasi'
        ? `Pesanan ${ord.order_number} Terkirim`
        : `${storeName}: Pesanan ${ord.order_number} · ${label}`;

    const body =
      latestNote ||
      meta?.description ||
      `Total COD ${formatRupiah(ord.total_cod_idr)}.`;

    await showExternalNotification({
      title,
      body: `${body} (${formatRupiah(ord.total_cod_idr)})`,
      tag: `buyer-order-${ord.id}-${ord.status}`,
      role: 'buyer',
      route: 'orders',
      orderId: ord.id,
      requireInteraction: ord.status === 'dalam_pengantaran',
      soundTone: 'buyer',
    });
  }
}

export async function syncAndNotifyAdminOrders(orders: Order[]): Promise<void> {
  if (!Array.isArray(orders)) return;
  const map = readJsonMap(ADMIN_NOTIFIED_MAP_KEY);
  let changed = false;

  const toNotify: { order: Order; kind: 'new' | 'cancelled_by_buyer' }[] = [];

  for (const ord of orders) {
    const sig = getOrderSignature(ord);
    const prevSig = map[ord.id];
    if (prevSig === sig) continue;

    // Abaikan fixture demo awal jika belum ada perubahan baru
    const seededSig = SEEDED_DEMO_ORDER_SIGNATURES[ord.id];
    if (!prevSig && seededSig && seededSig === sig) {
      map[ord.id] = sig;
      changed = true;
      continue;
    }

    const lastHist =
      ord.history && ord.history.length > 0
        ? ord.history[ord.history.length - 1]
        : undefined;
    const isAdminUpdate = lastHist?.actor_role === 'admin';

    map[ord.id] = sig;
    changed = true;

    if (!isAdminUpdate) {
      if (!prevSig && ord.status === 'menunggu_konfirmasi') {
        toNotify.push({ order: ord, kind: 'new' });
      } else if (ord.status === 'dibatalkan') {
        toNotify.push({ order: ord, kind: 'cancelled_by_buyer' });
      }
    }
  }

  if (changed) {
    writeJsonMap(ADMIN_NOTIFIED_MAP_KEY, map);
  }

  const pendingCount = orders.filter(
    (o) => o.status === 'menunggu_konfirmasi'
  ).length;
  updateAppNotificationBadge(pendingCount);

  for (const entry of toNotify.slice(0, 2)) {
    const ord = entry.order;
    const firstItem = ord.items?.[0]?.product_name_snapshot;
    const itemCount = ord.items?.reduce((s, it) => s + it.quantity, 0) || 0;
    const itemSummary = firstItem
      ? `${firstItem}${itemCount > 1 ? ` (+${itemCount - 1} item)` : ''}`
      : `${itemCount} item`;

    if (entry.kind === 'cancelled_by_buyer') {
      await showExternalNotification({
        title: `Pesanan Dibatalkan · ${ord.order_number}`,
        body: `${ord.recipient_name} membatalkan pesanan (${ord.cancel_reason || 'tanpa alasan'}).`,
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
  const map = readJsonMap(CHAT_NOTIFIED_MAP_KEY);
  const key = `${targetRole}::${message.id}`;
  if (map[key]) return;
  map[key] = message.created_at;
  writeJsonMap(CHAT_NOTIFIED_MAP_KEY, map);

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
  const map = readJsonMap(CHAT_NOTIFIED_MAP_KEY);
  let changed = false;
  const toNotify: { thread: ChatThread; message: ChatMessage }[] = [];

  for (const thread of threads) {
    const unread =
      viewerRole === 'admin' ? thread.unread_for_admin : thread.unread_for_buyer;
    if (unread <= 0 || !thread.messages || thread.messages.length === 0) continue;

    const lastMsg = thread.messages[thread.messages.length - 1];
    const expectedSender = viewerRole === 'admin' ? 'buyer' : 'admin';
    if (lastMsg.sender_role !== expectedSender) continue;

    // Abaikan chat demo bawaan tanggal 2026-11-28
    if (lastMsg.id.startsWith('msg-demo-')) continue;

    const key = `${viewerRole}::${lastMsg.id}`;
    if (map[key]) continue;

    map[key] = lastMsg.created_at;
    changed = true;
    toNotify.push({ thread, message: lastMsg });
  }

  if (changed) {
    writeJsonMap(CHAT_NOTIFIED_MAP_KEY, map);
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
