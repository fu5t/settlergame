import { describe, expect, it } from 'vitest';
import { addBuilding, addRealm, createWorld, defaultConfig, hutOf } from '@game/sim';
import { checkUnlocks } from '../../sim/src/unlocks';
import { applyStep, buildCategories, lockedCount, openJobs, tabForLog } from '../src/ui';

function fresh() {
  const world = createWorld(5, defaultConfig());
  const realm = addRealm(world, { owner: 'p1', name: 'Test' });
  return { world, realm };
}

describe('side panel: only unlocked things are listed', () => {
  it('a fresh game lists the basics and hides the rest', () => {
    const { world, realm } = fresh();
    const listed = buildCategories(world.config, realm.unlocked).flatMap((c) => c.types);
    expect(listed).toEqual(expect.arrayContaining(['house', 'farm', 'fishinghut', 'woodcutter', 'quarry', 'storehouse', 'well', 'watchtower']));
    for (const t of ['mill', 'bakery', 'mine', 'smelter', 'smithy', 'barracks', 'sawmill', 'granary', 'market', 'healer', 'hut']) expect(listed).not.toContain(t);
    expect(lockedCount(world.config, realm.unlocked, realm.founders)).toBe(19); // chicken, cow and horse farms, hunter's lodge (studies), tavern, monument, school, shrine, mine, mill, bakery, sawmill, smelter, smithy, granary, market, healer, barracks, and the humans' guildhall
    expect(openJobs(world.config, realm.unlocked).map((g) => g.group)).toEqual(['resources', 'building']);
  });

  it('categories come in a fixed order and none is empty', () => {
    const { world, realm } = fresh();
    const cats = buildCategories(world.config, realm.unlocked);
    expect(cats.map((c) => c.name)).toEqual(['Food', 'Materials', 'Civic', 'Defence']);
    expect(cats.every((c) => c.types.length > 0)).toBe(true);
  });

  it('a Mill unlocks the Bakery (and a farm unlocks the Mill)', () => {
    const { world, realm } = fresh();
    const hut = hutOf(world, realm);
    addBuilding(world, realm.id, 'farm', hut.x + 2, hut.y, true);
    checkUnlocks(world, realm);
    let listed = buildCategories(world.config, realm.unlocked).flatMap((c) => c.types);
    expect(listed).toContain('mill');
    expect(listed).not.toContain('bakery');
    addBuilding(world, realm.id, 'mill', hut.x - 2, hut.y, true);
    checkUnlocks(world, realm);
    listed = buildCategories(world.config, realm.unlocked).flatMap((c) => c.types);
    expect(listed).toContain('bakery');
    expect(openJobs(world.config, realm.unlocked).find((g) => g.group === 'crafting')?.jobs).toEqual(['milling']);
  });

  it('unlock lines light up the right tab', () => {
    const e = (message: string) => ({ id: 1, tick: 0, realmId: 1, type: 'unlock' as const, message });
    expect(tabForLog(e('New: Bakery now available to build.'))).toBe('build');
    expect(tabForLog(e('New job: Milling (People tab).'))).toBe('people');
    expect(tabForLog(e('New: Soldiers. Assign people to Security...'))).toBe('security');
  });
});

describe('+ and − buttons', () => {
  const { world } = fresh();
  const c = world.config;
  const open = [
    { group: 'resources', jobs: ['food', 'fishing', 'wood', 'stone'] },
    { group: 'building', jobs: ['build'] },
  ];

  it('− sends someone to the idle pool; + takes them back', () => {
    const minus = applyStep(c, { food: 10, wood: 4 }, 14, open, { group: 'resources', job: 'food' }, -1);
    expect(minus).toEqual({ jobs: { food: 9, wood: 4 } });
    const plus = applyStep(c, { food: 9, wood: 4 }, 14, open, { group: 'building', job: 'build' }, 1);
    expect(plus).toEqual({ jobs: { food: 9, wood: 4, build: 1 } });
  });

  it('with nobody idle, a job + borrows from the same group; a group + asks to free someone first', () => {
    expect(applyStep(c, { food: 10, wood: 4 }, 14, open, { group: 'resources', job: 'wood' }, 1)).toEqual({ jobs: { food: 9, wood: 5 } });
    expect(applyStep(c, { food: 10, wood: 4 }, 14, open, { group: 'building' }, 1)).toHaveProperty('error');
  });

  it('group buttons act on the biggest job', () => {
    expect(applyStep(c, { food: 10, wood: 4 }, 15, open, { group: 'resources' }, 1)).toEqual({ jobs: { food: 11, wood: 4 } });
    expect(applyStep(c, { food: 10, wood: 4 }, 14, open, { group: 'resources' }, -1)).toEqual({ jobs: { food: 9, wood: 4 } });
  });
});
