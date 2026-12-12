// A real tile village for any province, built from the world map's numbers when someone looks inside.
// The province's Village (people, wealth, food) stays the truth; this is a living picture of it, made with the
// same tile, building and villager rules as the home village. It is repeatable: the same province and numbers
// give the same village, so it looks the same each time you come back. It uses its own random stream
// (seeded from the world seed and the province), never the world map's.
import type { GrandWorld } from '@game/shared';
import type { GameConfig } from '../configTypes';
import { botTurn } from '../bot';
import { checkUnlocks } from '../unlocks';
import { addRealm, createWorld, fullStock, housingOf, spawnVillager, villagersOf, type World } from '../world';
import { cfgOf } from './world';
import { VISIT_DEFAULTS, type VisitConfig } from './villageConfig';

export function visitCfg(world: GrandWorld): VisitConfig {
  return cfgOf(world).villages?.visit ?? VISIT_DEFAULTS;
}

/** The seed of a province's tile village: fixed by the world seed and the province. */
export function provinceSeed(world: GrandWorld, province: number): number {
  let h = (Math.imul(world.seed | 0, 0x9e3779b1) ^ Math.imul(province + 101, 0xc2b2ae35)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (h ^ (h >>> 16)) >>> 0;
}

/** How many villagers the picture shows for a village of this many people. */
export function villagersFor(c: VisitConfig, pop: number): number {
  return Math.max(c.minVillagers, Math.min(c.maxVillagers, Math.round(pop / c.popPerVillager)));
}

export interface ProvinceVillage {
  world: World;
  realmId: number;
}

/**
 * Builds the tile village of a province: land from its terrain, a village of its people, grown by the
 * computer builder until it houses as many villagers as the numbers say. `tick` sets the season and time of day.
 * Null for sea or a province that does not exist.
 */
export function hydrateProvince(grand: GrandWorld, villageConfig: GameConfig, province: number, tick: number): ProvinceVillage | null {
  const p = grand.provinces[province];
  if (!p || p.sea) return null;
  const c = visitCfg(grand);
  const v = grand.villages?.[province];
  const land = c.land[p.terrain] ?? c.land.plains ?? { water: villageConfig.map.waterShare, forest: villageConfig.map.forestShare, rock: villageConfig.map.rockShare };
  const config: GameConfig = {
    ...villageConfig,
    map: { ...villageConfig.map, width: c.mapSize, height: c.mapSize, waterShare: land.water, forestShare: land.forest, rockShare: land.rock },
  };
  const world = createWorld(provinceSeed(grand, province), config);
  world.tick = tick;
  const realm = addRealm(world, { owner: '', name: v?.name ?? p.name, people: p.race, sub: p.sub });
  realm.computer = true;
  realm.hamlets = [];
  const target = villagersFor(c, v?.pop ?? c.minVillagers * c.popPerVillager);
  const builds = Math.min(c.maxBuilds, Math.round(target * c.buildsPerVillager + (v?.wealth ?? 0) * c.buildsPerWealth));
  // The start gives a fixed crowd: trim it to a small village, then grow it house by house.
  const crowd = villagersOf(world, realm.id);
  if (crowd.length > target) {
    const drop = new Set(crowd.slice(target).map((x) => x.id));
    world.villagers = world.villagers.filter((x) => !drop.has(x.id));
  }
  const rich = fullStock(config, Object.fromEntries(Object.keys(config.resources).map((r) => [r, 9999])));
  let raised = 0;
  for (let i = 0; i < c.maxBuilds * 2; i++) {
    realm.stock = { ...rich };
    const placed = botTurn(world, realm);
    for (const b of world.buildings) {
      if (b.realmId !== realm.id || b.built) continue;
      b.workDone = b.workNeeded;
      b.built = true;
      b.status = (config.buildings[b.type]?.workers ?? 0) > 0 ? 'working' : 'ok';
    }
    checkUnlocks(world, realm);
    const room = housingOf(world, realm.id);
    while (villagersOf(world, realm.id).length < Math.min(target, room)) spawnVillager(world, realm, false);
    if (placed) raised++;
    if (!placed || (raised >= builds && villagersOf(world, realm.id).length >= target)) break;
  }
  // Anyone still missing (the builder ran out of plans) camps in the village anyway.
  while (villagersOf(world, realm.id).length < target) spawnVillager(world, realm, false);
  // A stock that matches the numbers: food by how well it feeds itself, coin by its wealth.
  const food = (v?.food ?? 50) / 100;
  realm.stock = fullStock(config, config.start.stock);
  for (const r of Object.keys(realm.stock)) if ((config.resources[r]?.nourishment ?? 0) > 0) realm.stock[r] = Math.round((realm.stock[r] ?? 0) * food * 2);
  realm.stock.coin = Math.round(v?.wealth ?? realm.stock.coin ?? 0);
  realm.dayStartStock = { ...realm.stock };
  world.log = [];
  return { world, realmId: realm.id };
}
