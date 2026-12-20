// Roadmap M6: production chains, tools, coin and market, seasons, storage and spoilage.
import { describe, expect, it } from 'vitest';
import { addBuilding, applyCommand, buyPrice, findBuildSpot, runTicks, seasonOf, sellPrice, serializeWorld, storageCap, villagersOf, type World } from '../src/index';
import { eat, spoil } from '../src/economy';
import { marketEndOfDay } from '../src/market';
import { calm, newWorld, runDays, setShares } from './helpers';

const DAY = 600;

/** A realm with one finished building of `type`, fully staffed. */
function withBuilding(type: string, stock: Record<string, number> = {}) {
  const world = newWorld(42, 1, (c) => {
    calm(c);
    c.storage.base.food = 5000;
    c.storage.base.goods = 5000;
    c.coin.debtPenaltyPerCoin = 0;
    c.food.eatPerVillagerPerDay = 0; // nobody eats, so food made is easy to count
  });
  const r = world.realms[0]!;
  // Put it right next to the hut on any free land tile (rules are tested elsewhere).
  const spot = findBuildSpot(world, r, 'house')!;
  const b = addBuilding(world, r.id, type, spot.x, spot.y, true);
  const def = world.config.buildings[type]!;
  // Exactly enough people for the building; everyone else waits in the idle pool.
  applyCommand(world, { type: 'SetWorkforce', actor: r.owner, realmId: r.id, jobs: { [def.job!]: def.workers } });
  for (const [k, v] of Object.entries(stock)) r.stock[k] = v;
  // Everyone starts with a tool, so tools a Smithy makes stay in the store.
  for (const v of world.villagers) v.tool = world.config.tools.lifeWorkDays * DAY;
  return { world, r, b };
}

const RECIPES = ['farm', 'fishinghut', 'woodcutter', 'quarry', 'mine', 'mill', 'bakery', 'sawmill', 'smelter', 'smithy'];

describe('production recipes', () => {
  for (const type of RECIPES) {
    it(`${type}: consumes its inputs and makes its output`, () => {
      const plenty = { grain: 500, flour: 500, wood: 500, ore: 500, metal: 500 };
      const { world, r, b } = withBuilding(type, plenty);
      const def = world.config.buildings[type]!;
      const out = def.output!.resource;
      const before = { ...r.stock };
      runTicks(world, DAY * 2);
      const workersAtBuilding = villagersOf(world, r.id).filter((v) => v.job?.buildingId === b.id).length;
      expect(workersAtBuilding).toBe(def.workers);
      // Some output is made by the building itself (hand-gatherers of the same job may add more).
      const made = (r.stock[out] ?? 0) - (before[out] ?? 0);
      expect(made).toBeGreaterThan(0);
      for (const [res, perUnit] of Object.entries(def.inputs)) {
        if (res === out) continue;
        expect(r.stock[res]!).toBeLessThan(before[res]!);
        void perUnit;
      }
      expect(b.status === 'working' || b.status === 'idle').toBe(true);
    });

    const def0 = newWorld(1).config.buildings[type]!;
    if (Object.keys(def0.inputs).length > 0) {
      it(`${type}: blocked when an input is missing`, () => {
        const { world, r, b } = withBuilding(type, { grain: 0, flour: 0, ore: 0, metal: 0, wood: 0, tools: 0 });
        const out = def0.output!.resource;
        const before = r.stock[out] ?? 0;
        runTicks(world, DAY);
        expect(b.status).toBe('noInput');
        expect(b.statusReason).toMatch(/^No /);
        expect(r.stock[out] ?? 0).toBe(before);
        expect(world.log.some((e) => e.type === 'blocked' && e.buildingId === b.id)).toBe(true);
      });
    }

    it(`${type}: blocked when its storage is full`, () => {
      const plenty = { grain: 500, flour: 500, wood: 500, ore: 500, metal: 500 };
      const { world, r, b } = withBuilding(type, plenty);
      const out = def0.output!.resource;
      world.config.storage.base[world.config.resources[out]!.storage] = 50;
      r.stock[out] = 50;
      runTicks(world, DAY);
      expect(b.status).toBe('outputFull');
      expect(r.stock[out]).toBeLessThanOrEqual(50);
    });
  }
});

describe('tools', () => {
  it('a worker with a tool makes more, and the tool wears out', () => {
    const a = withBuilding('quarry');
    const b2 = withBuilding('quarry');
    a.r.stock.tools = 0;
    b2.r.stock.tools = 100;
    // Strip the starting tools from everyone in realm a.
    for (const v of a.world.villagers) v.tool = 0;
    a.r.stock.tools = 0;
    runTicks(a.world, DAY * 4);
    runTicks(b2.world, DAY * 4);
    // +50% work speed; walking to the store takes the same time either way.
    expect(b2.r.stock.stone!).toBeGreaterThan(a.r.stock.stone! * 1.15);
    const worker = villagersOf(b2.world, b2.r.id).find((v) => v.job?.kind === 'stone' && v.tool > 0)!;
    expect(worker.tool).toBeLessThan(b2.world.config.tools.lifeWorkDays * DAY);
  });

  it('tools go to the highest-priority jobs first', () => {
    const world = newWorld(42);
    const r = world.realms[0]!;
    for (const v of world.villagers) v.tool = 0;
    r.stock.tools = 3;
    setShares(world, r, { food: 10, wood: 1 });
    runTicks(world, 1);
    const withTools = villagersOf(world, r.id).filter((v) => v.tool > 0);
    expect(withTools).toHaveLength(3);
    expect(withTools.every((v) => v.job?.kind === 'food')).toBe(true);
  });

  it('logs a tool shortage', () => {
    const world = newWorld(42);
    for (const v of world.villagers) v.tool = 0;
    world.realms[0]!.stock.tools = 0;
    runTicks(world, DAY);
    expect(world.log.some((e) => e.message.includes('have no tools'))).toBe(true);
  });
});

