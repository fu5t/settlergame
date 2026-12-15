// Trade pop-up: the Market's own store, caravans with a destination, the starting caravan.
import { describe, expect, it } from 'vitest';
import { addBuilding, applyCommand, demandMult, destsOf, hutOf, sellPrice, tick, tradeRepOf } from '../src/index';
import { caravansEndOfDay, fleetOf, caravanQuote } from '../src/market';
import { calm, newWorld } from './helpers';

function setup() {
  const world = newWorld(7, 1, calm);
  const realm = world.realms[0]!;
  const hut = hutOf(world, realm)!;
  addBuilding(world, realm.id, 'market', hut.x + 3, hut.y + 3, true);
  realm.stock.wood = 500;
  realm.stock.coin = 500;
  const cmd = (c: Record<string, unknown>) => applyCommand(world, { actor: realm.owner, realmId: realm.id, ...c } as never);
  return { world, realm, cmd };
}

describe('trade pop-up', () => {
  it('starts with one caravan, moves goods into the Market store and sends from it', () => {
    const { world, realm, cmd } = setup();
    expect(fleetOf(world, realm)).toBe(1);
    expect(cmd({ type: 'Caravan', resource: 'wood', amount: 100, dest: 'river' }).ok).toBe(false); // store is empty
    expect(cmd({ type: 'MarketMove', resource: 'wood', amount: 300 }).ok).toBe(true);
    expect(realm.marketStock!.wood).toBe(300);
    expect(realm.stock.wood).toBe(200);
    const coin = realm.stock.coin!;
    expect(cmd({ type: 'Caravan', resource: 'wood', amount: 100, dest: 'river', guard: true }).ok).toBe(true);
    expect(realm.marketStock!.wood).toBe(200);
    expect(realm.stock.wood).toBe(200); // village stores untouched
    expect(realm.stock.coin).toBe(coin - world.config.caravan.trade.guardCost);
    expect(realm.caravans![0]!.dest).toBe('river');
    expect(cmd({ type: 'Caravan', resource: 'wood', amount: 100, dest: 'river' }).ok).toBe(false); // only one caravan owned
  });

  it('buys more caravans, shows risk, and brings goods home into the Market store', () => {
    const { world, realm, cmd } = setup();
    expect(cmd({ type: 'MarketMove', resource: 'fleet', amount: 1 }).ok).toBe(true);
    expect(fleetOf(world, realm)).toBe(2);
    const safe = caravanQuote(world, 'wood', 100, 'river', true);
    const risky = caravanQuote(world, 'wood', 100, 'salt', false);
    expect(safe.chance).toBeLessThan(risky.chance);
    expect(caravanQuote(world, 'tools', 100, 'hill').wanted).toBe(true);
    cmd({ type: 'MarketMove', resource: 'wood', amount: 200 });
    cmd({ type: 'Caravan', resource: 'wood', amount: 100, dest: 'river' });
    const c = realm.caravans![0]!;
    c.stage = 'home';
    c.wares = { resource: 'fish', amount: 40 };
    c.risk = 0;
    world.tick += 30 * world.config.time.ticksPerDay;
    caravansEndOfDay(world, realm);
    expect(realm.caravans).toHaveLength(0);
    expect(realm.marketStock!.fish).toBe(40);
    expect(cmd({ type: 'MarketMove', resource: 'fish', amount: -100 }).ok).toBe(true);
    expect(realm.marketStock!.fish).toBe(0);
  });
});

