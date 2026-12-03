import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type PresenceRole = 'buyer' | 'admin';

interface SessionEntry {
  clientId: string;
  role: PresenceRole;
  route: string;
  sockets: Set<WebSocket>;
  lastSeen: number;
}

interface WsMeta {
  clientId: string;
  registered: boolean;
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
const STALE_CLIENT_MS = 95_000;
const SOFT_PING_AFTER_MS = 65_000;
const BROADCAST_INTERVAL_MS = 1_000;
const SWEEP_INTERVAL_MS = 2_000;
const SWEEP_CHUNK_SIZE = 5_000;

// O(1) incremental state — never scans all buyers on heartbeat or broadcast
const sessions = new Map<string, SessionEntry>();
const wsMeta = new Map<WebSocket, WsMeta>();
const adminSockets = new Set<WebSocket>();
const pageCounts: Record<string, number> = {};
let buyerCount = 0;
let adminCount = 0;
let dirty = false;
let fallbackSeq = 0;
let sweepIter: IterableIterator<[string, SessionEntry]> | null = null;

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

function addCounters(role: PresenceRole, route: string): void {
  if (role === 'buyer') {
    buyerCount += 1;
    pageCounts[route] = (pageCounts[route] || 0) + 1;
  } else {
    adminCount += 1;
  }
  dirty = true;
}

function removeCounters(role: PresenceRole, route: string): void {
  if (role === 'buyer') {
    buyerCount = Math.max(0, buyerCount - 1);
    const next = (pageCounts[route] || 0) - 1;
    if (next <= 0) {
      delete pageCounts[route];
    } else {
      pageCounts[route] = next;
    }
  } else {
    adminCount = Math.max(0, adminCount - 1);
  }
  dirty = true;
}

function upsertSessionActivity(
  clientId: string,
  role: PresenceRole,
  route: string,
  ws?: WebSocket
): void {
  const now = Date.now();
  let entry = sessions.get(clientId);

  if (!entry) {
    entry = {
      clientId,
      role,
      route,
      sockets: new Set<WebSocket>(),
      lastSeen: now,
    };
    if (ws) entry.sockets.add(ws);
    sessions.set(clientId, entry);
    addCounters(role, route);
  } else {
    entry.lastSeen = now;
    if (ws) entry.sockets.add(ws);
    if (entry.role !== role || entry.route !== route) {
      removeCounters(entry.role, entry.route);
      entry.role = role;
      entry.route = route;
      addCounters(role, route);
    }
  }

  if (ws) {
    if (role === 'admin') {
      adminSockets.add(ws);
    } else {
      adminSockets.delete(ws);
    }
  }
}

function detachSocket(ws: WebSocket): void {
  adminSockets.delete(ws);
  const meta = wsMeta.get(ws);
  wsMeta.delete(ws);
  if (!meta) return;

  const entry = sessions.get(meta.clientId);
  if (!entry) return;

  entry.sockets.delete(ws);
  if (entry.sockets.size === 0) {
    sessions.delete(meta.clientId);
    removeCounters(entry.role, entry.route);
  }
}

function removeSessionById(clientId: string): void {
  const entry = sessions.get(clientId);
  if (!entry) return;
  for (const sock of entry.sockets) {
    adminSockets.delete(sock);
    wsMeta.delete(sock);
  }
  sessions.delete(clientId);
  removeCounters(entry.role, entry.route);
}

function buildPresenceSnapshot(): PresenceSnapshot {
  return {
    type: 'presence_update',
    active_buyers: buyerCount,
    active_admins: adminCount,
    page_counts: { ...pageCounts },
    updated_at: new Date().toISOString(),
  };
}

function flushBroadcastIfDirty(): void {
  if (!dirty) return;
  dirty = false;
  if (adminSockets.size === 0) return;

  const payload = JSON.stringify(buildPresenceSnapshot());
  for (const ws of adminSockets) {
    if (ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(payload);
      } catch {
        // Closed socket will be cleaned up on close/sweep
      }
    }
  }
}

