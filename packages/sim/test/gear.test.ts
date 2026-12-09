// Gear items, quality tiers, smithy orders, weapon reach, dwarven tools.
import { describe, expect, it } from 'vitest';
import { applyCommand, runTicks, spawnVillager, villagersOf } from '../src/index';
import { armouryCount, craftTier, itemValue, newItem, addOrder, syncItems, migrateArmoury } from '../src/gear';
import { squadReach } from '../src/troops';
import { calm, giveBuilding, newWorld } from './helpers';

function forgeWorld() {
  const world = newWorld(12, 1, calm);
  const realm = world.realms[0]!;
  while (villagersOf(world, realm.id).length < 12) spawnVillager(world, realm);
  giveBuilding(world, realm, 'smelter', 3, 0);
  giveBuilding(world, realm, 'smithy', -3, 3);
  Object.assign(realm.stock, { wood: 200, planks: 100, metal: 200, hide: 50, coin: 500, tools: 0 });
  return { world, realm };
}
const smithy = (world: ReturnType<typeof newWorld>) => world.buildings.find((b) => b.type === 'smithy')!;

describe('gear items and quality tiers', () => {
  it('a Smithy order makes the item at the ordered tier, then plain tools resume', () => {
    const { world, realm } = forgeWorld();
    smithy(world).level = 3;
    realm.workforce.jobs.smithing = 0;
    expect(addOrder(world, realm, 'sword', 2, 2)).toBeNull();
    const wf = applyCommand(world, { type: 'SetWorkforce', actor: realm.owner, realmId: realm.id, jobs: { food: 8, smithing: 2 } });
    expect(wf).toEqual({ ok: true });
    for (const v of villagersOf(world, realm.id)) v.skill.crafting = 100;
    runTicks(world, 60 * world.config.time.ticksPerDay);
    expect(realm.smithOrders).toHaveLength(0);
    const swords = realm.items!.filter((i) => i.type === 'sword');
    expect(swords).toHaveLength(2);
    expect(swords.every((i) => i.tier === 2)).toBe(true);
    expect(realm.stock.tools).toBeGreaterThan(0); // fell back to plain tools
  });

  it('short of materials the smiths fall back to tools and the order waits', () => {
    const { world, realm } = forgeWorld();
    expect(addOrder(world, realm, 'sword', 1, 3)).toBeNull();
    realm.stock.metal = 6; // two batches of tools' metal, never enough for the sword
    applyCommand(world, { type: 'SetWorkforce', actor: realm.owner, realmId: realm.id, jobs: { food: 8, smithing: 2 } });
    runTicks(world, 15 * world.config.time.ticksPerDay);
    expect(realm.smithOrders).toHaveLength(1);
  });

  it('forge level and crafter skill cap the tier; dwarves are better smiths', () => {
    const { world, realm } = forgeWorld();
    const b = smithy(world);
    const [a, d] = villagersOf(world, realm.id);
    a!.role = 'smithing';
    d!.role = 'smithing';
    a!.people = 'humans';
    d!.people = 'dwarves';
    a!.skill.crafting = 0;
    d!.skill.crafting = 10;
    b.level = 1;
    expect(craftTier(world, a!, b, 3)).toBe(1); // level 1 forge: Standard at best
    b.level = 3;
    expect(craftTier(world, a!, b, 3)).toBe(1); // unskilled
    expect(craftTier(world, d!, b, 2)).toBeGreaterThanOrEqual(2); // dwarf skill bonus clears Fine (30)
    a!.skill.crafting = 70;
    world.config.troops.smithing.dwarfUpgradeChance = 0;
    expect(craftTier(world, a!, b, 3)).toBe(3);
  });

  it('quality raises value; dwarven quality tools carry a premium', () => {
    const { world } = forgeWorld();
    const plain = newItem(world, 'tools', 2, 'humans');
    const dwarf = newItem(world, 'tools', 2, 'dwarves');
    const crude = newItem(world, 'tools', 0, 'dwarves');
    expect(itemValue(world, dwarf)).toBeGreaterThan(itemValue(world, plain) * 1.4);
    expect(itemValue(world, plain)).toBeGreaterThan(itemValue(world, newItem(world, 'tools', 1)));
    expect(itemValue(world, crude)).toBeLessThan(itemValue(world, newItem(world, 'tools', 1, 'dwarves')));
  });

  it('every weapon type has its own reach', () => {
    const { world, realm } = forgeWorld();
    const v = villagersOf(world, realm.id)[0]!;
    const reach = (weapon: string) => {
      v.kit = { weapon, armour: '', shield: '' };
      return squadReach(world, [v], 1.5);
    };
    expect(reach('halberd')).toBeGreaterThan(reach('spear'));
    expect(reach('spear')).toBeGreaterThan(reach('sword'));
    expect(reach('dagger')).toBeLessThan(reach('sword'));
    expect(reach('longbow')).toBeGreaterThan(reach('bow'));
    expect(reach('crossbow')).toBeGreaterThan(reach('bow'));
  });

  it('low rank wields high tiers worse; old count-based armouries become items', () => {
    const { world, realm } = forgeWorld();
    const v = villagersOf(world, realm.id)[0]!;
    v.kit = { weapon: 'sword', armour: '', shield: '' };
    syncItems(world, v);
    expect(v.items!.weapon!.tier).toBe(1);
    realm.armoury = { spear: 3 };
    migrateArmoury(world, realm);
    expect(armouryCount(realm, 'spear')).toBe(3);
    expect(realm.armoury).toBeUndefined();
  });
});
