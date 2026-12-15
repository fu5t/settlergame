// Trade pop-up: the Market's own store, caravans with a destination, the starting caravan.
import { describe, expect, it } from 'vitest';
import { addBuilding, applyCommand, hutOf } from '../src/index';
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
