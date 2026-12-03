import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type PresenceRole = 'buyer' | 'admin';

interface WsClientRecord {
  ws: WebSocket;
  clientId: string;
  role: PresenceRole;
  route: string;
  visible: boolean;
  lastSeen: number;
}

interface HttpClientRecord {
  clientId: string;
  role: PresenceRole;
  route: string;
  visible: boolean;
  lastSeen: number;
}

export interface PresenceSnapshot {
  type: 'presence_update';
  active_buyers: number;
  active_admins: number;
  page_counts: Record<string, number>;
  updated_at: string;
}

const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';
const STALE_CLIENT_MS = 45_000;
const HEARTBEAT_INTERVAL_MS = 15_000;

const wsClients = new Map<WebSocket, WsClientRecord>();
const httpFallbackClients = new Map<string, HttpClientRecord>();
let fallbackSeq = 0;
let broadcastTimer: ReturnType<typeof setTimeout> | null = null;
let lastBroadcastSignature = '';

function sanitizeRoute(raw: unknown): string {
  if (typeof raw !== 'string') return 'home';
  const clean = raw.trim().toLowerCase();
  if (
    clean === 'home' ||
    clean === 'categories' ||
    clean === 'product' ||
    clean === 'cart' ||
    clean === 'checkout' ||
    clean === 'orders' ||
    clean === 'account' ||
    clean === 'admin'
  ) {
    return clean;
  }
  return 'home';
}

function pruneStaleClients(): void {
  const now = Date.now();
  for (const [ws, rec] of wsClients.entries()) {
    if (ws.readyState !== WebSocket.OPEN || now - rec.lastSeen > STALE_CLIENT_MS) {
      wsClients.delete(ws);
      try {
        ws.terminate();
      } catch {
        // Ignore already-closed sockets
      }
    }
  }
  for (const [id, rec] of httpFallbackClients.entries()) {
    if (now - rec.lastSeen > STALE_CLIENT_MS) {
      httpFallbackClients.delete(id);
    }
  }
}

function buildPresenceSnapshot(): PresenceSnapshot {
  pruneStaleClients();

  const buyersById = new Map<string, string>();
  const adminsById = new Set<string>();

  for (const rec of wsClients.values()) {
    if (rec.role === 'buyer') {
      buyersById.set(rec.clientId, rec.route);
    } else {
      adminsById.add(rec.clientId);
    }
  }

  for (const rec of httpFallbackClients.values()) {
    if (rec.role === 'buyer') {
      if (!buyersById.has(rec.clientId)) {
        buyersById.set(rec.clientId, rec.route);
      }
    } else {
      adminsById.add(rec.clientId);
    }
  }

  const pageCounts: Record<string, number> = {};
  for (const route of buyersById.values()) {
    pageCounts[route] = (pageCounts[route] || 0) + 1;
  }

  return {
    type: 'presence_update',
    active_buyers: buyersById.size,
    active_admins: adminsById.size,
    page_counts: pageCounts,
    updated_at: new Date().toISOString(),
  };
}

