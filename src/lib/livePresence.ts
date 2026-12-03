import { useEffect, useRef, useState } from 'react';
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

// ID unik per muatan halaman agar beacon `leave` saat reload (F5) tidak menghapus sesi halaman baru
const PAGE_INSTANCE_SUFFIX =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID().slice(0, 8)
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

function getOrCreateTabClientId(): string {
  if (typeof window === 'undefined') return 'ssr';
  try {
    let base = window.sessionStorage.getItem(TAB_CLIENT_ID_KEY);
    if (!base) {
      base =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `tab-${crypto.randomUUID().slice(0, 18)}`
          : `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      window.sessionStorage.setItem(TAB_CLIENT_ID_KEY, base);
    }
    return `${base}:${PAGE_INSTANCE_SUFFIX}`;
  } catch {
    return `tab-${PAGE_INSTANCE_SUFFIX}`;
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
 * Perpindahan halaman mengirim pembaruan route inkremental tanpa memutus WebSocket.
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
  const routeRef = useRef(route);
  const userIdRef = useRef(userId);
  const syncRouteUpdateRef = useRef<(() => void) | null>(null);

  routeRef.current = route;
  userIdRef.current = userId;

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') {
      syncRouteUpdateRef.current = null;
      return;
    }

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

    let sbChannel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
    let sbSubscribed = false;

    const sendPayload = (type: 'hello' | 'heartbeat' | 'bye') => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(
            JSON.stringify({
              type,
              clientId,
              role: 'buyer',
              route: routeRef.current,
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
            route: routeRef.current,
          }),
          keepalive: true,
        });
      } catch {
        // Ignore network errors when offline
      }
    };

    const trackSupabasePresence = () => {
      if (sbChannel && sbSubscribed && !isSuspendedHidden && !disposed) {
        void sbChannel.track({
          clientId,
          userId: userIdRef.current || null,
          role: 'buyer',
          route: routeRef.current,
          online_at: new Date().toISOString(),
        });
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

    syncRouteUpdateRef.current = () => {
      if (disposed || isSuspendedHidden) return;
      if (ws && ws.readyState === WebSocket.OPEN) {
        sendPayload('heartbeat');
      } else if (httpFallbackTimer !== null) {
        void sendHttpPing();
      }
      trackSupabasePresence();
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
            if (sbChannel && sbSubscribed) {
              void sbChannel.untrack();
            }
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
        trackSupabasePresence();
      }
    };

    const handleUnload = () => {
      closeActiveConnection(true);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);

    // Optional Supabase Realtime Presence channel for static CDN deployments without Express WS
    if (isSupabaseConfigured && supabase) {
      sbChannel = supabase.channel(PRESENCE_CHANNEL_NAME, {
        config: { presence: { key: clientId } },
      });
      sbChannel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          sbSubscribed = true;
          trackSupabasePresence();
        } else {
          sbSubscribed = false;
        }
      });
    }

    return () => {
      disposed = true;
      syncRouteUpdateRef.current = null;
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
  }, [enabled]);

  // Pembaruan rute/user inkremental tanpa memutus WebSocket
  useEffect(() => {
    if (!enabled) return;
    syncRouteUpdateRef.current?.();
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
      if (document.visibilityState === 'hidden' || disposed) return;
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

    const sendAdminHello = () => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(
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
      }
    };

    const connectWs = () => {
      if (disposed || !wsUrl) return;
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        return;
      }
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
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
        sendAdminHello();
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

    // Sinkronisasi awal instan via HTTP sambil menunggu handshake WebSocket
    void fetchHttpSnapshot();
    connectWs();

    const handleVisibility = () => {
      if (disposed || document.visibilityState !== 'visible') return;
      if (ws && ws.readyState === WebSocket.OPEN) {
        sendAdminHello();
      } else {
        connectWs();
        void fetchHttpSnapshot();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);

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
      document.removeEventListener('visibilitychange', handleVisibility);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (heartbeatTimer !== null) window.clearInterval(heartbeatTimer);
      stopPollingFallback();
      if (ws) {
        try {
          ws.onclose = null;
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
