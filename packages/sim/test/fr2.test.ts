// Feedback round 2: town hall levels, building upgrades, village research and magic.
import { describe, expect, it } from 'vitest';
import { addBuilding, applyCommand, hutOf, restoreWorld, serializeWorld, spawnVillager, villagersOf, growthMultiplier } from '../src/index';
import { isUnlocked } from '../src/unlocks';
import { growthEndOfDay } from '../src/growth';
import { calm, newWorld } from './helpers';

function grown(pop = 26) {
  const world = newWorld(7, 1, calm);
  const realm = world.realms[0]!;
  const hut = hutOf(world, realm)!;
  while (villagersOf(world, realm.id).length < pop) spawnVillager(world, realm);
  Object.assign(realm.stock, { wood: 500, stone: 500, coin: 500, planks: 200, tools: 20, metal: 50 });
  return { world, realm, hut };
}
const growth = (world: ReturnType<typeof newWorld>, realm: { id: number; owner: string }, action: 'hall' | 'upgrade' | 'study' | 'cast', extra: { buildingId?: number; id?: string } = {}) =>
  applyCommand(world, { type: 'Growth', actor: realm.owner, realmId: realm.id, action, ...extra });

describe('town hall', () => {
  it('upgrading needs people and goods, then unlocks the School and Shrine', () => {
    const { world, realm } = grown(10);
    expect(growth(world, realm, 'hall').ok).toBe(false);
    expect(isUnlocked(world, realm, 'school')).toBe(false);
    while (villagersOf(world, realm.id).length < 26) spawnVillager(world, realm);
    const coin = realm.stock.coin!;
    expect(growth(world, realm, 'hall').ok).toBe(true);
    expect(realm.hall).toBe(2);
    expect(realm.stock.coin).toBe(coin - 40);
    expect(realm.unlocked).toContain('school');
    expect(realm.unlocked).toContain('shrine');
  });
});

describe('building upgrades', () => {
  it('a workplace upgrades only up to the hall level, and works faster', () => {
    const { world, realm, hut } = grown();
    const farm = addBuilding(world, realm.id, 'farm', hut.x + 3, hut.y, true);
    expect(growth(world, realm, 'upgrade', { buildingId: farm.id }).ok).toBe(false); // hall too small
    growth(world, realm, 'hall');
    const before = growthMultiplier(world, realm, 'food', farm);
    expect(growth(world, realm, 'upgrade', { buildingId: farm.id }).ok).toBe(true);
    expect(farm.level).toBe(2);
    expect(growthMultiplier(world, realm, 'food', farm)).toBeCloseTo(before * 1.4);
    expect(growth(world, realm, 'upgrade', { buildingId: farm.id }).ok).toBe(false); // needs a Town hall
  });
});

describe('village research', () => {
  it('study points from scholars finish a study and its bonus applies', () => {
    const { world, realm } = grown();
    expect(growth(world, realm, 'study', { id: 'rotation' }).ok).toBe(false); // needs a Village hall
    growth(world, realm, 'hall');
    expect(growth(world, realm, 'study', { id: 'masonry' }).ok).toBe(false); // needs Felling saws first
    expect(growth(world, realm, 'study', { id: 'rotation' }).ok).toBe(true);
    for (let d = 0; d < 20; d++) {
      realm.stock.lore = 1;
      growthEndOfDay(world, realm);
    }
    expect(realm.research.done).toContain('rotation');
    expect(realm.research.current).toBeNull();
    expect(growthMultiplier(world, realm, 'food', undefined)).toBeCloseTo(1.2);
  });
});

describe('village magic', () => {
  it('spells need a Shrine and mana; a blessing speeds farms for a while', () => {
    const { world, realm, hut } = grown();
    growth(world, realm, 'hall');
    realm.stock.mana = 100;
    expect(growth(world, realm, 'cast', { id: 'bless' }).ok).toBe(false); // no Shrine
    addBuilding(world, realm.id, 'shrine', hut.x - 3, hut.y, true);
    expect(growth(world, realm, 'cast', { id: 'bless' }).ok).toBe(true);
    expect(realm.stock.mana).toBe(70);
    expect(growthMultiplier(world, realm, 'food', undefined)).toBeCloseTo(1.4);
    expect(growth(world, realm, 'cast', { id: 'bless' }).ok).toBe(false); // already in effect
    world.tick += 16 * world.config.time.ticksPerDay;
    expect(growthMultiplier(world, realm, 'food', undefined)).toBeCloseTo(1);
  });

  it('strong magic land makes more mana', () => {
    const { world, realm } = grown();
    realm.magic = { school: 'Verdant magic', power: 3 };
    expect(growthMultiplier(world, realm, 'mystic', undefined, 'mana')).toBeCloseTo(2.4);
    realm.magic = { school: 'none', power: 0 };
    expect(growthMultiplier(world, realm, 'mystic', undefined, 'mana')).toBeCloseTo(0.5);
  });

  it('hall, levels, research and spells survive a save', () => {
    const { world, realm, hut } = grown();
    growth(world, realm, 'hall');
    const farm = addBuilding(world, realm.id, 'farm', hut.x + 3, hut.y, true);
    growth(world, realm, 'upgrade', { buildingId: farm.id });
    growth(world, realm, 'study', { id: 'nets' });
    const back = restoreWorld(serializeWorld(world));
    expect(back.realms[0]!.hall).toBe(2);
    expect(back.realms[0]!.research.current).toBe('nets');
    expect(back.buildings.find((b) => b.id === farm.id)!.level).toBe(2);
  });
});
