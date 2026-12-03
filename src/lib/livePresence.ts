import { useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from './supabase';

export interface LivePresenceState {
  activeBuyers: number;
  activeAdmins: number;
  pageCounts: Record<string, number>;
  connected: boolean;
  transport: 'websocket' | 'supabase' | 'http' | 'connecting';
  updatedAt: string | null;
}

const TAB_CLIENT_ID_KEY = 'pasar_lokal_presence_tab_id_v1';
const PRESENCE_CHANNEL_NAME = 'pasar-lokal-storefront-presence-v1';

// Interval heartbeat hemat kuota & baterai (30s + jitter acak 0-4s untuk mencegah lonjakan serentak)
const BUYER_HEARTBEAT_BASE_MS = 30_000;
const BUYER_HEARTBEAT_JITTER_MS = 4_000;
const BACKGROUND_GRACE_MS = 15_000;

function getOrCreateTabClientId(): string {
  if (typeof window === 'undefined') return 'ssr';
  try {
    const existing = window.sessionStorage.getItem(TAB_CLIENT_ID_KEY);
    if (existing) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `tab-${crypto.randomUUID()}`
        : `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    window.sessionStorage.setItem(TAB_CLIENT_ID_KEY, generated);
    return generated;
  } catch {
    return `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }
}

function getPresenceWsUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws/presence`;
}

export const PRESENCE_ROUTE_LABELS: Record<string, string> = {
  home: 'Beranda Toko',
  categories: 'Jelajah Kategori',
  product: 'Detail Produk',
  cart: 'Keranjang',
  checkout: 'Checkout COD',
  orders: 'Pesanan',
  account: 'Akun Pembeli',
};

/**
 * Melaporkan sesi pembeli yang sedang aktif membuka etalase toko ke server real-time.
 * Hemat kuota & baterai: heartbeat tiap ~30 detik dengan jitter acak dan otomatis
 * berhenti/tidur saat tab di-minimize atau layar ponsel mati.
 */
export function useReportBuyerPresence({
  enabled,
  route,
  userId,
}: {
  enabled: boolean;
  route: string;
  userId?: string | null;
}): void {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const clientId = getOrCreateTabClientId();
    const wsUrl = getPresenceWsUrl();
    const heartbeatMs =
      BUYER_HEARTBEAT_BASE_MS + Math.floor(Math.random() * BUYER_HEARTBEAT_JITTER_MS);

    let ws: WebSocket | null = null;
    let wsConnected = false;
    let disposed = false;
    let isSuspendedHidden = document.visibilityState === 'hidden';
    let reconnectTimer: number | null = null;
    let heartbeatTimer: number | null = null;
    let httpFallbackTimer: number | null = null;
    let backgroundTimer: number | null = null;
    let reconnectAttempts = 0;

    const sendPayload = (type: 'hello' | 'heartbeat' | 'bye') => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(
            JSON.stringify({
              type,
              clientId,
              role: 'buyer',
              route,
            })
          );
        } catch {
          // Ignore send errors
        }
      }
    };

    const sendHttpPing = async () => {
      if (isSuspendedHidden || disposed) return;
      try {
        await fetch('/api/presence/ping', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            clientId,
            role: 'buyer',
            route,
          }),
          keepalive: true,
        });
      } catch {
        // Ignore network errors when offline
      }
    };

    const startHttpFallback = () => {
      if (httpFallbackTimer !== null || isSuspendedHidden || disposed) return;
      void sendHttpPing();
      httpFallbackTimer = window.setInterval(() => {
        if (!wsConnected && !isSuspendedHidden) {
          void sendHttpPing();
        }
      }, heartbeatMs);
    };

    const stopHttpFallback = () => {
      if (httpFallbackTimer !== null) {
        window.clearInterval(httpFallbackTimer);
        httpFallbackTimer = null;
      }
    };

    const startHeartbeatTimer = () => {
      if (heartbeatTimer !== null || isSuspendedHidden || disposed) return;
      heartbeatTimer = window.setInterval(() => {
        if (wsConnected && !isSuspendedHidden) {
          sendPayload('heartbeat');
        }
      }, heartbeatMs);
    };

    const stopHeartbeatTimer = () => {
      if (heartbeatTimer !== null) {
        window.clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
    };

    const closeActiveConnection = (sendByeBeacon: boolean) => {
      stopHeartbeatTimer();
      stopHttpFallback();
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      sendPayload('bye');
      if (ws) {
        try {
          ws.onclose = null;
          ws.close(1000, 'idle');
        } catch {
          // Ignore
        }
        ws = null;
      }
      wsConnected = false;
      if (sendByeBeacon && navigator.sendBeacon) {
        const blob = new Blob([JSON.stringify({ clientId })], {
          type: 'application/json',
        });
        navigator.sendBeacon('/api/presence/leave', blob);
      }
    };

    const connectWs = () => {
      if (disposed || isSuspendedHidden || !wsUrl) return;
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        return;
      }
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        startHttpFallback();
        return;
      }

      ws.onopen = () => {
        wsConnected = true;
        reconnectAttempts = 0;
        stopHttpFallback();
        sendPayload('hello');
        startHeartbeatTimer();
      };

      ws.onclose = () => {
        wsConnected = false;
        ws = null;
        stopHeartbeatTimer();
        if (disposed || isSuspendedHidden) return;
        startHttpFallback();
        reconnectAttempts += 1;
        const baseDelay = Math.min(20_000, 1_500 * Math.pow(1.6, Math.min(reconnectAttempts, 5)));
        const jitter = Math.floor(Math.random() * 1_500);
        reconnectTimer = window.setTimeout(connectWs, baseDelay + jitter);
      };

      ws.onerror = () => {
        // onclose handles fallback + backoff reconnect
      };
    };

    if (!isSuspendedHidden) {
      connectWs();
    }

    const handleVisibility = () => {
      if (disposed) return;
      if (document.visibilityState === 'hidden') {
        if (backgroundTimer !== null) {
          window.clearTimeout(backgroundTimer);
        }
        // Beri tenggang 15 detik agar perpindahan aplikasi singkat tidak putus-nyambung,
        // lalu lepaskan socket & hentikan heartbeat agar baterai & kuota ponsel hemat.
        backgroundTimer = window.setTimeout(() => {
          backgroundTimer = null;
          if (document.visibilityState === 'hidden' && !disposed) {
            isSuspendedHidden = true;
            closeActiveConnection(true);
          }
        }, BACKGROUND_GRACE_MS);
      } else {
        if (backgroundTimer !== null) {
          window.clearTimeout(backgroundTimer);
          backgroundTimer = null;
        }
        const wasSuspended = isSuspendedHidden;
        isSuspendedHidden = false;
        if (wasSuspended || !wsConnected) {
          connectWs();
        } else {
          sendPayload('heartbeat');
        }
      }
    };

    const handleUnload = () => {
      closeActiveConnection(true);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);

    // Optional Supabase Realtime Presence channel for static CDN deployments without Express WS
    let sbChannel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
    if (isSupabaseConfigured && supabase && !isSuspendedHidden) {
      sbChannel = supabase.channel(PRESENCE_CHANNEL_NAME, {
        config: { presence: { key: clientId } },
      });
      sbChannel.subscribe((status) => {
        if (status === 'SUBSCRIBED' && sbChannel) {
          void sbChannel.track({
            clientId,
            userId: userId || null,
            role: 'buyer',
            route,
            online_at: new Date().toISOString(),
          });
        }
      });
    }

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
      if (backgroundTimer !== null) {
        window.clearTimeout(backgroundTimer);
      }
      closeActiveConnection(true);
      if (sbChannel && supabase) {
        void supabase.removeChannel(sbChannel);
      }
    };
  }, [enabled, route, userId]);
}

/**
 * Berlangganan jumlah pembeli yang sedang aktif membuka toko secara real-time di Dashboard Penjual.
 */
export function useLiveStorePresence({
  enabled,
}: {
  enabled: boolean;
}): LivePresenceState {
  const [state, setState] = useState<LivePresenceState>({
    activeBuyers: 0,
    activeAdmins: 0,
    pageCounts: {},
    connected: false,
    transport: 'connecting',
    updatedAt: null,
  });

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const adminClientId = `admin-${getOrCreateTabClientId()}`;
    const wsUrl = getPresenceWsUrl();

    let ws: WebSocket | null = null;
    let wsConnected = false;
    let disposed = false;
    let reconnectTimer: number | null = null;
    let heartbeatTimer: number | null = null;
    let pollTimer: number | null = null;
    let reconnectAttempts = 0;

    const applySnapshot = (
      data: {
        active_buyers?: number;
        active_admins?: number;
        page_counts?: Record<string, number>;
        updated_at?: string;
      },
      transport: LivePresenceState['transport']
    ) => {
      setState({
        activeBuyers: Math.max(0, Number(data.active_buyers || 0)),
        activeAdmins: Math.max(0, Number(data.active_admins || 0)),
        pageCounts:
          data.page_counts && typeof data.page_counts === 'object'
            ? data.page_counts
            : {},
        connected: true,
        transport,
        updatedAt: data.updated_at || new Date().toISOString(),
      });
    };

    const fetchHttpSnapshot = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const res = await fetch('/api/presence', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (!disposed && !wsConnected) {
          applySnapshot(data, 'http');
        }
      } catch {
        // Ignore network errors
      }
    };

    const startPollingFallback = () => {
      if (pollTimer !== null) return;
      void fetchHttpSnapshot();
      pollTimer = window.setInterval(() => {
        if (!wsConnected) {
          void fetchHttpSnapshot();
        }
      }, 5000);
    };

    const stopPollingFallback = () => {
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    const connectWs = () => {
      if (disposed || !wsUrl) return;
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        startPollingFallback();
        return;
      }

      ws.onopen = () => {
        wsConnected = true;
        reconnectAttempts = 0;
        stopPollingFallback();
        try {
          ws?.send(
            JSON.stringify({
              type: 'hello',
              clientId: adminClientId,
              role: 'admin',
              route: 'admin',
            })
          );
        } catch {
          // Ignore
        }
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data?.type === 'presence_update') {
            applySnapshot(data, 'websocket');
          }
        } catch {
          // Ignore malformed frames
        }
      };

      ws.onclose = () => {
        wsConnected = false;
        ws = null;
        if (disposed) return;
        startPollingFallback();
        reconnectAttempts += 1;
        const delay = Math.min(20_000, 1_500 * Math.pow(1.6, Math.min(reconnectAttempts, 5)));
        reconnectTimer = window.setTimeout(connectWs, delay);
      };

      ws.onerror = () => {
        // onclose handles fallback
      };
    };

    connectWs();

    heartbeatTimer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(
            JSON.stringify({
              type: 'heartbeat',
              clientId: adminClientId,
              role: 'admin',
              route: 'admin',
            })
          );
        } catch {
          // Ignore
        }
      }
    }, 30_000);

    // Optional Supabase Realtime Presence subscription when WS server is unavailable
    let sbChannel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
    if (isSupabaseConfigured && supabase) {
      sbChannel = supabase.channel(PRESENCE_CHANNEL_NAME);
      sbChannel
        .on('presence', { event: 'sync' }, () => {
          if (wsConnected || !sbChannel || disposed) return;
          const presenceMap = sbChannel.presenceState<{
            role?: string;
            route?: string;
          }>();
          let buyers = 0;
          const pageCounts: Record<string, number> = {};
          Object.values(presenceMap).forEach((entries) => {
            const first = entries?.[0];
            if (first && first.role === 'buyer') {
              buyers += 1;
              const r = first.route || 'home';
              pageCounts[r] = (pageCounts[r] || 0) + 1;
            }
          });
          setState((prev) =>
            prev.transport === 'websocket'
              ? prev
              : {
                  activeBuyers: buyers,
                  activeAdmins: 1,
                  pageCounts,
                  connected: true,
                  transport: 'supabase',
                  updatedAt: new Date().toISOString(),
                }
          );
        })
        .subscribe();
    }

    return () => {
      disposed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (heartbeatTimer !== null) window.clearInterval(heartbeatTimer);
      stopPollingFallback();
      if (ws) {
        try {
          ws.send(JSON.stringify({ type: 'bye', clientId: adminClientId }));
          ws.close(1000, 'cleanup');
        } catch {
          // Ignore
        }
      }
      if (sbChannel && supabase) {
        void supabase.removeChannel(sbChannel);
      }
    };
  }, [enabled]);

  return state;
}
