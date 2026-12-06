// Shared types and the network protocol, used by sim, server and client.
// Everything here is plain data that serialises to JSON and back exactly.

/** Bumped whenever the client/server message format changes. */
export const PROTOCOL_VERSION = 1;

export type ResourceKind = 'food' | 'wood' | 'stone';
export const RESOURCE_KINDS: readonly ResourceKind[] = ['food', 'wood', 'stone'];

export type Stock = Record<ResourceKind, number>;

/** Kinds of work the priority system splits villagers between. */
export type JobKind = 'food' | 'wood' | 'stone' | 'build';
export const JOB_KINDS: readonly JobKind[] = ['food', 'wood', 'stone', 'build'];

/** Wanted share of workers per job. Any non-negative numbers; they are normalised. */
export type Priorities = Record<JobKind, number>;

/** Terrain codes stored in the map. */
export const Terrain = { Grass: 0, Forest: 1, Rock: 2, Water: 3 } as const;
export type TerrainCode = (typeof Terrain)[keyof typeof Terrain];

export type BuildingType = 'hut' | 'farm' | 'woodcutter' | 'quarry' | 'house';
/** Buildings a player may place (the hut comes with the realm). */
export const PLACEABLE_BUILDINGS: readonly BuildingType[] = ['farm', 'woodcutter', 'quarry', 'house'];

export interface Tile {
  x: number;
  y: number;
}

export interface Building {
  id: number;
  realmId: number;
  type: BuildingType;
  x: number;
  y: number;
  /** False while it is a construction site. */
  built: boolean;
  /** Ticks of builder work done so far and needed in total. */
  workDone: number;
  workNeeded: number;
  /** Tick it was placed (construction order is oldest first). */
  placedAt: number;
}

export type VillagerState = 'idle' | 'toWork' | 'working' | 'toStore' | 'toRest' | 'resting';

export interface Job {
  kind: JobKind;
  /** Building worked at, or null when hand-gathering / for no site. */
  buildingId: number | null;
  /** The tile the villager works on. */
  x: number;
  y: number;
}

export interface Villager {
  id: number;
  realmId: number;
  /** Current tile. */
  x: number;
  y: number;
  state: VillagerState;
  job: Job | null;
  /** Remaining tiles to walk, next one first. */
  path: Tile[];
  /** Ticks spent walking toward path[0]. Lets the client draw smooth movement. */
  moveTicks: number;
  /** Resource being carried back to storage. */
  carrying: ResourceKind | null;
  carryAmount: number;
  /** 0..1. Drains while awake; villagers rest at the hut when it runs low. */
  energy: number;
}

/** Hooks for later systems (factions, agents of the crown). Unused in this slice. */
export interface RealmExtensions {
  faction: string | null;
  agents: unknown[];
}

export interface Realm extends RealmExtensions {
  id: number;
  name: string;
  /** Player id of the owner. Ownership is never lost in this slice. */
  owner: string;
  hutId: number;
  stock: Stock;
  priorities: Priorities;
  /** Game days in a row the realm ended with no food. */
  daysWithoutFood: number;
  /** Game days of progress toward the next birth. */
  birthProgress: number;
  /** Running totals, handy for stats and the "while you were away" summary later. */
  births: number;
  deaths: number;
}

export interface WorldState<C = unknown> {
  /** Bumped when the save format changes. */
  version: number;
  /** The balance config this world runs with (saved with the world). */
  config: C;
  seed: number;
  tick: number;
  /** Seeded random-number state. The sim never uses Math.random. */
  rngState: number;
  width: number;
  height: number;
  /** Terrain codes, row by row: index = y * width + x. */
  terrain: TerrainCode[];
  realms: Realm[];
  buildings: Building[];
  villagers: Villager[];
  nextId: number;
}

// ---- Commands (what clients ask for; the sim validates and applies them) ----

export interface PlaceBuildingCommand {
  type: 'PlaceBuilding';
  /** Player id of whoever is acting. */
  actor: string;
  realmId: number;
  building: BuildingType;
  x: number;
  y: number;
}

export interface SetPrioritiesCommand {
  type: 'SetPriorities';
  actor: string;
  realmId: number;
  priorities: Priorities;
}

export type Command = PlaceBuildingCommand | SetPrioritiesCommand;

export type CommandResult = { ok: true } | { ok: false; error: string };
