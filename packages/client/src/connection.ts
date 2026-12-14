// How the client talks to a game: over WebSocket to the real server, or to a
// game running inside this page (the standalone "play now" version).
import type { ClientMessage, ServerMessage } from '@game/shared';
import { GameHost, type HostSave } from '@game/server/host';
import { defaultConfig } from '@game/sim';

export interface Connection {
  send(msg: ClientMessage): void;
  onMessage(cb: (msg: ServerMessage) => void): void;
  onStatus(cb: (status: 'open' | 'closed') => void): void;
}

export function connectWebSocket(url: string): Connection {
  let handler: (msg: ServerMessage) => void = () => {};
  let statusHandler: (s: 'open' | 'closed') => void = () => {};
  let ws: WebSocket;
  const outbox: string[] = [];
  const open = () => {
    ws = new WebSocket(url);
    ws.onopen = () => {
      statusHandler('open');
      for (const m of outbox.splice(0)) ws.send(m);
    };
    ws.onmessage = (e) => handler(JSON.parse(String(e.data)) as ServerMessage);
    ws.onclose = () => {
      statusHandler('closed');
      setTimeout(open, 2000); // keep trying to reconnect
    };
  };
  open();
  return {
    send(msg) {
      const text = JSON.stringify(msg);
      if (ws.readyState === WebSocket.OPEN) ws.send(text);
      else outbox.push(text);
    },
    onMessage(cb) {
      handler = cb;
    },
    onStatus(cb) {
      statusHandler = cb;
    },
  };
}

const SAVE_KEY = 'untitled-standalone-save';
let resetting = false;

function storage(): Storage | null {
  try {
    const s = window.localStorage;
    s.setItem('__t', '1');
    s.removeItem('__t');
    return s;
  } catch {
    return null;
  }
}

/** Runs the whole game in this page, with two computer-run neighbours. */
export function connectLocal(): Connection {
  const store = storage();
  const token = () => Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  let host: GameHost;
  const saved = store?.getItem(SAVE_KEY);
  try {
    host = saved ? new GameHost({ save: JSON.parse(saved) as HostSave }, token) : new GameHost({ seed: Math.floor(Math.random() * 1e6), config: defaultConfig() }, token);
  } catch {
    host = new GameHost({ seed: Math.floor(Math.random() * 1e6), config: defaultConfig() }, token);
  }
  let handler: (msg: ServerMessage) => void = () => {};
  let me: string | null = null;
  // A copy, as over the network: the page must never change the world by accident.
  const deliver = (msg: ServerMessage) => {
    const copy = structuredClone(msg);
    setTimeout(() => handler(copy), 0);
  };

  let last = performance.now();
  setInterval(() => {
    const now = performance.now();
    host.advance(now - last);
    last = now;
  }, 25);
  let grandSentDay = -1;
  setInterval(() => {
    if (me) deliver({ t: 'state', snapshot: host.snapshot() });
    const vs = me ? host.visitState(me) : null;
    if (vs) deliver(vs);
    if (me && host.grand.day !== grandSentDay) {
      grandSentDay = host.grand.day;
      deliver({ t: 'gstate', state: host.grandState() });
      deliver({ t: 'gvillages', villages: host.villagesFor(me) });
    }
  }, 100);
  const save = () => !resetting && store?.setItem(SAVE_KEY, JSON.stringify(host.toSave()));
  setInterval(save, 10_000);
  window.addEventListener('beforeunload', save);

  return {
    send(msg) {
      if (msg.t === 'chat') {
        const line = me ? host.say(me, msg.text) : null;
        if (line) deliver({ t: 'chat', lines: [line] });
        return;
      }
      if (msg.t === 'join') {
        const first = host.players.length === 0;
        const r = host.join(msg.name, msg.token, msg.people, msg.sub);
        if (!r.ok) return deliver({ t: 'error', error: r.error });
        if (first) {
          host.addBot('Northmarch', 'dwarves', 'hill');
          host.addBot('Eastvale', 'orcs', 'mountain');
        }
        me = r.player.id;
        host.setOnline(me, true);
        const w = host.world;
        deliver({ t: 'welcome', token: r.player.token, playerId: me, realmId: r.player.realmId, isHost: host.isHost(me), width: w.width, height: w.height, terrain: w.terrain, config: w.config, snapshot: host.snapshot(), grand: host.grandFor(me), characterId: host.characterOf(me) });
      } else if (!me) {
        deliver({ t: 'error', error: 'Join first.' });
      } else if (msg.t === 'cmd') {
        const id = msg.id;
        host.submit(me, msg.cmd, (ok, error) => deliver({ t: 'result', id, ok, error }));
      } else if (msg.t === 'gcmd') {
        const id = msg.id;
        host.submitGrand(me, msg.cmd, (r) => {
          deliver({ t: 'gresult', id, ok: r.ok, error: r.error, message: r.message });
          if (r.ok) grandSentDay = -1;
        });
      } else if (msg.t === 'visit') {
        deliver(host.visit(me, msg.province));
      } else if (msg.t === 'vcmd') {
        const r = host.visitCommand(me, msg.cmd);
        deliver({ t: 'vresult', id: msg.id, ok: r.ok, ...(r.error ? { error: r.error } : {}) });
      } else if (msg.t === 'setSpeed') {
        const r = host.setSpeed(me, msg.speed);
        deliver({ t: 'speed', id: msg.id, ok: r.ok, speed: host.speed, error: r.error });
      }
    },
    onMessage(cb) {
      handler = cb;
    },
    onStatus(cb) {
      setTimeout(() => cb('open'), 0);
    },
  };
}

/** Forget the standalone world and start over (used by the "New world" button). */
/** Is there a single-player world saved in this browser? */
export function hasLocalSave(): boolean {
  return !!storage()?.getItem(SAVE_KEY);
}

export function resetLocal(): void {
  resetting = true;
  storage()?.removeItem(SAVE_KEY);
}
