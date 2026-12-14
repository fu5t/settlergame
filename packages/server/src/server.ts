// The always-on game server: runs the host on a fixed clock, saves to disk,
// talks to browsers over WebSocket, and serves the built browser client.
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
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
  /** Where the creative-mode keys are kept (default: admin.json next to the save). */
  adminPath?: string;
}

/** A creative-mode key: the owner's (made on first start) or one the owner gave a friend. */
export interface AdminKey {
  key: string;
  name: string;
  owner: boolean;
  created: string;
}

export interface RunningServer {
  /** The main world. */
  host: GameHost;
  /** Every game on the server, by id ('main' is the main world). */
  rooms: Map<string, { id: string; host: GameHost }>;
  port: number;
  /** The owner's creative-mode key. */
  ownerKey: string;
  save(): void;
  close(): Promise<void>;
}

export function loadOrCreate(opts: ServerOptions, log: (m: string) => void): GameHost {
  const loaded = opts.fresh ? null : loadHost(opts.savePath, log);
  if (loaded) {
    const host = loaded;
    if (opts.speed !== undefined) host.speed = opts.speed;
    log(`Loaded saved world from ${opts.savePath} (day ${Math.floor(host.world.tick / host.world.config.time.ticksPerDay)}, ${host.players.length} players).`);
    return host;
  }
  const seed = opts.seed ?? Math.floor(Math.random() * 1_000_000);
  log(`Created a new world with seed ${seed}.`);
  return new GameHost({ seed, config: defaultConfig(), speed: opts.speed ?? 0 }, randomUUID);
}

/** Write the save atomically (temp file, then rename) so a crash never leaves half a file. The previous save stays as .bak. */
export function writeSave(host: GameHost, path: string): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify(host.toSave()));
  if (existsSync(path)) renameSync(path, `${path}.bak`);
  renameSync(tmp, path);
}

/**
 * Load a save; if it is unreadable, try the previous one (.bak). A broken file is moved aside
 * (never deleted) so the next autosave cannot overwrite it. Null when neither loads.
 */
export function loadHost(path: string, log: (m: string) => void): GameHost | null {
  for (const file of [path, `${path}.bak`]) {
    if (!existsSync(file)) continue;
    try {
      const host = new GameHost({ save: JSON.parse(readFileSync(file, 'utf8')) as HostSave }, randomUUID);
      if (file !== path) log(`The save ${path} could not be read: loaded the previous one (${file}) instead.`);
      return host;
    } catch (e) {
      const aside = `${file}.broken-${Date.now()}`;
      renameSync(file, aside);
      log(`Could not load ${file} (${String(e)}). Kept it as ${aside}.`);
    }
  }
  return null;
}

const MIME: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

/** One game on the server: the main world (saves/world.json) or a game made in the launcher. */
interface Room {
  id: string;
  host: GameHost;
  savePath: string;
  grandSentDay: number;
  /** When its last tick error was reported (errors are logged at most once a minute). */
  lastError?: number;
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
    ...(h.meta.creative ? { creative: true } : {}),
  };
}

/** Load the creative-mode keys, making the owner's key on first start. */
function loadKeys(path: string, port: number, log: (m: string) => void): AdminKey[] {
  let keys: AdminKey[] = [];
  if (existsSync(path)) {
    try {
      keys = (JSON.parse(readFileSync(path, 'utf8')) as { keys: AdminKey[] }).keys.filter((k) => typeof k.key === 'string' && k.key.length >= 16);
    } catch (e) {
      log(`Could not read ${path}: ${String(e)}`);
    }
  }
  if (!keys.some((k) => k.owner)) {
    keys.unshift({ key: randomBytes(12).toString('hex'), name: 'Owner', owner: true, created: new Date().toISOString() });
    log('Made a new creative-mode key for the owner.');
  }
  saveKeys(path, keys);
  const owner = keys.find((k) => k.owner)!;
  // A plain note next to the saves, so the owner can always find their link.
  writeFileSync(
    join(dirname(path), 'CREATIVE-KEY.txt'),
    [
      'Creative mode: your private testing tools.',
      'Keep this secret. Anyone with this key can change your games.',
      '',
      `Your key: ${owner.key}`,
      '',
      'Open this link once on this computer (the browser remembers it):',
      `  http://localhost:${port}/?admin=${owner.key}`,
      'On another device on your home network, put this PC\'s address in place of "localhost".',
      '',
      'Then the launcher shows a "Creative" section, and inside any game the panel opens with F9.',
      'Give friends their own key from the panel (Keys tab), and take it back there too.',
      'To change your own key: stop the server, delete admin.json in this folder, and start it again.',
      '',
    ].join('\n'),
  );
  return keys;
}

