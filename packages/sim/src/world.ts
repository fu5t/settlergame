// Creating worlds and realms, lookups, and save/restore.
import type { Building, BuildingType, Realm, Tile, Villager, WorldState } from '@game/shared';
import { defaultConfig, type GameConfig } from './config';
import { chooseSpawn, generateTerrain, isWalkable, tilesWithin } from './map';
import { random } from './rng';

export type World = WorldState<GameConfig>;

/** Save format version. Bump it and add a step to migrateWorld whenever the world's shape changes. */
export const SAVE_VERSION = 2;

export function createWorld(seed: number, config: GameConfig): World {
  const terrain = generateTerrain(seed, config);
  return {
    version: SAVE_VERSION,
    config: JSON.parse(JSON.stringify(config)) as GameConfig,
    seed,
    tick: 0,
    // Different stream from the terrain generator, still fully decided by the seed.
    rngState: (seed ^ 0x9e3779b9) | 0,
    width: config.map.width,
    height: config.map.height,
    terrain,
    realms: [],
    buildings: [],
    villagers: [],
    nextId: 1,
    log: [],
  };
}

/** Put a building (or construction site) on the map. No checks: callers validate. */
export function addBuilding(world: World, realmId: number, type: BuildingType, x: number, y: number, built: boolean): Building {
  const def = world.config.buildings[type];
  const b: Building = {
    id: world.nextId++,
    realmId,
    type,
    x,
    y,
    built,
    workDone: 0,
    workNeeded: built ? 0 : Math.round(def.buildDays * world.config.time.ticksPerDay),
    placedAt: world.tick,
    // Starts as 'working' so that, if nobody comes to work, the first update logs it as idle.
    status: built ? (def.workers > 0 ? 'working' : 'ok') : 'construction',
    statusReason: '',
  };
  world.buildings.push(b);
  return b;
}

export interface NewRealm {
  owner: string;
  name: string;
}

/** Add a realm: one hut and the starting villagers and stockpile. Returns the realm. */
export function addRealm(world: World, player: NewRealm): Realm {
  const config = world.config;
  const others = world.realms.map((r) => hutOf(world, r));
  const spawn = chooseSpawn(world, config, others);
  const realmId = world.nextId++;
  const hut = addBuilding(world, realmId, 'hut', spawn.x, spawn.y, true);
  const realm: Realm = {
    id: realmId,
    name: player.name,
    owner: player.owner,
    hutId: hut.id,
    stock: { food: config.start.food, wood: config.start.wood, stone: config.start.stone },
    priorities: { ...config.defaultPriorities },
    daysWithoutFood: 0,
    birthProgress: 0,
    births: 0,
    deaths: 0,
    dayStartStock: { food: config.start.food, wood: config.start.wood, stone: config.start.stone },
    lastDayChange: null,
    faction: null,
    agents: [],
  };
  world.realms.push(realm);
  for (let i = 0; i < config.start.villagers; i++) spawnVillager(world, realm);
  return realm;
}

/** A new villager standing near the realm's hut. */
export function spawnVillager(world: World, realm: Realm): Villager {
  const hut = hutOf(world, realm);
  const spots = tilesWithin(world, hut.x, hut.y, 2).filter((t) => isWalkable(world, t.x, t.y));
  const spot = spots[Math.floor(random(world) * spots.length)] ?? hut;
  const villager: Villager = {
    id: world.nextId++,
    realmId: realm.id,
    x: spot.x,
    y: spot.y,
    state: 'idle',
    job: null,
    path: [],
    moveTicks: 0,
    carrying: null,
    carryAmount: 0,
    // Staggered so the whole village does not rest at the same moment.
    energy: 0.5 + random(world) * 0.5,
  };
  world.villagers.push(villager);
  return villager;
}

export function getRealm(world: World, realmId: number): Realm | undefined {
  return world.realms.find((r) => r.id === realmId);
}

export function getBuilding(world: World, id: number): Building | undefined {
  return world.buildings.find((b) => b.id === id);
}

export function hutOf(world: World, realm: Realm): Tile {
  const hut = getBuilding(world, realm.hutId);
  if (!hut) throw new Error(`Realm ${realm.id} has no hut`);
  return { x: hut.x, y: hut.y };
}

export function villagersOf(world: World, realmId: number): Villager[] {
  return world.villagers.filter((v) => v.realmId === realmId);
}

export function buildingsOf(world: World, realmId: number): Building[] {
  return world.buildings.filter((b) => b.realmId === realmId);
}

export function housingOf(world: World, realmId: number): number {
  return buildingsOf(world, realmId)
    .filter((b) => b.built)
    .reduce((sum, b) => sum + world.config.buildings[b.type].housing, 0);
}

/** The whole world as JSON text. Restoring it gives back an identical world. */
export function serializeWorld(world: World): string {
  return JSON.stringify(world);
}

export function restoreWorld(json: string): World {
  return migrateWorld(JSON.parse(json) as World);
}

/** Bring an older save up to the current format, one version at a time. */
export function migrateWorld(world: World): World {
  // Version 1 (milestones 1-4) -> 2 (roadmap M5): event log, building status, daily change.
  if (world.version === 1) {
    world.log = [];
    for (const b of world.buildings) {
      const def = world.config.buildings[b.type];
      b.status = b.built ? (def.workers > 0 ? 'idle' : 'ok') : 'construction';
      b.statusReason = '';
    }
    for (const r of world.realms) {
      r.dayStartStock = { ...r.stock };
      r.lastDayChange = null;
    }
    const d = defaultConfig();
    world.config.log = d.log;
    world.version = 2;
  }
  if (world.version !== SAVE_VERSION) {
    throw new Error(`Save version ${world.version} is not supported (expected ${SAVE_VERSION}).`);
  }
  return world;
}
