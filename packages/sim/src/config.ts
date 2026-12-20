// THE ONE PLACE FOR TUNABLE NUMBERS.
// Every balance value and every piece of content data (resources, jobs,
// buildings and their recipes) lives here. Adding a building or a recipe means
// adding data here, not changing rules code. Values that differ from the brief
// or roadmap are marked "CHANGED" with a reason.
// The type shapes are in ./configTypes.ts; the long list of general village
// events is in ./content/villageEvents.ts (other content files sit beside it).

import { migrantEvents, PEOPLES } from './content/peoples';
import { AGE_EVENTS, FAITH_EVENTS, PEOPLE_EVENTS } from './content/peopleEvents';
import { VILLAGE_EVENTS } from './content/villageEvents';
import { CARAVAN_EVENTS, SCHEME_EVENTS } from './content/schemeEvents';
import { CAVE_EVENTS } from './content/caveEvents';
export type { PeopleDef, PeoplesConfig, PeopleTraits, SubraceDef } from './content/peoples';

export type { TerrainName, NearbyRule, SeasonCurve, StorageClass, ResourceDef, JobDef, BuildingDef, EventEffects, EventOption, EventDef, DenKind, ResearchDef, SpellDef, GoalDef, GrowthConfig, WorkDef, GameConfig } from './configTypes';
import type { BuildingDef, GameConfig } from './configTypes';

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
  size: 2,
  defence: 0,
  earlyWarning: false,
  treats: 0,
  fireRisk: 1,
  sicknessRisk: 1,
  requires: [],
  ...d,
});

