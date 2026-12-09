// Building levels (cost, output per worker, coin upkeep) and discovery-based research.
import { describe, expect, it } from 'vitest';
import { addBuilding, applyCommand, hutOf, restoreWorld, serializeWorld, spawnVillager, villagersOf, growthMultiplier, upgradeCost, levelMaintenance, studyProblem } from '../src/index';
import { dailyUpkeep } from '../src/economy';
import { growthEndOfDay } from '../src/growth';
import { isUnlocked } from '../src/unlocks';
import { calm, newWorld, runDays, setShares } from './helpers';

function town(hall = 2) {
  const world = newWorld(7, 1, calm);
  const realm = world.realms[0]!;
  const hut = hutOf(world, realm)!;
  while (villagersOf(world, realm.id).length < 45) spawnVillager(world, realm);
  Object.assign(realm.stock, { wood: 900, stone: 900, coin: 900, planks: 300, tools: 20, metal: 50, grain: 100 });
  realm.hall = hall;
  return { world, realm, hut };
}
type W = ReturnType<typeof town>['world'];
const act = (world: W, realm: { id: number; owner: string }, action: 'upgrade' | 'study', extra: { buildingId?: number; id?: string }) =>
  applyCommand(world, { type: 'Growth', actor: realm.owner, realmId: realm.id, action, ...extra });
const finishStudy = (world: W, realm: W['realms'][number]) => {
  for (let d = 0; d < 200 && realm.research.current; d++) {
    realm.stock.lore = 1;
    growthEndOfDay(world, realm);
  }
};

describe('building upgrades', () => {
  it('a new level-1 building is cheaper than an upgrade, and each upgrade costs more', () => {
    const { world, realm, hut } = town(3);
    const farm = addBuilding(world, realm.id, 'farm', hut.x + 4, hut.y, true);
    const total = (c: Record<string, number>) => Object.values(c).reduce((a, b) => a + b, 0);
    const newOne = total(world.config.buildings.farm!.cost);
    const up2 = upgradeCost(world, farm);
    expect(total(up2)).toBeGreaterThan(newOne);
    expect(up2.coin).toBeGreaterThan(0);
    const coin = realm.stock.coin!;
    expect(act(world, realm, 'upgrade', { buildingId: farm.id }).ok).toBe(true);
    expect(realm.stock.coin).toBe(coin - up2.coin!);
    const up3 = upgradeCost(world, farm);
    expect(total(up3)).toBeGreaterThan(total(up2));
    expect(act(world, realm, 'upgrade', { buildingId: farm.id }).ok).toBe(true);
    expect(farm.level).toBe(3);
    expect(act(world, realm, 'upgrade', { buildingId: farm.id }).ok).toBe(false); // highest level
  });

  it('upgraded buildings make more per worker, and cost coin every day', () => {
    const { world, realm, hut } = town(3);
    const farm = addBuilding(world, realm.id, 'farm', hut.x + 4, hut.y, true);
    const base = growthMultiplier(world, realm, 'food', farm);
    const upkeep1 = dailyUpkeep(world, realm.id);
    act(world, realm, 'upgrade', { buildingId: farm.id });
    expect(growthMultiplier(world, realm, 'food', farm)).toBeCloseTo(base * 1.4);
    const upkeep2 = dailyUpkeep(world, realm.id);
    expect(upkeep2 - upkeep1).toBeCloseTo(levelMaintenance(world, 2));
    act(world, realm, 'upgrade', { buildingId: farm.id });
    expect(growthMultiplier(world, realm, 'food', farm)).toBeCloseTo(base * 1.8);
    expect(dailyUpkeep(world, realm.id) - upkeep1).toBeCloseTo(levelMaintenance(world, 3));
    expect(levelMaintenance(world, 3)).toBeGreaterThan(levelMaintenance(world, 2));
    expect(levelMaintenance(world, 1)).toBe(0);
  });

  it('livestock buildings stop at their own highest level', () => {
    const { world, realm, hut } = town(3);
    const hens = addBuilding(world, realm.id, 'chickenfarm', hut.x + 4, hut.y, true);
    expect(act(world, realm, 'upgrade', { buildingId: hens.id }).ok).toBe(true);
    expect(act(world, realm, 'upgrade', { buildingId: hens.id }).ok).toBe(false);
  });
});

