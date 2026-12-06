// Creating worlds and realms, lookups, and save/restore.
import type { Building, Realm, Tile, Villager, WorldState } from '@game/shared';
import type { GameConfig } from './config';
import { chooseSpawn, generateTerrain, isWalkable, tilesWithin } from './map';
import { random } from './rng';

export type World = WorldState<GameConfig>;

export const SAVE_VERSION = 1;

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
  };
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
  const hut: Building = {
    id: world.nextId++,
    realmId,
    type: 'hut',
    x: spawn.x,
    y: spawn.y,
    built: true,
    workDone: 0,
    workNeeded: 0,
    placedAt: world.tick,
  };
  world.buildings.push(hut);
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
  const world = JSON.parse(json) as World;
  if (world.version !== SAVE_VERSION) {
    throw new Error(`Save version ${world.version} is not supported (expected ${SAVE_VERSION}).`);
  }
  return world;
}