function saveKeys(path: string, keys: AdminKey[]): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify({ keys }, null, 2));
  renameSync(tmp, path);
}

const BOTS: [string, string, string][] = [
  ['Northmarch', 'dwarves', 'hill'],
  ['Eastvale', 'orcs', 'mountain'],
  ['Silverbrook', 'elves', ''],
  ['Wheatfold', 'halflings', ''],
];
/** Computer villages every game keeps as neighbours. */
const MIN_NEIGHBOURS = 2;
function ensureNeighbours(host: GameHost): void {
  let bots = host.players.filter((p) => p.bot).length;
  for (const [name, people, sub] of BOTS) {
    if (bots >= MIN_NEIGHBOURS) break;
    if (host.world.realms.some((r) => r.name === name)) continue;
    try {
      host.addBot(name, people, sub || undefined);
      bots++;
    } catch {
      break; // no room left on the map
    }
  }
}

export function startServer(opts: ServerOptions): Promise<RunningServer> {
  const log = opts.log ?? ((m: string) => console.log(m));
  const main: Room = { id: 'main', host: loadOrCreate(opts, log), savePath: opts.savePath, grandSentDay: -1 };
  const rooms = new Map<string, Room>([['main', main]]);
  // Games made in the launcher live next to the main save, one file each.
  const gamesDir = join(dirname(opts.savePath), 'games');
  if (!opts.fresh && existsSync(gamesDir)) {
    for (const f of readdirSync(gamesDir).filter((x) => x.endsWith('.json'))) {
      try {
        const host = loadHost(join(gamesDir, f), log);
        const id = f.slice(0, -5);
        if (host) rooms.set(id, { id, host, savePath: join(gamesDir, f), grandSentDay: -1 });
      } catch (e) {
        log(`Could not load game ${f}: ${String(e)}`);
      }
    }
  }
  const sockets = new Map<WebSocket, { room: Room; playerId: string } | null>();
  const socketIp = new Map<WebSocket, string>();

  // ---- Creative mode keys ----
  const adminPath = opts.adminPath ?? join(dirname(opts.savePath), 'admin.json');
  const keys = loadKeys(adminPath, opts.port, log);
  // Too many wrong keys from one address: refuse that address for a while.
  const failures = new Map<string, { n: number; until: number }>();
  const blocked = (ip: string) => (failures.get(ip)?.until ?? 0) > Date.now();
  const checkKey = (key: unknown, ip: string): AdminKey | null => {
    if (blocked(ip)) return null;
    const given = Buffer.from(String(key ?? ''));
    const found = keys.find((k) => {
      const want = Buffer.from(k.key);
      return want.length === given.length && timingSafeEqual(want, given);
    });
    if (found) {
      failures.delete(ip);
      return found;
    }
    if (String(key ?? '') !== '') {
      const f = failures.get(ip) ?? { n: 0, until: 0 };
      f.n++;
      if (f.n >= 8) {
        f.until = Date.now() + 10 * 60_000;
        f.n = 0;
        log(`Too many wrong creative keys from ${ip}: blocked for 10 minutes.`);
      }
      failures.set(ip, f);
    }
    return null;
  };

  const newGame = (name: string, solo: boolean, isPrivate: boolean, creative = false): Room => {
    const id = randomUUID().slice(0, 8);
    const host = new GameHost({ seed: Math.floor(Math.random() * 1_000_000), config: defaultConfig(), speed: 0 }, randomUUID);
    host.meta = { name: name.trim().slice(0, 32) || (creative ? 'Creative world' : solo ? 'Single-player' : 'New game'), solo, code: isPrivate ? randomUUID().slice(0, 6).toUpperCase() : '', ...(creative ? { creative: true } : {}) };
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
      const list = [...rooms.values()].filter((r) => !r.host.meta.solo && !r.host.meta.creative && r.host.meta.code === '').map((r) => roomInfo(r, false));
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(list));
      return;
    }
    if (url.startsWith('/api/games/') && req.method === 'GET') {
      const found = rooms.get(decodeURIComponent(url.slice('/api/games/'.length)));
      // Creative worlds stay invisible to everyone else.
      const room = found?.host.meta.creative ? undefined : found;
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
    // Creative mode: only with a key. Wrong keys get the same answer as no such page.
    if (url.startsWith('/api/admin/') && req.method === 'POST') {
      const ip = req.socket.remoteAddress ?? '?';
      void readBody(req).then((b) => {
        const reply = (code: number, body: unknown) => {
          res.writeHead(code, { 'content-type': 'application/json' });
          res.end(JSON.stringify(body));
        };
        const who = checkKey(b.key, ip);
        if (!who) return reply(404, { error: 'Not found.' });
        const what = url.slice('/api/admin/'.length);
        if (what === 'check') return reply(200, { ok: true, name: who.name, owner: who.owner });
        if (what === 'games') return reply(200, [...rooms.values()].filter((r) => r.host.meta.creative).map((r) => roomInfo(r, true)));
        if (what === 'newgame') {
          if ([...rooms.values()].filter((r) => r.host.meta.creative).length >= 20) return reply(400, { error: 'There are already 20 creative worlds. Delete some first.' });
          const room = newGame(String(b.name ?? ''), false, false, true);
          room.host.speed = 4;
          log(`${who.name} made the creative world "${room.host.meta.name}".`);
          return reply(200, roomInfo(room, true));
        }
        if (what === 'deletegame') {
          const room = rooms.get(String(b.id ?? ''));
          if (!room?.host.meta.creative) return reply(400, { error: 'Only creative worlds can be deleted here.' });
          rooms.delete(room.id);
          for (const [ws, seat] of sockets) if (seat?.room === room) ws.close();
          for (const file of [room.savePath, `${room.savePath}.bak`]) {
            try {
              unlinkSync(file);
            } catch {
              // already gone
            }
          }
          log(`${who.name} deleted the creative world "${room.host.meta.name}".`);
          return reply(200, { ok: true });
        }
        if (what === 'keys') {
          if (!who.owner) return reply(403, { error: 'Only the owner can give out or take back keys.' });
          if (b.action === 'add') {
            const name = String(b.name ?? '').trim().slice(0, 32);
            if (!name) return reply(400, { error: 'Give the key a name (whose it is).' });
            if (keys.length >= 50) return reply(400, { error: 'That is a lot of keys. Take some back first.' });
            const k: AdminKey = { key: randomBytes(12).toString('hex'), name, owner: false, created: new Date().toISOString() };
            keys.push(k);
            saveKeys(adminPath, keys);
            log(`Owner gave a creative key to ${name}.`);
            return reply(200, { ok: true, key: k.key, name });
          }
          if (b.action === 'remove') {
            const i = keys.findIndex((k) => !k.owner && k.key.startsWith(String(b.prefix ?? '#')) && k.name === b.name);
            if (i < 0) return reply(400, { error: 'No such key.' });
            const [gone] = keys.splice(i, 1);
            saveKeys(adminPath, keys);
            log(`Owner took back ${gone!.name}'s creative key.`);
            return reply(200, { ok: true });
          }
          return reply(200, keys.map((k) => ({ name: k.name, owner: k.owner, prefix: k.key.slice(0, 6), created: k.created })));
        }
        return reply(404, { error: 'Not found.' });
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
  // 256 KB per message is far above any real command; bigger ones are refused before they are read.
  // Compression: village snapshots are ~300 KB of JSON with 800 villagers, ~30 KB compressed (matters for online play).
  const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 256 * 1024, perMessageDeflate: { zlibDeflateOptions: { level: 1 }, threshold: 1024 } });

  const send = (ws: WebSocket, msg: ServerMessage) => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
  };

  wss.on('connection', (ws, req) => {
    sockets.set(ws, null);
    socketIp.set(ws, req.socket.remoteAddress ?? '?');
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
        // Creative worlds: only people with a creative key, every time (a key taken back locks them out).
        if (host.meta.creative && !checkKey(msg.admin, socketIp.get(ws) ?? '?')) return send(ws, { t: 'error', error: 'That game no longer exists. Go back to the launcher.' });
        if (!known) {
          if (host.meta.code && String(msg.code ?? '').toUpperCase() !== host.meta.code) return send(ws, { t: 'error', error: 'This game is private: you need its invite code.' });
          if (host.meta.solo && host.players.length > 0) return send(ws, { t: 'error', error: 'That is someone else\'s single-player game.' });
        }
        const first = host.players.length === 0;
        const result = host.join(msg.name, msg.token, msg.people, msg.sub);
        if (!result.ok) return send(ws, { t: 'error', error: result.error });
        // Every game has at least two real computer-run villages as neighbours (no made-up ones).
        void first;
        ensureNeighbours(host);
        const p = result.player;
        sockets.set(ws, { room, playerId: p.id });
        host.setOnline(p.id, true);
        log(`${p.name} (${p.id}) joined ${room.id === 'main' ? 'the main world' : `"${host.meta.name}"`}.`);
        const w = host.world;
        send(ws, { t: 'welcome', token: p.token, playerId: p.id, realmId: p.realmId, isHost: host.isHost(p.id), width: w.width, height: w.height, terrain: w.terrain, config: w.config, snapshot: host.snapshot(), grand: host.grandFor(p.id), characterId: host.characterOf(p.id), game: roomInfo(room, true) });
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
        host.submitGrand(playerId, msg.cmd, (r) => {
          send(ws, { t: 'gresult', id, ok: r.ok, error: r.error, message: r.message });
          // Show what the command changed at the next broadcast, even while the game is paused.
          if (r.ok) room.grandSentDay = -1;
        });
      } else if (msg.t === 'chat') {
        const line = host.say(playerId, msg.text);
        if (line) {
          const out = JSON.stringify({ t: 'chat', lines: [line] } satisfies ServerMessage);
          for (const [other, s] of sockets) if (s?.room === room && other.readyState === other.OPEN) other.send(out);
        }
      } else if (msg.t === 'visit') {
        send(ws, host.visit(playerId, typeof msg.province === 'number' ? msg.province : null));
      } else if (msg.t === 'vcmd') {
        const r = host.visitCommand(playerId, msg.cmd);
        send(ws, { t: 'vresult', id: msg.id, ok: r.ok, ...(r.error ? { error: r.error } : {}) });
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
      } else if (msg.t === 'dev') {
        const id = msg.id;
        const who = checkKey(msg.key, socketIp.get(ws) ?? '?');
        if (!who) return send(ws, { t: 'devresult', id, ok: false, error: 'Unknown message.' });
        const action = String(msg.action ?? '');
        const r = host.dev(playerId, action, msg.args && typeof msg.args === 'object' ? msg.args : {});
        if (action !== 'stats') log(`[Creative] ${who.name} in ${room.id === 'main' ? 'the main world' : `"${host.meta.name}"`}: ${action} -> ${r.ok ? r.message : r.error}`);
        send(ws, { t: 'devresult', id, ok: r.ok, error: r.error, message: r.message, data: r.data });
        if (r.configChanged) {
          const update = JSON.stringify({ t: 'config', config: host.world.config, grandConfig: host.grand.config } satisfies ServerMessage);
          for (const [other, s] of sockets) if (s?.room === room && other.readyState === other.OPEN) other.send(update);
        }
      } else {
        send(ws, { t: 'error', error: 'Unknown message.' });
      }
    });
    ws.on('close', () => {
      const seat = sockets.get(ws);
      sockets.delete(ws);
      socketIp.delete(ws);
      // Offline only if no other tab of the same player is still open.
      if (seat && ![...sockets.values()].some((s) => s?.room === seat.room && s.playerId === seat.playerId)) seat.room.host.setOnline(seat.playerId, false);
    });
  });

  // Fixed-rate simulation clock, driven by real elapsed time. Single-player games wait while their player is away.
  let last = performance.now();
  const loop = setInterval(() => {
    const now = performance.now();
    for (const room of rooms.values()) {
      if ((room.host.meta.solo || room.host.meta.creative) && room.host.onlineCount() === 0) continue;
      try {
        room.host.advance(now - last);
      } catch (e) {
        // A rule bug must not take every game down with it: report it (once a minute) and carry on.
        if (now - (room.lastError ?? -Infinity) > 60_000) log(`Error in game "${room.id}" on tick ${room.host.world.tick}: ${(e as Error).stack ?? String(e)}`);
        room.lastError = now;
      }
    }
    last = now;
  }, 25);
  const broadcast = setInterval(() => {
    for (const room of rooms.values()) {
      const members = [...sockets].filter(([ws, s]) => s?.room === room && ws.readyState === ws.OPEN).map(([ws]) => ws);
      if (!members.length) continue;
      const msg = JSON.stringify({ t: 'state', snapshot: room.host.snapshot() } satisfies ServerMessage);
      for (const ws of members) {
        ws.send(msg);
        const who = sockets.get(ws);
        const vs = who ? room.host.visitState(who.playerId) : null;
        if (vs) ws.send(JSON.stringify(vs));
      }
      if (room.host.grand.day !== room.grandSentDay) {
        room.grandSentDay = room.host.grand.day;
        const g = JSON.stringify({ t: 'gstate', state: room.host.grandState() } satisfies ServerMessage);
        for (const ws of members) {
          ws.send(g);
          const who = sockets.get(ws);
          if (who) ws.send(JSON.stringify({ t: 'gvillages', villages: room.host.villagesFor(who.playerId) } satisfies ServerMessage));
        }
      }
    }
  }, opts.broadcastMs ?? 200);
  const save = () => {
    for (const room of rooms.values()) {
      try {
        writeSave(room.host, room.savePath);
      } catch (e) {
        log(`Could not save game "${room.id}": ${String(e)}`);
      }
    }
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
        ownerKey: keys.find((k) => k.owner)!.key,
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
