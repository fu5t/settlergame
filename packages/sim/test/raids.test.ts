// Monster raids are live fights: raiders chase and engage, squads go out to meet them, den monsters keep to a leash.
import { describe, expect, it } from 'vitest';
import type { Den, DenBattle } from '@game/shared';
import { addBuilding, applyCommand, hutOf, runTicks, serializeWorld, type World } from '../src/index';
import { stepFoe } from '../src/battle';
import { launchRaid } from '../src/monsters';
import { inOwnLand, raidMeeters } from '../src/raids';
import { calm, giveBuilding, newWorld } from './helpers';

const realmOf = (w: World) => w.realms[0]!;
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const setJobs = (w: World, jobs: Record<string, number>) =>
  applyCommand(w, {
    type: 'SetWorkforce',
    actor: realmOf(w).owner,
    realmId: realmOf(w).id,
    jobs,
  });
const order = (
  w: World,
  squadId: number,
  o: {
    kind: 'post' | 'move' | 'attack' | 'guard';
    x?: number;
    y?: number;
    denId?: number;
  },
) =>
  applyCommand(w, {
    type: 'SquadOrder',
    actor: realmOf(w).owner,
    realmId: realmOf(w).id,
    squadId,
    order: o,
  });
const raids = (w: World): DenBattle[] => (w.battles ?? []).filter((b) => b.kind === 'raid');

function addDen(w: World, at: { x: number; y: number }, extra: Partial<Den> = {}): Den {
  const den: Den = {
    id: 999,
    kind: 'wolves',
    x: at.x,
    y: at.y,
    realmId: realmOf(w).id,
    threat: 4,
    discoveredBy: [],
    nextRaidDay: 99,
    quietUntil: 0,
    warnedFor: -1,
    lastRaidDay: -1,
    raidAt: null,
    ...extra,
  };
  w.dens.push(den);
  return den;
}

/** A walkable tile `d` tiles from the hut along one straight line (east first). */
function along(w: World, d: number, dir: [number, number]): { x: number; y: number } | null {
  const hut = hutOf(w, realmOf(w));
  const x = hut.x + dir[0] * d;
  const y = hut.y + dir[1] * d;
  return x >= 0 && y >= 0 && x < w.width && y < w.height && w.terrain[y * w.width + x] !== 3 && w.terrain[y * w.width + x] !== 2 ? { x, y } : null;
}
function lineOut(w: World, ds: number[]): { x: number; y: number }[] {
  for (const dir of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as [number, number][]) {
    const pts = ds.map((d) => along(w, d, dir));
    if (pts.every(Boolean)) return pts as { x: number; y: number }[];
  }
  throw new Error('no clear line');
}

function withSoldiers(n: number, seed = 8) {
  const w = newWorld(seed, 1, calm);
  const r = realmOf(w);
  giveBuilding(w, r, 'watchtower');
  setJobs(w, { food: 20 - n - 2, build: 2, guard: n });
  runTicks(w, 60);
  return { w, r };
}

