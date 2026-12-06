// Shared types and the network protocol, used by sim, server and client.
// Everything here is plain data that serialises to JSON and back exactly.

/** Bumped whenever the client/server message format changes. */
export const PROTOCOL_VERSION = 1;

/** Resource ids come from the game config (grain, wood, planks, coin, ...). */
export type ResourceKind = string;

export type Stock = Record<ResourceKind, number>;

/** Job ids come from the game config (food, wood, milling, build, ...). */
export type JobKind = string;

/** Wanted share of workers per job. Any non-negative numbers; they are normalised. Missing jobs count as 0. */
export type Priorities = Record<JobKind, number>;

/** Terrain codes stored in the map. */
export const Terrain = { Grass: 0, Forest: 1, Rock: 2, Water: 3 } as const;
export type TerrainCode = (typeof Terrain)[keyof typeof Terrain];

/** Building type ids come from the game config (hut, farm, mill, ...). */
export type BuildingType = string;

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
  /** What the building is doing, for the status marker and tooltip. */
  status: BuildingStatus;
  statusReason: string;
  /** Set by a worker who could not start (missing input / storage full); read by the status update. */
  blocked: { status: 'noInput' | 'outputFull'; reason: string } | null;
  /** Damaged by a raid, fire or storm: it works again once builders repair it (built is false meanwhile). */
  damaged: string | null;
}

/**
 * working: doing its job. idle: no workers. noInput: missing an ingredient.
 * outputFull: storage for its product is full. waiting: a site with no builders.
 * construction: being built. ok: needs no workers (huts, houses).
 */
export type BuildingStatus = 'working' | 'idle' | 'noInput' | 'outputFull' | 'waiting' | 'construction' | 'ok';

export type LogType = 'birth' | 'death' | 'starvation' | 'shortage' | 'built' | 'placed' | 'idle' | 'blocked' | 'info' | 'season' | 'trade' | 'coin' | 'unrest' | 'sickness' | 'event' | 'raid' | 'den';

export interface LogEntry {
  id: number;
  tick: number;
  /** Realm it concerns, or null for everyone. */
  realmId: number | null;
  type: LogType;
  message: string;
  x?: number;
  y?: number;
  buildingId?: number;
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
  /** Progress (0..1) on the unit being made, and whether its ingredients are paid for. */
  progress: number;
  batchPaid: boolean;
  /** Ticks of work left in the villager's tool (0 = no tool). */
  tool: number;
  /** Days of sickness left (0 = healthy). Sick villagers rest and do not work. */
  sick: number;
  /** On strike today (high unrest). */
  striking: boolean;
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
  /** Stock at the start of the current game day, and the change over the last full day. */
  dayStartStock: Stock;
  lastDayChange: Stock | null;
  /** Units bought/sold today at the market, per resource. */
  tradedToday: Stock;
  /** How many kinds of food were eaten yesterday. */
  foodVariety: number;
  /** Day a repeating warning was last logged, by warning key (so the log is not spammed). */
  warnedOn: Record<string, number>;
  /** 0..100. Recalculated each day from the parts below. */
  unrest: number;
  /** What pushes unrest up (positive) or down (negative), by cause. */
  unrestParts: Record<string, number>;
  /** Lingering anger (or goodwill, when negative) from recent events, deaths and raids. Fades each day. */
  grievance: number;
  /** The three policy sliders, each a level from 0 (very low) to 4 (very high). */
  policy: Policy;
  /** Story flags, with the day they run out (0 = never). */
  flags: Record<string, number>;
  /** Events waiting for a decision. */
  events: PendingEvent[];
  /** Follow-up events booked for a later day. */
  scheduled: { event: string; day: number }[];
  /** Day the last event card appeared. */
  lastEventDay: number;
  /** Day the realm was founded (raids grow with the village's age). */
  founded: number;
}

export interface Policy {
  tax: number;
  rations: number;
  workHours: number;
}

export interface PendingEvent {
  uid: number;
  /** Event id in the config. */
  event: string;
  /** Tick it appeared, and the tick it decides itself with the safe default. */
  tick: number;
  deadline: number;
}

/** A monster lair near a realm. */
export interface Den {
  id: number;
  /** Kind id in the config (wolves, trolls, drowners). */
  kind: string;
  x: number;
  y: number;
  /** The realm it preys on. */
  realmId: number;
  /** Grows each day since it was last cleared. */
  threat: number;
  /** Realms that know where it is. */
  discoveredBy: number[];
  /** No raids before this day. */
  nextRaidDay: number;
  /** Cleared: quiet until this day. */
  quietUntil: number;
}

