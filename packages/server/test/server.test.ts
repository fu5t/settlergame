// End-to-end: a real server on a random port, real WebSocket clients, a real save file.
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ServerMessage, Welcome } from '@game/shared';
import { findBuildSpot } from '@game/sim';
import { describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { startServer } from '../src/server';

const quiet = () => {};

function connect(port: number) {
  const ws = new WebSocket(`ws://localhost:${port}/ws`);
  const inbox: ServerMessage[] = [];
  ws.on('message', (d) => inbox.push(JSON.parse(String(d)) as ServerMessage));
  const opened = new Promise<void>((r) => ws.on('open', () => r()));
  const waitFor = async <T extends ServerMessage['t']>(t: T, timeout = 3000, match: (m: Extract<ServerMessage, { t: T }>) => boolean = () => true): Promise<Extract<ServerMessage, { t: T }>> => {
    const start = Date.now();
    for (;;) {
      const i = inbox.findIndex((m) => m.t === t && match(m as Extract<ServerMessage, { t: T }>));
      if (i >= 0) return inbox.splice(i, 1)[0] as Extract<ServerMessage, { t: T }>;
      if (Date.now() - start > timeout) throw new Error(`timed out waiting for ${t}`);
      await new Promise((r) => setTimeout(r, 10));
    }
  };
  return { ws, opened, waitFor, send: (m: unknown) => ws.send(JSON.stringify(m)) };
}

describe('server', () => {
  it('saves on stop and continues from the saved state on restart', async () => {
    const savePath = join(mkdtempSync(join(tmpdir(), 'game-')), 'world.json');
    const first = await startServer({ port: 0, savePath, seed: 7, speed: 16, log: quiet });
    const c = connect(first.port);
    await c.opened;
    c.send({ t: 'join', name: 'Ann' });
    const welcome = (await c.waitFor('welcome')) as Welcome;
    expect(welcome.isHost).toBe(true);
    await new Promise((r) => setTimeout(r, 400));
    await first.close();
    expect(existsSync(savePath)).toBe(true);
    const savedTick = first.host.world.tick;
    expect(savedTick).toBeGreaterThan(20);

    const second = await startServer({ port: 0, savePath, log: quiet });
    expect(second.host.world.tick).toBe(savedTick);
    expect(second.host.speed).toBe(0); // loaded games start paused
    const c2 = connect(second.port);
    await c2.opened;
    c2.send({ t: 'join', name: 'ignored', token: welcome.token });
    const back = (await c2.waitFor('welcome')) as Welcome;
    expect(back.realmId).toBe(welcome.realmId);
    expect(back.playerId).toBe(welcome.playerId);
    second.host.speed = 16; // the host unpauses it
    await new Promise((r) => setTimeout(r, 200));
    expect(second.host.world.tick).toBeGreaterThan(savedTick);
    await second.close();
  });

  it('accepts commands over WebSocket and broadcasts state', async () => {
    const savePath = join(mkdtempSync(join(tmpdir(), 'game-')), 'world.json');
    const server = await startServer({ port: 0, savePath, seed: 42, broadcastMs: 50, log: quiet });
    const c = connect(server.port);
    await c.opened;
    c.send({ t: 'cmd', id: 1, cmd: {} });
    expect((await c.waitFor('error')).error).toBe('Join first.');
    c.send({ t: 'join', name: 'Ann' });
    const w = await c.waitFor('welcome');
    const realm = server.host.world.realms.find((r) => r.id === w.realmId)!;
    const spot = findBuildSpot(server.host.world, realm, 'farm')!;
    c.send({ t: 'cmd', id: 5, cmd: { type: 'PlaceBuilding', realmId: w.realmId, building: 'farm', x: spot.x, y: spot.y } });
    const result = await c.waitFor('result');
    expect(result).toEqual({ t: 'result', id: 5, ok: true });
    const state = await c.waitFor('state', 3000, (m) => m.snapshot.buildings.some((b) => b.type === 'farm' && b.realmId === w.realmId));
    expect(state.snapshot.players[0]!.online).toBe(true);
    // Speed: the host gets an immediate confirmation and the sim uses it from the next tick.
    c.send({ t: 'setSpeed', speed: 4, id: 9 });
    expect(await c.waitFor('speed')).toEqual({ t: 'speed', id: 9, ok: true, speed: 4 });
    expect(server.host.speed).toBe(4);
    const before = server.host.world.tick;
    server.host.advance(250);
    expect(server.host.world.tick - before).toBe(10); // 4x: 40 ticks/s, so 10 ticks in 250 ms
    // A second player is not the host: refused, and told the speed still in force.
    const d = connect(server.port);
    await d.opened;
    d.send({ t: 'join', name: 'Bob' });
    await d.waitFor('welcome');
    d.send({ t: 'setSpeed', speed: 16, id: 3 });
    expect(await d.waitFor('speed')).toEqual({ t: 'speed', id: 3, ok: false, speed: 4, error: 'Only the host can change the game speed.' });
    c.ws.send('not json at all');
    expect((await c.waitFor('error')).error).toBe('Bad message.');
    await server.close();
  });

  it('the launcher: lists open games, makes private and single-player games, and keeps them apart', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'game-'));
    const savePath = join(dir, 'world.json');
    const server = await startServer({ port: 0, savePath, seed: 3, broadcastMs: 50, log: quiet });
    const api = (path: string, body?: unknown) =>
      fetch(`http://localhost:${server.port}${path}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}).then((r) => r.json() as Promise<Record<string, unknown>>);
    const listed = (await api('/api/games')) as unknown as { id: string }[];
    expect(listed.map((g) => g.id)).toEqual(['main']);
    const priv = await api('/api/games', { name: 'Friends', private: true });
    expect(typeof priv.code).toBe('string');
    const solo = await api('/api/games', { name: 'Mine', solo: true });
    // Private and single-player games are not listed.
    expect(((await api('/api/games')) as unknown as unknown[]).length).toBe(1);
    // A private game needs its code.
    const a = connect(server.port);
    await a.opened;
    a.send({ t: 'join', name: 'Ann', game: priv.id });
    expect((await a.waitFor('error')).error).toMatch(/invite code/);
    a.send({ t: 'join', name: 'Ann', game: priv.id, code: priv.code });
    const wa = (await a.waitFor('welcome')) as Welcome;
    expect(wa.game?.name).toBe('Friends');
    // Every game gets real computer-run neighbours (no made-up villages).
    const privHost = server.rooms.get(String(priv.id))!.host;
    expect(privHost.players.length).toBe(3);
    expect(privHost.players.filter((p) => !p.bot).length).toBe(1);
    expect(server.host.players.length).toBe(0);
    // Single-player: two computer neighbours, and nobody else may join.
    const b = connect(server.port);
    await b.opened;
    b.send({ t: 'join', name: 'Bob', game: solo.id });
    await b.waitFor('welcome');
    expect(server.rooms.get(String(solo.id))!.host.players.length).toBe(3);
    const c = connect(server.port);
    await c.opened;
    c.send({ t: 'join', name: 'Cat', game: solo.id });
    expect((await c.waitFor('error')).error).toMatch(/single-player/);
    await server.close();
    // The games come back after a restart.
    const again = await startServer({ port: 0, savePath, log: quiet });
    expect([...again.rooms.keys()].sort()).toEqual(['main', String(priv.id), String(solo.id)].sort());
    await again.close();
  });

  it('chat reaches everyone in the same game only', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'game-'));
    const server = await startServer({ port: 0, savePath: join(dir, 'world.json'), seed: 4, log: quiet });
    const a = connect(server.port);
    const b = connect(server.port);
    await Promise.all([a.opened, b.opened]);
    a.send({ t: 'join', name: 'Ann' });
    b.send({ t: 'join', name: 'Bob' });
    await a.waitFor('welcome');
    await b.waitFor('welcome');
    a.send({ t: 'chat', text: '  hello   there ' });
    const got = await b.waitFor('chat');
    expect(got.lines[0]!.text).toBe('hello there');
    expect(got.lines[0]!.from).toBe('Ann');
    expect(server.host.chat.length).toBe(1);
    await server.close();
  });
});
