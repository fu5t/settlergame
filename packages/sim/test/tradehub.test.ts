// Trade reputation tiers and their perks.
import { describe, expect, it } from 'vitest';
import { addBuilding, guardCostOf, hutOf, maxFleetOf, tradeTierOf } from '../src/index';
import { caravansEndOfDay } from '../src/market';
import { calm, newWorld } from './helpers';

function setup() {
  const world = newWorld(7, 1, calm);
  const realm = world.realms[0]!;
  const hut = hutOf(world, realm)!;
  addBuilding(world, realm.id, 'market', hut.x + 3, hut.y + 3, true);
  return { world, realm };
}

describe('trade reputation', () => {
  it('moves up the tiers and unlocks perks', () => {
    const { world, realm } = setup();
    expect(tradeTierOf(world, realm).name).toBe('Unknown');
    const base = guardCostOf(world, realm);
    realm.tradeRep = 35;
    expect(tradeTierOf(world, realm).name).toBe('Merchant');
    expect(guardCostOf(world, realm)).toBeLessThan(base);
    expect(maxFleetOf(world, realm)).toBe(world.config.caravan.trade.maxFleet + 1);
    realm.tradeRep = 80;
    expect(tradeTierOf(world, realm).name).toBe('Trade hub');
  });

  it('a caravan home gives name', () => {
    const { world, realm } = setup();
    realm.caravans = [{ id: 99, resource: 'wood', amount: 10, to: 'x', back: 0, coin: 0, start: 0, arrive: 0, stage: 'back', risk: 0, dest: 'river', trip: 8 } as never];
    caravansEndOfDay(world, realm);
    expect(realm.tradeRep ?? 0).toBeGreaterThan(0);
  });
});