export const DEFAULT_CONFIG: GameConfig = {
  peoples: PEOPLES,
  time: {
    /** Simulation ticks per real second at 1x game speed. */
    ticksPerSecond: 10,
    /** Ticks in one game day (600 ticks = 1 real minute at 1x). */
    ticksPerDay: 600,
  },
  map: {
    /** CHANGED 64 -> 96 (0.2): room for the bigger buildings. */
    width: 96,
    height: 96,
    tileSizePx: 16,
    waterShare: 0.12,
    forestShare: 0.22,
    rockShare: 0.08,
    /** CHANGED 20 -> 36 (0.3): villages were spawning almost next to each other on the 96x96 map. Eases off in steps if the map is crowded. */
    minSpawnDistance: 36,
    spawnResourceRadius: 10,
  },
  start: {
    villagers: 20,
    /** CHANGED food 40 -> 80 (M1; now grain): with 40 the first Fields came too late.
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
    /** Meat from chickens, cattle and hunting: more filling than grain, but spoils fast. */
    meat: { name: 'Meat', nourishment: 1.5, spoilPerDay: 0.04, storage: 'food', basePrice: 2, color: '#c8605a' },
    bread: { name: 'Bread', nourishment: 2, spoilPerDay: 0.005, storage: 'food', basePrice: 3, color: '#c88a3a' },
    wood: { name: 'Wood', nourishment: 0, spoilPerDay: 0, storage: 'goods', basePrice: 1, color: '#9a6a3a' },
    planks: { name: 'Planks', nourishment: 0, spoilPerDay: 0, storage: 'goods', basePrice: 3, color: '#d8a868' },
    stone: { name: 'Stone', nourishment: 0, spoilPerDay: 0, storage: 'goods', basePrice: 2, color: '#a7a9ad' },
    ore: { name: 'Ore', nourishment: 0, spoilPerDay: 0, storage: 'goods', basePrice: 3, color: '#8a6a5a' },
    metal: { name: 'Metal', nourishment: 0, spoilPerDay: 0, storage: 'goods', basePrice: 8, color: '#b8c8d8' },
    tools: { name: 'Tools', nourishment: 0, spoilPerDay: 0, storage: 'goods', basePrice: 15, color: '#d0d0e8' },
    herbs: { name: 'Herbs', nourishment: 0, spoilPerDay: 0.01, storage: 'goods', basePrice: 2, color: '#6ab86a' },
    hide: { name: 'Hide', nourishment: 0, spoilPerDay: 0, storage: 'goods', basePrice: 4, color: '#a8784a' },
    /** Horses from a Horse farm: a valuable trade good for now. */
    horses: { name: 'Horses', nourishment: 0, spoilPerDay: 0, storage: 'goods', basePrice: 25, color: '#8a5a3a' },
    bone: { name: 'Bone', nourishment: 0, spoilPerDay: 0, storage: 'goods', basePrice: 3, color: '#e8e0c8' },
    lore: { name: 'Study', nourishment: 0, spoilPerDay: 0, storage: 'none', basePrice: 0, color: '#a0b8e0' },
    mana: { name: 'Mana', nourishment: 0, spoilPerDay: 0, storage: 'none', basePrice: 0, color: '#9a6ae8' },
    essence: { name: 'Essence', nourishment: 0, spoilPerDay: 0, storage: 'goods', basePrice: 12, color: '#b070e0' },
    coin: { name: 'Coin', nourishment: 0, spoilPerDay: 0, storage: 'none', basePrice: 0, color: '#f0d060' },
  },
  jobs: {
    food: { name: 'Farming', group: 'Food', help: 'Field workers. With no free Field, they forage berries near the hut (poor in winter).', gather: { terrain: ['grass', 'forest'], output: 'berries', perDay: 1, season: 'forage' } },
    fishing: { name: 'Fishing', group: 'Food', help: 'Fishing hut workers. With no free hut, they fish by hand from the shore.', gather: { terrain: ['shore'], output: 'fish', perDay: 0.7, season: 'fish' } },
    wood: { name: 'Wood', group: 'Materials', help: 'Woodcutter camp workers, or chopping forest by hand.', gather: { terrain: ['forest'], output: 'wood', perDay: 1, season: null } },
    stone: { name: 'Stone', group: 'Materials', help: 'Quarry workers, or picking stone from rock by hand.', gather: { terrain: ['rock'], output: 'stone', perDay: 0.5, season: null } },
    herding: { name: 'Herding', group: 'Food', help: 'Livestock farm workers: chickens, cattle and horses, fed with grain. Needs a livestock farm.', gather: null },
    hunting: { name: 'Hunting', group: 'Food', help: 'Hunters at a Hunter\'s lodge: meat and hides from the forest. Needs a Hunter\'s lodge.', gather: null },
    mining: { name: 'Mining', group: 'Materials', help: 'Mine workers (ore). Needs a Mine.', gather: null },
    milling: { name: 'Milling', group: 'Crafts', help: 'Mill workers: grain into flour.', gather: null },
    baking: { name: 'Baking', group: 'Crafts', help: 'Bakery workers: flour and firewood into bread (twice as filling as grain).', gather: null },
    sawing: { name: 'Sawing', group: 'Crafts', help: 'Sawmill workers: wood into planks.', gather: null },
    smelting: { name: 'Smelting', group: 'Crafts', help: 'Smelter workers: ore and wood into metal.', gather: null },
    smithing: { name: 'Smithing', group: 'Crafts', help: 'Smithy workers: metal and wood into tools.', gather: null },
    herbs: { name: 'Herbs', group: 'Materials', help: 'Gather healing herbs in the forest (used by the Healer).', gather: { terrain: ['forest'], output: 'herbs', perDay: 0.6, season: 'forage' } },
    scholar: { name: 'Scholars', group: 'Crafts', help: 'Study at a School: every day of study brings your village\'s own research closer (Town tab). Needs a School.', gather: null },
    mystic: { name: 'Mystics', group: 'Other', help: 'Tend a Shrine and gather mana from the land\'s magic, for spells (Town tab). Stronger where the land\'s magic is strong. Needs a Shrine.', gather: null },
    healing: { name: 'Healing', group: 'Other', help: 'Staff a Healer, who treats the sick with herbs (or coin when there are none). Needs a Healer.', gather: null, duty: true },
    guard: { name: 'Soldiers', group: 'Other', help: 'Soldiers, in squads of 5 that you command in the Security tab. Squads on guard meet raiders; you can send them to clear dens.', gather: null, duty: true, soldier: true },
    build: { name: 'Builders', group: 'Other', help: 'Builders put up your construction sites (repairs first, then oldest first). With no sites they wait.', gather: null },
  },
  workforce: {
    groups: {
      resources: { name: 'Resources', jobs: ['food', 'fishing', 'herding', 'hunting', 'wood', 'stone', 'mining', 'herbs'], help: 'Farming, fishing, herding, hunting, wood, stone, ore and herbs.', requires: [] },
      crafting: { name: 'Crafting', jobs: ['milling', 'baking', 'sawing', 'smelting', 'smithing', 'healing', 'scholar', 'mystic'], help: 'Workshop jobs: mill, bakery, sawmill, smelter, smithy, healer.', requires: [] },
      building: { name: 'Building', jobs: ['build'], help: 'Construction and repair.', requires: [] },
      security: { name: 'Security', jobs: ['guard'], help: 'Soldiers, organised in squads that you command.', requires: ['watchtower', 'barracks'] },
    },
    start: { food: 10, fishing: 2, wood: 4, stone: 1, build: 3 },
    proficiencyPerDay: 1 / 3,
    proficiencyBonus: 0.25,
    lockDays: 30,
    switchKeep: 0.25,
    switchPenalty: 0.5,
    switchDays: 15,
    earlyPenalty: 0.25,
    earlyDays: 10,
    fineTunePenalty: 0.25,
    fineTuneDays: 5,
  },
  buildings: {
    hut: b({ name: 'Hut', group: 'Civic', desc: 'Your first home and the village store.', cost: {}, buildDays: 0, housing: 20, placeable: false, size: 3 }),
    road: b({ name: 'Road', group: 'Civic', desc: 'People walk twice as fast on it and prefer it. Costs 1 wood a tile. Click and drag to lay a line of road.', cost: { wood: 1 }, buildDays: 0.1, size: 1, fireRisk: 0, sicknessRisk: 1 }),
    house: b({ name: 'House', group: 'Civic', desc: '+6 housing, so the village can grow. Upgrade for 10, then 15, on the same tile.', cost: { wood: 20, stone: 5 }, buildDays: 3, housing: 6, housingLevels: [6, 10, 15], maxLevel: 3 }),
    /** CHANGED output 2 -> 3 grain (M6): with seasons a Field yields almost nothing for a quarter of the year. */
    farm: b({ name: 'Field', group: 'Food', desc: 'Grain. Strong in autumn, almost nothing in winter.', cost: { wood: 15 }, buildDays: 2, workers: 3, job: 'food', output: { resource: 'grain', perDay: 3, season: 'farm' } }),
    fishinghut: b({ name: 'Fishing hut', group: 'Food', desc: 'Fish all year, less in winter. Next to water.', cost: { wood: 12 }, buildDays: 1, workers: 2, job: 'fishing', output: { resource: 'fish', perDay: 2, season: 'fish' }, needsNearby: 'water' }),
    /** CHANGED output 2 -> 2.5 wood (living woods, Dec 20): workers now walk out to the trees and back, so each batch takes longer. */
    woodcutter: b({ name: 'Woodcutter camp', group: 'Materials', desc: 'Wood. Near forest.', cost: { wood: 10 }, buildDays: 1, workers: 3, job: 'wood', output: { resource: 'wood', perDay: 2.5, season: null }, needsNearby: 'forest' }),
    quarry: b({ name: 'Quarry', group: 'Materials', desc: 'Stone. Near rock.', cost: { wood: 20 }, buildDays: 2, workers: 3, job: 'stone', output: { resource: 'stone', perDay: 1.5, season: null }, needsNearby: 'rock' }),
    mine: b({ name: 'Mine', group: 'Materials', requires: ['quarry'], desc: 'Ore for metal. Near rock.', cost: { wood: 20, stone: 5 }, buildDays: 2, workers: 3, job: 'mining', output: { resource: 'ore', perDay: 1.2, season: null }, needsNearby: 'rock' }),
    /** Livestock: unlocked by studies at the School (growth.research), each discovered by growing the one before. */
    chickenfarm: b({ name: 'Chicken farm', group: 'Food', research: 'husbandry', maxLevel: 2, desc: 'Chickens fed on grain: meat all year. Level 2 leads your herders to cattle.', cost: { wood: 20, grain: 10 }, buildDays: 2, workers: 2, job: 'herding', output: { resource: 'meat', perDay: 2, season: null }, inputs: { grain: 0.4 } }),
    cowfarm: b({ name: 'Cow farm', group: 'Food', research: 'cattle', maxLevel: 2, desc: 'Cattle fed on grain: meat and hides. Level 2 leads your herders to horses.', cost: { wood: 30, stone: 10, grain: 20 }, buildDays: 3, workers: 3, job: 'herding', output: { resource: 'meat', perDay: 2, season: null }, inputs: { grain: 0.6 }, byproduct: { hide: 0.3 } }),
    horsefarm: b({ name: 'Horse farm', group: 'Food', research: 'horses', maxLevel: 2, desc: 'Breeds horses on grain: a valuable trade good.', cost: { wood: 40, planks: 15, stone: 15, grain: 30 }, buildDays: 4, workers: 2, job: 'herding', output: { resource: 'horses', perDay: 0.3, season: null }, inputs: { grain: 3 }, upkeep: 0.5 }),
    hunterlodge: b({ name: "Hunter's lodge", group: 'Food', research: 'hunting', maxLevel: 2, desc: 'Hunters in the woods: meat, hides and bone, best in autumn. Near forest.', cost: { wood: 25, stone: 5 }, buildDays: 2, workers: 2, job: 'hunting', output: { resource: 'meat', perDay: 1.5, season: 'forage' }, byproduct: { hide: 0.25, bone: 0.15 }, needsNearby: 'forest' }),
    mill: b({ name: 'Mill', group: 'Food', requires: ['farm'], desc: 'Grain into flour.', cost: { wood: 20, stone: 10 }, buildDays: 2, workers: 2, job: 'milling', output: { resource: 'flour', perDay: 4, season: null }, inputs: { grain: 1 } }),
    bakery: b({ name: 'Bakery', group: 'Food', requires: ['mill'], desc: 'Flour + firewood into bread, twice as filling as grain and keeps well.', cost: { wood: 10, planks: 10, stone: 5 }, buildDays: 2, workers: 2, job: 'baking', output: { resource: 'bread', perDay: 4, season: null }, inputs: { flour: 1, wood: 0.25 } }),
    sawmill: b({ name: 'Sawmill', group: 'Materials', requires: ['woodcutter'], desc: 'Wood into planks (needed for advanced buildings).', cost: { wood: 20, stone: 5 }, buildDays: 2, workers: 2, job: 'sawing', output: { resource: 'planks', perDay: 2, season: null }, inputs: { wood: 1.5 } }),
    smelter: b({ name: 'Smelter', group: 'Industry', requires: ['mine'], desc: 'Ore + wood into metal.', cost: { wood: 15, stone: 15 }, buildDays: 2, workers: 2, job: 'smelting', output: { resource: 'metal', perDay: 1, season: null }, inputs: { ore: 2, wood: 2 } }),
    smithy: b({ name: 'Smithy', group: 'Industry', requires: ['smelter'], desc: 'Metal + wood into tools. Workers with tools work 50% faster.', cost: { wood: 10, planks: 10, stone: 10 }, buildDays: 2, workers: 2, job: 'smithing', output: { resource: 'tools', perDay: 1, season: null }, inputs: { metal: 1, wood: 1 }, upkeep: 1 }),
    storehouse: b({ name: 'Storehouse', group: 'Civic', desc: '+150 storage for each material and craft good.', cost: { wood: 25, stone: 10 }, buildDays: 2, storage: { goods: 150 } }),
    granary: b({ name: 'Granary', group: 'Food', requires: ['sawmill'], desc: '+300 storage for each kind of food, and food spoils half as fast.', cost: { wood: 15, planks: 15, stone: 10 }, buildDays: 3, storage: { food: 300 }, upkeep: 0.5 }),
    market: b({ name: 'Market', group: 'Civic', requires: ['sawmill'], desc: 'Buy and sell with travelling traders. Prices move with supply and demand.', cost: { wood: 20, planks: 15, stone: 10 }, buildDays: 3, upkeep: 1 }),
    healer: b({ name: 'Healer', group: 'Civic', requires: ['sawmill'], desc: 'With one Healing worker it treats up to 6 sick at a time: far fewer die, they recover faster, wounded soldiers heal faster.', cost: { wood: 15, planks: 5 }, buildDays: 2, workers: 1, job: 'healing', treats: 6 }),
    well: b({ name: 'Well', group: 'Civic', desc: 'Clean water: fires much less likely, a little less sickness.', cost: { stone: 10, wood: 5 }, buildDays: 1, fireRisk: 0.35, sicknessRisk: 0.85, size: 1 }),
    school: b({ name: 'School', group: 'Civic', hall: 2, desc: 'Scholars study here: your village researches its own improvements (Town tab).', cost: { wood: 30, planks: 10, stone: 20 }, buildDays: 3, workers: 2, job: 'scholar', output: { resource: 'lore', perDay: 1, season: null } }),
    guildhall: b({ name: 'Guildhall', group: 'Civic', hall: 2, people: ['humans'], desc: 'Human special: the crafts meet and plan. Unrest -3 and +2 prestige a month on the world map.', cost: { wood: 40, stone: 40, coin: 40 }, buildDays: 3, unrest: -3, prestige: 2 }),
    runeforge: b({ name: 'Rune forge', group: 'Industry', hall: 2, people: ['dwarves'], requires: ['smelter'], desc: 'Dwarf special: a forge with runes in the anvil. Metal + wood into tools, twice as fast as a Smithy. Defence +2.', cost: { stone: 40, planks: 10, metal: 5 }, buildDays: 3, workers: 2, job: 'smithing', output: { resource: 'tools', perDay: 2, season: null }, inputs: { metal: 1, wood: 1 }, upkeep: 1, defence: 2 }),
    moongrove: b({ name: 'Moon grove', group: 'Civic', hall: 2, people: ['elves'], desc: 'Elf special: a ring of silver trees. Mystics here gather twice the mana of a Shrine, and it calms the village (unrest -2).', cost: { wood: 30, herbs: 10 }, buildDays: 3, workers: 2, job: 'mystic', output: { resource: 'mana', perDay: 2, season: null }, unrest: -2 }),
    warpit: b({ name: 'War pit', group: 'Defence', people: ['orcs'], desc: 'Orc special: a fighting pit. Defence +8 against raids near it, and the brawls let off steam (unrest -2).', cost: { wood: 25, stone: 15 }, buildDays: 2, defence: 8, unrest: -2 }),
    pantry: b({ name: 'Great pantry', group: 'Food', people: ['halflings'], desc: 'Halfling special: cool cellars full of jars. +400 storage for every kind of food and unrest -3 (second breakfast).', cost: { wood: 25, stone: 20 }, buildDays: 3, storage: { food: 400 }, unrest: -3 }),
    tavern: b({ name: 'Tavern', group: 'Civic', hall: 2, desc: 'Ale, songs and gossip: unrest -5. Upkeep 1 coin a day.', cost: { wood: 30, planks: 15, coin: 25 }, buildDays: 2, upkeep: 1, unrest: -5 }),
    monument: b({ name: 'Monument', group: 'Civic', hall: 3, desc: 'A great statue of your line: unrest -6 and +2 prestige on the world map every month.', cost: { stone: 150, planks: 30, metal: 5, coin: 120 }, buildDays: 6, unrest: -6, prestige: 2 }),
    shrine: b({ name: 'Shrine', group: 'Civic', hall: 2, desc: 'Mystics gather mana from the land for spells (Town tab). Strong magic land gives much more.', cost: { stone: 25, wood: 15 }, buildDays: 2, workers: 2, job: 'mystic', output: { resource: 'mana', perDay: 1, season: null } }),
    watchtower: b({ name: 'Watchtower', group: 'Defence', desc: 'Defence +6 against raids near it and early warning (fewer caught outside). Unlocks soldiers.', cost: { wood: 20, stone: 5 }, buildDays: 2, defence: 6, earlyWarning: true }),
    barracks: b({ name: 'Barracks', group: 'Defence', requires: ['watchtower'], desc: 'Home post for your squads: they wait and heal here. Defence +3.', cost: { wood: 25, stone: 10 }, buildDays: 3, defence: 3 }),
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
    /** CHANGED 16 -> 22 (0.2): buildings are bigger now (2x2 tiles, hut 3x3). */
    maxDistanceFromHut: 22,
    nearbyRadius: 3,
    /** Free tiles kept between two buildings bigger than one tile, so the pictures (a little wider than the plot) do not pile on each other and every door has a lane. 0 = they may touch. */
    gap: 1,
  },
  visitors: {
    events: ['merchant'],
    /** With a Market, a trader's cart comes this often (days) and stays this long. */
    traderEveryDays: 4,
    traderStayDays: 1,
    /** Carts are slow. */
    ticksPerTile: 14,
  },
  intel: {
    base: 0.8,
    lossPerTile: 0.012,
    min: 0.25,
    envoy: 0.2,
    pact: 0.1,
    ally: 0.25,
    /** Accuracy added per point of their opinion of you (100 opinion = +0.1). */
    perOpinion: 0.001,
    envoyCost: { coin: 8 },
    envoyDays: 20,
    envoyOpinion: 3,
    /** Your own spy network: send spies (Diplomacy tab) or keep squads near their hall. A full network adds +40% to what you know of that village; it fades 1% a day. */
    network: { weight: 0.4, decayPerDay: 0.01, scoutRange: 10, scoutPerDay: 0.04, spyCost: { coin: 15 }, spyChance: 0.75, spyPerSquad: 0.08, spyGain: 0.3, caughtRegard: -15 },
  },
  fog: {
    building: 5,
    hut: 10,
    /** Watchtowers see far: build one toward a neighbour to watch them. */
    watchtower: 14,
    person: 3,
    squad: 6,
    scout: 9,
    hamletPact: 4,
    hamletYours: 6,
    envoy: 9,
    shareAllies: 1,
    knowBuildingsAt: 0.5,
    knowSitesAt: 0.85,
    shade: 0.55,
  },
  forest: {
    depletion: 1,
    woodPerTile: 40,
    campReach: 10,
    gatherFarRadius: 22,
    regrowDays: 40,
    regrowChance: 0.04,
    regrowNeighbours: 2,
    clearLevel: 2,
    clearWood: 8,
    clearMaxMarked: 60,
    sight: { midAt: 4, denseAt: 7, sparse: 0.85, mid: 0.6, dense: 0.35, near: 1.5 },
  },
  roads: {
    /** People walk this many times faster on a road tile. */
    speed: 2,
    /** How strongly walkers go out of their way to use a road: a road tile counts as 1 / this many tiles when picking a route (never less attractive than speed alone). */
    preference: 4,
    /** Walking across a building counts as this many tiles, so people go round it (or use its door). */
    throughBuildingCost: 3,
    /** Buildings are solid: nobody walks through their walls, only in and out by the door. Off = walls only cost throughBuildingCost tiles to cross. */
    solidBuildings: true,
    /** Villagers at home still cut across yards and through buildings (counted as throughBuildingCost tiles) and ignore woods and rocks when picking a route, so the village economy is unchanged. Off = villagers also walk only round walls (work is slower in a packed village; computer villages then leave lanes). */
    villagersCutThrough: true,
  },
  policy: {
    levels: ['Very low', 'Low', 'Normal', 'High', 'Very high'],
    default: { tax: 2, rations: 2, workHours: 2 },
    tax: { coinPerVillager: [0, 0.05, 0.1, 0.2, 0.3], unrest: [-6, -3, 0, 12, 28] },
    rations: { eat: [0.75, 0.9, 1, 1.15, 1.3], unrest: [18, 7, 0, -4, -8], sickness: [1.8, 1.3, 1, 0.85, 0.75] },
    workHours: { output: [0.75, 0.9, 1, 1.15, 1.3], unrest: [-6, -3, 0, 12, 28], sickness: [0.8, 0.9, 1, 1.4, 1.9] },
  },
  laws: {
    cooldownDays: 8,
    approvalUnrest: 3,
    defs: {
      fairShares: { name: 'Fair shares', desc: 'Everyone eats a little less in lean times so no one starves: a tenth less food eaten, a little calmer.', excludes: [], eat: 0.9, unrest: 1, approval: { hearth: 2, crafthall: -1, warband: -1, oldways: 1 } },
      restDays: { name: 'Rest days', desc: 'A day of rest each week: work is slower, but people are calmer and keep the old feasts.', excludes: [], output: 0.95, unrest: -4, approval: { hearth: 1, oldways: 2, crafthall: -2, warband: 0 } },
      militiaDuty: { name: 'Militia duty', desc: 'Every grown man and woman trains with spear and shield on feast days: soldiers work harder, everyone else a little less.', excludes: [], output: 0.97, groupOutput: { security: 1.12 }, unrest: 2, approval: { warband: 3, hearth: -1, crafthall: -1, oldways: 0 } },
      commonGranary: { name: 'Common granary', desc: 'All food goes into one store and is shared: less is wasted, but no one works extra for themselves.', excludes: ['privatePlots'], eat: 0.95, output: 0.97, unrest: -2, approval: { hearth: 2, oldways: 1, crafthall: -2, warband: 0 } },
      privatePlots: { name: 'Private plots', desc: 'Families keep what they grow on their own plots: gatherers and farmers work harder for themselves.', excludes: ['commonGranary'], groupOutput: { resources: 1.08 }, unrest: 1, approval: { crafthall: 2, hearth: 1, oldways: -1, warband: 0 } },
      hearthTithe: { name: 'Hearth tithe', desc: 'Each household gives a little coin to the hall for feasts, repairs and the hearth fire.', excludes: [], coinPerVillager: 0.05, unrest: 2, approval: { oldways: 2, warband: 1, crafthall: -2, hearth: 0 } },
    },
  },
  unrest: {
    /** Roadmap default: start at 20. */
    start: 20,
    approach: 0.25,
    base: 8,
    hunger: 25,
    lowFood: 6,
    variety: [10, 6, 2, 0, -3],
    crowded: 4,
    perHomeless: 3,
    cold: 8,
    debtPerCoin: 0.15,
    maxDebt: 15,
    sickness: 30,
    perDeath: 4,
    grievanceKeep: 0.92,
    grievanceMin: -25,
    grievanceMax: 50,
    penaltyFrom: 30,
    maxPenalty: 0.35,
    strikeAt: 70,
    strikeShare: [0.25, 0.6],
    desertAt: 90,
    desertPer: 5,
    labels: {
      base: 'Everyday grumbling',
      comforts: 'Taverns, monuments and gardens',
      tax: 'Tax rate',
      rations: 'Rations',
      workHours: 'Work hours',
      laws: 'Village laws',
      hunger: 'Hunger',
      variety: 'Food variety',
      housing: 'Crowded housing',
      cold: 'Cold (no firewood)',
      debt: 'Treasury in debt',
      sickness: 'Sickness',
      events: 'Recent events and deaths',
      flags: 'Ongoing troubles',
      strangers: 'Living among strangers',
    },
  },
  sickness: {
    baseChance: 0.004,
    crowded: 1.3,
    variety: [2, 1.8, 1.3, 1, 0.8],
    season: [1, 0.8, 1, 2.5],
    cold: 1.5,
    days: [3, 6],
    deathChance: 0.05,
    treatedDeathChance: 0.008,
    herbsPerPatient: 0.5,
    coinPerPatient: 1,
    treatedRecovery: 2,
  },
  events: {
    dailyChance: 0.28,
    minGapDays: 4,
    firstDay: 6,
    /** Roadmap default: an undecided event takes its mildest option after 3 game days. CHANGED: 8 days, owner found 3 too short. */
    decideDays: 8,
    flagEffects: {
      quarantine: { sickness: 0.5, unrest: 4 },
      plague_near: { sickness: 1.8 },
      storm: { output: { fishing: 0.5, food: 0.8 } },
      stone_blessing: { unrest: -4 },
      schism: { unrest: 6 },
      shrine: { unrest: -3 },
      blight: { output: { food: 0.7 } },
      hall_clock: { output: { milling: 1.1, baking: 1.1, sawing: 1.1, smelting: 1.1, smithing: 1.1 } },
    },
    list: {
      ...migrantEvents(PEOPLES),
      ...PEOPLE_EVENTS,
      ...FAITH_EVENTS,
      ...AGE_EVENTS,
      ...VILLAGE_EVENTS,
      ...SCHEME_EVENTS,
      ...CAVE_EVENTS,
      ...CARAVAN_EVENTS,
    },
  },
  monsters: {
    /** Living camps: who lives at each den and what they do through the day. */
    camps: { ticksPerTile: 12, growDays: 1, hearRange: 5,
      roam: { stagger: 30, linger: 120, legTicks: 600 },
      field: { guardRange: 6, catchRange: 2, packRange: 4, threatPerKill: 0.5 },
      moveAfter: 3, moveFarther: 5, robThreat: 2,
      meet: { sight: 5, every: 900, hurtChance: 0.25, calmTicks: 600, beatenThreat: 0.5 },
      options: { staleDays: 6, bribePerHead: 6, bribeDays: 12, tradeCost: { coin: 20 }, tradeGoods: 10, tradeDays: 8, tradeThreat: 1.5, lureBait: 8, lureShare: 0.4, ambushHurt: 0.25, ambushMorale: 0.7, waitDays: 3, planDays: 3 } },
    densPerRealm: 2,
    kinds: {
      wolves: { name: 'Wolf den', monsters: 'Dire wolves', terrain: 'forest', drops: { hide: 0.4, bone: 0.2 }, boss: 'the Grey Matriarch', site: { name: 'Hunting grounds', desc: 'The woods are safe: hunters bring in hides and bone every day.', perDay: { hide: 0.6, bone: 0.3 } },
        /** The pack hunts from dusk to dawn and leaves the pups with a guard; by day they sleep at the den. */
        camp: { home: [{ role: 'young', share: 0.25 }, { role: 'guard', share: 0.15 }], outRole: 'hunter', outFrom: 19, outTo: 5, sleepFrom: 9, sleepTo: 16, radius: 10, robRange: 0, names: ['Greyfang', 'Ash', 'Thornpaw', 'Moonhowl', 'Scar', 'Ember', 'Frostjaw', 'Shade', 'Rook', 'Bramble', 'Whisper', 'Ironhide'], outText: 'out hunting' } },
      trolls: { name: 'Troll cave', monsters: 'Cave trolls', terrain: 'rock', drops: { bone: 0.4, essence: 0.08 }, boss: 'the Stone-Gut Troll King', site: { name: 'Troll mine', desc: 'The trolls dug deep: their tunnels give stone and ore every day.', perDay: { stone: 0.8, ore: 0.5 } },
        /** Trolls forage at night and sleep through the day; a few always guard the cave mouth. */
        camp: { home: [{ role: 'guard', share: 0.4 }], outRole: 'hunter', outFrom: 21, outTo: 4, sleepFrom: 6, sleepTo: 18, radius: 8, robRange: 0, names: ['Grubnak', 'Stonebelly', 'Moss', 'Gravelhead', 'Brog', 'Lumpkin', 'Crag', 'Old Knuckle', 'Slab', 'Murk'], outText: 'out foraging' } },
      drowners: { name: 'Drowner nest', monsters: 'Drowners', terrain: 'shore', drops: { essence: 0.12, hide: 0.2 }, boss: 'the Drowned Mother', site: { name: 'Spirit spring', desc: 'The cleansed pool gives healing herbs and magic essence every day.', perDay: { herbs: 0.6, essence: 0.12 } },
        /** Drowners crawl the shore in the dead of night; half stay in the nest. */
        camp: { home: [{ role: 'guard', share: 0.5 }], outRole: 'hunter', outFrom: 0, outTo: 5, sleepFrom: 8, sleepTo: 20, radius: 7, robRange: 0, names: ['Pale One', 'Silt', 'Weedhair', 'Gurgle', 'Mire', 'Hollow', 'Brine', 'Sunken'], outText: 'out on the shore' } },
      /** Bandits: turn up after the first winter near villages worth robbing. Sentries and a chief stay; a patrol walks the roads by day and robs trader carts. */
      bandits: { name: 'Bandit camp', monsters: 'Bandits', terrain: 'grass', drops: { coin: 0.8, tools: 0.1 }, boss: 'the Bandit Queen', site: { name: 'Waystation', desc: 'The old bandit camp is a guarded waystation: travellers pay toll in coin every day.', perDay: { coin: 1.2 } },
        camp: { home: [{ role: 'chief', share: 0.1 }, { role: 'sentry', share: 0.3 }], outRole: 'patrol', outFrom: 8, outTo: 18, sleepFrom: 22, sleepTo: 6, radius: 10, robRange: 2, names: ['Black Tom', 'Wren', 'Crooked Hal', 'Mags', 'Fennick', 'Red Ulla', 'Dace', 'Sly Penn', 'Ott', 'Gristle', 'Jory', 'Nell Knife'], outText: 'out on patrol' },
        arrives: { day: 130, minPop: 30 } },
    },
    minDistance: 9,
    maxDistance: 18,
    discoverRadius: 6,
    threatPerDay: 0.12,
    maxThreat: 30,
    /** Roadmap default: the first raid around day 25, and weak. */
    firstRaidDay: 25,
    staggerDays: 12,
    raidEvery: 12,
    raidJitter: 6,
    raidBase: 3,
    perVillageDay: 0.03,
    guardPower: 3,
    stealPerPoint: 0.02,
    maxSteal: 0.25,
    damagePerPoints: 6,
    maxDamage: 2,
    deathPerPoints: 6,
    maxDeaths: 3,
    maxDeathShare: 0.15,
    warnedLossFactor: 0.5,
    denBase: 4,
    denPerThreat: 1.5,
    quietDays: 30,
    fleeRadius: 8,
    repairShare: 0.5,
    warnDays: 3,
    strengthPerMonster: 3,
    /** Raids are live fights: raiders go for squads within 5 tiles; squads at their post or on guard meet raiders within 10 of them, or anywhere in your land (6 tiles past your buildings). */
    raid: { sight: 5, respond: 10, land: 6, retargetTicks: 30, plunderTicks: 60, maxTicks: 1500 },
    threatLevels: [
      { name: 'Low', below: 9 },
      { name: 'Medium', below: 14 },
      { name: 'High', below: 20 },
      { name: 'Severe', below: 1e9 },
    ],
    /** The nearer starting den is a shallow lair; the second a proper cave. */
    startTiers: [1, 2],
    tiers: [
      /** Tier 1: a handful of soldiers can clear it early on. */
      { name: 'Lair', strength: 1, raidMult: 1, minThreat: 2, stages: 2, stageGrowth: 0.3, bossShare: 0.5, minSoldiers: 3, supplies: { food: 12 }, loot: { coin: 25 }, siteMult: 1, relics: 0, regrowDays: 8 },
      /** Tier 2: needs a real company and some kit. */
      { name: 'Cave', strength: 1.3, raidMult: 1, minThreat: 4, stages: 3, stageGrowth: 0.3, bossShare: 0.5, minSoldiers: 6, supplies: { food: 25, coin: 20 }, loot: { coin: 60, metal: 6 }, siteMult: 1.6, relics: 0, regrowDays: 10 },
      /** Tier 3: a late challenge for a trained army; the boss guards a relic. */
      { name: 'Deep warren', strength: 1.6, raidMult: 1.15, minThreat: 8, stages: 4, stageGrowth: 0.3, bossShare: 0.55, minSoldiers: 10, supplies: { food: 40, coin: 40, herbs: 8 }, loot: { coin: 120, metal: 12, essence: 8 }, siteMult: 2.5, relics: 1, regrowDays: 12 },
    ],
    /** A deep warren opens up around day 70 of the village; its monsters first come up some 40 days later. */
    caveEventChance: 0.85,
    awaken: [{ day: 70, tier: 3, firstRaidAfter: 40 }],
    bossFocus: 0.5,
    relicPower: 0.08,
    clearCalm: 3,
  },
  growth: {
    hall: [
      { name: 'Village hut', desc: 'Where it all starts.', cost: {}, minPop: 0, storage: 0 },
      { name: 'Village hall', desc: 'A proper hall for the moot. Unlocks the School, the Shrine and level 2 buildings. +60 storage.', cost: { wood: 70, stone: 40, coin: 20 }, minPop: 25, storage: 60 },
      { name: 'Town hall', desc: 'Stone walls and a bell tower: a real town. Unlocks level 3 buildings and deeper studies. +120 storage. +1 prestige a month.', cost: { planks: 60, stone: 120, coin: 60, tools: 5 }, minPop: 40, storage: 120, prestige: 1 },
      { name: 'Keep', desc: 'A stone keep: the seat of a lord. +200 storage, and the crown takes you seriously: +3 prestige a month.', cost: { planks: 100, stone: 200, metal: 20, coin: 150 }, minPop: 60, storage: 200, prestige: 3 },
    ],
    /** CHANGED (upgrades and discovery): a new level-1 building is always cheaper than an upgrade; each upgrade costs more than the last, plus coin; upgraded buildings cost coin every day. */
    upgrade: { maxLevel: 3, costMult: [0, 1.5, 2.5], extraCost: [{}, { coin: 10, stone: 10 }, { coin: 30, planks: 15, stone: 20 }], outputPerLevel: 0.4, maintenance: [0, 0.5, 1.5] },
    research: {
      rotation: { name: 'Crop rotation', desc: 'Rest a field every third year: Fields give +20%.', cost: 20, hall: 2, requires: [], effects: { jobOutput: { food: 0.2 } }, discover: [{ building: 'farm' }] },
      baskets: { name: 'Woven baskets', desc: 'Farmers and gatherers carry twice as much per trip: fewer walks to storage, more time at work.', cost: 12, hall: 1, requires: [], effects: { carryFood: 1 }, discover: [{ building: 'farm' }, { building: 'fishinghut' }] },
      nets: { name: 'Better nets', desc: 'Fishing +25%.', cost: 15, hall: 2, requires: [], effects: { jobOutput: { fishing: 0.25 } }, discover: [{ building: 'fishinghut' }] },
      felling: { name: 'Felling saws', desc: 'Wood and sawmills +20%.', cost: 20, hall: 2, requires: [], effects: { jobOutput: { wood: 0.2, sawing: 0.2 } }, discover: [{ building: 'woodcutter' }] },
      ledgers: { name: 'Ledgers', desc: 'Written accounts: taxes bring in +25% coin.', cost: 25, hall: 2, requires: [], effects: { tax: 0.25 }, discover: [{ building: 'market' }, { building: 'school' }] },
      masonry: { name: 'Masonry', desc: 'Quarries and mines +25%.', cost: 30, hall: 2, requires: ['felling'], effects: { jobOutput: { stone: 0.25, mining: 0.25 } }, discover: [{ building: 'quarry' }] },
      herblore: { name: 'Herb lore', desc: 'Herbs and healing +30%.', cost: 25, hall: 2, requires: [], effects: { jobOutput: { herbs: 0.3, healing: 0.3 } }, discover: [{ building: 'healer' }] },
      mysteries: { name: 'Lesser mysteries', desc: 'Mystics understand the land: mana +30%.', cost: 25, hall: 2, requires: [], effects: { mana: 0.3 }, discover: [{ building: 'shrine' }, { building: 'moongrove' }] },
      cellars: { name: 'Cellars', desc: 'Dug cellars: +80 storage for everything.', cost: 35, hall: 2, requires: ['masonry'], effects: { storage: 80 }, discover: [{ building: 'storehouse' }, { building: 'granary' }] },
      bellows: { name: 'Bellows', desc: 'Smelters and smithies +30%.', cost: 45, hall: 3, requires: ['masonry'], effects: { jobOutput: { smelting: 0.3, smithing: 0.3 } }, discover: [{ building: 'smelter' }] },
      ovens: { name: 'Brick ovens', desc: 'Mills and bakeries +30%.', cost: 40, hall: 3, requires: ['rotation'], effects: { jobOutput: { milling: 0.3, baking: 0.3 } }, discover: [{ building: 'bakery' }] },
      academy: { name: 'Village academy', desc: 'Scholars teach scholars: study +40%.', cost: 50, hall: 3, requires: ['ledgers'], effects: { jobOutput: { scholar: 0.4 } }, discover: [{ building: 'school', level: 2 }] },
      // Discovered by growing the economy (see discover), then studied at the School. They unlock buildings (buildings.*.research).
      husbandry: { name: 'Animal husbandry', desc: 'Keeping animals for food: unlocks the Chicken farm.', cost: 20, hall: 2, requires: [], effects: {}, discover: [{ building: 'farm', level: 2 }] },
      cattle: { name: 'Cattle herding', desc: 'Bigger beasts for meat and hides: unlocks the Cow farm.', cost: 30, hall: 2, requires: ['husbandry'], effects: {}, discover: [{ building: 'chickenfarm', level: 2 }] },
      horses: { name: 'Horse husbandry', desc: 'Breeding and breaking horses: unlocks the Horse farm.', cost: 45, hall: 2, requires: ['cattle'], effects: {}, discover: [{ building: 'cowfarm', level: 2 }] },
      hunting: { name: "Hunter's craft", desc: "Tracking and snaring in the woods: unlocks the Hunter's lodge.", cost: 20, hall: 2, requires: [], effects: {}, discover: [{ building: 'farm', level: 3 }, { building: 'woodcutter', level: 2 }] },
      greater: { name: 'Greater mysteries', desc: 'Mana +60%.', cost: 60, hall: 3, requires: ['mysteries'], effects: { mana: 0.6 }, discover: [{ building: 'shrine', level: 2 }, { building: 'moongrove', level: 2 }] },
      spycraft: { name: 'Spycraft', desc: 'Watchers on the roads and paid tongues at every market: you know +15% more about every other village.', cost: 30, hall: 2, requires: [], effects: { intel: 0.15 } },
    },
    manaByPower: [0.5, 1, 1.6, 2.4],
    manaCap: 150,
    spells: {
      bless: { name: 'Bless the fields', desc: 'Fields, fishing and herbs +40% for 15 days.', mana: 30, days: 15, jobOutput: { food: 0.4, fishing: 0.4, herbs: 0.4 } },
      ward: { name: 'Ward the village', desc: 'A ring of old signs: +12 defence against raids for 20 days.', mana: 40, days: 20, defence: 12 },
      mend: { name: 'Healing light', desc: 'Every sick villager is healed at once.', mana: 25, days: 0, heal: true },
      smite: { name: 'Curse the den', desc: 'Halve the threat of the nearest monster den you know of.', mana: 50, days: 0, smite: 0.5 },
      haste: { name: 'Quickening', desc: 'Builders and crafters +30% for 10 days.', mana: 35, days: 10, jobOutput: { build: 0.3, milling: 0.3, baking: 0.3, sawing: 0.3, smelting: 0.3, smithing: 0.3 } },
      greenwake: { name: 'Greenwake', desc: 'The land wakes green: Fields, herbs and woodcutters +50% for 15 days.', mana: 45, days: 15, school: 'Verdant magic', jobOutput: { food: 0.5, herbs: 0.5, wood: 0.5 } },
      deeprunes: { name: 'Runes of the deep', desc: 'Runes cut into the rock: quarries and mines +60% for 15 days.', mana: 45, days: 15, school: 'Rune magic', jobOutput: { stone: 0.6, mining: 0.6 } },
      gears: { name: 'Tireless gears', desc: 'Clever little engines help in every workshop: crafting +50% for 12 days.', mana: 45, days: 12, school: 'Artifice', jobOutput: { milling: 0.5, baking: 0.5, sawing: 0.5, smelting: 0.5, smithing: 0.5 } },
      grace: { name: 'Day of grace', desc: 'A holy day: the sick are healed and the village is calmer (unrest -12).', mana: 45, days: 0, school: 'Divine magic', heal: true, unrest: -12 },
      fairwinds: { name: 'Fair winds', desc: 'Kind weather on call: fishing +80% and mills +40% for 15 days.', mana: 40, days: 15, school: 'Elemental magic', jobOutput: { fishing: 0.8, milling: 0.4 } },
      veil: { name: 'Veil of night', desc: 'Shadows hide the village from hungry eyes: +20 defence against raids for 15 days.', mana: 50, days: 15, school: 'Shadow magic', defence: 20 },
    },
    works: {
      roads: { name: 'Paved lanes', desc: 'Stone lanes between the houses: less mud, less time walking. +5% to all work per level.', hall: 2, levels: [{ stone: 80, wood: 30 }, { stone: 160, planks: 30 }, { stone: 260, planks: 60, coin: 60 }], per: { output: 0.05 } },
      walls: { name: 'Village walls', desc: 'A palisade, then stone walls, then towers on the walls. +6 defence against raids per level.', hall: 2, levels: [{ wood: 150 }, { stone: 220, planks: 40 }, { stone: 320, metal: 15, coin: 80 }], per: { defence: 6 } },
      gardens: { name: 'Green and gardens', desc: 'A village green, fruit trees and benches. -3 unrest per level.', hall: 2, levels: [{ wood: 60, coin: 40 }, { stone: 100, coin: 80 }, { stone: 160, coin: 140, herbs: 20 }], per: { unrest: -3 } },
      vaults: { name: 'Store vaults', desc: 'Deep stone vaults under the hall: +100 storage per level.', hall: 3, levels: [{ stone: 150, planks: 40 }, { stone: 250, planks: 60, coin: 60 }], per: { storage: 100 } },
      statues: { name: 'Statues of the founders', desc: 'Your name in stone on the square: +1 prestige a month on the world map per level.', hall: 2, levels: [{ stone: 200, coin: 100 }, { stone: 300, coin: 200, metal: 10 }, { stone: 400, coin: 350, metal: 25 }], per: { prestige: 1 } },
    },
  },
  festival: { coin: 40, food: 40, grievance: -15, everyDays: 30 },
  ages: { soldier: [0, 0, 0.15, 0.15, 0.3, 0.3], workshop: [0, 0.05, 0.05, 0.1, 0.15, 0.2], mana: [0, 0, 0, -0.05, -0.1, -0.15], workshopJobs: ['milling', 'baking', 'sawing', 'smelting', 'smithing'] },
  alliance: { helpShare: 0.35, helpCap: 12, studyBonus: 0.1, maxAllies: 3 },
  caravan: { minAmount: 40, maxAmount: 400, days: 12, priceMult: 1.4, lossChance: 0.12, lossShare: 0.5, maxOut: 2, places: ['the river towns', 'the southern ports', 'the hill holds', 'the great autumn fair', 'the capital', 'the salt road markets'], offerLow: 0.85, offerHigh: 1.2, waitDays: 2, waitRisk: 0.25, buySpend: 0.5, buyPriceMult: 0.7, roadEventChance: 0.5, detourDays: 2,
    trade: {
      startFleet: 1, maxFleet: 4, fleetCost: 60, fleetCostStep: 40, marketCap: 400, guardCost: 25, guardFactor: 0.35, wantBonus: 1.25,
      destinations: [
        { id: 'river', name: 'the river towns', days: 8, risk: 0.7, priceMult: 1.15, wants: ['grain', 'fish', 'planks'], sells: 'fish' },
        { id: 'hill', name: 'the hill holds', days: 10, risk: 1, priceMult: 1.3, wants: ['bread', 'tools', 'meat'], sells: 'ore' },
        { id: 'ports', name: 'the southern ports', days: 14, risk: 1.2, priceMult: 1.55, wants: ['metal', 'tools', 'horses'], sells: 'hide' },
        { id: 'fair', name: 'the great autumn fair', days: 12, risk: 0.9, priceMult: 1.4, wants: ['bread', 'herbs', 'essence'], sells: 'herbs' },
        { id: 'salt', name: 'the salt road markets', days: 16, risk: 1.5, priceMult: 1.8, wants: ['stone', 'metal', 'bone'], sells: 'bone' },
      ],
      /** Demand: each far market's price for each good drifts by up to +/- swing, and changes every weekDays days. */
      /** Route risk: the destination's own risk is multiplied by (1 + the sum of these). warAdd: you are at war with that village. denAdd: each live monster camp within denRange tiles of the road (the first routeLen tiles from your Hut toward the market, or the whole way to a neighbour), up to denMax camps. unrestAdd: extra per full 100 unrest above unrestFrom (unhappy drivers, poor guard). season: extra by season (spring, summer, autumn, winter). tollCost: coin for a toll card; tollChance: share of road cards that are a toll when travelling to a neighbour; stormDays: days a storm shelter costs. */
      /** Trade terms between villages. A pact (up to maxPacts): caravans there pay pactMult times more, roads are pactRisk (a share) safer, and each new order has pactOrderChance to come from a pact partner paying pactOrderBonus more. An embargo lasts embargoDays days, makes the embargoed village grudge (embargoGrievance), and blocks caravans both ways; each embargo on you cuts your chance of a new visiting trader by embargoTraderCut and of a new order by embargoOrderCut. maxPacts: most pacts a village can hold. */
      terms: { pactMult: 1.12, pactRisk: 0.3, pactOrderChance: 0.35, pactOrderBonus: 0.12, embargoDays: 40, embargoGrievance: 5, embargoTraderCut: 0.35, embargoOrderCut: 0.25, maxPacts: 3 },
      road: { warAdd: 2, denAdd: 0.35, denMax: 3, denRange: 6, routeLen: 30, unrestFrom: 40, unrestAdd: 1, season: [0.1, 0, 0.1, 0.35], tollCost: 12, tollChance: 0.3, stormDays: 2 },
      /** Trade reputation (-50..100): a safe caravan trip home gives homeRep, a robbed one costs robbedRep (orders: see orders.rep/lapseRep). Tiers, from the first at min rep: orders = extra open orders allowed, orderBonus = extra order reward share, traders = extra visiting traders, traderDiscount = better prices from visitors, fleet = extra caravan slots, guardDiscount = cheaper escorts. */
      hub: {
        homeRep: 2, robbedRep: 1,
        tiers: [
          { name: 'Unknown', min: -50, orders: 0, orderBonus: 0, traders: 0, traderDiscount: 0, fleet: 0, guardDiscount: 0 },
          { name: 'Peddler', min: 10, orders: 0, orderBonus: 0.03, traders: 0, traderDiscount: 0.02, fleet: 0, guardDiscount: 0.1 },
          { name: 'Merchant', min: 30, orders: 1, orderBonus: 0.06, traders: 1, traderDiscount: 0.04, fleet: 1, guardDiscount: 0.25 },
          { name: 'Trade hub', min: 60, orders: 2, orderBonus: 0.1, traders: 1, traderDiscount: 0.06, fleet: 2, guardDiscount: 0.4 },
        ],
      },
      demand: { swing: 0.25, weekDays: 7 },
      /** Purchase orders: with a Market, every everyDays days there is a chance (chance) of a new order, at most max open; due in days [min,max]; pays rewardMult [min,max] times the market price; amount [min,max]; rep gained when filled, lapseRep lost when it lapses; each repBonus per 10 rep adds to rewards (up to repBonusMax). */
      orders: { everyDays: 3, chance: 0.6, max: 4, days: [10, 25], rewardMult: [1.25, 1.7], amount: [30, 120], rep: 4, lapseRep: 3, repBonus: 0.01, repBonusMax: 0.2, issuers: ['the crown', 'the river towns', 'the hill holds', 'a travelling guild', 'the autumn fair'], goods: ['grain', 'fish', 'bread', 'planks', 'stone', 'metal', 'tools', 'meat', 'herbs', 'hide'] },
      /** Visiting traders: with a Market, one comes every everyDays days, stays stayDays, at most max at once. They sell cart goods (stock each) at sellMult of the market price and buy what they want (wantStock each) at buyMult. Your trade reputation lowers their prices by repDiscount per 10 rep (up to repDiscountMax). */
      /** Buy requests (your shopping list): up to max open at once, each minAmount-maxAmount goods, you give it days (min, max) days. Commission: feePct of the goods' price (at least feeMin coin), paid as goods arrive. A caravan sent to a far market pays the market's price (sellsMult times normal where it sells that good, otherwise otherMult) up front plus commission, and uses one caravan slot. Safe delivery gives deliverRep trade reputation, a failed or lapsed request costs failRep. keep: finished requests kept on the list. */
      buy: { max: 5, minAmount: 10, maxAmount: 200, days: [4, 30], feePct: 0.08, feeMin: 5, sellsMult: 0.8, otherMult: 1.15, deliverRep: 1, failRep: 1, keep: 4 },
      visiting: { everyDays: 6, stayDays: 4, max: 2, sellMult: 0.85, buyMult: 1.2, stock: 120, wantStock: 100, repDiscount: 0.01, repDiscountMax: 0.12,
        peoples: [
          { id: 'humans', name: 'Human pedlar', sells: ['grain', 'bread', 'tools'], buys: ['wood', 'hide', 'bone'] },
          { id: 'dwarves', name: 'Dwarf metalmonger', sells: ['metal', 'ore', 'tools'], buys: ['bread', 'herbs', 'meat'] },
          { id: 'elves', name: 'Elf herb-seller', sells: ['herbs', 'essence', 'planks'], buys: ['metal', 'meat', 'tools'] },
          { id: 'orcs', name: 'Orc hide-trader', sells: ['hide', 'bone', 'meat'], buys: ['tools', 'bread', 'metal'] },
          { id: 'halflings', name: 'Halfling grocer', sells: ['flour', 'bread', 'berries'], buys: ['horses', 'fish', 'hide'] },
        ] },
      /** Neighbour villages (the other villages in the world) as caravan destinations: days = baseDays + perTile * distance; they want 3 of the goods. Pact villages pay pactMult more. */
      hamlet: { baseDays: 4, perTile: 0.12, risk: 0.6, priceMult: 1.2, pactMult: 1.1, goods: ['grain', 'fish', 'bread', 'planks', 'stone', 'tools', 'meat', 'herbs', 'wood', 'hide', 'metal'] },
    } },
  schemes: {
    everyDays: 5,
    travelDays: 2,
    steal: { thieves: 2, chance: 0.65, perGuard: 0.07, withEnvoy: 0.15, minChance: 0.15, maxChance: 0.85, foodShare: 0.2, maxFood: 80 },
    rumours: { coin: 15, chance: 0.6, unrest: 10 },
    lure: { coin: 25, chance: 0.55, perRegard: 0.004, people: 2 },
    tribute: { powerRatio: 1.5 },
    feast: { grain: 30, coin: 10, regard: 10 },
    nightWatch: 0.3,
    caughtRegard: 25,
    regardDrift: 0.3,
    grudgeWar: -60,
    grudgeWarChance: 0.05,
  },
  goals: [
    { id: 'wood', text: 'Build a Woodcutter camp', hint: 'Build tab (B), Materials. Place it next to forest.', check: { kind: 'build', type: 'woodcutter', count: 1 }, reward: { stone: 10 } },
    { id: 'farms', text: 'Build 3 Fields', hint: 'Build tab, Food. Fields give most in autumn: start early.', check: { kind: 'build', type: 'farm', count: 3 }, reward: { grain: 20 } },
    { id: 'fish', text: 'Build a Fishing hut', hint: 'Build tab, Food. It must touch water. Fish all year, even in winter.', check: { kind: 'build', type: 'fishinghut', count: 1 }, reward: { wood: 15 } },
    { id: 'house', text: 'Build a House', hint: 'Build tab, Civic. More homes, more children.', check: { kind: 'build', type: 'house', count: 1 }, reward: { coin: 10 } },
    { id: 'tower', text: 'Build a Watchtower', hint: 'Build tab, Defence. It opens the Soldiers tab.', check: { kind: 'build', type: 'watchtower', count: 1 }, reward: { coin: 10 } },
    { id: 'squad', text: 'Raise a squad of 5 soldiers', hint: 'Soldiers tab (S): press + five times.', check: { kind: 'soldiers', count: 5 }, reward: { tools: 2 } },
    { id: 'pop25', text: 'Grow to 25 people', hint: 'Houses and plenty of food: people have children when food is plentiful.', check: { kind: 'pop', count: 25 }, reward: { coin: 20 } },
    { id: 'den', text: 'Clear a monster den', hint: 'Select a squad, then right-click a den on the map.', check: { kind: 'den' }, reward: { coin: 30 } },
    { id: 'granary', text: 'Store 150 food for winter', hint: 'Build a Granary (Food) and keep farming. Winter starts on day 91.', check: { kind: 'food', amount: 150 }, reward: { coin: 15 } },
    { id: 'hall2', text: 'Upgrade to a Village hall', hint: 'Town tab (T): needs 25 people, wood, stone and a little coin.', check: { kind: 'hall', level: 2 }, reward: { planks: 15 } },
    { id: 'gift', text: 'Send an envoy or a gift to another village', hint: 'Diplomacy tab (D): pick a village, then send an envoy or goods.', check: { kind: 'gift' }, reward: { grain: 15 } },
    { id: 'winter', text: 'Live through your first winter', hint: 'Fishing and stored food carry you to spring (day 121).', check: { kind: 'winter' }, reward: { coin: 40 } },
    { id: 'study', text: 'Finish a study', hint: 'Build a School (Civic), put Scholars in it (People, Crafting), pick a study (Town tab).', check: { kind: 'study', count: 1 }, reward: { coin: 20 } },
    { id: 'pact', text: 'Make an alliance with another village', hint: 'Diplomacy tab (D): offer an alliance. Allies send riders against raids and study faster together.', check: { kind: 'pact' }, reward: { coin: 20 } },
    { id: 'spell', text: 'Cast a spell', hint: 'Build a Shrine, put Mystics in it, then cast from the Town tab.', check: { kind: 'spell' }, reward: { herbs: 10 } },
    { id: 'upgrade', text: 'Upgrade a workplace', hint: 'Click a Field, woodcutter or workshop on the map and press Upgrade.', check: { kind: 'upgrade' }, reward: { coin: 20 } },
    { id: 'pop40', text: 'Grow to 40 people', hint: 'More houses, bread and a steady food supply.', check: { kind: 'pop', count: 40 }, reward: { coin: 40 } },
    { id: 'hamlet', text: 'Have two allies', hint: 'Diplomacy tab (D): offer alliances to more villages.', check: { kind: 'hamlets', count: 2 }, reward: { coin: 50 } },
    { id: 'hall3', text: 'Upgrade to a Town hall', hint: 'Town tab: 40 people, planks, stone, coin and tools.', check: { kind: 'hall', level: 3 }, reward: { metal: 10 } },
    { id: 'hamlets3', text: 'Have three allies', hint: 'Diplomacy tab (D): three is the most a village can have.', check: { kind: 'hamlets', count: 3 }, reward: { coin: 100 } },
    { id: 'hall4', text: 'Build a Keep', hint: 'Town tab: 60 people and a great deal of stone. The crown will notice you.', check: { kind: 'hall', level: 4 }, reward: { coin: 150 } },
  ],
  hamlets: {
    /** CHANGED 3 -> 0 (0.2): no more made-up small villages; every neighbour is a real village (a computer one if no player). */
    count: 0,
    minDistance: 14,
    maxDistance: 26,
    pop: [8, 18],
    menShare: 0.3,
    names: ['Oakmere', 'Brackenford', 'Thornby', 'Willowdene', 'Ashcombe', 'Fernhollow', 'Millbrook', 'Stonecross', 'Hazelwick', 'Redmoor', 'Elmstead', 'Barrowby', 'Coldwater', 'Heathfield', 'Larkspur', 'Pebblewick', 'Rookhurst', 'Sedgeley', 'Wrenhall', 'Yarrowby'],
    gift: { coin: 5, grain: 15, opinion: 12, everyDays: 4 },
    /** Asking a friendly neighbour for food in hard times: grain per person of theirs, and what it costs in goodwill. */
    aid: { grainPerPop: 2.5, opinion: 20, minOpinion: 0, everyDays: 20 },
    pactOpinion: 25,
    pactCoinPerPop: 0.06,
    inviteOpinion: 60,
    inviteHall: 2,
    invitePopRatio: 1.5,
    yoursFoodPerPop: 0.15,
    yoursCoinPerPop: 0.1,
    drift: 0.4,
    growPerDay: 0.03,
    defencePerMan: 2,
    conquestUnrest: 6,
    conquestOpinion: 30,
  },
  villageWar: { sackCooldownDays: 5, lootPerSoldier: 15, coinShare: 0.25, goodsShare: 0.12, chaseRadius: 8, botDeclareFromDay: 40, botDeclareChance: 0.01, botDeclareRatio: 2, botAttackRatio: 1.3, botPeaceDays: 12, warUnrest: 2, deathShare: 0.35,
    /** Right-click an enemy building (not the hall) with a squad selected to raid it: 90 ticks next to it with no enemy squad within 4 tiles, then they carry off 20% of what it holds and set it alight. */
    raidTicks: 90, raidRange: 2.5, raidGuard: 4, raidShare: 0.2,
    /** A squad standing still blocks a 3-tile band: enemies passing must fight it first (hold bridges, gaps between buildings and forest edges). */
    holdRadius: 3,
    /** War score from -100 to 100 (shown in Diplomacy; peace deals will use it). */
    scorePerKill: 3, scorePerSack: 30, scorePerRaid: 10,
    botRaidChance: 0.2, botRaidRatio: 0.9,
    /** Peace deals (Diplomacy tab): 2 coin per point of war score; a white peace only if they lead by 15 or less; a war score of 60 to take over a computer village whole; 20 days of truce after any peace. */
    peaceCoinPerScore: 2, peaceWhiteMax: 15, takeoverScore: 60, truceDays: 20, reparationsPerDay: 3, reparationsScore: 15, embargoScore: 12, pactScore: 8, humiliateGrievance: 10, humiliateScore: 10 },
  troops: {
    gear: {
      club: { name: 'Club', slot: 'weapon', attack: 0, defence: 0, reach: 1.5, cost: {}, desc: 'A stout stick. Free, and every soldier has one.' },
      spear: { name: 'Spear', slot: 'weapon', attack: 0.2, defence: 0.05, reach: 2.2, cost: { wood: 1, metal: 1 }, desc: 'Cheap and steady: keeps foes at a distance.' },
      axe: { name: 'Axe', slot: 'weapon', attack: 0.3, defence: 0, reach: 1.5, cost: { wood: 1, metal: 1, tools: 1 }, needs: 'smithy', desc: 'Hits hard, guards nothing.' },
      sword: { name: 'Sword', slot: 'weapon', attack: 0.45, defence: 0.05, reach: 1.6, cost: { metal: 3 }, needs: 'smithy', desc: 'The best hand weapon. Costly metal.' },
      bow: { name: 'Bow', slot: 'weapon', attack: 0.15, defence: 0, ranged: true, reach: 4, cost: { wood: 2, planks: 1 }, desc: 'Strikes from a distance: archers hit before the enemy reaches them.' },
      crossbow: { name: 'Crossbow', slot: 'weapon', attack: 0.35, defence: 0, ranged: true, reach: 5, cost: { planks: 2, metal: 1 }, needs: 'smithy', desc: 'Slow but deadly at a distance.' },
      tools: { name: 'Tools', slot: 'tool', attack: 0, defence: 0, cost: { metal: 1, wood: 1 }, needs: 'smithy', desc: 'A worker\'s tools. Better tiers speed work more and last longer.' },
      dagger: { name: 'Dagger', slot: 'weapon', attack: 0.1, defence: 0, reach: 1.1, cost: { metal: 1 }, needs: 'smithy', desc: 'Short and quick. Cheap metal, little reach.' },
      mace: { name: 'Mace', slot: 'weapon', attack: 0.35, defence: 0.02, reach: 1.5, cost: { wood: 1, metal: 2 }, needs: 'smithy', desc: 'A flanged head that cracks armour.' },
      halberd: { name: 'Halberd', slot: 'weapon', attack: 0.4, defence: 0.05, reach: 2.8, cost: { wood: 2, metal: 3 }, needs: 'barracks', desc: 'Polearm: the longest melee reach, hits over a shield wall.' },
      sling: { name: 'Sling', slot: 'weapon', attack: 0.08, defence: 0, ranged: true, reach: 3, cost: { hide: 1 }, desc: 'A strap and a stone. Short range, free to make.' },
      longbow: { name: 'Longbow', slot: 'weapon', attack: 0.25, defence: 0, ranged: true, reach: 5.5, cost: { wood: 2, planks: 2 }, needs: 'barracks', desc: 'The longest shot, in trained hands.' },
      padded: { name: 'Padded coat', slot: 'armour', attack: 0, defence: 0.12, cost: { hide: 2 }, desc: 'Layers of hide and cloth.' },
      mail: { name: 'Mail shirt', slot: 'armour', attack: 0, defence: 0.25, cost: { metal: 3 }, needs: 'smithy', desc: 'Rings of iron. Good against cuts.' },
      plate: { name: 'Plate', slot: 'armour', attack: 0, defence: 0.4, cost: { metal: 6, coin: 10 }, needs: 'barracks', desc: 'Heavy plates over mail. The best armour.' },
      buckler: { name: 'Wooden shield', slot: 'shield', attack: 0, defence: 0.08, cost: { planks: 1 }, desc: 'Planks and a handle.' },
      tower: { name: 'Tower shield', slot: 'shield', attack: 0, defence: 0.22, cost: { planks: 2, metal: 2 }, needs: 'barracks', desc: 'A wall you carry.' },
      kite: { name: 'Iron-rimmed shield', slot: 'shield', attack: 0, defence: 0.15, cost: { planks: 1, metal: 1 }, needs: 'smithy', desc: 'Covers most of the body.' },
    },
    ranks: [
      { name: 'Recruit', xp: 0, power: 1, cost: 0 },
      { name: 'Soldier', xp: 30, power: 1.15, cost: 5 },
      { name: 'Veteran', xp: 100, power: 1.35, cost: 15 },
      { name: 'Elite', xp: 250, power: 1.6, cost: 35 },
    ],
    xpPerFightTick: 0.1,
    xpForWin: 15,
    xpPerDrillDay: 2,
    drillCap: 1,
    tiers: [
      { id: 'crude', name: 'Crude', stat: 0.8, mat: 0.7, value: 0.6, durability: 0.7, minRank: 0, minSmithy: 1, minSkill: 0, craftable: true },
      { id: 'standard', name: 'Standard', stat: 1, mat: 1, value: 1, durability: 1, minRank: 0, minSmithy: 1, minSkill: 0, craftable: true },
      { id: 'fine', name: 'Fine', stat: 1.25, mat: 1.6, value: 2, durability: 1.3, minRank: 1, minSmithy: 2, minSkill: 30, craftable: true },
      { id: 'masterwork', name: 'Masterwork', stat: 1.6, mat: 2.5, value: 4, durability: 1.7, minRank: 2, minSmithy: 3, minSkill: 65, craftable: true },
      { id: 'relic', name: 'Relic', stat: 2.2, mat: 4, value: 10, durability: 2.5, minRank: 3, minSmithy: 3, minSkill: 100, craftable: false },
    ],
    smithing: { rankPenalty: 0.2, dwarfSkillBonus: 25, dwarfUpgradeChance: 0.15, dwarvenToolMinTier: 2, dwarvenToolMult: 1.5, maxOrders: 5, maxQty: 50, sellShare: 0.8 },
    wear: { perHp: 30, weaponShare: 0.5, conditionPenalty: 0.4, toolWornDur: 20, repairMat: 0.5, repairCoin: 0.2, autoBelow: 50, loot: { winnerShare: 0.7, recoverShare: 0.5, lootWear: 25, sackShare: 0.25, raidShare: 0.1 }, trade: { stock: 2, maxTier: 3, buyMult: 1.5 } },
    training: {
      stats: {
        strength: { name: 'Strength', perLevel: 0.06, desc: 'Harder blows in every fight.' },
        health: { name: 'Health', perLevel: 0.1, desc: 'Takes fewer wounds from the same blows.' },
        initiative: { name: 'Initiative', perLevel: 0.12, desc: 'First to strike: charges hit harder.' },
        morale: { name: 'Morale', perLevel: 0.12, desc: 'The squad loses heart more slowly and rallies sooner.' },
        speed: { name: 'Movement speed', perLevel: 0.05, desc: 'The squad marches faster.' },
        sight: { name: 'Viewing range', perLevel: 0.15, desc: 'The squad sees further through the fog.' },
        skill: { name: 'Weapon skill', perLevel: 0.07, desc: 'Gear works better; fine gear needs less rank.' },
      },
      levelPoints: [10, 25, 45, 70, 100],
      drillPoints: 1.5,
      barracksBonus: 0.4,
      coinPerLevel: 6,
      sightTilesPerUnit: 8,
    },
    upkeep: { coinBase: 0.04, coinPerRank: 0.06, coinPerLoad: 0.12, coinPerTrainLevel: 0.02, mealsBase: 0, mealsPerRank: 0.03, mealsPerLoad: 0.06 },
    forgeLevels: 3,
    forgeBonus: 0.15,
    forgeCost: { metal: 4, coin: 15 },
    maxDesigns: 6,
    designs: [
      { name: 'Spearmen', weapon: 'spear', armour: 'padded', shield: 'buckler' },
      { name: 'Archers', weapon: 'bow', armour: 'padded', shield: '' },
      { name: 'Swordsmen', weapon: 'sword', armour: 'mail', shield: 'kite' },
    ],
  },
  squads: {
    size: 5,
    ticksPerTile: 2,
    guardRadius: 12,
    defendRadius: 4,
    scoutRadius: 8,
    healPerDay: 0.15,
    healerHealPerDay: 0.4,
    fitHp: 0.3,
    battle: { foePower: 4, maxFoes: 8, reach: 1.5, aggro: 6, leash: 10, foeTicksPerTile: 4, evenFightTicks: 360, woundShare: 0.55, giveUpTicks: 600 },
    /** Soldiers fight one by one from their place in the formation: each may step this many tiles off his slot to reach a foe (archers step up to shoot). */
    engage: { step: 0.75 },
    /**
     * Blow by blow: every soldier and monster swings on his own rhythm (raise 0.6 s, land, recover 1 s),
     * some blows miss, some land heavy, shields catch some, and blows shove (a big monster sends men flying).
     * Picked from 21 rule sets run in packages/sim/harness/brawl.ts. on=false: the old steady drip of damage.
     */
    brawl: { on: true, windup: 6, recover: 10, jitter: 3, miss: 0.16, crit: 0.12, critMult: 2, spread: 0.45, knock: 14, maxKnock: 1, spring: 0.06, stagger: 0.04, block: 0.25, blockMult: 0.25, cover: 0.4, coverReach: 1, room: 0.6, showTicks: 20 },
    /** Positioning in live fights: where you stand and which way you face matter. */
    tactics: {
      /** Blows from the side do 1.5x, from behind 2x: pin the enemy with one squad, hit it from the side with another. */
      flank: 1.5,
      rear: 2,
      /** A squad that runs at least 3 tiles into the enemy charges: 60 ticks' worth of blows at once and the enemy is knocked down. */
      chargeTiles: 3,
      chargeTicks: 60,
      stunTicks: 25,
      /** Radians per tick a squad turns toward a new enemy (about a quarter turn per second). */
      turnRate: 0.15,
      /** Fighting spirit: lost when hurt (more from the side and back) and when soldiers fall; a squad at 0.2 breaks and runs home for 240 ticks. */
      moraleHit: 1.6,
      moraleDeath: 0.15,
      routAt: 0.2,
      routTicks: 240,
      rallyPerTick: 0.002,
      /** Monsters lose heart too: when hurt and when their pack mates fall; at 0.15 they run and are gone after 60 ticks. */
      foeMoraleHit: 0.9,
      foeMoraleDeath: 0.12,
      foeBreakAt: 0.15,
      fleeTicks: 60,
      /** Archers caught in melee take 1.3x damage: keep a line in front of them. */
      meleeOnArchers: 1.3,
      /** How long a blow stays on screen (ticks). */
      hitShowTicks: 30,
      formations: {
        line: { name: 'Line', help: 'Plain battle line. Turns to face enemies by itself. Good all round.', attack: 1, taken: 1, front: 1, ranged: 1, speed: 1, charge: 1, turns: true },
        shieldwall: { name: 'Shield wall', help: 'Tight wall of shields: takes half damage from the front and from arrows, hits softer, walks at half speed, cannot charge, and holds the way you face it (weak from the side and back).', attack: 0.75, taken: 1.1, front: 0.5, ranged: 0.6, speed: 2, charge: 0, turns: false },
        loose: { name: 'Loose', help: 'Spread out: arrows mostly miss, but melee hurts more.', attack: 0.9, taken: 1.2, front: 1.2, ranged: 0.45, speed: 1, charge: 0.6, turns: true },
        wedge: { name: 'Wedge', help: 'Pointed charge: the hardest charge and harder blows, but exposed.', attack: 1.15, taken: 1.2, front: 1.1, ranged: 1.1, speed: 1, charge: 1.7, turns: true },
      },
      /** Woods slow soldiers and hide them from arrows but break up charges; rocky ground is slow and gives the side standing on it the upper hand. */
      terrain: {
        forest: { name: 'Woods', move: 1.5, taken: 1, rangedTaken: 0.6, charge: 0.4 },
        rock: { name: 'Rocky ground', move: 1.3, taken: 0.85, rangedTaken: 0.85, charge: 0.7 },
      },
    },
    /** Combat roles from gear: spears brace against charges, shields stop arrows, axes/maces/swords break shield walls, archers need a clear line, skirmishers strike and step back. */
    roles: {
      weapons: { spear: 'spear', halberd: 'spear', axe: 'breaker', mace: 'breaker', sword: 'breaker', bow: 'archer', crossbow: 'archer', longbow: 'archer', sling: 'skirmisher', dagger: 'skirmisher' },
      names: {
        spear: { name: 'Spearman', help: 'Braces against charges: a charge into spears standing still and facing it barely lands.' },
        breaker: { name: 'Breaker', help: 'Axe, mace or sword: hits a shield wall 1.4x as hard.' },
        archer: { name: 'Archer', help: 'Shoots from afar, but only half as well when his own side stands in the way.' },
        skirmisher: { name: 'Skirmisher', help: 'Light and quick: good in the skirmish stance, striking and stepping back.' },
        fighter: { name: 'Fighter', help: 'A plain fighter with no special trick.' },
      },
      /** A shield takes 40% off arrows and shots from the front. */
      shieldArrows: 0.6,
      /** A charge into braced spears lands only 35% of its run-in damage. */
      braceCharge: 0.35,
      breakWall: 1.4,
      blockedShot: 0.5,
      lineWidth: 0.35,
    },
    /** Stances: how a squad fights. Hold is the plain default; press goes after the enemy; skirmish keeps its distance; fall back leaves (enemies in reach get a free blow unless another squad covers); rally gets spirit back. */
    stances: {
      defs: {
        hold: { name: 'Hold', help: 'Stand where you are put and fight whoever comes. No change to damage.', attack: 1, taken: 1 },
        press: { name: 'Press', help: 'Go after the enemy by yourselves and hit harder (1.15x), but take a little more (1.1x).', attack: 1.15, taken: 1.1 },
        skirmish: { name: 'Skirmish', help: 'Strike and step back when melee enemies come close. Best for archers and skirmishers.', attack: 0.9, taken: 1 },
        fallback: { name: 'Fall back', help: 'Leave the fight and walk back to your post. Enemies in reach get a free blow unless another squad stands close to cover you.', attack: 0, taken: 1.1 },
        rally: { name: 'Rally', help: 'Stop and steady the soldiers: spirit comes back fast, even in a fight, but they fight poorly. Can stop a rout early if no enemy is close.', attack: 0.7, taken: 1.15 },
      },
      pressRange: 8,
      keepAway: 2.5,
      freeBlowTicks: 30,
      coverRadius: 4,
      rallyPerTick: 0.006,
      rallyClear: 5,
    },
    /** Special moves: each needs a kind of soldier in the squad and has a wait before it can be used again. */
    moves: {
      volley: { name: 'Volley', help: 'Archers loose together: their shots do 3x for a few seconds.', needs: 'archer', cooldown: 400, ticks: 20, mult: 3 },
      brace: { name: 'Brace', help: 'Shields and spears set: the squad takes 40% less and charges into it barely land. Moving it ends the brace.', needs: 'shield', cooldown: 360, ticks: 80, mult: 0.6 },
      charge: { name: 'Charge', help: 'Run at them: the next blow this squad lands is a charge, without the run-in.', needs: 'melee', cooldown: 480, ticks: 60, mult: 1 },
    },
  },
};

/** A fresh, editable copy of the default config. */
export function defaultConfig(): GameConfig {
  return JSON.parse(JSON.stringify(DEFAULT_CONFIG)) as GameConfig;
}

export const resourceIds = (c: GameConfig): string[] => Object.keys(c.resources);
export const jobIds = (c: GameConfig): string[] => Object.keys(c.jobs);
export const edibleIds = (c: GameConfig): string[] => resourceIds(c).filter((r) => c.resources[r]!.nourishment > 0);

/** A building that burns easily: built with more wood than stone. */
export const isFlammable = (c: GameConfig, type: string): boolean => {
  const cost = c.buildings[type]?.cost ?? {};
  return type !== 'hut' && (cost.wood ?? 0) + (cost.planks ?? 0) > (cost.stone ?? 0);
};
