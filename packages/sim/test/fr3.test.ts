import { describe, expect, it } from 'vitest';
import { addBuilding, applyCommand, covers, findBuildSpot, findPath, footprint, hutOf, ticksPerTileFor, villagersOf } from '../src/index';
import { tileCosts, villagerCosts } from '../src/roads';
import { newWorld } from './helpers';

describe('0.2: bigger buildings and roads', () => {
  it('buildings cover a square: hut 3x3, house 2x2', () => {
    const world = newWorld(5);
    const realm = world.realms[0]!;
    const hut = world.buildings.find((b) => b.id === realm.hutId)!;
    expect(footprint(hut).s).toBe(3);
    expect(covers(hut, hut.x - 1, hut.y - 2)).toBe(true);
    expect(covers(hut, hut.x + 2, hut.y)).toBe(false);
    const spot = findBuildSpot(world, realm, 'house')!;
    expect(applyCommand(world, { type: 'PlaceBuilding', actor: realm.owner, realmId: realm.id, building: 'house', x: spot.x, y: spot.y }).ok).toBe(true);
    const house = world.buildings[world.buildings.length - 1]!;
    expect(house.size).toBe(2);
    // The tile above the door is part of the house now.
    expect(applyCommand(world, { type: 'PlaceBuilding', actor: realm.owner, realmId: realm.id, building: 'road', x: house.x, y: house.y - 1 })).toEqual({ ok: false, error: 'Something is already built there.' });
  });

  it('people walk faster on roads and go round buildings', () => {
    const world = newWorld(5);
    const realm = world.realms[0]!;
    const hut = hutOf(world, realm);
    const v = villagersOf(world, realm.id)[0]!;
    v.x = hut.x + 2;
    v.y = hut.y + 1;
    v.path = [{ x: hut.x + 3, y: hut.y + 1 }];
    const normal = ticksPerTileFor(world, v);
    const a = addBuilding(world, realm.id, 'road', hut.x + 2, hut.y + 1, true);
    const b = addBuilding(world, realm.id, 'road', hut.x + 3, hut.y + 1, true);
    expect(a.size).toBe(1);
    expect(b.size).toBe(1);
    expect(ticksPerTileFor(world, v)).toBeLessThan(normal);
    const costs = tileCosts(world);
    expect(costs[(hut.y - 1) * world.width + hut.x]).toBe(Infinity); // inside the hut: walls are solid
    expect(costs[hut.y * world.width + hut.x]).toBe(1); // the hut's door
    expect(villagerCosts(world)[(hut.y + 1) * world.width + hut.x + 2]).toBeLessThan(1); // road (villagers hurry along it)
    expect(findPath(world, { x: hut.x - 3, y: hut.y - 1 }, { x: hut.x + 3, y: hut.y - 1 }, costs, 0.5)).not.toBeNull();
  });

  it('roads can be pulled up, the hut cannot', () => {
    const world = newWorld(5);
    const realm = world.realms[0]!;
    const hut = hutOf(world, realm);
    const r = addBuilding(world, realm.id, 'road', hut.x + 3, hut.y, true);
    expect(applyCommand(world, { type: 'Demolish', actor: realm.owner, realmId: realm.id, buildingId: r.id }).ok).toBe(true);
    expect(world.buildings.includes(r)).toBe(false);
    expect(applyCommand(world, { type: 'Demolish', actor: realm.owner, realmId: realm.id, buildingId: realm.hutId }).ok).toBe(false);
  });
});

describe('0.2: steward orders', () => {
  it('a steward told not to build places nothing; tax stays under the cap', async () => {
    const { botTurn, runTicks } = await import('../src/index');
    const world = newWorld(9);
    const realm = world.realms[0]!;
    const n = world.buildings.length;
    applyCommand(world, { type: 'Growth', actor: realm.owner, realmId: realm.id, action: 'stewardRules', rules: { build: false, maxTax: 1 } });
    expect(realm.stewardRules).toEqual({ build: false, maxTax: 1 });
    for (let d = 0; d < 6; d++) {
      for (let t = 0; t < world.config.time.ticksPerDay; t += world.config.work.reassignEveryTicks) {
        botTurn(world, realm, 'good', realm.stewardRules);
        runTicks(world, world.config.work.reassignEveryTicks);
      }
    }
    expect(world.buildings.length).toBe(n);
    expect(realm.policy.tax).toBeLessThanOrEqual(1);
  });

  it('only listed buildings are placed', async () => {
    const { botTurn, runTicks } = await import('../src/index');
    const world = newWorld(9);
    const realm = world.realms[0]!;
    realm.stock.wood = 500;
    realm.stock.stone = 200;
    const rules = { only: ['farm'] };
    for (let d = 0; d < 4; d++) {
      for (let t = 0; t < world.config.time.ticksPerDay; t += world.config.work.reassignEveryTicks) {
        botTurn(world, realm, 'good', rules);
        runTicks(world, world.config.work.reassignEveryTicks);
      }
    }
    const placed = world.buildings.filter((b) => b.realmId === realm.id && b.type !== 'hut');
    expect(placed.length).toBeGreaterThan(0);
    expect(placed.every((b) => b.type === 'farm')).toBe(true);
  });
});

describe('0.2: what you know of other villages', () => {
  it('guesses get vaguer with distance and sharper with an envoy', async () => {
    const { intelAccuracy, estimate, defaultConfig } = await import('../src/index');
    const c = defaultConfig();
    const near = intelAccuracy(c, { x: 0, y: 0 }, { x: 5, y: 0 }, {});
    const far = intelAccuracy(c, { x: 0, y: 0 }, { x: 40, y: 0 }, {});
    expect(near).toBeGreaterThan(far);
    expect(near).toBeLessThanOrEqual(0.8);
    expect(intelAccuracy(c, { x: 0, y: 0 }, { x: 40, y: 0 }, { envoy: true })).toBeGreaterThan(far);
    expect(intelAccuracy(c, { x: 0, y: 0 }, { x: 40, y: 0 }, { yours: true })).toBe(1);
    const [lo, hi] = estimate(20, 0.5, 7, 3);
    expect(lo).toBeLessThanOrEqual(20);
    expect(hi).toBeGreaterThanOrEqual(20);
    expect(estimate(20, 1, 7, 3)).toEqual([20, 20]);
    // Stable within ten days, so the numbers do not jump about.
    expect(estimate(20, 0.5, 7, 1)).toEqual(estimate(20, 0.5, 7, 9));
  });

  it('an envoy to a neighbour village costs coin and lasts a while', () => {
    const world = newWorld(5, 1, (c) => { c.hamlets.count = 3; });
    const realm = world.realms[0]!;
    const h = realm.hamlets[0]!;
    const coin = realm.stock.coin!;
    expect(applyCommand(world, { type: 'Hamlet', actor: realm.owner, realmId: realm.id, hamletId: h.id, action: 'envoy' }).ok).toBe(true);
    expect(realm.stock.coin).toBe(coin - world.config.intel.envoyCost.coin!);
    expect(h.envoyUntil).toBe(world.config.intel.envoyDays);
    expect(applyCommand(world, { type: 'Hamlet', actor: realm.owner, realmId: realm.id, hamletId: h.id, action: 'envoy' }).ok).toBe(false);
  });
});
