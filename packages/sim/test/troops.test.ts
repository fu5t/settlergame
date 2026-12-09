// Soldiers' progression: designs, gear, ranks, forge.
import { armouryCount } from '../src/gear';
import { describe, expect, it } from 'vitest';
import { applyCommand, runTicks, soldierPower, spawnVillager, villagersOf } from '../src/index';
import { soldierDefence } from '../src/troops';
import { woundSoldiers } from '../src/squads';
import { calm, giveBuilding, newWorld } from './helpers';

function army(soldiers = 5) {
  const world = newWorld(11, 1, calm);
  const realm = world.realms[0]!;
  while (villagersOf(world, realm.id).length < 20) spawnVillager(world, realm);
  giveBuilding(world, realm, 'watchtower', 4, 0);
  Object.assign(realm.stock, { wood: 200, planks: 100, metal: 100, hide: 50, coin: 500, tools: 20 });
  const r = applyCommand(world, { type: 'SetWorkforce', actor: realm.owner, realmId: realm.id, jobs: { food: 20 - soldiers, guard: soldiers } });
  expect(r.ok).toBe(true);
  runTicks(world, 30);
  const squad = realm.squads[0]!;
  const members = () => world.villagers.filter((v) => v.squadId === squad.id);
  const troops = (cmd: Record<string, unknown>) => applyCommand(world, { type: 'Troops', actor: realm.owner, realmId: realm.id, ...cmd } as never);
  return { world, realm, squad, members, troops };
}

describe('troops: designs and gear', () => {
  it('every village starts with a few designs and new squads follow the first', () => {
    const { realm, squad } = army();
    expect(realm.troopDesigns!.map((d) => d.name)).toEqual(['Spearmen', 'Archers', 'Swordsmen']);
    expect(squad.design).toBe(realm.troopDesigns![0]!.id);
  });

  it('equipping pays for the gear once and makes soldiers stronger and harder to wound', () => {
    const { world, realm, members, troops, squad } = army();
    const before = soldierPower(world, members()[0]!);
    const metal = realm.stock.metal!;
    expect(troops({ action: 'equip', squadId: squad.id }).ok).toBe(true);
    expect(realm.stock.metal).toBe(metal - 5); // one spear each
    for (const v of members()) expect(v.kit).toEqual({ weapon: 'spear', armour: 'padded', shield: 'buckler' });
    expect(soldierPower(world, members()[0]!)).toBeGreaterThan(before * 1.15);
    expect(soldierDefence(world, members()[0]!)).toBeGreaterThan(0.2);
    expect(troops({ action: 'equip', squadId: squad.id }).ok).toBe(false); // already equipped
  });

  it('locked gear needs its building, and switching designs returns old gear to the armoury', () => {
    const { realm, troops, squad, members } = army();
    const swords = realm.troopDesigns!.find((d) => d.name === 'Swordsmen')!;
    expect(troops({ action: 'assign', squadId: squad.id, designId: swords.id }).ok).toBe(true);
    const r = troops({ action: 'equip', squadId: squad.id });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/Smithy/);
    const archers = realm.troopDesigns!.find((d) => d.name === 'Archers')!;
    troops({ action: 'equip', squadId: squad.id, designId: 0 });
    troops({ action: 'assign', squadId: squad.id, designId: realm.troopDesigns![0]!.id });
    expect(troops({ action: 'equip', squadId: squad.id }).ok).toBe(true);
    troops({ action: 'assign', squadId: squad.id, designId: archers.id });
    expect(troops({ action: 'equip', squadId: squad.id }).ok).toBe(true);
    expect(armouryCount(realm, 'spear')).toBe(5);
    expect(armouryCount(realm, 'buckler')).toBe(5);
    expect(members()[0]!.kit!.weapon).toBe('bow');
    // Back to spearmen: the spears come out of the armoury, nothing new is made.
    troops({ action: 'assign', squadId: squad.id, designId: realm.troopDesigns![0]!.id });
    const metal = realm.stock.metal!;
    expect(troops({ action: 'equip', squadId: squad.id }).ok).toBe(true);
    expect(realm.stock.metal).toBe(metal);
    expect(armouryCount(realm, 'spear')).toBe(0);
  });

  it('players design their own troops', () => {
    const { realm, troops, squad } = army();
    expect(troops({ action: 'design', design: { name: 'Shield wall', weapon: 'spear', armour: 'padded', shield: 'buckler' } }).ok).toBe(true);
    const mine = realm.troopDesigns!.find((d) => d.name === 'Shield wall')!;
    expect(troops({ action: 'design', designId: mine.id, design: { name: 'Pike wall', weapon: 'spear', armour: '', shield: '' } }).ok).toBe(true);
    expect(mine.name).toBe('Pike wall');
    expect(troops({ action: 'design', design: { name: 'Bad', weapon: 'mail', armour: '', shield: '' } }).ok).toBe(false);
    expect(troops({ action: 'assign', squadId: squad.id, designId: mine.id }).ok).toBe(true);
    expect(troops({ action: 'deleteDesign', designId: mine.id }).ok).toBe(true);
    expect(squad.design).toBeUndefined();
  });
});

describe('troops: experience and ranks', () => {
  it('fights give experience; promotion costs coin and raises power', () => {
    const { world, realm, members, troops } = army();
    const v = members()[0]!;
    expect(troops({ action: 'promote' }).ok).toBe(false);
    woundSoldiers(world, realm, members(), 0.5); // one settled fight
    expect(v.xp).toBeGreaterThan(0);
    v.xp = 40;
    const before = soldierPower(world, v);
    const coin = realm.stock.coin!;
    expect(troops({ action: 'promote' }).ok).toBe(true);
    expect(v.rank).toBe(1);
    expect(realm.stock.coin).toBe(coin - world.config.troops.ranks[1]!.cost);
    expect(soldierPower(world, v)).toBeGreaterThan(before * 1.1);
  });

  it('soldiers at their post drill at a Barracks, but only up to the drill cap', () => {
    const { world, realm, members } = army();
    giveBuilding(world, realm, 'barracks', -4, 0);
    runTicks(world, world.config.time.ticksPerDay * 30);
    const cap = world.config.troops.ranks[world.config.troops.drillCap]!.xp;
    for (const v of members()) expect(v.xp).toBe(cap);
  });

  it('the forge improves one kind of gear for everyone carrying it', () => {
    const { world, realm, members, troops, squad } = army();
    troops({ action: 'equip', squadId: squad.id });
    const before = soldierPower(world, members()[0]!);
    expect(troops({ action: 'forge', gear: 'spear' }).ok).toBe(false); // needs a smithy
    giveBuilding(world, realm, 'smithy', -4, 3);
    expect(troops({ action: 'forge', gear: 'spear' }).ok).toBe(true);
    expect(realm.forge!.spear).toBe(1);
    expect(soldierPower(world, members()[0]!)).toBeGreaterThan(before);
  });

  it('a soldier who leaves the squads hands in their gear', () => {
    const { realm, members, troops, squad, world } = army();
    troops({ action: 'equip', squadId: squad.id });
    applyCommand(world, { type: 'SetWorkforce', actor: realm.owner, realmId: realm.id, jobs: { food: 16, guard: 4 } });
    runTicks(world, 30);
    expect(members().length).toBe(4);
    expect(armouryCount(realm, 'spear')).toBe(1);
  });
});
