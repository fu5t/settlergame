// Player commands: validate, then apply. The sim never trusts the caller.
import { JOB_KINDS, PLACEABLE_BUILDINGS, Terrain, type BuildingType, type Command, type CommandResult, type Realm, type Tile } from '@game/shared';
import { distance, hasTerrainNear, inBounds, terrainAt, tilesWithin } from './map';
import { log } from './log';
import { buildingName } from './status';
import { addBuilding, getRealm, hutOf, type World } from './world';

const fail = (error: string): CommandResult => ({ ok: false, error });

/** Who may act in a realm. In this milestone only the owner; delegation arrives in M5. */
function canAct(realm: Realm, actor: string): boolean {
  return realm.owner === actor;
}

export function applyCommand(world: World, command: Command): CommandResult {
  const realm = getRealm(world, command.realmId);
  if (!realm) return fail('No such realm.');
  if (!canAct(realm, command.actor)) return fail('You cannot act in this realm.');
  switch (command.type) {
    case 'PlaceBuilding':
      return placeBuilding(world, realm, command.building, command.x, command.y);
    case 'SetPriorities':
      return setPriorities(realm, command.priorities);
    default:
      return fail('Unknown command.');
  }
}

/** Can this building go on this tile? (Ignores cost.) Returns an error message or null. */
export function placementProblem(world: World, realm: Realm, type: BuildingType, x: number, y: number): string | null {
  const config = world.config;
  if (!PLACEABLE_BUILDINGS.includes(type)) return 'That building cannot be placed.';
  if (!Number.isInteger(x) || !Number.isInteger(y) || !inBounds(world, x, y)) return 'That tile is off the map.';
  if (terrainAt(world, x, y) !== Terrain.Grass) return 'Buildings go on grass.';
  if (world.buildings.some((b) => b.x === x && b.y === y)) return 'That tile is taken.';
  if (distance(hutOf(world, realm), { x, y }) > config.placement.maxDistanceFromHut) return 'Too far from your hut.';
  const needs = config.buildings[type].needsNearby;
  const radius = config.placement.nearbyRadius;
  if (needs === 'forest' && !hasTerrainNear(world, x, y, radius, Terrain.Forest)) return 'Must be near forest.';
  if (needs === 'rock' && !hasTerrainNear(world, x, y, radius, Terrain.Rock)) return 'Must be near rock.';
  return null;
}

export function canAfford(world: World, realm: Realm, type: BuildingType): boolean {
  const cost = world.config.buildings[type].cost;
  return realm.stock.food >= cost.food && realm.stock.wood >= cost.wood && realm.stock.stone >= cost.stone;
}

function placeBuilding(world: World, realm: Realm, type: BuildingType, x: number, y: number): CommandResult {
  const problem = placementProblem(world, realm, type, x, y);
  if (problem) return fail(problem);
  if (!canAfford(world, realm, type)) return fail('Not enough resources.');
  const def = world.config.buildings[type];
  // Cost is paid when the site is placed, so a queued site can always be finished.
  realm.stock.food -= def.cost.food;
  realm.stock.wood -= def.cost.wood;
  realm.stock.stone -= def.cost.stone;
  const site = addBuilding(world, realm.id, type, x, y, false);
  const paid = [def.cost.wood && `${def.cost.wood} wood`, def.cost.stone && `${def.cost.stone} stone`, def.cost.food && `${def.cost.food} food`].filter(Boolean).join(', ');
  log(world, realm.id, 'placed', `${buildingName(type)} site placed${paid ? ` (paid ${paid})` : ''}.`, { x, y, buildingId: site.id });
  return { ok: true };
}

function setPriorities(realm: Realm, priorities: Record<string, unknown>): CommandResult {
  const next = { food: 0, wood: 0, stone: 0, build: 0 };
  for (const kind of JOB_KINDS) {
    const value = priorities[kind];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1000) {
      return fail('Priorities must be numbers from 0 to 1000.');
    }
    next[kind] = value;
  }
  if (JOB_KINDS.every((k) => next[k] === 0)) return fail('At least one priority must be above zero.');
  realm.priorities = next;
  return { ok: true };
}

/**
 * The nearest valid tile for a building, at least 2 tiles from the hut.
 * Used by the test harness bot, and later by Steward standing orders.
 */
export function findBuildSpot(world: World, realm: Realm, type: BuildingType): Tile | null {
  const hut = hutOf(world, realm);
  const tiles = tilesWithin(world, hut.x, hut.y, world.config.placement.maxDistanceFromHut)
    .filter((t) => distance(t, hut) >= 2)
    .sort((a, b) => distance(a, hut) - distance(b, hut));
  return tiles.find((t) => placementProblem(world, realm, type, t.x, t.y) === null) ?? null;
}