describe('trade orders, demand and visiting traders', () => {
  const runDays = (world: ReturnType<typeof setup>['world'], n: number) => {
    for (let i = 0; i < n * world.config.time.ticksPerDay; i++) tick(world);
  };

  it('issues orders, fills them from the Market store for coin and reputation, and lapses late ones', () => {
    const { world, realm, cmd } = setup();
    runDays(world, 12);
    expect(realm.orders!.length).toBeGreaterThan(0);
    const o = realm.orders![0]!;
    expect(o.reward).toBeGreaterThan(Math.round(sellPrice(world, o.resource) * o.amount));
    expect(cmd({ type: 'OrderAct', orderId: o.id, action: 'fill' }).ok).toBe(false); // store empty
    realm.stock[o.resource] = 1000;
    cmd({ type: 'MarketMove', resource: o.resource, amount: 400 });
    const coin = realm.stock.coin!;
    expect(cmd({ type: 'OrderAct', orderId: o.id, action: 'fill' }).ok).toBe(true);
    expect(realm.stock.coin).toBe(coin + o.reward);
    expect(tradeRepOf(realm)).toBe(o.rep);
    const left = realm.orders![0];
    if (left) {
      runDays(world, 40);
      expect(realm.orders!.find((x) => x.id === left.id)).toBeUndefined();
    }
  });

  it('visiting traders sell into and buy from the Market store', () => {
    const { world, realm, cmd } = setup();
    runDays(world, 14);
    const t = realm.traders![0]!;
    expect(t).toBeDefined();
    const g = Object.keys(t.sells)[0]!;
    realm.stock.coin = 1000;
    expect(cmd({ type: 'TraderDeal', traderId: t.id, resource: g, amount: 30 }).ok).toBe(true);
    expect(realm.marketStock![g]).toBe(30);
    expect(t.sells[g]).toBe(world.config.caravan.trade.visiting.stock - 30);
    expect(cmd({ type: 'TraderDeal', traderId: t.id, resource: g, amount: -10 }).ok).toBe(false); // they do not buy what they sell
    const w = Object.keys(t.buys)[0]!;
    realm.stock[w] = 100;
    cmd({ type: 'MarketMove', resource: w, amount: 50 });
    const coin = realm.stock.coin;
    expect(cmd({ type: 'TraderDeal', traderId: t.id, resource: w, amount: -20 }).ok).toBe(true);
    expect(realm.stock.coin).toBeGreaterThan(coin);
  });

  it('demand moves quotes, and a neighbour village is a destination', () => {
    const { world, realm } = setup();
    const other = newWorld(7, 2, calm);
    const o = other.realms[1]!;
    const near = destsOf(other, other.realms[0]!).find((d) => d.id === `r${o.id}`)!;
    expect(near.name).toBe(o.name);
    const q = caravanQuote(other, 'grain', 100, near.id, false, other.realms[0]!);
    void world; void realm;
    expect(q.days).toBeGreaterThan(1);
    expect(q.coin).toBeGreaterThan(0);
    const mults = new Set<number>();
    for (let d = 0; d < 6; d++) {
      world.tick = d * 7 * world.config.time.ticksPerDay;
      mults.add(demandMult(world, 'river', 'grain'));
    }
    expect(mults.size).toBeGreaterThan(1);
  });
});

describe('trade step 3: route risk', () => {
  it('war, camps and winter raise the quote and say why', async () => {
    const { roadRisk } = await import('../src/traderisk');
    const { caravanQuote } = await import('../src/market');
    const w = newWorld(7, 1, calm);
    const realm = w.realms[0]!;
    const quiet = roadRisk(w, realm, 'river');
    w.dens.push({ id: 999, kind: 'wolves', x: 0, y: 0, realmId: realm.id, threat: 5, discoveredBy: [], nextRaidDay: 99, quietUntil: 0, warnedFor: -1, lastRaidDay: -1, raidAt: null });
    realm.unrest = 90;
    const bad = roadRisk(w, realm, 'river');
    expect(bad.mult).toBeGreaterThan(quiet.mult);
    expect(bad.reasons.some((r) => /Unrest/.test(r.text))).toBe(true);
    expect(caravanQuote(w, 'grain', 100, 'river', false, realm).reasons.length).toBe(bad.reasons.length);
  });
});

describe('market store all out', () => {
  it('All out (-100000) moves everything back to the village', () => {
    const { realm, cmd } = setup();
    realm.stock.wood = 40;
    cmd({ type: 'MarketMove', resource: 'wood', amount: 30 });
    expect(realm.stock.wood).toBe(10);
    expect(cmd({ type: 'MarketMove', resource: 'wood', amount: -100000 }).ok).toBe(true);
    expect(realm.marketStock!.wood ?? 0).toBe(0);
    expect(realm.stock.wood).toBe(40);
  });
});
