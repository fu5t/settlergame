import { describe, expect, it } from 'vitest';
import { defaultConfig, findBuildSpot } from '@game/sim';
import { GameHost } from '../src/host';

let n = 0;
const token = () => `tok${++n}`;
const newHost = (speed = 1) => new GameHost({ seed: 42, config: defaultConfig(), speed }, token);

describe('game host', () => {
  it('runs 10 ticks per real second at 1x', () => {
    const host = newHost(1);
    host.advance(1000);
    expect(host.world.tick).toBe(10);
  });

  it('4x speed advances the sim four times faster', () => {
    const slow = newHost(1);
    const fast = newHost(1);
    fast.join('Host');
    slow.join('Host');
    expect(fast.setSpeed(fast.players[0]!.id, 4).ok).toBe(true);
    for (let i = 0; i < 40; i++) {
      slow.advance(25);
      fast.advance(25);
    }
    expect(slow.world.tick).toBe(10);
    expect(fast.world.tick).toBe(40);
  });

  it('only the host (first player) can change speed', () => {
    const host = newHost();
    const a = host.join('Ann');
    const b = host.join('Bob');
    if (!a.ok || !b.ok) throw new Error('join failed');
    expect(host.setSpeed(b.player.id, 8).ok).toBe(false);
    expect(host.setSpeed(a.player.id, 8).ok).toBe(true);
    expect(host.setSpeed(a.player.id, 99).ok).toBe(false);
  });

  it('commands are queued and applied at the next tick, with a result', () => {
    const host = newHost();
    const j = host.join('Ann');
    if (!j.ok) throw new Error('join failed');
    const realm = host.world.realms[0]!;
    const spot = findBuildSpot(host.world, realm, 'farm')!;
    const results: [boolean, string | undefined][] = [];
    host.submit(j.player.id, { type: 'PlaceBuilding', realmId: realm.id, building: 'farm', x: spot.x, y: spot.y }, (ok, e) => results.push([ok, e]));
    expect(results).toEqual([]);
    host.advance(100);
    expect(results).toEqual([[true, undefined]]);
    expect(host.world.buildings.some((b) => b.type === 'farm')).toBe(true);
  });

  it('reconnecting with the token returns the same realm; a new name gets a new realm', () => {
    const host = newHost();
    const a = host.join('Ann');
    if (!a.ok) throw new Error();
    const again = host.join('whatever', a.player.token);
    expect(again.ok && again.player.realmId).toBe(a.player.realmId);
    const b = host.join('Bob', 'not-a-real-token');
    expect(b.ok && b.player.realmId).not.toBe(a.player.realmId);
  });

  it('three players get separate realms and cannot act in each other\'s', () => {
    const host = newHost();
    const ps = ['Ann', 'Bob', 'Cat'].map((name) => {
      const j = host.join(name);
      if (!j.ok) throw new Error();
      return j.player;
    });
    expect(new Set(ps.map((p) => p.realmId)).size).toBe(3);
    for (const realm of host.world.realms) {
      expect(host.world.villagers.filter((v) => v.realmId === realm.id)).toHaveLength(20);
    }
    const target = host.world.realms.find((r) => r.id === ps[0]!.realmId)!;
    const spot = findBuildSpot(host.world, target, 'farm')!;
    const results: boolean[] = [];
    host.submit(ps[1]!.id, { type: 'PlaceBuilding', realmId: target.id, building: 'farm', x: spot.x, y: spot.y }, (ok) => results.push(ok));
    host.submit(ps[1]!.id, { type: 'SetWorkforce', realmId: target.id, jobs: { wood: 1 } }, (ok) => results.push(ok));
    host.advance(100);
    expect(results).toEqual([false, false]);
    expect(target.stock.wood).toBe(30);
  });

  it('a saved host restores to the same state', () => {
    const host = newHost(4);
    host.join('Ann');
    for (let i = 0; i < 50; i++) host.advance(100);
    const copy = new GameHost({ save: JSON.parse(JSON.stringify(host.toSave())) }, token);
    expect(copy.speed).toBe(0); // a loaded game starts paused
    copy.speed = host.speed;
    expect(JSON.stringify(copy.toSave())).toBe(JSON.stringify(host.toSave()));
    copy.advance(1000);
    host.advance(1000);
    expect(JSON.stringify(copy.world)).toBe(JSON.stringify(host.world));
  });

  it('village coin and the purse on the world map trade both ways', () => {
    const host = newHost(1);
    const r = host.join('Ann');
    if (!r.ok) throw new Error('join');
    const realm = host.world.realms.find((x) => x.id === r.player.realmId)!;
    realm.stock.coin = 100;
    const results: { ok: boolean; error?: string }[] = [];
    host.submitGrand(r.player.id, { type: 'Purse', action: 'deposit', gold: 10 } as never, (x) => results.push(x));
    host.submitGrand(r.player.id, { type: 'Purse', action: 'deposit', gold: 100 } as never, (x) => results.push(x));
    host.advance(200);
    expect(results.map((x) => x.ok)).toEqual([true, false]);
    expect(realm.stock.coin).toBe(60);
    const me = host.grand.characters.find((c) => c.player === r.player.id)!;
    const gold = me.gold;
    host.submitGrand(r.player.id, { type: 'Purse', action: 'withdraw', gold: 5 } as never, (x) => results.push(x));
    host.advance(200);
    expect(me.gold).toBe(gold - 5);
    expect(realm.stock.coin).toBeGreaterThanOrEqual(80);
  });
});

