// THE ONE PLACE FOR TUNABLE NUMBERS.
// Every balance value and every piece of content data (resources, jobs,
// buildings and their recipes) lives here. Adding a building or a recipe means
// adding data here, not changing rules code. Values that differ from the brief
// or roadmap are marked "CHANGED" with a reason.

export type TerrainName = 'grass' | 'forest' | 'rock' | 'water';
/** Where a building must be: near forest/rock, or next to water. */
export type NearbyRule = 'forest' | 'rock' | 'water' | null;
export type SeasonCurve = 'farm' | 'fish' | 'forage' | null;
export type StorageClass = 'food' | 'goods' | 'none';

export interface ResourceDef {
  name: string;
  /** Nourishment per unit if edible (0 = not food). */
  nourishment: number;
  /** Share of the stock lost each day. */
  spoilPerDay: number;
  /** Which storage limit applies ('none' = unlimited, e.g. coin). */
  storage: StorageClass;
  /** Base price in coin at the market (0 = cannot be traded). */
  basePrice: number;
  /** Colour for the UI. */
  color: string;
}

export interface JobDef {
  name: string;
  /** Slider group in the UI. */
  group: 'Food' | 'Materials' | 'Crafts' | 'Other';
  /** Short help text for the slider. */
  help: string;
  /** Hand-gathering when no building has room: terrain to work on, what it yields. */
  gather: { terrain: (TerrainName | 'shore')[]; output: string; perDay: number; season: SeasonCurve } | null;
}

export interface BuildingDef {
  name: string;
  group: 'Food' | 'Materials' | 'Crafts' | 'Storage & trade' | 'Homes';
  desc: string;
  cost: Record<string, number>;
  /** Villager-days of work to build. */
  buildDays: number;
  /** Max workers; 0 = no workers. */
  workers: number;
  /** Job its workers count as. */
  job: string | null;
  /** What one worker makes per game day (before season, tools and other modifiers). */
  output: { resource: string; perDay: number; season: SeasonCurve } | null;
  /** Ingredients used per unit of output. */
  inputs: Record<string, number>;
  housing: number;
  /** Extra storage per storage class. */
  storage: Partial<Record<StorageClass, number>>;
  /** Coin per game day. */
  upkeep: number;
  needsNearby: NearbyRule;
  placeable: boolean;
}

export interface GameConfig {
  time: { ticksPerSecond: number; ticksPerDay: number };
  map: { width: number; height: number; tileSizePx: number; waterShare: number; forestShare: number; rockShare: number; minSpawnDistance: number; spawnResourceRadius: number };
  start: { villagers: number; stock: Record<string, number> };
  villager: { ticksPerTile: number; carryCapacity: number; energyDrainPerTick: number; energyRestorePerTick: number; restThreshold: number };
  food: { eatPerVillagerPerDay: number; starvationGraceDays: number; starvationDeathsPerDay: number };
  births: { foodPerVillagerRequired: number; daysPerBirth: number };
  work: { gatherRadius: number; reassignEveryTicks: number };
  resources: Record<string, ResourceDef>;
  jobs: Record<string, JobDef>;
  defaultPriorities: Record<string, number>;
  buildings: Record<string, BuildingDef>;
  seasons: {
    daysPerSeason: number;
    names: string[];
    /** Yield multipliers per season, in season order. */
    curves: Record<'farm' | 'fish' | 'forage', number[]>;
    /** Food eaten multiplier per season. */
    eatMultiplier: number[];
    /** Firewood burned per villager per day, per season. */
    fuelPerVillager: number[];
    /** Harvest quality each year is a random number in this range (applies to farms in the harvest season). */
    harvestQuality: [number, number];
    harvestSeason: number;
    /** Days before the harvest season that farmers can tell how it will go. */
    harvestHintDays: number;
  };
  storage: { base: Record<StorageClass, number>; granarySpoilageMultiplier: number; fullWarningEveryDays: number };
  tools: { bonus: number; lifeWorkDays: number; shortageWarningEveryDays: number };
  coin: { debtPenaltyPerCoin: number; maxDebtPenalty: number };
  market: { spread: number; dailyLimitPerResource: number; priceImpactPerUnit: number; meanReversion: number; dailyDrift: number; minFactor: number; maxFactor: number; historyDays: number };
  log: { maxEntries: number; perRealmInSnapshot: number; lowFoodDays: number };
  placement: { maxDistanceFromHut: number; nearbyRadius: number };
}

