// The always-on game server: runs the host on a fixed clock, saves to disk,
// talks to browsers over WebSocket, and serves the built browser client.
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { dirname, extname, join, normalize } from 'node:path';
import type { ClientMessage, ServerMessage } from '@game/shared';
import { defaultConfig } from '@game/sim';
import { WebSocketServer, type WebSocket } from 'ws';
import { GameHost, type HostSave } from './host';

export interface ServerOptions {
  port: number;
  savePath: string;
  seed?: number;
  /** Starting speed for a new world (a loaded world keeps its saved speed unless set). */
  speed?: number;
  /** Ignore any save and start a new world. */
  fresh?: boolean;
  /** Folder with the built browser client to serve, if any. */
  clientDir?: string;
  /** Real milliseconds between autosaves. */
  autosaveMs?: number;
  /** Real milliseconds between state broadcasts. */
  broadcastMs?: number;
  log?: (msg: string) => void;
}

export interface RunningServer {
  host: GameHost;
  port: number;
  save(): void;
  close(): Promise<void>;
}

export function loadOrCreate(opts: ServerOptions, log: (m: string) => void): GameHost {
  if (!opts.fresh && existsSync(opts.savePath)) {
    const save = JSON.parse(readFileSync(opts.savePath, 'utf8')) as HostSave;
    const host = new GameHost({ save }, randomUUID);
    if (opts.speed !== undefined) host.speed = opts.speed;
    log(`Loaded saved world from ${opts.savePath} (day ${Math.floor(host.world.tick / host.world.config.time.ticksPerDay)}, ${host.players.length} players).`);
    return host;
  }
  const seed = opts.seed ?? Math.floor(Math.random() * 1_000_000);
  log(`Created a new world with seed ${seed}.`);
  return new GameHost({ seed, config: defaultConfig(), speed: opts.speed ?? 1 }, randomUUID);
}

/** Write the save atomically (temp file, then rename) so a crash never leaves half a file. */
export function writeSave(host: GameHost, path: string): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify(host.toSave()));
  renameSync(tmp, path);
}

const MIME: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

export function startServer(opts: ServerOptions): Promise<RunningServer> {
  const log = opts.log ?? ((m: string) => console.log(m));
  const host = loadOrCreate(opts, log);
  const sockets = new Map<WebSocket, string | null>(); // socket -> playerId once joined

  const http: Server = createServer((req, res) => {
    const dir = opts.clientDir;
    if (!dir || !existsSync(dir)) {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('Game server is running. The browser client has not been built yet: run "npm run play".');
      return;
    }
    const url = (req.url ?? '/').split('?')[0] ?? '/';
    const rel = normalize(url === '/' ? '/index.html' : url).replace(/^(\.\.[/\\])+/, '');
    const file = join(dir, rel);
    if (!file.startsWith(dir) || !existsSync(file)) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  const wss = new WebSocketServer({ server: http, path: '/ws' });

  const send = (ws: WebSocket, msg: ServerMessage) => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
  };

  wss.on('connection', (ws) => {
    sockets.set(ws, null);
    ws.on('message', (data) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(String(data)) as ClientMessage;
        if (typeof msg !== 'object' || msg === null) throw new Error('not an object');
      } catch {
        return send(ws, { t: 'error', error: 'Bad message.' });
      }
      const playerId = sockets.get(ws) ?? null;
      if (msg.t === 'join') {
        if (playerId) return send(ws, { t: 'error', error: 'Already joined.' });
        const result = host.join(msg.name, msg.token, msg.people, msg.sub);
        if (!result.ok) return send(ws, { t: 'error', error: result.error });
        const p = result.player;
        sockets.set(ws, p.id);
        host.setOnline(p.id, true);
        log(`${p.name} (${p.id}) joined.`);
        const w = host.world;
        return send(ws, { t: 'welcome', token: p.token, playerId: p.id, realmId: p.realmId, isHost: host.isHost(p.id), width: w.width, height: w.height, terrain: w.terrain, config: w.config, snapshot: host.snapshot(), grand: host.grand, characterId: host.characterOf(p.id) });
      }
      if (!playerId) return send(ws, { t: 'error', error: 'Join first.' });
      if (msg.t === 'cmd') {
        const id = msg.id;
        host.submit(playerId, msg.cmd, (ok, error) => send(ws, { t: 'result', id, ok, error }));
      } else if (msg.t === 'gcmd') {
        const id = msg.id;
        host.submitGrand(playerId, msg.cmd, (r) => send(ws, { t: 'gresult', id, ok: r.ok, error: r.error, message: r.message }));
      } else if (msg.t === 'setSpeed') {
        const r = host.setSpeed(playerId, msg.speed);
        // Always answer, so the button can confirm or undo its instant highlight.
        send(ws, { t: 'speed', id: msg.id, ok: r.ok, speed: host.speed, error: r.error });
        if (r.ok) {
          log(`Speed set to ${msg.speed}x.`);
          // Tell everyone right away rather than waiting for the next update.
          const update = JSON.stringify({ t: 'state', snapshot: host.snapshot() } satisfies ServerMessage);
          for (const [other, pid] of sockets) if (pid && other !== ws && other.readyState === other.OPEN) other.send(update);
        }
      } else {
        send(ws, { t: 'error', error: 'Unknown message.' });
      }
    });
    ws.on('close', () => {
      const playerId = sockets.get(ws);
      sockets.delete(ws);
      // Offline only if no other tab of the same player is still open.
      if (playerId && ![...sockets.values()].includes(playerId)) host.setOnline(playerId, false);
    });
  });

  // Fixed-rate simulation clock, driven by real elapsed time.
  let last = performance.now();
  const loop = setInterval(() => {
    const now = performance.now();
    host.advance(now - last);
    last = now;
  }, 25);
  let grandSentDay = -1;
  const broadcast = setInterval(() => {
    const msg = JSON.stringify({ t: 'state', snapshot: host.snapshot() } satisfies ServerMessage);
    for (const [ws, pid] of sockets) if (pid && ws.readyState === ws.OPEN) ws.send(msg);
    if (host.grand.day !== grandSentDay) {
      grandSentDay = host.grand.day;
      const g = JSON.stringify({ t: 'gstate', state: host.grandState() } satisfies ServerMessage);
      for (const [ws, pid] of sockets) if (pid && ws.readyState === ws.OPEN) ws.send(g);
    }
  }, opts.broadcastMs ?? 200);
  const save = () => writeSave(host, opts.savePath);
  const autosave = setInterval(save, opts.autosaveMs ?? 30_000);

  return new Promise((resolve) => {
    http.listen(opts.port, () => {
      const address = http.address();
      const port = typeof address === 'object' && address ? address.port : opts.port;
      resolve({
        host,
        port,
        save,
        close: () =>
          new Promise<void>((done) => {
            clearInterval(loop);
            clearInterval(broadcast);
            clearInterval(autosave);
            save();
            for (const ws of sockets.keys()) ws.terminate();
            wss.close();
            http.close(() => done());
          }),
      });
    });
  });
}