describe('the realm at war reaches the village', () => {
  it('flags the village while its realm fights, and answers to the quartermaster change favour', () => {
    let n = 0;
    const host = new GameHost({ seed: 3, config: defaultConfig() }, () => `t${n++}`);
    const r = host.join('Testford');
    if (!r.ok) throw new Error('join');
    const realm = host.world.realms.find((x) => x.id === r.player.realmId)!;
    const me = host.grand.characters.find((c) => c.player === r.player.id)!;
    const other = host.grand.nations.find((x) => x.alive && x.id !== me.nation)!;
    host.grand.wars.push({ id: 999, name: 'Test war', attackers: [other.id], defenders: [me.nation!], goal: { kind: 'conquest', province: null }, started: host.grand.day, score: 0, battles: [0, 0], ticking: 0 });
    const month = () => (host as unknown as { villagesMonth(): void }).villagesMonth();
    month();
    expect(realm.flags.realm_at_war).toBe(0);
    const before = me.favour;
    realm.flags.crown_helped = 100;
    month();
    expect(me.favour).toBe(Math.min(100, before + 6));
    expect(realm.flags.crown_helped).toBeUndefined();
    host.grand.wars = [];
    month();
    expect(realm.flags.realm_at_war).toBeUndefined();
  });
});

describe('alliances with computer neighbours', () => {
  it('a computer village accepts an alliance offer', () => {
    let n = 0;
    const host = new GameHost({ seed: 4, config: defaultConfig(), speed: 1 }, () => `t${n++}`);
    const r = host.join('Testford');
    if (!r.ok) throw new Error('join');
    const bot = host.addBot('Botham');
    const realm = host.world.realms.find((x) => x.id === r.player.realmId)!;
    const botRealm = host.world.realms.find((x) => x.id === bot.realmId)!;
    botRealm.allyOffers = [realm.id];
    host.advance(60_000);
    expect(botRealm.allies).toContain(realm.id);
    expect(realm.allies).toContain(botRealm.id);
  });
});

describe('steward', () => {
  it('runs a village while its player is away, and not while they are here', () => {
    let n = 0;
    const host = new GameHost({ seed: 6, config: defaultConfig(), speed: 1 }, () => `t${n++}`);
    const r = host.join('Testford');
    if (!r.ok) throw new Error('join');
    const realm = host.world.realms.find((x) => x.id === r.player.realmId)!;
    const sites = () => host.world.buildings.filter((b) => b.realmId === realm.id).length;
    host.setOnline(r.player.id, true);
    let ok = false;
    host.submit(r.player.id, { type: 'Growth', realmId: realm.id, action: 'steward', id: 'away' }, (x) => (ok = x));
    host.advance(600);
    expect(ok).toBe(true);
    expect(realm.steward).toBe('away');
    const start = sites();
    for (let i = 0; i < 20; i++) host.advance(6000);
    expect(sites()).toBe(start);
    host.setOnline(r.player.id, false);
    for (let i = 0; i < 20; i++) host.advance(6000);
    expect(sites()).toBeGreaterThan(start);
  });

  it('villages go out per player, never to everyone (own village, and a ruler\'s realm only)', () => {
    const host = newHost(1);
    const a = host.join('Ann');
    const b = host.join('Bob');
    expect(a.ok && b.ok).toBe(true);
    expect('villages' in host.grandState()).toBe(false);
    const mine = host.villagesFor(host.players[0]!.id);
    const total = host.grand.villages!.length;
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.length).toBeLessThan(total);
    const homeA = host.grand.characters.find((c) => c.player === host.players[0]!.id)!.village!.province;
    const homeB = host.grand.characters.find((c) => c.player === host.players[1]!.id)!.village!.province;
    if (homeA !== homeB) expect(mine.some((v) => v.id === homeB)).toBe(false);
    expect(host.grandFor(host.players[0]!.id).villages!.length).toBe(mine.length);
  });
});