describe('discovery-based research', () => {
  it('Animal husbandry shows only after a level-2 farm, is studied at the School, then unlocks Chicken farms', () => {
    const { world, realm, hut } = town();
    addBuilding(world, realm.id, 'school', hut.x, hut.y + 4, true);
    const farm = addBuilding(world, realm.id, 'farm', hut.x + 4, hut.y, true);
    growthEndOfDay(world, realm);
    expect(realm.research.discovered).not.toContain('husbandry');
    expect(studyProblem(world, realm, 'husbandry')).toBe('Not discovered yet.');
    expect(act(world, realm, 'study', { id: 'husbandry' }).ok).toBe(false);
    act(world, realm, 'upgrade', { buildingId: farm.id });
    expect(realm.research.discovered).toContain('husbandry');
    expect(realm.research.done).not.toContain('husbandry'); // discovered, not granted
    expect(isUnlocked(world, realm, 'chickenfarm')).toBe(false);
    expect(act(world, realm, 'study', { id: 'husbandry' }).ok).toBe(true);
    finishStudy(world, realm);
    expect(realm.research.done).toContain('husbandry');
    expect(isUnlocked(world, realm, 'chickenfarm')).toBe(true);
    expect(realm.unlocked).toContain('chickenfarm');
  });

  it('research needs a School', () => {
    const { world, realm, hut } = town();
    addBuilding(world, realm.id, 'farm', hut.x + 4, hut.y, true);
    growthEndOfDay(world, realm);
    expect(realm.research.discovered).toContain('rotation');
    expect(act(world, realm, 'study', { id: 'rotation' }).ok).toBe(false);
  });

  it("Hunter's craft is discovered by a level-3 farm OR a level-2 woodcutter camp", () => {
    const a = town(3);
    const farm = addBuilding(a.world, a.realm.id, 'farm', a.hut.x + 4, a.hut.y, true);
    act(a.world, a.realm, 'upgrade', { buildingId: farm.id });
    expect(a.realm.research.discovered).not.toContain('hunting');
    act(a.world, a.realm, 'upgrade', { buildingId: farm.id });
    expect(a.realm.research.discovered).toContain('hunting');

    const b = town();
    const camp = addBuilding(b.world, b.realm.id, 'woodcutter', b.hut.x - 4, b.hut.y, true);
    expect(act(b.world, b.realm, 'upgrade', { buildingId: camp.id }).ok).toBe(true);
    expect(b.realm.research.discovered).toContain('hunting');
    expect(b.realm.research.discovered).not.toContain('husbandry');
  });

  it('the livestock chain: chickens lead to cattle, cattle to horses', () => {
    const { world, realm, hut } = town();
    addBuilding(world, realm.id, 'school', hut.x, hut.y + 4, true);
    realm.research.done.push('husbandry');
    const hens = addBuilding(world, realm.id, 'chickenfarm', hut.x + 4, hut.y, true);
    act(world, realm, 'upgrade', { buildingId: hens.id });
    expect(realm.research.discovered).toContain('cattle');
    act(world, realm, 'study', { id: 'cattle' });
    finishStudy(world, realm);
    expect(isUnlocked(world, realm, 'cowfarm')).toBe(true);
    const cows = addBuilding(world, realm.id, 'cowfarm', hut.x - 5, hut.y, true);
    act(world, realm, 'upgrade', { buildingId: cows.id });
    expect(realm.research.discovered).toContain('horses');
    act(world, realm, 'study', { id: 'horses' });
    finishStudy(world, realm);
    expect(isUnlocked(world, realm, 'horsefarm')).toBe(true);
  });

  it('a discovery stays after the building that found it is gone', () => {
    const { world, realm, hut } = town();
    addBuilding(world, realm.id, 'school', hut.x, hut.y + 4, true);
    const farm = addBuilding(world, realm.id, 'farm', hut.x + 4, hut.y, true);
    act(world, realm, 'upgrade', { buildingId: farm.id });
    world.buildings = world.buildings.filter((b) => b.id !== farm.id);
    growthEndOfDay(world, realm);
    expect(realm.research.discovered).toContain('husbandry');
    expect(act(world, realm, 'study', { id: 'husbandry' }).ok).toBe(true);
  });

  it('levels and discoveries survive a save; old saves keep what they had learned', () => {
    const { world, realm, hut } = town();
    const farm = addBuilding(world, realm.id, 'farm', hut.x + 4, hut.y, true);
    act(world, realm, 'upgrade', { buildingId: farm.id });
    const back = restoreWorld(serializeWorld(world));
    expect(back.realms[0]!.research.discovered).toContain('husbandry');
    expect(back.buildings.find((b) => b.id === farm.id)!.level).toBe(2);
    // An older save: no discovered list, no new jobs in the workforce groups.
    const old = JSON.parse(serializeWorld(world));
    old.realms[0].research = { done: ['nets'], current: 'felling', progress: 3 };
    old.config.workforce.groups.resources.jobs = ['food', 'fishing', 'wood', 'stone', 'mining', 'herbs'];
    delete old.config.buildings.chickenfarm;
    delete old.config.growth.research.husbandry;
    const restored = restoreWorld(JSON.stringify(old));
    expect(restored.realms[0]!.research.discovered).toEqual(expect.arrayContaining(['nets', 'felling']));
    expect(restored.config.workforce.groups.resources!.jobs).toContain('herding');
    expect(restored.config.buildings.chickenfarm).toBeDefined();
    expect(restored.config.growth.research.husbandry).toBeDefined();
  });

  it('herders at a Cow farm turn grain into meat, with hides on the side', () => {
    const { world, realm, hut } = town();
    realm.research.done.push('husbandry', 'cattle');
    addBuilding(world, realm.id, 'cowfarm', hut.x + 4, hut.y, true);
    const hide = realm.stock.hide ?? 0;
    expect(setShares(world, realm, { herding: 3, food: 42 }).ok).toBe(true);
    runDays(world, 6, false);
    // Every batch of meat (eaten as food) brings hides with it.
    expect(realm.stock.hide ?? 0).toBeGreaterThan(hide);
  });
});
