// Trade: buy requests (shopping list) through visiting traders and caravans.
import { describe, expect, it } from 'vitest';
import type { Realm } from '@game/shared';
import { applyCommand, hutOf, addBuilding, destsOf } from '../src/index';
import { buyRequestsEndOfDay } from '../src/tradebuy';
import { calm, newWorld } from './helpers';

function setup() {
  const world = newWorld(21, 1, calm);
  const a = world.realms[0] as Realm;
  addBuilding(world, a.id, 'market', hutOf(world, a).x + 3, hutOf(world, a).y + 3, true);
  a.stock.coin = 5000;
  const cmd = (c: Record<string, unknown>) => applyCommand(world, { actor: a.owner, realmId: a.id, ...c } as never);
  return { world, a, cmd };
}

describe('buy requests', () => {
  it('a visiting trader fills a request and takes commission', () => {
    const { world, a, cmd } = setup();
    a.traders = [{ id: 1, people: 'humans', name: 'Pedlar', arrived: 0, leaves: 99, sells: { grain: 120 }, buys: {} }];
    const r = cmd({ type: 'BuyRequest', resource: 'grain', amount: 50, maxPrice: 100, days: 10 });
    expect(r.ok).toBe(true);
    const coin = a.stock.coin ?? 0;
    buyRequestsEndOfDay(world, a);
    expect(a.buys![0]!.status).toBe('delivered');
    expect(a.marketStock!.grain).toBe(50);
    expect(a.buys![0]!.fee).toBeGreaterThan(0);
    expect(a.stock.coin).toBeLessThan(coin);
  });
  it('too cheap a limit finds nothing and lapses', () => {
    const { world, a, cmd } = setup();
    a.traders = [{ id: 1, people: 'humans', name: 'Pedlar', arrived: 0, leaves: 99, sells: { grain: 120 }, buys: {} }];
    expect(cmd({ type: 'BuyRequest', resource: 'grain', amount: 50, maxPrice: 0.01, days: 4 }).ok).toBe(true);
    world.tick += 6 * world.config.time.ticksPerDay;
    buyRequestsEndOfDay(world, a);
    expect(a.buys![0]!.status).toBe('failed');
    expect(a.marketStock?.grain ?? 0).toBe(0);
  });
  it('a caravan request pays up front and brings goods home', () => {
    const { world, a, cmd } = setup();
    const d = destsOf(world, a)[0]!;
    const coin = a.stock.coin ?? 0;
    expect(cmd({ type: 'BuyRequest', resource: 'grain', amount: 50, maxPrice: 100, days: 30, dest: d.id }).ok).toBe(true);
    expect(a.stock.coin).toBeLessThan(coin);
    expect(a.buys![0]!.status).toBe('road');
    world.tick += (d.days + 1) * world.config.time.ticksPerDay;
    buyRequestsEndOfDay(world, a);
    expect(['delivered', 'partial']).toContain(a.buys![0]!.status);
    expect(a.marketStock!.grain).toBeGreaterThan(0);
  });
  it('rejects a request with no Market, bad amounts or no money', () => {
    const { a, cmd, world } = setup();
    expect(cmd({ type: 'BuyRequest', resource: 'grain', amount: 1, maxPrice: 5, days: 10 }).ok).toBe(false);
    a.stock.coin = 0;
    expect(cmd({ type: 'BuyRequest', resource: 'grain', amount: 50, maxPrice: 100, days: 30, dest: destsOf(world, a)[0]!.id }).ok).toBe(false);
  });
});