function sweepStaleChunk(): void {
  if (sessions.size === 0) {
    sweepIter = null;
    return;
  }
  if (!sweepIter) {
    sweepIter = sessions.entries();
  }

  const now = Date.now();
  let processed = 0;

  while (processed < SWEEP_CHUNK_SIZE) {
    const next = sweepIter.next();
    if (next.done) {
      sweepIter = null;
      break;
    }
    processed += 1;
    const [clientId, entry] = next.value;

    // Clean any closed sockets attached to this session
    if (entry.sockets.size > 0) {
      for (const sock of entry.sockets) {
        if (sock.readyState !== WebSocket.OPEN) {
          entry.sockets.delete(sock);
          adminSockets.delete(sock);
          wsMeta.delete(sock);
        }
      }
    }

    const idleMs = now - entry.lastSeen;
    if (idleMs > STALE_CLIENT_MS) {
      for (const sock of entry.sockets) {
        adminSockets.delete(sock);
        wsMeta.delete(sock);
        try {
          sock.terminate();
        } catch {
          // Ignore already-closed sockets
        }
      }
      sessions.delete(clientId);
      removeCounters(entry.role, entry.route);
    } else if (idleMs > SOFT_PING_AFTER_MS && entry.sockets.size > 0) {
      for (const sock of entry.sockets) {
        if (sock.readyState === WebSocket.OPEN) {
          try {
            sock.ping();
          } catch {
            // Ignore failed ping
          }
        }
      }
    }
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '32kb' }));
  app.use(express.text({ type: 'text/plain', limit: '4kb' }));

  // Endpoint snapshot presence real-time O(1)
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
    upsertSessionActivity(clientId, role, sanitizeRoute(body.route));
    res.json(buildPresenceSnapshot());
  });

  app.post('/api/presence/leave', (req, res) => {
    let body = req.body as { clientId?: unknown } | string | undefined;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body) as { clientId?: unknown };
      } catch {
        body = undefined;
      }
    }
    const clientId =
      body && typeof body === 'object' && typeof body.clientId === 'string'
        ? body.clientId.trim().slice(0, 80)
        : '';
    if (clientId) {
      removeSessionById(clientId);
    }
    res.status(204).end();
  });

  app.get('/catatan-persiapan-rilis.txt', (_req, res) => {
    const releaseNotesPath = path.resolve(
      __dirname,
      '.aistudio/artifacts/brain/609510f8-7593-40ff-a58f-12f649c0fe49/catatan_persiapan_rilis.txt'
    );
    if (!fs.existsSync(releaseNotesPath)) {
      res.status(404).type('text/plain; charset=utf-8').send('File catatan rilis tidak ditemukan.');
      return;
    }
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="catatan-persiapan-rilis.txt"'
    );
    res.sendFile(releaseNotesPath);
  });

  const server = http.createServer(app);
  // perMessageDeflate: false avoids ~250KB zlib context allocation per concurrent socket
  const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false });

  wss.on('connection', (ws) => {
    fallbackSeq += 1;
    const defaultId = `ws-client-${fallbackSeq}`;
    wsMeta.set(ws, { clientId: defaultId, registered: false });

    ws.on('pong', () => {
      const meta = wsMeta.get(ws);
      if (!meta || !meta.registered) return;
      const entry = sessions.get(meta.clientId);
      if (entry) {
        entry.lastSeen = Date.now();
      }
    });

    ws.on('message', (raw) => {
      let msg: {
        type?: unknown;
        clientId?: unknown;
        role?: unknown;
        route?: unknown;
      } | null = null;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;

      const meta = wsMeta.get(ws);
      if (!meta) return;

      if (msg.type === 'bye') {
        detachSocket(ws);
        try {
          ws.close(1000, 'bye');
        } catch {
          // Ignore
        }
        return;
      }

      const incomingId =
        typeof msg.clientId === 'string' && msg.clientId.trim()
          ? msg.clientId.trim().slice(0, 80)
          : meta.clientId;

      if (incomingId !== meta.clientId) {
        const oldEntry = sessions.get(meta.clientId);
        if (oldEntry) {
          oldEntry.sockets.delete(ws);
          if (oldEntry.sockets.size === 0) {
            sessions.delete(meta.clientId);
            removeCounters(oldEntry.role, oldEntry.route);
          }
        }
        meta.clientId = incomingId;
      }

      const prevEntry = meta.registered ? sessions.get(meta.clientId) : undefined;
      const role: PresenceRole =
        msg.role === 'admin' || msg.role === 'buyer'
          ? msg.role
          : prevEntry?.role || 'buyer';
      const route =
        typeof msg.route === 'string'
          ? sanitizeRoute(msg.route)
          : prevEntry?.route || 'home';

      meta.registered = true;
      upsertSessionActivity(meta.clientId, role, route, ws);

      if (role === 'admin' && msg.type === 'hello' && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify(buildPresenceSnapshot()));
        } catch {
          // Ignore
        }
      }
    });

    ws.on('close', () => {
      detachSocket(ws);
    });

    ws.on('error', () => {
      detachSocket(ws);
    });
  });

  const isProd = process.env.NODE_ENV === 'production';

  server.on('upgrade', (req, socket, head) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      if (url.pathname === '/ws/presence') {
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit('connection', ws, req);
        });
      } else if (isProd) {
        socket.destroy();
      }
    } catch {
      if (isProd) socket.destroy();
    }
  });

  // Fixed-interval O(1) broadcast (no clearTimeout starvation) & chunked expiry sweep
  const broadcastTimer = setInterval(flushBroadcastIfDirty, BROADCAST_INTERVAL_MS);
  const sweepTimer = setInterval(sweepStaleChunk, SWEEP_INTERVAL_MS);

  server.on('close', () => {
    clearInterval(broadcastTimer);
    clearInterval(sweepTimer);
  });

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
