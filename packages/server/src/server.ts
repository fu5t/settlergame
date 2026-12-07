// The always-on game server: runs the host on a fixed clock, saves to disk,
// talks to browsers over WebSocket, and serves the built browser client.
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { networkInterfaces } from 'node:os';
import { dirname, extname, join, normalize } from 'node:path';
import type { ClientMessage, GameInfo, ServerMessage } from '@game/shared';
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
  /** The main world. */
  host: GameHost;
  /** Every game on the server, by id ('main' is the main world). */
  rooms: Map<string, { id: string; host: GameHost }>;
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

/** One game on the server: the main world (saves/world.json) or a game made in the launcher. */
interface Room {
  id: string;
  host: GameHost;
  savePath: string;
  grandSentDay: number;
}

function roomInfo(room: Room, withCode: boolean): GameInfo {
  const h = room.host;
  return {
    id: room.id,
    name: h.meta.name,
    solo: h.meta.solo,
    private: h.meta.code !== '',
    ...(withCode && h.meta.code ? { code: h.meta.code } : {}),
    players: h.players.length,
    online: h.onlineCount(),
    day: Math.floor(h.world.tick / h.world.config.time.ticksPerDay) + 1,
  };
}

const BOTS: [string, string, string][] = [
  ['Northmarch', 'dwarves', 'hill'],
  ['Eastvale', 'orcs', 'mountain'],
];

