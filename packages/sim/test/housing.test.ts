// House upgrades: more people on the same tile, for coin upkeep.
import { describe, expect, it } from 'vitest';
import { addBuilding, applyCommand, hutOf, housingOf, upgradeCost } from '../src/index';
import { calm, newWorld } from './helpers';

describe('house upgrades', () => {
  it('a house can be upgraded to level 2 and 3, raising housing', () => {
    const world = newWorld(7, 1, calm);
    const realm = world.realms[0]!;
    const hut = hutOf(world, realm)!;
    Object.assign(realm.stock, { wood: 900, stone: 900, coin: 900, planks: 300 });
    realm.hall = 3;
    const house = addBuilding(world, realm.id, 'house', hut.x + 4, hut.y, true);
    const base = housingOf(world, realm.id);
    expect(upgradeCost(world, house).wood).toBeGreaterThan(0);
    const up = () => applyCommand(world, { type: 'Growth', actor: realm.owner, realmId: realm.id, action: 'upgrade', buildingId: house.id });
    expect(up().ok).toBe(true);
    expect(house.level).toBe(2);
    expect(housingOf(world, realm.id)).toBe(base + 4);
    expect(up().ok).toBe(true);
    expect(housingOf(world, realm.id)).toBe(base + 9);
    expect(up().ok).toBe(false);
  });
});