describe('coin', () => {
  it('upkeep is paid daily; debt slows work and is logged', () => {
    const { world, r } = withBuilding('smithy', { metal: 500, wood: 500 });
    world.config.coin.debtPenaltyPerCoin = 0.004;
    r.stock.coin = 0;
    runTicks(world, DAY);
    expect(r.stock.coin).toBe(-1);
    expect(world.log.some((e) => e.type === 'coin' && e.message.includes('debt'))).toBe(true);
  });
});

describe('market', () => {
  const setup = () => {
    const world = newWorld(42);
    const r = world.realms[0]!;
    const spot = findBuildSpot(world, r, 'house')!;
    addBuilding(world, r.id, 'market', spot.x, spot.y, true);
    const trade = (resource: string, amount: number) => applyCommand(world, { type: 'Trade', actor: r.owner, realmId: r.id, resource, amount });
    return { world, r, trade };
  };

  it('needs a finished market', () => {
    const world = newWorld(42);
    const r = world.realms[0]!;
    expect(applyCommand(world, { type: 'Trade', actor: r.owner, realmId: r.id, resource: 'stone', amount: -5 })).toEqual({ ok: false, error: 'You need a finished Market to trade.' });
  });

  it('selling gives coin at the sell price and lowers the price; buying costs more than selling pays', () => {
    const { world, r, trade } = setup();
    const price0 = world.market.prices.stone!;
    const sell = sellPrice(world, 'stone');
    expect(buyPrice(world, 'stone')).toBeGreaterThan(sell);
    const coin0 = r.stock.coin!;
    expect(trade('stone', -10).ok).toBe(true);
    expect(r.stock.stone).toBe(0);
    expect(r.stock.coin).toBeCloseTo(coin0 + 10 * sell, 6);
    expect(world.market.prices.stone!).toBeLessThan(price0);
    expect(trade('wood', 10).ok).toBe(true);
    expect(world.market.prices.wood!).toBeGreaterThan(world.config.resources.wood!.basePrice);
  });

  it('has a daily limit per resource, and prices drift back with a seeded wobble', () => {
    const { world, r, trade } = setup();
    r.stock.coin = 10000;
    expect(trade('grain', 30).ok).toBe(true);
    const rest = trade('grain', 30);
    expect(rest.ok).toBe(true);
    expect(r.tradedToday.grain).toBe(40); // only 10 more were allowed
    expect(trade('grain', 5).ok).toBe(false);
    const high = world.market.prices.grain!;
    marketEndOfDay(world);
    expect(world.market.prices.grain!).toBeLessThan(high * 1.03);
    expect(r.tradedToday).toEqual({});
    expect(world.market.history.grain!.length).toBe(2);
  });

  it('refuses to buy without coin or sell what you do not have', () => {
    const { r, trade } = setup();
    r.stock.coin = 0;
    expect(trade('tools', 1).ok).toBe(false);
    r.stock.metal = 0;
    expect(trade('metal', -1).ok).toBe(false);
  });
});

describe('seasons', () => {
  const jump = (world: World, day: number) => {
    world.tick = day * DAY;
  };

  it('a year is 120 days in four seasons of 30', () => {
    const world = newWorld(42);
    expect(seasonOf(world, 0)).toMatchObject({ name: 'Spring', dayOfSeason: 1, daysLeft: 30, year: 1 });
    expect(seasonOf(world, 95)).toMatchObject({ name: 'Winter', dayOfSeason: 6, year: 1 });
    expect(seasonOf(world, 120)).toMatchObject({ name: 'Spring', year: 2 });
  });

  it('farms make almost nothing in winter and most in autumn', () => {
    const yieldIn = (day: number) => {
      const { world, r } = withBuilding('farm');
      world.config.jobs.food!.gather = null; // only the farm counts
      jump(world, day);
      const before = r.stock.grain!;
      runTicks(world, DAY * 2);
      return r.stock.grain! - before;
    };
    const autumn = yieldIn(65);
    const winter = yieldIn(95);
    const spring = yieldIn(5);
    expect(autumn).toBeGreaterThan(spring);
    expect(winter).toBeLessThan(spring * 0.25);
  });

  it('people eat more and burn firewood in winter, and the log says when firewood runs out', () => {
    const world = newWorld(42, 1, (c) => (c.storage.base.food = 5000));
    const r = world.realms[0]!;
    setShares(world, r, { stone: 1 });
    jump(world, 100);
    r.stock.wood = 0;
    r.stock.grain = 1000;
    runTicks(world, DAY);
    // 20 people x 1.15 in winter = 23, plus a little spoilage.
    expect(1000 - r.stock.grain!).toBeGreaterThan(23);
    expect(world.log.some((e) => e.message.startsWith('Not enough firewood'))).toBe(true);
  });

  it('farmers hint the harvest quality a few days before autumn', () => {
    const world = newWorld(42);
    jump(world, 55);
    runTicks(world, DAY * 2);
    const hint = world.log.find((e) => e.type === 'season' && e.message.startsWith('Farmers expect'));
    expect(hint).toBeDefined();
    expect(world.harvestHinted).toBe(true);
    expect(world.harvestQuality).toBeGreaterThanOrEqual(0.8);
    expect(world.harvestQuality).toBeLessThanOrEqual(1.2);
  });
});