export function startServer(opts: ServerOptions): Promise<RunningServer> {
  const log = opts.log ?? ((m: string) => console.log(m));
  const main: Room = { id: 'main', host: loadOrCreate(opts, log), savePath: opts.savePath, grandSentDay: -1 };
  const rooms = new Map<string, Room>([['main', main]]);
  // Games made in the launcher live next to the main save, one file each.
  const gamesDir = join(dirname(opts.savePath), 'games');
  if (!opts.fresh && existsSync(gamesDir)) {
    for (const f of readdirSync(gamesDir).filter((x) => x.endsWith('.json'))) {
      try {
        const save = JSON.parse(readFileSync(join(gamesDir, f), 'utf8')) as HostSave;
        const id = f.slice(0, -5);
        rooms.set(id, { id, host: new GameHost({ save }, randomUUID), savePath: join(gamesDir, f), grandSentDay: -1 });
      } catch (e) {
        log(`Could not load game ${f}: ${String(e)}`);
      }
    }
  }
  const sockets = new Map<WebSocket, { room: Room; playerId: string } | null>();

  const newGame = (name: string, solo: boolean, isPrivate: boolean): Room => {
    const id = randomUUID().slice(0, 8);
    const host = new GameHost({ seed: Math.floor(Math.random() * 1_000_000), config: defaultConfig(), speed: 1 }, randomUUID);
    host.meta = { name: name.trim().slice(0, 32) || (solo ? 'Single-player' : 'New game'), solo, code: isPrivate ? randomUUID().slice(0, 6).toUpperCase() : '' };
    const room: Room = { id, host, savePath: join(gamesDir, `${id}.json`), grandSentDay: -1 };
    rooms.set(id, room);
    writeSave(host, room.savePath);
    log(`New ${solo ? 'single-player ' : ''}game "${host.meta.name}" (${id}).`);
    return room;
  };

  const readBody = (req: import('node:http').IncomingMessage): Promise<Record<string, unknown>> =>
    new Promise((done) => {
      let data = '';
      req.on('data', (c) => {
        data += String(c);
        if (data.length > 10_000) req.destroy();
      });
      req.on('end', () => {
        try {
          done(JSON.parse(data || '{}') as Record<string, unknown>);
        } catch {
          done({});
        }
      });
    });

  const http: Server = createServer((req, res) => {
    const url = (req.url ?? '/').split('?')[0] ?? '/';
    // The launcher's small API: list games and make new ones.
    if (url === '/api/info' && req.method === 'GET') {
      // This computer's addresses on the home network, so invite links work for friends on it.
      const lan = Object.values(networkInterfaces())
        .flat()
        .filter((a) => a && a.family === 'IPv4' && !a.internal)
        .map((a) => a!.address);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ lan }));
      return;
    }
    if (url === '/api/games' && req.method === 'GET') {
      const list = [...rooms.values()].filter((r) => !r.host.meta.solo && r.host.meta.code === '').map((r) => roomInfo(r, false));
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(list));
      return;
    }
    if (url.startsWith('/api/games/') && req.method === 'GET') {
      const room = rooms.get(decodeURIComponent(url.slice('/api/games/'.length)));
      res.writeHead(room ? 200 : 404, { 'content-type': 'application/json' });
      res.end(JSON.stringify(room ? roomInfo(room, false) : { error: 'No such game.' }));
      return;
    }
    if (url === '/api/games' && req.method === 'POST') {
      void readBody(req).then((b) => {
        if (rooms.size >= 60) {
          res.writeHead(400, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ error: 'This server already has many games. Ask the host to clear some out.' }));
          return;
        }
        const room = newGame(String(b.name ?? ''), b.solo === true, b.private === true);
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(roomInfo(room, true)));
      });
      return;
    }
    const dir = opts.clientDir;
    if (!dir || !existsSync(dir)) {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('Game server is running. The browser client has not been built yet: run "npm run play".');
      return;
    }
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
      const seat = sockets.get(ws) ?? null;
      if (msg.t === 'join') {
        if (seat) return send(ws, { t: 'error', error: 'Already joined.' });
        const room = rooms.get(msg.game ?? 'main');
        if (!room) return send(ws, { t: 'error', error: 'That game no longer exists. Go back to the launcher.' });
        const host = room.host;
        const known = msg.token ? host.players.find((p) => p.token === msg.token) : undefined;
        if (!known) {
          if (host.meta.code && String(msg.code ?? '').toUpperCase() !== host.meta.code) return send(ws, { t: 'error', error: 'This game is private: you need its invite code.' });
          if (host.meta.solo && host.players.length > 0) return send(ws, { t: 'error', error: 'That is someone else\'s single-player game.' });
        }
        const first = host.players.length === 0;
        const result = host.join(msg.name, msg.token, msg.people, msg.sub);
        if (!result.ok) return send(ws, { t: 'error', error: result.error });
        // Single-player games get two computer-run neighbours, like the browser-only version.
        if (first && host.meta.solo) for (const [name, people, sub] of BOTS) host.addBot(name, people, sub);
        const p = result.player;
        sockets.set(ws, { room, playerId: p.id });
        host.setOnline(p.id, true);
        log(`${p.name} (${p.id}) joined ${room.id === 'main' ? 'the main world' : `"${host.meta.name}"`}.`);
        const w = host.world;
        send(ws, { t: 'welcome', token: p.token, playerId: p.id, realmId: p.realmId, isHost: host.isHost(p.id), width: w.width, height: w.height, terrain: w.terrain, config: w.config, snapshot: host.snapshot(), grand: host.grand, characterId: host.characterOf(p.id), game: roomInfo(room, true) });
        if (host.chat.length) send(ws, { t: 'chat', lines: host.chat.slice(-30) });
        return;
      }
      if (!seat) return send(ws, { t: 'error', error: 'Join first.' });
      const { room, playerId } = seat;
      const host = room.host;
      if (msg.t === 'cmd') {
        const id = msg.id;
        host.submit(playerId, msg.cmd, (ok, error) => send(ws, { t: 'result', id, ok, error }));
      } else if (msg.t === 'gcmd') {
        const id = msg.id;
        host.submitGrand(playerId, msg.cmd, (r) => send(ws, { t: 'gresult', id, ok: r.ok, error: r.error, message: r.message }));
      } else if (msg.t === 'chat') {
        const line = host.say(playerId, msg.text);
        if (line) {
          const out = JSON.stringify({ t: 'chat', lines: [line] } satisfies ServerMessage);
          for (const [other, s] of sockets) if (s?.room === room && other.readyState === other.OPEN) other.send(out);
        }
      } else if (msg.t === 'setSpeed') {
        const r = host.setSpeed(playerId, msg.speed);
        // Always answer, so the button can confirm or undo its instant highlight.
        send(ws, { t: 'speed', id: msg.id, ok: r.ok, speed: host.speed, error: r.error });
        if (r.ok) {
          log(`Speed set to ${msg.speed}x.`);
          // Tell everyone in this game right away rather than waiting for the next update.
          const update = JSON.stringify({ t: 'state', snapshot: host.snapshot() } satisfies ServerMessage);
          for (const [other, s] of sockets) if (s?.room === room && other !== ws && other.readyState === other.OPEN) other.send(update);
        }
      } else {
        send(ws, { t: 'error', error: 'Unknown message.' });
      }
    });
    ws.on('close', () => {
      const seat = sockets.get(ws);
      sockets.delete(ws);
      // Offline only if no other tab of the same player is still open.
      if (seat && ![...sockets.values()].some((s) => s?.room === seat.room && s.playerId === seat.playerId)) seat.room.host.setOnline(seat.playerId, false);
    });
  });

  // Fixed-rate simulation clock, driven by real elapsed time. Single-player games wait while their player is away.
  let last = performance.now();
  const loop = setInterval(() => {
    const now = performance.now();
    for (const room of rooms.values()) {
      if (room.host.meta.solo && room.host.onlineCount() === 0) continue;
      room.host.advance(now - last);
    }
    last = now;
  }, 25);
  const broadcast = setInterval(() => {
    for (const room of rooms.values()) {
      const members = [...sockets].filter(([ws, s]) => s?.room === room && ws.readyState === ws.OPEN).map(([ws]) => ws);
      if (!members.length) continue;
      const msg = JSON.stringify({ t: 'state', snapshot: room.host.snapshot() } satisfies ServerMessage);
      for (const ws of members) ws.send(msg);
      if (room.host.grand.day !== room.grandSentDay) {
        room.grandSentDay = room.host.grand.day;
        const g = JSON.stringify({ t: 'gstate', state: room.host.grandState() } satisfies ServerMessage);
        for (const ws of members) ws.send(g);
      }
    }
  }, opts.broadcastMs ?? 200);
  const save = () => {
    for (const room of rooms.values()) writeSave(room.host, room.savePath);
  };
  const autosave = setInterval(save, opts.autosaveMs ?? 30_000);

  return new Promise((resolve) => {
    http.listen(opts.port, () => {
      const address = http.address();
      const port = typeof address === 'object' && address ? address.port : opts.port;
      resolve({
        host: main.host,
        rooms,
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
