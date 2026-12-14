// A real tile village for any province, built from the world map's numbers when someone looks inside.
// The province's Village (people, wealth, food) stays the truth; this is a living picture of it, made with the
// same tile, building and villager rules as the home village. It is repeatable: the same province and numbers
// give the same village, so it looks the same each time you come back. It uses its own random stream
// (seeded from the world seed and the province), never the world map's.
// Once someone has been there, the province's Site remembers its people, buildings and stores (dehydrateProvince),
// and the next visit rebuilds exactly that village instead of growing a new one.
import { rollFolk } from './folk';
import { Terrain, type GrandWorld, type PersonRec, type Site } from '@game/shared';
import type { GameConfig } from '../configTypes';
import { botTurn } from '../bot';
import { checkUnlocks } from '../unlocks';
import { addBuilding, addRealm, buildingOn, buildingsOf, createWorld, footprintAt, fullStock, getRealm, housingOf, spawnVillager, villagersOf, type World } from '../world';
import { villageSite } from './sites';
import { joinBorders } from './borders';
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
  // The land along each side it shares with the province next door (before the village and lairs are placed).
  joinBorders(grand, world, province, { ...c, border: c.border ?? VISIT_DEFAULTS.border });
  const realm = addRealm(world, { owner: '', name: v?.name ?? p.name, people: p.race, sub: p.sub });
  realm.computer = true;
  realm.hamlets = [];
  const site = villageSite(grand, province);
  const pop = v?.pop ?? c.minVillagers * c.popPerVillager;
  // A remembered village keeps its own crowd, scaled by how much the province's people changed since.
  const target =
    site?.roster && site.summary
      ? Math.max(c.minVillagers, Math.min(c.maxVillagers, Math.round((site.roster.length * pop) / Math.max(1, site.summary.pop))))
      : villagersFor(c, pop);
  const builds = Math.min(c.maxBuilds, Math.round(target * c.buildsPerVillager + (v?.wealth ?? 0) * c.buildsPerWealth));
  // The start gives a fixed crowd: trim it to a small village, then grow it house by house.
  const crowd = villagersOf(world, realm.id);
  if (crowd.length > target) {
    const drop = new Set(crowd.slice(target).map((x) => x.id));
    world.villagers = world.villagers.filter((x) => !drop.has(x.id));
  }
  if (site?.summary) restoreBuildings(world, realm.id, site);
  else {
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
  }
  // Anyone still missing (the builder ran out of plans, or the village grew since the last visit) camps there anyway.
  while (villagersOf(world, realm.id).length < target) spawnVillager(world, realm, false);
  // A stock that matches the numbers: food by how well it feeds itself, coin by its wealth.
  const food = (v?.food ?? 50) / 100;
  realm.stock = fullStock(config, config.start.stock);
  for (const r of Object.keys(realm.stock)) if ((config.resources[r]?.nourishment ?? 0) > 0) realm.stock[r] = Math.round((realm.stock[r] ?? 0) * food * 2);
  // A remembered village keeps its stores; coin always follows the world map's wealth.
  if (site?.summary) realm.stock = fullStock(config, site.summary.stock);
  realm.stock.coin = Math.round(v?.wealth ?? realm.stock.coin ?? 0);
  if (site?.roster) applyRoster(world, realm.id, site.roster);
  realm.dayStartStock = { ...realm.stock };
  world.log = [];
  return { world, realmId: realm.id };
}

/** Puts back the buildings a site remembers (the land is the same, so the spots are free). */
function restoreBuildings(world: World, realmId: number, site: Site): void {
  for (const sb of site.summary!.buildings) {
    const def = world.config.buildings[sb.type];
    if (!def) continue;
    const here = buildingOn(world, sb.x, sb.y);
    if (here && here.type === sb.type && here.x === sb.x && here.y === sb.y) {
      here.level = sb.level;
      continue;
    }
    const f = footprintAt(sb.x, sb.y, def.size ?? 1);
    let free = true;
    for (let y = f.y0; y < f.y0 + f.s && free; y++) for (let x = f.x0; x < f.x0 + f.s && free; x++) if (x < 0 || y < 0 || x >= world.width || y >= world.height || buildingOn(world, x, y)) free = false;
    if (!free) continue;
    // Trees felled while someone watched are not remembered: clear any that grew back under it.
    for (let y = f.y0; y < f.y0 + f.s; y++) for (let x = f.x0; x < f.x0 + f.s; x++) if (world.terrain[y * world.width + x] === Terrain.Forest) world.terrain[y * world.width + x] = Terrain.Grass;
    const b = addBuilding(world, realmId, sb.type, sb.x, sb.y, true);
    b.level = sb.level;
  }
  const realm = getRealm(world, realmId);
  if (realm) checkUnlocks(world, realm);
}

/** The villagers take on the remembered people, in order (extra villagers are newcomers; missing people moved away). */
function applyRoster(world: World, realmId: number, roster: PersonRec[]): void {
  const vs = villagersOf(world, realmId);
  for (let i = 0; i < vs.length && i < roster.length; i++) {
    const v = vs[i]!;
    const r = roster[i]!;
    v.personId = r.id;
    v.name = r.name;
    v.female = r.female;
    v.born = r.born;
    v.people = r.people;
    v.sub = r.sub;
    v.looks = r.looks;
    v.skill = { ...r.skill };
    if (r.traits.length > 0 || Object.keys(r.lean).length > 0) {
      v.traits = [...r.traits];
      v.lean = { ...r.lean };
    }
  }
}

/**
 * Writes a province village back into its Site: who lives there, what stands there and what is in store.
 * The next look inside rebuilds this village. Does nothing for a province without a village site.
 */
export function dehydrateProvince(grand: GrandWorld, province: number, pv: ProvinceVillage): void {
  const site = villageSite(grand, province);
  if (!site) return;
  const { world, realmId } = pv;
  const realm = getRealm(world, realmId);
  if (!realm) return;
  site.roster = villagersOf(world, realmId).map((v) => {
    const old = v.personId !== undefined ? site.roster?.find((r) => r.id === v.personId) : undefined;
    return {
      id: v.personId ?? site.nextPerson++,
      name: v.name ?? '',
      female: !!v.female,
      born: v.born ?? 0,
      people: v.people,
      sub: v.sub,
      looks: v.looks,
      skill: { ...v.skill },
      traits: v.traits ? [...v.traits] : (old?.traits ?? []),
      lean: v.lean ? { ...v.lean } : (old?.lean ?? {}),
    };
  });
  site.summary = {
    day: Math.floor(world.tick / world.config.time.ticksPerDay),
    pop: grand.villages?.[province]?.pop ?? 0,
    buildings: buildingsOf(world, realmId)
      .filter((b) => b.built || b.damaged)
      .map((b) => ({ type: b.type, x: b.x, y: b.y, level: b.level })),
    stock: { ...realm.stock },
  };
  for (const rec of site.roster) rollFolk(grand, site, rec);
  site.visited = grand.day;
}