function broadcastPresence(force = false): void {
  if (broadcastTimer) {
    clearTimeout(broadcastTimer);
  }
  broadcastTimer = setTimeout(() => {
    broadcastTimer = null;
    const snapshot = buildPresenceSnapshot();
    const signature = JSON.stringify({
      b: snapshot.active_buyers,
      a: snapshot.active_admins,
      p: snapshot.page_counts,
    });
    if (!force && signature === lastBroadcastSignature) {
      return;
    }
    lastBroadcastSignature = signature;
    const payload = JSON.stringify(snapshot);
    for (const [ws, rec] of wsClients.entries()) {
      if (ws.readyState === WebSocket.OPEN && rec.role === 'admin') {
        try {
          ws.send(payload);
        } catch {
          // Socket cleanup happens on next prune/close
        }
      }
    }
  }, 40);
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  // Endpoint snapshot presence real-time (untuk admin & health check)
  app.get('/api/presence', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(buildPresenceSnapshot());
  });

  // Fallback HTTP heartbeat jika WebSocket diblokir oleh proxy tertentu
  app.post('/api/presence/ping', (req, res) => {
    const body = (req.body || {}) as {
      clientId?: unknown;
      role?: unknown;
      route?: unknown;
      visible?: unknown;
    };
    const clientId =
      typeof body.clientId === 'string' && body.clientId.trim()
        ? body.clientId.trim().slice(0, 80)
        : '';
    if (!clientId) {
      res.status(400).json({ error: 'clientId required' });
      return;
    }
    const role: PresenceRole = body.role === 'admin' ? 'admin' : 'buyer';
    httpFallbackClients.set(clientId, {
      clientId,
      role,
      route: sanitizeRoute(body.route),
      visible: body.visible !== false,
      lastSeen: Date.now(),
    });
    broadcastPresence();
    res.json(buildPresenceSnapshot());
  });

  app.post('/api/presence/leave', (req, res) => {
    const body = (req.body || {}) as { clientId?: unknown };
    const clientId =
      typeof body.clientId === 'string' ? body.clientId.trim().slice(0, 80) : '';
    if (clientId) {
      httpFallbackClients.delete(clientId);
      broadcastPresence();
    }
    res.status(204).end();
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  wss.on('connection', (ws) => {
    fallbackSeq += 1;
    const defaultId = `ws-client-${fallbackSeq}`;
    const record: WsClientRecord = {
      ws,
      clientId: defaultId,
      role: 'buyer',
      route: 'home',
      visible: true,
      lastSeen: Date.now(),
    };
    wsClients.set(ws, record);

    ws.on('pong', () => {
      const current = wsClients.get(ws);
      if (current) {
        current.lastSeen = Date.now();
      }
    });

    ws.on('message', (raw) => {
      let msg: {
        type?: unknown;
        clientId?: unknown;
        role?: unknown;
        route?: unknown;
        visible?: unknown;
      } | null = null;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;

      const current = wsClients.get(ws);
      if (!current) return;
      current.lastSeen = Date.now();

      if (msg.type === 'bye') {
        wsClients.delete(ws);
        httpFallbackClients.delete(current.clientId);
        try {
          ws.close(1000, 'bye');
        } catch {
          // Ignore
        }
        broadcastPresence();
        return;
      }

      if (typeof msg.clientId === 'string' && msg.clientId.trim()) {
        current.clientId = msg.clientId.trim().slice(0, 80);
        // Deduplicate HTTP fallback if WS connected
        httpFallbackClients.delete(current.clientId);
      }
      if (msg.role === 'admin' || msg.role === 'buyer') {
        current.role = msg.role;
      }
      if (typeof msg.route === 'string') {
        current.route = sanitizeRoute(msg.route);
      }
      if (typeof msg.visible === 'boolean') {
        current.visible = msg.visible;
      }

      if (current.role === 'admin' && msg.type === 'hello') {
        try {
          ws.send(JSON.stringify(buildPresenceSnapshot()));
        } catch {
          // Ignore
        }
      }

      broadcastPresence();
    });

    ws.on('close', () => {
      const current = wsClients.get(ws);
      wsClients.delete(ws);
      if (current) {
        httpFallbackClients.delete(current.clientId);
      }
      broadcastPresence();
    });

    ws.on('error', () => {
      wsClients.delete(ws);
      broadcastPresence();
    });
  });

  server.on('upgrade', (req, socket, head) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      if (url.pathname === '/ws/presence') {
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit('connection', ws, req);
        });
      }
    } catch {
      // Ignore malformed upgrade URLs
    }
  });

  const heartbeatTimer = setInterval(() => {
    const beforeBuyers = buildPresenceSnapshot().active_buyers;
    for (const [ws, rec] of wsClients.entries()) {
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.ping();
        } catch {
          wsClients.delete(ws);
        }
      } else {
        wsClients.delete(ws);
      }
      if (Date.now() - rec.lastSeen > STALE_CLIENT_MS) {
        wsClients.delete(ws);
      }
    }
    const afterBuyers = buildPresenceSnapshot().active_buyers;
    if (beforeBuyers !== afterBuyers) {
      broadcastPresence(true);
    }
  }, HEARTBEAT_INTERVAL_MS);

  server.on('close', () => {
    clearInterval(heartbeatTimer);
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: { server },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  server.listen(PORT, HOST, () => {
    console.log(`Pasar Lokal server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