describe('monster raids are live fights', () => {
  it('a raid is a battle of raiders that walk out of the den', () => {
    const { w } = withSoldiers(0);
    const [target, denAt] = lineOut(w, [5, 14]);
    const den = addDen(w, denAt!);
    den.raidAt = { x: target!.x, y: target!.y, what: 'the test spot' };
    launchRaid(w, den);
    const b = raids(w)[0]!;
    expect(b).toBeDefined();
    expect(b.foes.length).toBeGreaterThan(0);
    expect(b.foes.every((f) => dist(f, den) <= 3)).toBe(true);
    runTicks(w, 30);
    expect(b.foes.some((f) => dist(f, den) > 3)).toBe(true);
  });

  it('a squad at its post (not on guard) goes out and fights raiders who come near', () => {
    const { w, r } = withSoldiers(5);
    const sq = r.squads[0]!;
    const [target, denAt] = lineOut(w, [7, 18]);
    const den = addDen(w, denAt!, { threat: 1 });
    den.raidAt = { x: target!.x, y: target!.y, what: 'the test spot' };
    expect(sq.order.kind).toBe('post');
    launchRaid(w, den);
    let struck = false;
    for (let i = 0; i < 1500 && !struck; i++) {
      runTicks(w, 1);
      struck = (w.battles ?? []).some((b) => b.hits?.some((h) => h.by === 'squad' && h.from === sq.id));
    }
    expect(struck).toBe(true);
    for (let i = 0; i < 3000 && raids(w).length; i++) runTicks(w, 1);
    expect(raids(w)).toHaveLength(0);
    expect(w.log.some((e) => /driven off/.test(e.message))).toBe(true);
  });

  it('a squad at its post goes out to a raid anywhere in your land, however far from its post', () => {
    const { w, r } = withSoldiers(5);
    const sq = r.squads[0]!;
    const post = { x: sq.x, y: sq.y };
    const [target, denAt] = lineOut(w, [16, 28]);
    addBuilding(w, r.id, 'farm', target!.x, target!.y, true);
    const den = addDen(w, denAt!, { threat: 1 });
    den.raidAt = { x: target!.x, y: target!.y, what: 'the far farm' };
    expect(dist(target!, post)).toBeGreaterThan(w.config.monsters.raid.respond + 2);
    launchRaid(w, den);
    const b = raids(w)[0]!;
    let struck = false;
    for (let i = 0; i < 1500 && !struck && raids(w).length; i++) {
      runTicks(w, 1);
      struck = b.hits?.some((h) => h.by === 'squad' && h.from === sq.id) ?? false;
    }
    expect(b.raid!.answering).toContain(sq.id);
    expect(struck).toBe(true);
  });

  it('a squad at its post goes out to a raid on workers out in the open that the warning said it would meet', () => {
    const { w, r } = withSoldiers(5);
    const sq = r.squads[0]!;
    const [target, denAt] = lineOut(w, [15, 28]);
    expect(dist(sq, target!)).toBeGreaterThan(w.config.monsters.raid.respond);
    const den = addDen(w, denAt!, { threat: 1 });
    den.raidAt = { x: target!.x, y: target!.y, what: 'your workers out in the open' };
    w.config.monsters.raid.retargetTicks = 100000; // nobody really works there: keep the raiders on it
    expect(raidMeeters(w, r, target!).map((s) => s.id)).toContain(sq.id);
    expect(inOwnLand(w, r.id, target!)).toBe(false);
    launchRaid(w, den);
    const b = raids(w)[0]!;
    let struck = false;
    for (let i = 0; i < 1500 && !struck && raids(w).length; i++) {
      runTicks(w, 1);
      struck = b.hits?.some((h) => h.by === 'squad' && h.from === sq.id) ?? false;
    }
    expect(struck).toBe(true);
  });

  it('raiders turn on a squad standing in their way instead of walking past it', () => {
    const { w, r } = withSoldiers(5);
    const sq = r.squads[0]!;
    const [mid, target, denAt] = lineOut(w, [9, 4, 16]);
    expect(order(w, sq.id, { kind: 'move', x: mid!.x, y: mid!.y }).ok).toBe(true);
    for (let i = 0; i < 300 && sq.state !== 'holding'; i++) runTicks(w, 1);
    const den = addDen(w, denAt!, { threat: 1 });
    den.raidAt = { x: target!.x, y: target!.y, what: 'the test spot' };
    launchRaid(w, den);
    let targeted = false;
    for (let i = 0; i < 600 && !targeted; i++) {
      runTicks(w, 1);
      targeted = raids(w).some((b) => b.foes.some((f) => f.target === sq.id));
    }
    expect(targeted).toBe(true);
  });

  it('raiders re-aim when the building they were going for is gone', () => {
    const { w, r } = withSoldiers(0);
    const [spot, denAt] = lineOut(w, [6, 16]);
    const hut = hutOf(w, r);
    const den = addDen(w, denAt!);
    den.raidAt = { x: spot!.x, y: spot!.y, what: 'the old spot' };
    launchRaid(w, den);
    const b = raids(w)[0]!;
    // Nothing stands at the old spot: on their next look the raiders pick a real target.
    runTicks(w, w.config.monsters.raid.retargetTicks + 1);
    expect(b.raid!.tx !== spot!.x || b.raid!.ty !== spot!.y).toBe(true);
    void hut;
  });

  it('an undefended raid still does damage and the raiders go home', () => {
    const { w, r } = withSoldiers(0);
    const [target, denAt] = lineOut(w, [3, 12]);
    const den = addDen(w, denAt!, { threat: 10 });
    den.raidAt = { x: target!.x, y: target!.y, what: 'the hall' };
    r.stock.grain = 100;
    launchRaid(w, den);
    for (let i = 0; i < 3000 && raids(w).length; i++) runTicks(w, 1);
    expect(raids(w)).toHaveLength(0);
    expect(w.log.some((e) => /raided!/.test(e.message))).toBe(true);
    expect(r.stock.grain!).toBeLessThan(100);
  });

  it('live raids are deterministic', () => {
    const run = () => {
      const { w } = withSoldiers(5);
      const [target, denAt] = lineOut(w, [7, 16]);
      const den = addDen(w, denAt!, { threat: 3 });
      den.raidAt = { x: target!.x, y: target!.y, what: 'the test spot' };
      launchRaid(w, den);
      runTicks(w, 1200);
      return serializeWorld(w);
    };
    expect(run()).toBe(run());
  });
});