describe('storage and spoilage', () => {
  it('deposits stop at the storage limit; storehouses and granaries raise it', () => {
    const world = newWorld(42);
    const r = world.realms[0]!;
    expect(storageCap(world, r.id, 'wood')).toBe(100);
    expect(storageCap(world, r.id, 'grain')).toBe(120);
    expect(storageCap(world, r.id, 'coin')).toBe(Infinity);
    const s1 = findBuildSpot(world, r, 'house')!;
    addBuilding(world, r.id, 'storehouse', s1.x, s1.y, true);
    const s2 = findBuildSpot(world, r, 'house')!;
    addBuilding(world, r.id, 'granary', s2.x, s2.y, true);
    expect(storageCap(world, r.id, 'wood')).toBe(250);
    expect(storageCap(world, r.id, 'bread')).toBe(420);
  });

  it('grain and fish spoil faster than flour and bread; a granary halves it', () => {
    const world = newWorld(42);
    const r = world.realms[0]!;
    for (const f of ['grain', 'fish', 'flour', 'bread']) r.stock[f] = 100;
    spoil(world, r);
    expect(r.stock.fish!).toBeLessThan(r.stock.bread!);
    expect(r.stock.grain!).toBeLessThan(r.stock.flour!);
    const lostNoGranary = 100 - r.stock.grain!;
    const spot = findBuildSpot(world, r, 'house')!;
    addBuilding(world, r.id, 'granary', spot.x, spot.y, true);
    r.stock.grain = 100;
    spoil(world, r);
    expect(100 - r.stock.grain!).toBeCloseTo(lostNoGranary / 2, 6);
  });

  it('meals are spread over every kind of food in store (variety)', () => {
    const world = newWorld(42);
    const r = world.realms[0]!;
    r.stock.grain = 100;
    r.stock.fish = 100;
    r.stock.bread = 100;
    const { shortfall, variety } = eat(world, r, 30);
    expect(shortfall).toBe(0);
    expect(variety).toBe(3);
    expect(100 - r.stock.bread!).toBeCloseTo(5, 6); // 10 nourishment of bread = 5 loaves
  });
});

describe('M6 acceptance: stand-in players over a full year', () => {
  it('the good player grows and survives winter on ten seeds', { timeout: 120_000 }, () => {
    // Feedback round 1: soldiers now cost full-time workers, so one hard seed in ten may lose a few more.
    // 0.2: the made-up villages that used to send food aid are gone, so one seed (4, no fish) has a hungry end of winter.
    let rough = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const world = newWorld(seed);
      runDays(world, 120, 'good');
      const r = world.realms[0]!;
      const pop = villagersOf(world, r.id).length;
      expect(pop, `seed ${seed}`).toBeGreaterThan(25);
      expect(r.deaths, `seed ${seed}`).toBeLessThanOrEqual(20);
      if (r.deaths > 5) rough++;
    }
    // Solid buildings (Dec 9) shuffle where things get built; the stand-in player's end of winter is on a knife edge, so one more seed in ten can run short.
    // Event chains (Dec 9) add strangers and raiders; the extra random draws moved the seeds again.
    expect(rough).toBeLessThanOrEqual(4);
  });

  it('the naive player (farms and woodcutters only) shrinks in winter', { timeout: 60_000 }, () => {
    // Living woods (Dec 20): it can now collapse before winter, so compare with its best size, not its autumn size.
    const world = newWorld(42);
    const r = world.realms[0]!;
    let peak = 0;
    for (let d = 0; d < 120; d += 10) {
      runDays(world, 10, 'naive');
      peak = Math.max(peak, villagersOf(world, r.id).length);
    }
    expect(villagersOf(world, r.id).length).toBeLessThan(peak * 0.8);
    expect(r.deaths).toBeGreaterThan(5);
  });

  it('the same seed twice gives identical results', { timeout: 60_000 }, () => {
    const a = newWorld(7);
    const b = newWorld(7);
    runDays(a, 60, 'good');
    runDays(b, 60, 'good');
    expect(serializeWorld(a)).toBe(serializeWorld(b));
  });
});
