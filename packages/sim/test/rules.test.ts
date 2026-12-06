import { Terrain } from '@game/shared';
import { describe, expect, it } from 'vitest';
import { addBuilding, addRealm, applyCommand, botTurn, buildingsOf, createWorld, defaultConfig, findBuildSpot, findPath, housingOf, hutOf, runTicks, villagersOf } from '../src/index';
import { distance, hasTerrainNear } from '../src/map';
import { targetCounts } from '../src/assign';
import { newWorld } from './helpers';

const day = (w: { config: { time: { ticksPerDay: number } } }) => w.config.time.ticksPerDay;

describe('map and spawning', () => {
  it('spawns three realms at least 20 tiles apart, with forest and rock within 10 tiles', () => {
    for (const seed of [1, 2, 3, 42, 99]) {
      const world = newWorld(seed, 3);
      const huts = world.realms.map((r) => hutOf(world, r));
      for (let i = 0; i < huts.length; i++) {
        for (let j = i + 1; j < huts.length; j++) expect(distance(huts[i]!, huts[j]!)).toBeGreaterThanOrEqual(20);
        expect(hasTerrainNear(world, huts[i]!.x, huts[i]!.y, 10, Terrain.Forest)).toBe(true);
        expect(hasTerrainNear(world, huts[i]!.x, huts[i]!.y, 10, Terrain.Rock)).toBe(true);
      }
    }
  });

  it('starts each realm with one hut, 20 villagers and the starting stock', () => {
    const world = newWorld(5, 3);
    for (const realm of world.realms) {
      expect(buildingsOf(world, realm.id).map((b) => b.type)).toEqual(['hut']);
      expect(villagersOf(world, realm.id)).toHaveLength(20);
      expect(realm.stock.grain).toBe(80);
      expect(realm.stock.coin).toBe(50);
      expect(realm.stock.wood).toBe(30);
      expect(realm.stock.stone).toBe(10);
      expect(housingOf(world, realm.id)).toBe(20);
      expect(realm.faction).toBeNull();
      expect(realm.agents).toEqual([]);
    }
  });
});

describe('pathfinding', () => {
  it('walks around water and gives up when there is no way through', () => {
    const config = defaultConfig();
    const world = createWorld(1, config);
    world.terrain = world.terrain.map(() => Terrain.Grass);
    // A wall of water at x = 5 with one gap at y = 9.
    for (let y = 0; y < world.height; y++) if (y !== 9) world.terrain[y * world.width + 5] = Terrain.Water;
    const path = findPath(world, { x: 2, y: 2 }, { x: 8, y: 2 })!;
    expect(path.some((t) => t.x === 5 && t.y === 9)).toBe(true);
    expect(path.every((t) => world.terrain[t.y * world.width + t.x] !== Terrain.Water)).toBe(true);
    world.terrain[9 * world.width + 5] = Terrain.Water;
    expect(findPath(world, { x: 2, y: 2 }, { x: 8, y: 2 })).toBeNull();
  });
});

describe('commands', () => {
  it('places a building, charges its cost, and builders finish it', () => {
    const world = newWorld(42);
    const realm = world.realms[0]!;
    const spot = findBuildSpot(world, realm, 'woodcutter')!;
    const result = applyCommand(world, { type: 'PlaceBuilding', actor: realm.owner, realmId: realm.id, building: 'woodcutter', x: spot.x, y: spot.y });
    expect(result).toEqual({ ok: true });
    expect(realm.stock.wood).toBe(20);
    const camp = buildingsOf(world, realm.id).find((b) => b.type === 'woodcutter')!;
    expect(camp.built).toBe(false);
    runTicks(world, day(world) * 2);
    expect(camp.built).toBe(true);
  });

  it('three workers at a woodcutter camp chop about twice as much as three hand-choppers', () => {
    const handOnly = newWorld(42);
    const withCamp = newWorld(42);
    for (const w of [handOnly, withCamp]) {
      const r = w.realms[0]!;
      // 3 of 20 villagers on wood, the rest on food.
      applyCommand(w, { type: 'SetPriorities', actor: r.owner, realmId: r.id, priorities: { food: 17, wood: 3, stone: 0, build: 0 } });
    }
    const r = withCamp.realms[0]!;
    const spot = findBuildSpot(withCamp, r, 'woodcutter')!;
    addBuilding(withCamp, r.id, 'woodcutter', spot.x, spot.y, true);
    runTicks(handOnly, day(handOnly) * 4);
    runTicks(withCamp, day(withCamp) * 4);
    const handGain = handOnly.realms[0]!.stock.wood - 30;
    const campGain = r.stock.wood - 30;
    expect(handGain).toBeGreaterThan(6);
    expect(campGain).toBeGreaterThan(handGain * 1.6);
  });

  it('rejects bad placements and unaffordable buildings', () => {
    const world = newWorld(42);
    const realm = world.realms[0]!;
    const hut = hutOf(world, realm);
    const place = (building: string, x: number, y: number) =>
      applyCommand(world, { type: 'PlaceBuilding', actor: realm.owner, realmId: realm.id, building, x, y });
    expect(place('farm', hut.x, hut.y)).toEqual({ ok: false, error: 'That tile is taken.' });
    expect(place('farm', -1, 0)).toEqual({ ok: false, error: 'That tile is off the map.' });
    expect(place('farm', (hut.x + 32) % 64, (hut.y + 32) % 64).ok).toBe(false);
    const houseSpot = findBuildSpot(world, realm, 'house')!;
    realm.stock.stone = 0;
    expect(place('house', houseSpot.x, houseSpot.y)).toEqual({ ok: false, error: 'Not enough resources: need 5 stone more.' });
    expect(applyCommand(world, { type: 'PlaceBuilding', actor: realm.owner, realmId: realm.id, building: 'hut', x: houseSpot.x, y: houseSpot.y }).ok).toBe(false);
  });

  it('only the owner can act in a realm', () => {
    const world = newWorld(42, 2);
    const [a, b] = world.realms;
    const spot = findBuildSpot(world, a!, 'farm')!;
    expect(applyCommand(world, { type: 'PlaceBuilding', actor: b!.owner, realmId: a!.id, building: 'farm', x: spot.x, y: spot.y }).ok).toBe(false);
    expect(applyCommand(world, { type: 'SetPriorities', actor: b!.owner, realmId: a!.id, priorities: { food: 1, wood: 0, stone: 0, build: 0 } }).ok).toBe(false);
    expect(a!.stock.wood).toBe(30);
  });

  it('rejects nonsense priorities', () => {
    const world = newWorld(42);
    const r = world.realms[0]!;
    const set = (priorities: never) => applyCommand(world, { type: 'SetPriorities', actor: r.owner, realmId: r.id, priorities });
    expect(set({ food: -1, wood: 0, stone: 0, build: 0 } as never).ok).toBe(false);
    expect(set({ food: 0, wood: 0, stone: 0, build: 0 } as never).ok).toBe(false);
    expect(set({} as never).ok).toBe(false);
    expect(set({ food: 'x', wood: 0, stone: 0, build: 0 } as never).ok).toBe(false);
  });
});

