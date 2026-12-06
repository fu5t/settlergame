// THE ONE PLACE FOR TUNABLE NUMBERS.
// Every balance value in the game lives here. These started as guesses from the
// project brief; any value changed from the brief is marked "CHANGED" with a reason.

export const DEFAULT_CONFIG = {
  time: {
    /** Simulation ticks per real second at 1x game speed. */
    ticksPerSecond: 10,
    /** Ticks in one game day (600 ticks = 1 real minute at 1x). */
    ticksPerDay: 600,
  },
  map: {
    width: 64,
    height: 64,
    tileSizePx: 16,
    /** Share of the map that is water, forest and rock (roughly). */
    waterShare: 0.12,
    forestShare: 0.22,
    rockShare: 0.08,
    /** Distinct realms spawn at least this many tiles apart. */
    minSpawnDistance: 20,
    /** Forest and rock must exist within this many tiles of a spawn. */
    spawnResourceRadius: 10,
  },
  start: {
    villagers: 20,
    /** CHANGED from 40: with 40, villagers starved before the first farms were
     *  up and on some seeds the population never recovered. 80 gives ~4 days. */
    food: 80,
    wood: 30,
    stone: 10,
  },
  villager: {
    /** Ticks to walk one tile (2 = five tiles per real second at 1x). */
    ticksPerTile: 2,
    /** How much a villager carries before walking it back to storage. */
    carryCapacity: 1,
    /** Energy lost per awake tick. 1/540 = rests after ~0.9 of a day. */
    energyDrainPerTick: 1 / 540,
    /** Energy regained per tick of rest at the hut. 1/60 = a 60-tick rest. */
    energyRestorePerTick: 1 / 60,
    /** Goes to rest when energy drops below this. */
    restThreshold: 0.05,
  },
  food: {
    /** Food each villager eats per game day. */
    eatPerVillagerPerDay: 1,
    /** Days at zero food before villagers start dying. */
    starvationGraceDays: 1,
    /** Villagers lost per game day once the grace period is over. */
    starvationDeathsPerDay: 1,
  },
  births: {
    /** Births happen while food stock is above this many times the population... */
    foodPerVillagerRequired: 2,
    /** ...and there is free housing: one birth every this many game days. */
    daysPerBirth: 2,
  },
  work: {
    /** Hand-gathering happens within this many tiles of the hut. */
    gatherRadius: 12,
    /** Per villager per game day of work when hand-gathering (no building). */
    handGatherPerDay: { food: 1, wood: 1, stone: 0.5 },
    /** How often (ticks) the sim reshuffles who does which job. */
    reassignEveryTicks: 60,
  },
  /** Starting priorities: share of workers wanted on each job. (Not set by the
   *  brief; picked from headless runs so a new realm grows instead of starving.) */
  defaultPriorities: { food: 60, wood: 20, stone: 5, build: 15 },
  buildings: {
    hut: { cost: { food: 0, wood: 0, stone: 0 }, buildDays: 0, workers: 0, outputPerWorkerPerDay: 0, produces: null, housing: 20, needsNearby: null },
    farm: { cost: { food: 0, wood: 15, stone: 0 }, buildDays: 2, workers: 3, outputPerWorkerPerDay: 2, produces: 'food', housing: 0, needsNearby: null },
    woodcutter: { cost: { food: 0, wood: 10, stone: 0 }, buildDays: 1, workers: 3, outputPerWorkerPerDay: 2, produces: 'wood', housing: 0, needsNearby: 'forest' },
    quarry: { cost: { food: 0, wood: 20, stone: 0 }, buildDays: 2, workers: 3, outputPerWorkerPerDay: 1.5, produces: 'stone', housing: 0, needsNearby: 'rock' },
    house: { cost: { food: 0, wood: 20, stone: 5 }, buildDays: 3, workers: 0, outputPerWorkerPerDay: 0, produces: null, housing: 6, needsNearby: null },
  },
  log: {
    /** Event log lines kept in the world (oldest dropped first). */
    maxEntries: 400,
    /** Log lines per realm sent to players with each update. */
    perRealmInSnapshot: 60,
    /** Warn about food when fewer than this many days of food are left. */
    lowFoodDays: 2,
  },
  placement: {
    /** Buildings must be within this many tiles of the realm's hut. */
    maxDistanceFromHut: 16,
    /** "Near forest/rock" means that terrain within this many tiles. */
    nearbyRadius: 3,
  },
} as const;

type Widen<T> = T extends number ? number : T extends string ? T : { -readonly [K in keyof T]: Widen<T[K]> };
export type GameConfig = Widen<typeof DEFAULT_CONFIG>;

/** A fresh, editable copy of the default config. */
export function defaultConfig(): GameConfig {
  return JSON.parse(JSON.stringify(DEFAULT_CONFIG)) as GameConfig;
}