const b = (d: Partial<BuildingDef> & Pick<BuildingDef, 'name' | 'group' | 'desc' | 'cost' | 'buildDays'>): BuildingDef => ({
  workers: 0,
  job: null,
  output: null,
  inputs: {},
  housing: 0,
  storage: {},
  upkeep: 0,
  needsNearby: null,
  placeable: true,
  ...d,
});

export const DEFAULT_CONFIG: GameConfig = {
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
    waterShare: 0.12,
    forestShare: 0.22,
    rockShare: 0.08,
    minSpawnDistance: 20,
    spawnResourceRadius: 10,
  },
  start: {
    villagers: 20,
    /** CHANGED food 40 -> 80 (M1; now grain): with 40 the first farms came too late.
     *  Coin 50 (roadmap default). Tools: one each, so they wear out around day 30. */
    stock: { grain: 80, wood: 30, stone: 10, coin: 50, tools: 20 },
  },
  villager: {
    ticksPerTile: 2,
    carryCapacity: 1,
    energyDrainPerTick: 1 / 540,
    energyRestorePerTick: 1 / 60,
    restThreshold: 0.05,
  },
  food: {
    /** Nourishment each villager needs per game day (1 grain = 1). */
    eatPerVillagerPerDay: 1,
    starvationGraceDays: 1,
    starvationDeathsPerDay: 1,
  },
  births: {
    /** Births happen while stored nourishment is above this many times the population... */
    foodPerVillagerRequired: 2,
    /** ...and there is free housing: one birth every this many game days. */
    daysPerBirth: 2,
  },
  work: {
    gatherRadius: 12,
    reassignEveryTicks: 60,
  },
  resources: {
    grain: { name: 'Grain', nourishment: 1, spoilPerDay: 0.01, storage: 'food', basePrice: 1, color: '#e8c547' },
    berries: { name: 'Berries', nourishment: 1, spoilPerDay: 0.05, storage: 'food', basePrice: 1, color: '#c0406a' },
    fish: { name: 'Fish', nourishment: 1.2, spoilPerDay: 0.03, storage: 'food', basePrice: 1.5, color: '#7ab8d8' },
    flour: { name: 'Flour', nourishment: 0, spoilPerDay: 0.003, storage: 'food', basePrice: 2, color: '#f0e8d0' },
    bread: { name: 'Bread', nourishment: 2, spoilPerDay: 0.005, storage: 'food', basePrice: 3, color: '#c88a3a' },
    wood: { name: 'Wood', nourishment: 0, spoilPerDay: 0, storage: 'goods', basePrice: 1, color: '#9a6a3a' },
    planks: { name: 'Planks', nourishment: 0, spoilPerDay: 0, storage: 'goods', basePrice: 3, color: '#d8a868' },
    stone: { name: 'Stone', nourishment: 0, spoilPerDay: 0, storage: 'goods', basePrice: 2, color: '#a7a9ad' },
    ore: { name: 'Ore', nourishment: 0, spoilPerDay: 0, storage: 'goods', basePrice: 3, color: '#8a6a5a' },
    metal: { name: 'Metal', nourishment: 0, spoilPerDay: 0, storage: 'goods', basePrice: 8, color: '#b8c8d8' },
    tools: { name: 'Tools', nourishment: 0, spoilPerDay: 0, storage: 'goods', basePrice: 15, color: '#d0d0e8' },
    coin: { name: 'Coin', nourishment: 0, spoilPerDay: 0, storage: 'none', basePrice: 0, color: '#f0d060' },
  },
  jobs: {
    food: { name: 'Farming', group: 'Food', help: 'Farm workers. With no free farm, they forage berries near the hut (poor in winter).', gather: { terrain: ['grass', 'forest'], output: 'berries', perDay: 1, season: 'forage' } },
    fishing: { name: 'Fishing', group: 'Food', help: 'Fishing hut workers. With no free hut, they fish by hand from the shore.', gather: { terrain: ['shore'], output: 'fish', perDay: 0.7, season: 'fish' } },
    wood: { name: 'Wood', group: 'Materials', help: 'Woodcutter camp workers, or chopping forest by hand.', gather: { terrain: ['forest'], output: 'wood', perDay: 1, season: null } },
    stone: { name: 'Stone', group: 'Materials', help: 'Quarry workers, or picking stone from rock by hand.', gather: { terrain: ['rock'], output: 'stone', perDay: 0.5, season: null } },
    mining: { name: 'Mining', group: 'Materials', help: 'Mine workers (ore). Needs a Mine.', gather: null },
    milling: { name: 'Milling', group: 'Crafts', help: 'Mill workers: grain into flour.', gather: null },
    baking: { name: 'Baking', group: 'Crafts', help: 'Bakery workers: flour and firewood into bread (twice as filling as grain).', gather: null },
    sawing: { name: 'Sawing', group: 'Crafts', help: 'Sawmill workers: wood into planks.', gather: null },
    smelting: { name: 'Smelting', group: 'Crafts', help: 'Smelter workers: ore and wood into metal.', gather: null },
    smithing: { name: 'Smithing', group: 'Crafts', help: 'Smithy workers: metal and wood into tools.', gather: null },
    build: { name: 'Build', group: 'Other', help: 'Builders for your construction sites, oldest first.', gather: null },
  },
  /** Starting priorities. Jobs with nowhere to work are skipped, so their share goes to the others. */
  defaultPriorities: { food: 50, fishing: 10, wood: 20, stone: 5, mining: 5, milling: 5, baking: 5, sawing: 5, smelting: 5, smithing: 5, build: 15 },
  buildings: {
    hut: b({ name: 'Hut', group: 'Homes', desc: 'Your first home and the village store.', cost: {}, buildDays: 0, housing: 20, placeable: false }),
    house: b({ name: 'House', group: 'Homes', desc: '+6 housing, so the village can grow.', cost: { wood: 20, stone: 5 }, buildDays: 3, housing: 6 }),
    /** CHANGED output 2 -> 3 grain (M6): with seasons a farm yields almost nothing for a quarter of the year. */
    farm: b({ name: 'Farm', group: 'Food', desc: 'Grain. Strong in autumn, almost nothing in winter.', cost: { wood: 15 }, buildDays: 2, workers: 3, job: 'food', output: { resource: 'grain', perDay: 3, season: 'farm' } }),
    fishinghut: b({ name: 'Fishing hut', group: 'Food', desc: 'Fish all year, less in winter. Next to water.', cost: { wood: 12 }, buildDays: 1, workers: 2, job: 'fishing', output: { resource: 'fish', perDay: 2, season: 'fish' }, needsNearby: 'water' }),
    woodcutter: b({ name: 'Woodcutter camp', group: 'Materials', desc: 'Wood. Near forest.', cost: { wood: 10 }, buildDays: 1, workers: 3, job: 'wood', output: { resource: 'wood', perDay: 2, season: null }, needsNearby: 'forest' }),
    quarry: b({ name: 'Quarry', group: 'Materials', desc: 'Stone. Near rock.', cost: { wood: 20 }, buildDays: 2, workers: 3, job: 'stone', output: { resource: 'stone', perDay: 1.5, season: null }, needsNearby: 'rock' }),
    mine: b({ name: 'Mine', group: 'Materials', desc: 'Ore for metal. Near rock.', cost: { wood: 20, stone: 5 }, buildDays: 2, workers: 3, job: 'mining', output: { resource: 'ore', perDay: 1.2, season: null }, needsNearby: 'rock' }),
    mill: b({ name: 'Mill', group: 'Crafts', desc: 'Grain into flour.', cost: { wood: 20, stone: 10 }, buildDays: 2, workers: 2, job: 'milling', output: { resource: 'flour', perDay: 4, season: null }, inputs: { grain: 1 } }),
    bakery: b({ name: 'Bakery', group: 'Crafts', desc: 'Flour + firewood into bread, twice as filling as grain and keeps well.', cost: { wood: 10, planks: 10, stone: 5 }, buildDays: 2, workers: 2, job: 'baking', output: { resource: 'bread', perDay: 4, season: null }, inputs: { flour: 1, wood: 0.25 } }),
    sawmill: b({ name: 'Sawmill', group: 'Crafts', desc: 'Wood into planks (needed for advanced buildings).', cost: { wood: 20, stone: 5 }, buildDays: 2, workers: 2, job: 'sawing', output: { resource: 'planks', perDay: 2, season: null }, inputs: { wood: 1.5 } }),
    smelter: b({ name: 'Smelter', group: 'Crafts', desc: 'Ore + wood into metal.', cost: { wood: 15, stone: 15 }, buildDays: 2, workers: 2, job: 'smelting', output: { resource: 'metal', perDay: 1, season: null }, inputs: { ore: 2, wood: 2 } }),
    smithy: b({ name: 'Smithy', group: 'Crafts', desc: 'Metal + wood into tools. Workers with tools work 50% faster.', cost: { wood: 10, planks: 10, stone: 10 }, buildDays: 2, workers: 2, job: 'smithing', output: { resource: 'tools', perDay: 1, season: null }, inputs: { metal: 1, wood: 1 }, upkeep: 1 }),
    storehouse: b({ name: 'Storehouse', group: 'Storage & trade', desc: '+150 storage for each material and craft good.', cost: { wood: 25, stone: 10 }, buildDays: 2, storage: { goods: 150 } }),
    granary: b({ name: 'Granary', group: 'Storage & trade', desc: '+300 storage for each kind of food, and food spoils half as fast.', cost: { wood: 15, planks: 15, stone: 10 }, buildDays: 3, storage: { food: 300 }, upkeep: 0.5 }),
    market: b({ name: 'Market', group: 'Storage & trade', desc: 'Buy and sell with travelling traders. Prices move with supply and demand.', cost: { wood: 20, planks: 15, stone: 10 }, buildDays: 3, upkeep: 1 }),
  },
  seasons: {
    daysPerSeason: 30,
    names: ['Spring', 'Summer', 'Autumn', 'Winter'],
    curves: {
      farm: [0.8, 1.1, 1.5, 0.1],
      fish: [1, 1.2, 1, 0.6],
      forage: [0.9, 1.2, 1.1, 0.2],
    },
    eatMultiplier: [1, 1, 1, 1.15],
    fuelPerVillager: [0.05, 0, 0.05, 0.3],
    harvestQuality: [0.8, 1.2],
    harvestSeason: 2,
    harvestHintDays: 5,
  },
  storage: {
    /** Storage per resource from the hut alone ('none' = unlimited). */
    base: { food: 120, goods: 100, none: 1e12 },
    granarySpoilageMultiplier: 0.5,
    fullWarningEveryDays: 5,
  },
  tools: {
    /** Output multiplier for a worker with a tool. */
    bonus: 1.5,
    /** Work days before a tool wears out (roadmap default: about 30). */
    lifeWorkDays: 30,
    shortageWarningEveryDays: 5,
  },
  coin: {
    /** Work slows by this share per coin of debt, up to the maximum. */
    debtPenaltyPerCoin: 0.004,
    maxDebtPenalty: 0.4,
  },
  market: {
    /** Gap between buying and selling price (0.2 = buy 10% above, sell 10% below). */
    spread: 0.2,
    /** Units of each resource a realm can trade per day. */
    dailyLimitPerResource: 40,
    /** Each unit sold lowers the price by this share (bought raises it). */
    priceImpactPerUnit: 0.004,
    /** Share of the gap to the base price closed each day. */
    meanReversion: 0.1,
    /** Random daily price wobble (+/- this share). */
    dailyDrift: 0.03,
    minFactor: 0.4,
    maxFactor: 2.5,
    historyDays: 20,
  },
  log: {
    maxEntries: 400,
    perRealmInSnapshot: 60,
    lowFoodDays: 2,
  },
  placement: {
    maxDistanceFromHut: 16,
    nearbyRadius: 3,
  },
};

/** A fresh, editable copy of the default config. */
export function defaultConfig(): GameConfig {
  return JSON.parse(JSON.stringify(DEFAULT_CONFIG)) as GameConfig;
}

export const resourceIds = (c: GameConfig): string[] => Object.keys(c.resources);
export const jobIds = (c: GameConfig): string[] => Object.keys(c.jobs);
export const edibleIds = (c: GameConfig): string[] => resourceIds(c).filter((r) => c.resources[r]!.nourishment > 0);