describe('priorities', () => {
  it('splits workers by share and always hands out everyone', () => {
    const inf = Infinity;
    expect(targetCounts({ food: 60, wood: 20, stone: 5, build: 15 }, 20, { food: inf, wood: inf, stone: inf, build: inf })).toEqual({ food: 12, wood: 4, stone: 1, build: 3 });
    const t = targetCounts({ food: 1, wood: 1, stone: 1, build: 0 }, 20, { food: inf, wood: inf, stone: inf, build: inf });
    expect(t.food! + t.wood! + t.stone!).toBe(20);
  });

  it('never gives a job more workers than it has room for; the rest go elsewhere', () => {
    // Milling has one mill (2 places) but a big priority: the extra people farm instead.
    const t = targetCounts({ food: 10, milling: 10, smithing: 10 }, 20, { food: Infinity, milling: 2, smithing: 0 });
    expect(t).toEqual({ food: 18, milling: 2, smithing: 0 });
  });

  it('villagers follow the priorities', () => {
    const world = newWorld(42);
    const r = world.realms[0]!;
    applyCommand(world, { type: 'SetPriorities', actor: r.owner, realmId: r.id, priorities: { food: 1, wood: 1, stone: 0, build: 0 } });
    runTicks(world, 120);
    const jobs = villagersOf(world, r.id).map((v) => v.job?.kind);
    expect(jobs.filter((k) => k === 'food')).toHaveLength(10);
    expect(jobs.filter((k) => k === 'wood')).toHaveLength(10);
  });
});

describe('births', () => {
  it('one birth every 2 game days while food is plentiful and there is free housing', () => {
    const world = newWorld(42, 1, (c) => (c.storage.base.food = 100000));
    const r = world.realms[0]!;
    r.stock.grain = 1000;
    // No free housing yet (hut holds 20): no births.
    runTicks(world, day(world) * 4);
    expect(villagersOf(world, r.id)).toHaveLength(20);
    // Add a finished house by hand.
    const spot = findBuildSpot(world, r, 'house')!;
    addBuilding(world, r.id, 'house', spot.x, spot.y, true);
    runTicks(world, day(world) * 6);
    expect(villagersOf(world, r.id)).toHaveLength(23);
    expect(r.births).toBe(3);
  });

  it('no births when food is not above twice the population', () => {
    const world = newWorld(42);
    const r = world.realms[0]!;
    const spot = findBuildSpot(world, r, 'house')!;
    addBuilding(world, r.id, 'house', spot.x, spot.y, true);
    applyCommand(world, { type: 'SetPriorities', actor: r.owner, realmId: r.id, priorities: { wood: 1 } });
    r.stock.grain = 39; // eats 20 a day, never above 40
    runTicks(world, day(world) * 4);
    expect(r.births).toBe(0);
  });
});

describe('villagers', () => {
  it('walk, work, carry goods home and rest', () => {
    const world = newWorld(42);
    const seen = new Set<string>();
    for (let i = 0; i < day(world) * 3; i++) {
      if (i % 60 === 0) botTurn(world, world.realms[0]!);
      runTicks(world, 1);
      for (const v of world.villagers) seen.add(v.state);
    }
    expect([...seen].sort()).toEqual(['idle', 'resting', 'toRest', 'toStore', 'toWork', 'working']);
  });

  it('never sends a villager onto water', () => {
    const world = newWorld(9, 3);
    for (let i = 0; i < day(world); i++) {
      runTicks(world, 1);
      for (const v of world.villagers) expect(world.terrain[v.y * world.width + v.x]).not.toBe(Terrain.Water);
    }
  });
});

describe('addRealm', () => {
  it('refuses when the map is full instead of overlapping realms', () => {
    const world = createWorld(3, defaultConfig());
    expect(() => {
      for (let i = 0; i < 50; i++) addRealm(world, { owner: `p${i}`, name: `R${i}` });
    }).toThrow('No room on the map');
  });
});