/** A recent raid or fire, for the map. */
export interface Incident {
  kind: 'raid' | 'fire' | 'storm';
  realmId: number;
  x: number;
  y: number;
  tick: number;
}

export interface MarketState {
  /** Current price per resource, in coin. */
  prices: Record<ResourceKind, number>;
  /** Daily price history (oldest first) per resource. */
  history: Record<ResourceKind, number[]>;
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
  /** Recent event log, oldest first (capped). */
  log: LogEntry[];
  market: MarketState;
  /** This year's harvest quality multiplier, and whether farmers have hinted it yet. */
  harvestQuality: number;
  harvestHinted: boolean;
  dens: Den[];
  incidents: Incident[];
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

export interface TradeCommand {
  type: 'Trade';
  actor: string;
  realmId: number;
  resource: ResourceKind;
  /** Positive = buy this many units, negative = sell. */
  amount: number;
}

export interface SetPolicyCommand {
  type: 'SetPolicy';
  actor: string;
  realmId: number;
  policy: Policy;
}

export interface ChooseEventCommand {
  type: 'ChooseEvent';
  actor: string;
  realmId: number;
  /** PendingEvent.uid */
  uid: number;
  option: number;
}

export interface ClearDenCommand {
  type: 'ClearDen';
  actor: string;
  realmId: number;
  denId: number;
}

export type Command = PlaceBuildingCommand | SetPrioritiesCommand | TradeCommand | SetPolicyCommand | ChooseEventCommand | ClearDenCommand;

export type CommandResult = { ok: true } | { ok: false; error: string };

// ---- Network protocol (JSON over WebSocket) ----

/** A command as a client sends it. The server fills in who is acting. */
export type ClientCommand =
  | Omit<PlaceBuildingCommand, 'actor'>
  | Omit<SetPrioritiesCommand, 'actor'>
  | Omit<TradeCommand, 'actor'>
  | Omit<SetPolicyCommand, 'actor'>
  | Omit<ChooseEventCommand, 'actor'>
  | Omit<ClearDenCommand, 'actor'>;

export type ClientMessage =
  | { t: 'join'; name: string; token?: string }
  | { t: 'cmd'; id: number; cmd: ClientCommand }
  | { t: 'setSpeed'; speed: number; id?: number };

/** What clients need to draw a villager (no paths or internals). */
export interface VillagerView {
  id: number;
  realmId: number;
  x: number;
  y: number;
  /** The next few tiles of the walk, flattened [x1, y1, x2, y2, ...]. Empty when standing. */
  path: number[];
  /** Ticks spent walking toward the first path tile. */
  mt: number;
  state: VillagerState;
  job: JobKind | null;
  carrying: ResourceKind | null;
  hasTool: boolean;
  sick: boolean;
  striking: boolean;
}

export interface PlayerView {
  playerId: string;
  name: string;
  realmId: number;
  online: boolean;
}

export interface Snapshot {
  tick: number;
  speed: number;
  realms: Realm[];
  buildings: Building[];
  villagers: VillagerView[];
  players: PlayerView[];
  /** Newest log entries (up to a limit per realm), oldest first. */
  log: LogEntry[];
  market: MarketState;
  /** Known harvest quality (null until farmers have hinted it this year). */
  harvestQuality: number | null;
  /** Monster dens (clients show only the ones their realm has found). */
  dens: Den[];
  /** Raids and fires of the last day. */
  incidents: Incident[];
}

export interface Welcome {
  t: 'welcome';
  /** Keep this secret: it is how you get your realm back. */
  token: string;
  playerId: string;
  realmId: number;
  isHost: boolean;
  width: number;
  height: number;
  terrain: TerrainCode[];
  /** The world's balance config (costs, placement rules, timing). */
  config: unknown;
  snapshot: Snapshot;
}

export type ServerMessage =
  | Welcome
  | { t: 'state'; snapshot: Snapshot }
  | { t: 'result'; id: number; ok: boolean; error?: string }
  /** Answer to setSpeed: the speed now in force (the old one if refused). */
  | { t: 'speed'; id?: number; ok: boolean; speed: number; error?: string }
  | { t: 'error'; error: string };
