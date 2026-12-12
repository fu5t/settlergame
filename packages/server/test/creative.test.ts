// Creative mode: keys, hidden creative worlds, stats, cheats and live settings.
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { ServerMessage } from '@game/shared';
import { defaultConfig } from '@game/sim';
import { describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { GameHost } from '../src/host';
import { startServer } from '../src/server';

const quiet = () => {};

function connect(port: number) {
  const ws = new WebSocket(`ws://localhost:${port}/ws`);
  const inbox: ServerMessage[] = [];
  ws.on('message', (d) => inbox.push(JSON.parse(String(d)) as ServerMessage));
  const opened = new Promise<void>((r) => ws.on('open', () => r()));
  const waitFor = async <T extends ServerMessage['t']>(t: T, timeout = 3000): Promise<Extract<ServerMessage, { t: T }>> => {
    const start = Date.now();
    for (;;) {
      const i = inbox.findIndex((m) => m.t === t);
      if (i >= 0) return inbox.splice(i, 1)[0] as Extract<ServerMessage, { t: T }>;
      if (Date.now() - start > timeout) throw new Error(`timed out waiting for ${t}`);
      await new Promise((r) => setTimeout(r, 10));
    }
  };
  return { ws, opened, waitFor, send: (m: unknown) => ws.send(JSON.stringify(m)) };
}

const post = async (port: number, path: string, body: unknown) => {
  const r = await fetch(`http://localhost:${port}${path}`, { method: 'POST', body: JSON.stringify(body) });
  return { status: r.status, body: (await r.json()) as Record<string, unknown> & unknown[] };
};

describe('creative mode', () => {
  it('makes an owner key on first start and keeps it', async () => {
    const savePath = join(mkdtempSync(join(tmpdir(), 'game-')), 'world.json');
    const a = await startServer({ port: 0, savePath, seed: 3, log: quiet });
    expect(a.ownerKey).toMatch(/^[0-9a-f]{24}$/);
    expect(readFileSync(join(dirname(savePath), 'CREATIVE-KEY.txt'), 'utf8')).toContain(a.ownerKey);
    await a.close();
    const b = await startServer({ port: 0, savePath, log: quiet });
    expect(b.ownerKey).toBe(a.ownerKey);
    await b.close();
  });

  it('hides everything from people without a key', async () => {
    const savePath = join(mkdtempSync(join(tmpdir(), 'game-')), 'world.json');
    const s = await startServer({ port: 0, savePath, seed: 3, log: quiet });
    expect((await post(s.port, '/api/admin/check', { key: 'nope' })).status).toBe(404);
    expect((await post(s.port, '/api/admin/newgame', { key: '' })).status).toBe(404);
    const made = await post(s.port, '/api/admin/newgame', { key: s.ownerKey, name: 'Lab' });
    expect(made.status).toBe(200);
    const id = String(made.body.id);
    expect(made.body.creative).toBe(true);
    // Not in the public list, not findable by id, not joinable without a key.
    const list = (await (await fetch(`http://localhost:${s.port}/api/games`)).json()) as { id: string }[];
    expect(list.some((g) => g.id === id)).toBe(false);
    expect((await fetch(`http://localhost:${s.port}/api/games/${id}`)).status).toBe(404);
    const stranger = connect(s.port);
    await stranger.opened;
    stranger.send({ t: 'join', name: 'Eve', game: id });
    expect((await stranger.waitFor('error')).error).toMatch(/no longer exists/);
    // Creative messages in a normal game, without a key, are refused like nonsense.
    const p = connect(s.port);
    await p.opened;
    p.send({ t: 'join', name: 'Pat' });
    await p.waitFor('welcome');
    p.send({ t: 'dev', id: 1, key: 'guess', action: 'give', args: { resource: 'coin', amount: 999 } });
    const r = await p.waitFor('devresult');
    expect(r.ok).toBe(false);
    expect(s.host.world.realms[0]!.stock.coin ?? 0).toBeLessThan(999);
    stranger.ws.close();
    p.ws.close();
    await s.close();
  });

  it('lets a key holder use cheats, settings and friend keys', async () => {
    const savePath = join(mkdtempSync(join(tmpdir(), 'game-')), 'world.json');
    const s = await startServer({ port: 0, savePath, seed: 3, log: quiet });
    const made = await post(s.port, '/api/admin/newgame', { key: s.ownerKey, name: 'Lab' });
    const id = String(made.body.id);
    const c = connect(s.port);
    await c.opened;
    c.send({ t: 'join', name: 'Owner', game: id, admin: s.ownerKey });
    const w = await c.waitFor('welcome');
    expect(w.game?.creative).toBe(true);
    const host = s.rooms.get(id)!.host;
    c.send({ t: 'dev', id: 2, key: s.ownerKey, action: 'give', args: { resource: 'coin', amount: 5000 } });
    expect((await c.waitFor('devresult')).ok).toBe(true);
    expect(host.world.realms[0]!.stock.coin).toBeGreaterThanOrEqual(5000);
    c.send({ t: 'dev', id: 3, key: s.ownerKey, action: 'setConfig', args: { path: 'food.eatPerVillagerPerDay', value: 0.5 } });
    expect((await c.waitFor('devresult')).ok).toBe(true);
    const cfg = await c.waitFor('config');
    expect((cfg.config as { food: { eatPerVillagerPerDay: number } }).food.eatPerVillagerPerDay).toBe(0.5);
    c.send({ t: 'dev', id: 4, key: s.ownerKey, action: 'stats' });
    const stats = await c.waitFor('devresult');
    const data = stats.data as { village: { title: string }[]; changed: { path: string }[] };
    expect(data.village.map((x) => x.title)).toContain('Output per worker');
    expect(data.changed.map((x) => x.path)).toContain('food.eatPerVillagerPerDay');
    // Friend keys: the owner gives one, the friend can use it, then it is taken back.
    const friend = await post(s.port, '/api/admin/keys', { key: s.ownerKey, action: 'add', name: 'Sam' });
    const fk = String(friend.body.key);
    expect((await post(s.port, '/api/admin/check', { key: fk })).body.owner).toBe(false);
    expect((await post(s.port, '/api/admin/keys', { key: fk, action: 'add', name: 'X' })).status).toBe(403);
    const keys = (await post(s.port, '/api/admin/keys', { key: s.ownerKey })).body as unknown as { name: string; prefix: string }[];
    expect(keys.map((k) => k.name)).toEqual(['Owner', 'Sam']);
    expect(JSON.stringify(keys)).not.toContain(fk);
    await post(s.port, '/api/admin/keys', { key: s.ownerKey, action: 'remove', name: 'Sam', prefix: fk.slice(0, 6) });
    expect((await post(s.port, '/api/admin/check', { key: fk })).status).toBe(404);
    // Deleting a creative world removes its save.
    c.ws.close();
    const file = s.rooms.get(id)!.savePath;
    expect(existsSync(file)).toBe(true);
    expect((await post(s.port, '/api/admin/deletegame', { key: s.ownerKey, id })).status).toBe(200);
    expect(existsSync(file)).toBe(false);
    expect((await post(s.port, '/api/admin/deletegame', { key: s.ownerKey, id: 'main' })).status).toBe(400);
    await s.close();
  });

  it('blocks an address after many wrong keys', async () => {
    const savePath = join(mkdtempSync(join(tmpdir(), 'game-')), 'world.json');
    const s = await startServer({ port: 0, savePath, seed: 3, log: quiet });
    for (let i = 0; i < 8; i++) await post(s.port, '/api/admin/check', { key: `wrong${i}` });
    expect((await post(s.port, '/api/admin/check', { key: s.ownerKey })).status).toBe(404);
    await s.close();
  });
});

describe('creative actions on the host', () => {
  const make = () => {
    let n = 0;
    const host = new GameHost({ seed: 11, config: defaultConfig(), speed: 1 }, () => `t${n++}`);
    const r = host.join('Lab');
    if (!r.ok) throw new Error(r.error);
    return { host, id: r.player.id, realm: host.world.realms[0]! };
  };

  it('skips days, adds people and soldiers, and unlocks everything', () => {
    const { host, id, realm } = make();
    const pop = host.world.villagers.length;
    expect(host.dev(id, 'villagers', { count: 5 }).ok).toBe(true);
    expect(host.world.villagers.length).toBe(pop + 5);
    const s = host.dev(id, 'soldiers', { count: 4, skill: 50 });
    expect(s.ok).toBe(true);
    expect(host.world.villagers.filter((v) => v.role === 'guard').length).toBeGreaterThanOrEqual(4);
    const day0 = Math.floor(host.world.tick / 600);
    expect(host.dev(id, 'skipDays', { days: 3 }).ok).toBe(true);
    expect(Math.floor(host.world.tick / 600)).toBe(day0 + 3);
    expect(host.dev(id, 'unlockAll').ok).toBe(true);
    expect(realm.hall).toBe(host.world.config.growth.hall.length);
    expect(realm.research.done.length).toBe(Object.keys(host.world.config.growth.research).length);
    expect(host.dev(id, 'skipDays', { days: 999 }).ok).toBe(false);
  });

  it('runs the world map ahead and changes rank, age and gold', () => {
    const { host, id } = make();
    const year0 = host.grand.day;
    expect(host.dev(id, 'runYears', { years: 2 }).ok).toBe(true);
    expect(host.grand.day).toBe(year0 + 720);
    // The calendars stay in step: no catch-up burst afterwards.
    host.advance(100);
    expect(host.grand.day).toBeLessThanOrEqual(year0 + 721);
    expect(host.dev(id, 'gold', { value: 500 }).ok).toBe(true);
    expect(host.dev(id, 'rankUp').ok).toBe(true);
    const c = host.grand.characters.find((x) => x.player === id)!;
    expect(c.gold).toBe(500);
    expect(c.rank).toBe('reeve');
    expect(host.dev(id, 'age', { value: 2 }).ok).toBe(true);
    expect(host.world.realms[0]!.age).toBe(2);
  });

  it('changes and resets settings safely', () => {
    const { host, id } = make();
    expect(host.dev(id, 'setConfig', { path: 'births.daysPerBirth', value: '1' }).ok).toBe(true);
    expect(host.world.config.births.daysPerBirth).toBe(1);
    expect(host.dev(id, 'setConfig', { path: 'births', value: 3 }).ok).toBe(false);
    expect(host.dev(id, 'setConfig', { path: 'births.nope', value: 3 }).ok).toBe(false);
    expect(host.dev(id, 'setConfig', { path: '__proto__.x', value: 3 }).ok).toBe(false);
    expect(host.dev(id, 'setConfig', { path: 'births.daysPerBirth', value: 'abc' }).ok).toBe(false);
    expect(host.dev(id, 'setConfig', { path: 'seasons.eatMultiplier', value: '1,1,1,2' }).ok).toBe(true);
    expect(host.world.config.seasons.eatMultiplier).toEqual([1, 1, 1, 2]);
    expect(host.dev(id, 'setConfig', { scope: 'world', path: 'player.coinPerGold', value: 9 }).ok).toBe(true);
    expect(host.changedSettings().length).toBe(3);
    expect(host.dev(id, 'resetConfig', { path: 'births.daysPerBirth' }).ok).toBe(true);
    expect(host.world.config.births.daysPerBirth).toBe(defaultConfig().births.daysPerBirth);
    expect(host.dev(id, 'resetConfig', { scope: 'world' }).ok).toBe(true);
    expect(host.changedSettings().length).toBe(1);
    // Saved with the world.
    const again = new GameHost({ save: host.toSave() }, () => 'x');
    expect(again.world.config.seasons.eatMultiplier).toEqual([1, 1, 1, 2]);
  });

  it('opens events and raids on demand and lists every stat', () => {
    const { host, id, realm } = make();
    const ev = Object.keys(host.world.config.events.list)[0]!;
    expect(host.dev(id, 'event', { id: ev }).ok).toBe(true);
    expect(realm.events.some((e) => e.event === ev)).toBe(true);
    expect(host.dev(id, 'event', { id: 'nope' }).ok).toBe(false);
    const raid = host.dev(id, 'raid', { threat: 20 });
    expect(raid.ok).toBe(true);
    const raiders = () => host.world.monsters.length + (host.world.battles ?? []).filter((b) => b.kind === 'raid').reduce((n, b) => n + b.foes.length, 0);
    expect(raiders()).toBeGreaterThan(0);
    expect(host.dev(id, 'clearMonsters').ok).toBe(true);
    expect(raiders()).toBe(0);
    const stats = host.dev(id, 'stats');
    const data = stats.data as { village: { title: string; rows: unknown[] }[]; world: { title: string }[] };
    expect(data.village.length).toBeGreaterThanOrEqual(8);
    expect(data.world[0]!.title).toBe('You on the world map');
  });
});