describe('den monsters keep to a leash', () => {
  it('den defenders chase a retreating squad only up to the leash, then go home', () => {
    const { w, r } = withSoldiers(5);
    w.config.squads.battle.foeTicksPerTile = 1; // as fast as soldiers, so they could follow forever
    const sq = r.squads[0]!;
    const [denAt, away] = lineOut(w, [10, 0]);
    const den = addDen(w, denAt!, { discoveredBy: [r.id], threat: 2 });
    expect(order(w, sq.id, { kind: 'attack', denId: den.id }).ok).toBe(true);
    for (let i = 0; i < 400 && !(w.battles ?? []).length; i++) runTicks(w, 1);
    runTicks(w, 20);
    expect(order(w, sq.id, { kind: 'move', x: away!.x, y: away!.y }).ok).toBe(true);
    let far = 0;
    for (let i = 0; i < 300; i++) {
      runTicks(w, 1);
      for (const b of w.battles ?? []) for (const f of b.foes) far = Math.max(far, dist(f, den));
    }
    expect(far).toBeLessThanOrEqual(w.config.squads.battle.leash + 1.5);
  });

  it('a monster re-routes at once when its goal moves, not only on the 12-tick refresh', () => {
    const { w } = withSoldiers(0);
    const [a, b2, c] = lineOut(w, [4, 8, 12]);
    const f = {
      id: 1,
      kind: 'wolves',
      x: a!.x,
      y: a!.y,
      path: [{ ...b2! }, { ...b2! }],
      moveTicks: 0,
      hp: 5,
      maxHp: 5,
      power: 5,
      target: null,
    };
    w.tick = 13; // not a refresh tick
    stepFoe(w, f, c!, 4, true);
    const end = f.path[f.path.length - 1]!;
    expect(dist(end, c!)).toBeLessThanOrEqual(1.5);
  });
});

describe('plunder losses', () => {
  it('a raid that defences out-match takes nothing (negative margin once damaged every building)', async () => {
    const { plunder } = await import('../src/monsters');
    const w = newWorld(3, 1, calm);
    const realm = realmOf(w);
    for (let i = 0; i < 5; i++) giveBuilding(w, realm, 'house', 3 + i * 2, -4);
    const builtBefore = w.buildings.filter((b) => b.built).length;
    const people = w.villagers.length;
    const grain = realm.stock.grain ?? 0;
    const text = plunder(w, realm, hutOf(w, realm), -2, true);
    expect(w.buildings.filter((b) => b.built).length).toBe(builtBefore);
    expect(w.villagers.length).toBe(people);
    expect(realm.stock.grain ?? 0).toBe(grain);
    expect(text).toContain('0% of stores lost');
    expect(text).toContain('no buildings damaged');
  });

  it('a raid that gets through damages at most a couple of buildings and says so in counts', async () => {
    const { plunder } = await import('../src/monsters');
    const w = newWorld(3, 1, calm);
    const realm = realmOf(w);
    for (let i = 0; i < 6; i++) giveBuilding(w, realm, 'house', 3 + i * 2, -4);
    const builtBefore = w.buildings.filter((b) => b.built).length;
    const text = plunder(w, realm, hutOf(w, realm), 100, false);
    expect(builtBefore - w.buildings.filter((b) => b.built).length).toBe(w.config.monsters.maxDamage);
    expect(text).toMatch(/2 buildings damaged \(/);
  });
});
