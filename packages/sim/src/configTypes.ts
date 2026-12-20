// The shapes (TypeScript types) of the village config. The values are in ./config.ts,
// which re-exports everything here, so import from './config' as before.
import type { PeoplesConfig } from './content/peoples';

export type TerrainName = 'grass' | 'forest' | 'rock' | 'water';
/** Where a building must be: near forest/rock, or next to water. */
export type NearbyRule = 'forest' | 'rock' | 'water' | null;
export type SeasonCurve = 'farm' | 'fish' | 'forage' | null;
export type StorageClass = 'food' | 'goods' | 'none';

/**
 * Trade pop-up: the Market's own storage and caravans with a chosen destination.
 * startFleet: caravans you own when the first Market is built; maxFleet / fleetCost(+fleetCostStep each): buying more.
 * marketCap: most of one good the Market store holds. guardCost: coin for an escort; guardFactor: shrinks the loss chance (escorted).
 * wantBonus: price boost where a destination wants the good. destinations: days = whole trip, risk = x loss chance, priceMult = pay vs home price,
 * wants = goods they pay extra for, sells = the good they sell cheaply (brought home).
 */
export interface HubTier { name: string; min: number; orders: number; orderBonus: number; traders: number; traderDiscount: number; fleet: number; guardDiscount: number }
export interface CaravanTradeConfig {
  /** Trade reputation tiers and what earns/loses reputation (see config.ts caravan.trade.hub). */
  hub: { homeRep: number; robbedRep: number; tiers: HubTier[] };
  startFleet: number; maxFleet: number; fleetCost: number; fleetCostStep: number; marketCap: number; guardCost: number; guardFactor: number; wantBonus: number;
  destinations: { id: string; name: string; days: number; risk: number; priceMult: number; wants: string[]; sells: string }[];
  /** Demand swings, purchase orders, visiting traders and neighbour villages as destinations (see config.ts caravan.trade). */
  demand: { swing: number; weekDays: number };
  orders: { everyDays: number; chance: number; max: number; days: [number, number]; rewardMult: [number, number]; amount: [number, number]; rep: number; lapseRep: number; repBonus: number; repBonusMax: number; issuers: string[]; goods: string[] };
  visiting: { everyDays: number; stayDays: number; max: number; sellMult: number; buyMult: number; stock: number; wantStock: number; repDiscount: number; repDiscountMax: number; peoples: { id: string; name: string; sells: string[]; buys: string[] }[] };
  buy: { max: number; minAmount: number; maxAmount: number; days: [number, number]; feePct: number; feeMin: number; sellsMult: number; otherMult: number; deliverRep: number; failRep: number; keep: number };
  hamlet: { baseDays: number; perTile: number; risk: number; priceMult: number; pactMult: number; goods: string[] };
  /** Route risk (see config.ts caravan.trade.road). */
  terms: { pactMult: number; pactRisk: number; pactOrderChance: number; pactOrderBonus: number; embargoDays: number; embargoGrievance: number; embargoTraderCut: number; embargoOrderCut: number; maxPacts: number };
  road: { warAdd: number; denAdd: number; denMax: number; denRange: number; routeLen: number; unrestFrom: number; unrestAdd: number; season: number[]; tollCost: number; tollChance: number; stormDays: number };
}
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
  /** A duty, not production: workers stand at a building of this job (Healer staff, guards). */
  duty?: boolean;
  /** Soldiers: controlled as squads by the player, not placed at workplaces. */
  soldier?: boolean;
}

export interface BuildingDef {
  name: string;
  group: 'Food' | 'Materials' | 'Industry' | 'Civic' | 'Defence';
  /** Built buildings needed before this one can be built (any one of them unlocks it). Empty = available from the start. */
  requires: string[];
  /** Town hall level needed to build it (1 = from the start). */
  hall?: number;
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
  /** Total housing at level 1, 2, 3... for homes that can be upgraded (a denser home on the same tile; upkeep per level is in growth.upgrade.maintenance). */
  housingLevels?: number[];
  /** Extra storage per storage class. */
  storage: Partial<Record<StorageClass, number>>;
  /** Coin per game day. */
  upkeep: number;
  needsNearby: NearbyRule;
  placeable: boolean;
  /** Footprint: it covers size x size tiles. Its door is the bottom-middle tile. */
  size: number;
  /** Added to the village's defence against raids while built. */
  defence: number;
  /** Warns of raids early: fewer people are caught outside. */
  earlyWarning: boolean;
  /** Sick villagers a built one can treat at once. */
  treats: number;
  /** Multiplies the chance of fire in the village while built (a Well lowers it). */
  fireRisk: number;
  /** Multiplies the chance of falling sick while built. */
  sicknessRisk: number;
  /** Unrest change while built (negative calms people). */
  unrest?: number;
  /** Prestige on the world map each month while built. */
  prestige?: number;
  /** Only villages founded by these peoples can build it (their own special building). */
  people?: string[];
  /** A study (growth.research id) the School must finish before it can be built. */
  research?: string;
  /** Highest upgrade level for this building (default growth.upgrade.maxLevel). */
  maxLevel?: number;
  /** Extra goods made alongside each unit of output (e.g. hides from cattle), straight into the store. */
  byproduct?: Record<string, number>;
}

/**
 * One candidate in a dynamic follow-up pool. When the choice is made, every candidate is weighed against the village
 * as it is NOW and one is picked in proportion (the story may also end: an empty `event`). Weight = `weight`
 * + bonuses below, never below zero. Flags are how earlier choices in the chain are remembered.
 */
export interface ChainPick {
  /** Follow-up event id (usually chainOnly). Empty = the story ends here. */
  event: string;
  weight: number;
  /** Not a candidate unless all these flags are set / none of these are set. */
  flags?: string[];
  notFlags?: string[];
  /** Only in these seasons (0 spring .. 3 winter), and a weight bonus per season. */
  seasons?: number[];
  seasonBonus?: [number, number, number, number];
  /** Weight added per point of lingering unrest, per guard on duty, and per 100 of a stock (resource id). */
  perUnrest?: number;
  perGuard?: number;
  perStock?: Record<string, number>;
  /** Weight multiplier when the village was founded by this people (traits of the folk). */
  peopleMult?: Record<string, number>;
  /** Weight added when a flag is set (an earlier choice made this likelier). */
  flagBonus?: Record<string, number>;
}

/** What choosing an event option does. Negative resources are losses (never below zero, except coin). */
export interface EventEffects {
  resources?: Record<string, number>;
  /** Gear items put straight into the armoury (type, quality tier, how many, wear left 0..100). */
  gear?: { type: string; tier: number; qty?: number; dur?: number }[];
  /** Lose this share of each resource. Keys '*food' and '*goods' mean every resource of that storage class. */
  loseShare?: Record<string, number>;
  /** Added to lingering unrest (negative calms people). */
  unrest?: number;
  /** Flags to set, with how many days they last (0 = for good). */
  setFlags?: Record<string, number>;
  clearFlags?: string[];
  /** Another event that will follow after some days (a chain). With `or`, the other event comes instead with that chance. It keeps the card's village or caravan. */
  followUp?: { event: string; inDays: number; or?: { event: string; chance: number }; pool?: ChainPick[] };
  /** For cards about another village: an event card that the OTHER village gets (about you), after some days. */
  theirEvent?: { event: string; inDays: number };
  /** For cards about another village: change what they think of you. */
  regard?: number;
  /** For cards about another village: take ctx.n of this good from them (capped by what they have). */
  takeN?: string;
  /** For cards about another village: they lose ctx.n of this good, and you do not get it. */
  theirLossN?: string;
  /** For cards about another village: goods they get from you (paid by the option's cost), and people they lose (or gain, if negative). */
  giveThem?: Record<string, number>;
  theirVillagers?: number;
  /** For cards about another village: lingering unrest added to them. */
  theirUnrest?: number;
  /** For cards about another village: declare war on them. */
  war?: boolean;
  /** For cards about another village: your envoy may stay there this many days for free. */
  envoyDays?: number;
  /** For cards about another village: what you think of them (computer villages act on it). */
  myRegard?: number;
  /** For cards about another village: they lose this share of each resource (keys like loseShare). */
  theirLoseShare?: Record<string, number>;
  /** For cards about another village: start a scheme against them (pays its cost as usual). */
  scheme?: 'steal' | 'rumours' | 'lure' | 'tribute' | 'feast';
  /** For caravan cards: what the caravan does. */
  caravan?: 'sell' | 'wait' | 'trade' | 'turnBack' | 'press' | 'guards' | 'detour' | 'toll' | 'shelter';
  /** For computer villages deciding: giving in to a stronger village (they pick it when the other side is clearly stronger). */
  yields?: boolean;
  /** People who join (+) or leave (-). */
  villagers?: number;
  /** People who fall sick, and sick people cured. */
  sicken?: number;
  cure?: number;
  /** Random buildings damaged (never the hut). */
  damage?: number;
  /** Added to the threat of the realm's monster dens. */
  threat?: number;
  /** Share of food and goods stolen, made smaller by guards. */
  steal?: number;
  /** A band of another people joins (count may be a range filled at random). */
  joinPeople?: { people: string; sub?: string; count: number };
  /** A pack of animals turns up near the village and your nearest free squad goes after it (needs a squad with fit soldiers). */
  hunt?: { kind: string; count: number; power: number };
  /** Only on cave events (EventDef.cave): what this choice does to the expedition waiting at the next stage. */
  cave?: CaveEffect;
}

/** What a cave choice changes about the rest of the expedition. Multipliers stack; "next" only touches the very next fight. */
export interface CaveOutcome {
  /** Log line: what happened down there. */
  text: string;
  /** Strength of the next fight times this (below 1: they are caught off guard). */
  next?: number;
  /** Strength of the cave's boss times this. */
  boss?: number;
  /** Skip the next fight altogether (never the boss). */
  skip?: boolean;
  /** Share of the party's health lost right now (spread over the fit soldiers; the unlucky may die). */
  wounds?: number;
  /** Loot at the bottom times this, and extra relics found there. */
  loot?: number;
  relics?: number;
  /** Ordinary event effects on the village (coin, people, unrest...). */
  effects?: EventEffects;
}

/** A cave choice. With a check, the party's strength decides which outcome happens; without, "ok" always does. */
export interface CaveEffect {
  /** Shown on the button: what this choice is good for (no numbers: it depends on the party). */
  hint: string;
  /**
   * Chance of "ok" = base + edge x (party power / next fight's strength - 1) + ranged x (share of archers) + spare x (soldiers above the minimum).
   * Kept between 5% and 95%.
   */
  check?: { base: number; edge?: number; ranged?: number; spare?: number };
  ok: CaveOutcome;
  bad?: CaveOutcome;
}

export interface EventOption {
  label: string;
  /** Log line when chosen. */
  result: string;
  /** Must be paid to pick this option. */
  cost?: Record<string, number>;
  effects: EventEffects;
  /** The safe default: chosen automatically when nobody decides in time. Exactly one per event, always free. */
  safe?: boolean;
}

export interface EventDef {
  /** Cave expedition events: they come up between the stages of a cave (never at random), only in these cave tiers (1 Lair, 2 Cave, 3 Deep warren). */
  cave?: { tiers: number[]; /** true: only before the boss. false/missing: only before ordinary stages. */ boss?: boolean };
  title: string;
  text: string;
  /** Relative chance among the events that can happen today. */
  weight: number;
  trigger: {
    /** Season indexes (0 spring .. 3 winter). */
    seasons?: number[];
    minPop?: number;
    maxPop?: number;
    /** Built buildings needed (all of them). */
    buildings?: string[];
    minUnrest?: number;
    maxUnrest?: number;
    /** Flags that must be set / must not be set. */
    flags?: string[];
    notFlags?: string[];
    minDay?: number;
    /** Only when someone is sick. */
    sick?: boolean;
    /** Never rolled at random: only arrives as a follow-up. */
    chainOnly?: boolean;
    /** At most once per realm. */
    once?: boolean;
    /** Only villages founded by one of these peoples. */
    people?: string[];
    /** Only villages on land of one of these faiths (world map religion ids). */
    faiths?: string[];
    /** Only from this age of the world on (index into the world map's ages). */
    minAge?: number;
    /** Only for migrant bands: rolled more often when the realm is near this terrain. */
    nearTerrain?: string;
  };
  /** Weight multipliers: per flammable (wood-built) building, and when a building type is built. */
  weightMods?: { perFlammable?: number; ifBuilt?: Record<string, number> };
  /** Shown on the map where it happens. */
  incident?: 'fire' | 'storm';
  options: EventOption[];
}

export interface DenKind {
  name: string;
  /** Monsters' name in log lines. */
  monsters: string;
  terrain: TerrainName | 'shore';
  /** Drops per point of raid or den strength. */
  drops: Record<string, number>;
  /** The master waiting at the bottom of an expedition. */
  boss: string;
  /** What the den becomes once cleared for good: a site that yields goods every day (multiplied by the tier's siteMult). */
  site: { name: string; desc: string; perDay: Record<string, number> };
  /** How the camp lives: who stays and who goes out, and when (hours 0-23; from > to wraps past midnight). */
  camp: DenCampKind;
  /** Set for camps that turn up later instead of at the start: not before this day, and only near villages of at least minPop people. */
  arrives?: { day: number; minPop: number };
}

export interface DenCampKind {
  /** Share of the occupants in each role, in order; the rest go out (outRole). */
  home: { role: 'young' | 'guard' | 'sentry' | 'chief'; share: number }[];
  /** The role that walks the route while out. */
  outRole: 'hunter' | 'patrol';
  /** Hours the out-goers are away. */
  outFrom: number;
  outTo: number;
  /** Hours the home occupants sleep (drawn lying down; they still fight if attacked). */
  sleepFrom: number;
  sleepTo: number;
  /** How far from the den the out-goers roam (tiles). */
  radius: number;
  /** Out-goers rob trader carts they come within this many tiles of (0 = never). */
  robRange: number;
  /** Names given to occupants (picked by a hash, no random draws). */
  names: string[];
  /** What the out-goers are doing, for the den card ("out hunting"). */
  outText: string;
}

/** One cave tier (index 0 = tier 1). Expeditions go down `stages` fights in a row; the last holds the boss. */
export interface CaveTier {
  name: string;
  /** Monster strength multiplier for this tier's expedition stages (driving the surface monsters off is the same for every tier). */
  strength: number;
  /** Raids from a den of this tier are this many times stronger. */
  raidMult: number;
  /** Expeditions count the den's threat as at least this (a calm deep cave is still full of monsters). */
  minThreat: number;
  /** Fights in a row down the cave; each deeper one is stageGrowth stronger than the one above. */
  stages: number;
  stageGrowth: number;
  /** Share of the last stage's strength in the boss alone. */
  bossShare: number;
  /** Fit soldiers in free squads needed to set out. */
  minSoldiers: number;
  /** Paid up front when the expedition sets out (lost if it fails). "food" means any food, by nourishment. */
  supplies: Record<string, number>;
  /** Loot on clearing, on top of the monsters' drops. */
  loot: Record<string, number>;
  /** The site's daily yield is multiplied by this. */
  siteMult: number;
  /** Relics found on clearing (each: +relicPower soldier power for good). */
  relics: number;
  /** Monsters retake one cleared stage every this many days (when no expedition is under way). */
  regrowDays: number;
}

export interface ResearchDef {
  name: string;
  desc: string;
  /** Study points needed (Scholars at a School make about 1 a day each). */
  cost: number;
  hall: number;
  requires: string[];
  effects: { jobOutput?: Record<string, number>; tax?: number; mana?: number; storage?: number; intel?: number;
    /** Extra carry per trip for food (farms, fishing, foraging, hunting): 1 = double. Fewer walks to storage, same output per day. */
    carryFood?: number };
  /** How the study is discovered (then it shows in the School). Any one condition is enough. Missing = known from the start. */
  discover?: DiscoveryCond[];
}

/** A milestone that discovers a study: own a finished building of this type, at least this level (default 1), at least this many (default 1). */
export interface DiscoveryCond {
  building: string;
  level?: number;
  count?: number;
}

export interface SpellDef {
  name: string;
  desc: string;
  mana: number;
  /** How long it lasts (0 = at once). */
  days: number;
  /** Extra work from these jobs while it lasts. */
  jobOutput?: Record<string, number>;
  /** Extra defence against raids while it lasts. */
  defence?: number;
  /** Heals every sick villager. */
  heal?: boolean;
  /** Weakens a den (share of its threat). */
  smite?: number;
  /** Calms the village at once (added to grievance, negative is calmer). */
  unrest?: number;
  /** Only where the land's magic is of this school (its name, as the Town tab shows it). */
  school?: string;
}

/** A goal: what to reach, a hint where to do it, and a small reward. */
export interface GoalDef {
  id: string;
  text: string;
  hint: string;
  check:
    | { kind: 'build'; type: string; count: number }
    | { kind: 'pop'; count: number }
    | { kind: 'soldiers'; count: number }
    | { kind: 'den' }
    | { kind: 'food'; amount: number }
    | { kind: 'hall'; level: number }
    | { kind: 'gift' }
    | { kind: 'study'; count: number }
    | { kind: 'pact' }
    | { kind: 'spell' }
    | { kind: 'upgrade' }
    | { kind: 'hamlets'; count: number }
    | { kind: 'winter' };
  reward: Record<string, number>;
}

export interface GrowthConfig {
  /** Town hall levels: [0] is the starting hut. */
  hall: { name: string; desc: string; cost: Record<string, number>; minPop: number; storage: number; /** Prestige a month on the world map. */ prestige?: number }[];
  /** Building upgrades, indexed by the level being left (index 1 = upgrading from level 1 to 2). */
  upgrade: {
    maxLevel: number;
    /** Share of the building's own cost paid again to upgrade (1.5 = half as much again as building a new one). */
    costMult: number[];
    /** Extra investment on top of that, per upgrade (coin, stone, planks...). */
    extraCost: Record<string, number>[];
    /** Extra output per worker for each level above 1 (0.4 = +40% at level 2, +80% at level 3). */
    outputPerLevel: number;
    /** Coin upkeep a day at each level (index 0 = level 1), on top of the building's own upkeep. */
    maintenance: number[];
  };
  research: Record<string, ResearchDef>;
  /** Mana from a Shrine is multiplied by the land's magic (power 0..3). */
  manaByPower: number[];
  manaCap: number;
  spells: Record<string, SpellDef>;
  /** Town works: village-wide projects bought in levels with surplus goods. */
  works: Record<string, WorkDef>;
}

export interface WorkDef {
  name: string;
  desc: string;
  hall: number;
  /** Cost of each level, in order. */
  levels: Record<string, number>[];
  /** Per level: extra output for every job, defence against raids, unrest, storage, prestige on the world map (monthly). */
  per: { output?: number; defence?: number; unrest?: number; storage?: number; prestige?: number };
}

export interface GameConfig {
  peoples: PeoplesConfig;
  time: { ticksPerSecond: number; ticksPerDay: number };
  map: { width: number; height: number; tileSizePx: number; waterShare: number; forestShare: number; rockShare: number; minSpawnDistance: number; spawnResourceRadius: number };
  start: { villagers: number; stock: Record<string, number> };
  villager: { ticksPerTile: number; carryCapacity: number; energyDrainPerTick: number; energyRestorePerTick: number; restThreshold: number };
  food: { eatPerVillagerPerDay: number; starvationGraceDays: number; starvationDeathsPerDay: number };
  births: { foodPerVillagerRequired: number; daysPerBirth: number };
  work: { gatherRadius: number; reassignEveryTicks: number };
  resources: Record<string, ResourceDef>;
  jobs: Record<string, JobDef>;
  workforce: {
    /** The four groups and their jobs. Security also needs one of `requires` built before it shows. */
    groups: Record<string, { name: string; jobs: string[]; help: string; requires: string[] }>;
    /** Starting headcounts (20 villagers). */
    start: Record<string, number>;
    /** Proficiency gained per day in the same group (+1 per 3 days), and the work bonus at 100. */
    proficiencyPerDay: number;
    proficiencyBonus: number;
    lockDays: number;
    /** Moving to another group: share of old-group proficiency kept, efficiency lost, days to recover. */
    switchKeep: number;
    switchPenalty: number;
    switchDays: number;
    /** Extra loss and extra days when moved while the group is still locked (times the share of the lock left). */
    earlyPenalty: number;
    earlyDays: number;
    /** Moving to another job in the same group. */
    fineTunePenalty: number;
    fineTuneDays: number;
  };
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
  placement: { maxDistanceFromHut: number; nearbyRadius: number; gap: number };
  /** Roads and walking: how much faster people walk on a road, and how much they avoid cutting through buildings. */
  roads: { speed: number; preference?: number; throughBuildingCost: number; solidBuildings?: boolean; villagersCutThrough?: boolean };
  /**
   * What you know of other villages. Your guess of their people and fighters is right to within
   * (1 - accuracy); accuracy starts at base, falls with distance, rises with friendship, a pact or an envoy.
   */
  intel: { base: number; lossPerTile: number; min: number; envoy: number; pact: number; ally: number; perOpinion: number; envoyCost: { coin: number }; envoyDays: number; envoyOpinion: number; network: IntelNetworkConfig };
  /**
   * Fog of war on the village map. You see clearly only near your own buildings, people and squads
   * (and your allies', and where your envoys are). Elsewhere the land shows but things on it are hidden;
   * other villages' buildings show only if you know enough about that village (its intel accuracy).
   */
  fog: {
    /** Sight radius in tiles around each of your finished buildings, your town hall, your watchtowers, your people and your squads. */
    building: number;
    hut: number;
    watchtower: number;
    person: number;
    squad: number;
    /** Sight around a squad that is out scouting. */
    scout: number;
    /** Sight around a neighbour village that trades with you (pact) or is yours. */
    hamletPact: number;
    hamletYours: number;
    /** Sight around a village where your envoy lives. */
    envoy: number;
    /** 1 = allies share what they see with you. */
    shareAllies: number;
    /** Intel accuracy needed to know another village's finished buildings when you cannot see them. */
    knowBuildingsAt: number;
    /** Intel accuracy needed to know what they are building right now (construction sites) when you cannot see them. */
    knowSitesAt: number;
    /** How dark unseen land is drawn, 0 (clear) to 1 (black). */
    shade: number;
  };
  /**
   * Living woods: forest tiles hold a stock of wood. Woodcutters and wood gatherers use it up; a felled tile
   * becomes grass with a stump, and stumps next to living forest slowly grow back. Thick woods also block sight.
   * Missing in old saves (then woods never run out and do not block sight).
   */
  forest?: ForestConfig;
  /** Visitors you can see on the map. events: event ids that bring a merchant to the hut while they wait for your answer. */
  visitors: { events: string[]; traderEveryDays: number; traderStayDays: number; ticksPerTile: number };
  policy: {
    levels: string[];
    default: { tax: number; rations: number; workHours: number };
    /** Coin each villager pays per day, and its unrest, per level. */
    tax: { coinPerVillager: number[]; unrest: number[] };
    /** Food eaten (share of normal), unrest and sickness multiplier per level. */
    rations: { eat: number[]; unrest: number[]; sickness: number[] };
    /** Work output (share of normal), unrest and sickness multiplier per level. */
    workHours: { output: number[]; unrest: number[]; sickness: number[] };
  };
  /** Village laws: standing rules the player enacts early, each with a cost, effects and what each faction thinks. */
  laws: {
    /** Days after enacting or repealing a law before that same law can be changed again. */
    cooldownDays: number;
    /** Unrest per faction-approval point, spread over the whole village by each faction's share of people (positive approval calms, negative angers). */
    approvalUnrest: number;
    defs: Record<string, LawDef>;
  };
  unrest: {
    start: number;
    /** Share of the gap to today's target closed each day (smooths it). */
    approach: number;
    base: number;
    hunger: number;
    lowFood: number;
    /** By kinds of food eaten yesterday (0, 1, 2, 3, 4+). */
    variety: number[];
    /** When every bed is taken, and per person without a bed. */
    crowded: number;
    perHomeless: number;
    cold: number;
    debtPerCoin: number;
    maxDebt: number;
    /** Times the share of people who are sick. */
    sickness: number;
    /** Lingering unrest added per death (any cause), and the share of grievance kept each day. */
    perDeath: number;
    grievanceKeep: number;
    grievanceMin: number;
    grievanceMax: number;
    /** Work slows from this unrest, down to (1 - maxPenalty) at 100. */
    penaltyFrom: number;
    maxPenalty: number;
    /** Strikes from this unrest (ending 5 below it): share of workers who strike at the threshold and at 100. */
    strikeAt: number;
    strikeShare: [number, number];
    /** Desertion from this unrest: people leaving per day, plus one more per this many points above. */
    desertAt: number;
    desertPer: number;
    labels: Record<string, string>;
  };
  sickness: {
    /** Daily chance for each person to fall sick, before the multipliers. */
    baseChance: number;
    /** Multiplier when every bed is taken, rising by `crowdingPerHomeless` per person without one. */
    crowded: number;
    /** By kinds of food eaten yesterday (0, 1, 2, 3, 4+). */
    variety: number[];
    /** Per season. */
    season: number[];
    cold: number;
    days: [number, number];
    /** Daily chance a sick person dies, untreated and treated by a Healer. */
    deathChance: number;
    treatedDeathChance: number;
    /** A treated patient uses this many herbs a day, or this much coin when there are no herbs. */
    herbsPerPatient: number;
    coinPerPatient: number;
    /** Days of sickness a treated patient recovers per day. */
    treatedRecovery: number;
  };
  events: {
    /** Daily chance of a new event card when none is waiting and the gap has passed. */
    dailyChance: number;
    minGapDays: number;
    firstDay: number;
    /** Days before an undecided event picks its safe default. */
    decideDays: number;
    list: Record<string, EventDef>;
    /** What story flags do while set. */
    flagEffects: Record<string, { sickness?: number; output?: Record<string, number>; unrest?: number }>;
  };
  monsters: {
    /** Living camps: occupants, routines, growth and moving away. */
    camps: {
      /** Game ticks per tile for occupants walking out and back. */
      ticksPerTile: number;
      /** Out-goers really leave the den (roam.ts): ticks between one leaving and the next, ticks they linger at each spot they reach (hunting, foraging), and ticks before they give up on a spot they cannot reach and pick another. */
      roam: { stagger: number; linger: number; legTicks: number };
      /** Squads on guard start the fight with an out-goer that wanders within guardRange tiles on their own. Hunting them down in the open: your squad starts the fight within catchRange tiles; out-goers within packRange of the one you went for fight with it; each one killed takes this much threat off its den. */
      field: { guardRange: number; catchRange: number; packRange: number; threatPerKill: number };
      /** New occupants join one per this many days while the camp is below its size (size follows den strength like the fight did). */
      growDays: number;
      /** Out-goers within this many tiles come back to help when the den is attacked; farther ones miss the fight. */
      hearRange: number;
      /** Beaten this many times, the camp moves farther from the village (and has to be found again). 0 = never. */
      moveAfter: number;
      /** How much farther away (tiles) a camp moves when pressed. */
      moveFarther: number;
      /** Threat a camp gains each time it robs a trader cart. */
      robThreat: number;
      /** Out-goers meeting your people: how far they see (tiles), ticks between meetings, chance a caught worker is hurt (falls sick), ticks the out-goers stay home once soldiers drive them off, and threat the camp loses from that. */
      meet: { sight: number; every: number; hurtChance: number; calmTicks: number; beatenThreat: number };
      /** Scouting and camp options (camps.ts, campOptions.ts). */
      options: {
        /** A scout report older than this many days is stale: the camp may have changed, and options that need a fresh report are off. */
        staleDays: number;
        /** Pay off: coin per occupant, and how many days the camp leaves you alone (it preys on others instead). */
        bribePerHead: number;
        bribeDays: number;
        /** Trade: what you pay, the goods you get per kind of drop (3 + chance x this), how many days it is friendly, and the threat the camp gains from your coin. */
        tradeCost: Record<string, number>;
        tradeGoods: number;
        tradeDays: number;
        tradeThreat: number;
        /** Lure: bait paid in food, and the share of the home camp that comes out to it (the rest stay in). */
        lureBait: number;
        lureShare: number;
        /** Ambush: how much of its strength the camp's out-goers lose to the surprise (0..1), and their starting spirit. */
        ambushHurt: number;
        ambushMorale: number;
        /** Wait for the patrol: the squads set out when the camp's out-goers leave, and give up after this many days. */
        waitDays: number;
        /** A plan (ambush, lure) lasts this many days before it lapses. */
        planDays: number;
      };
    };
    densPerRealm: number;
    kinds: Record<string, DenKind>;
    /** Den distance from the hut. */
    minDistance: number;
    maxDistance: number;
    /** A villager this close finds a den. */
    discoverRadius: number;
    threatPerDay: number;
    maxThreat: number;
    /** The first den's first raid, then each other den this many days later. */
    firstRaidDay: number;
    staggerDays: number;
    /** Days between a den's raids: at least this, plus a random 0..raidJitter. */
    raidEvery: number;
    raidJitter: number;
    /** Raid strength = base + threat + days since the village was founded x perVillageDay. */
    raidBase: number;
    perVillageDay: number;
    /** Fighting power of one healthy, fully trained soldier (proficiency adds up to +25%). */
    guardPower: number;
    /** Losses by how much the raid beats the defence. */
    stealPerPoint: number;
    maxSteal: number;
    damagePerPoints: number;
    maxDamage: number;
    deathPerPoints: number;
    maxDeaths: number;
    /** Never more than this share of the village dies in one raid. */
    maxDeathShare: number;
    /** With early warning (a Watchtower): deaths and theft are multiplied by this. */
    warnedLossFactor: number;
    /** Strength of a den when your squads attack it. */
    denBase: number;
    denPerThreat: number;
    /** After clearing: quiet for this many days, threat back to 0. */
    quietDays: number;
    /** Villagers within this many tiles of a raid flee home. */
    fleeRadius: number;
    /** A damaged building needs this share of its build work to repair. */
    repairShare: number;
    /** Days of warning before a raid ("gathering near the den"). */
    warnDays: number;
    /** Raid strength per monster sprite. */
    strengthPerMonster: number;
    /** Live raids: the raiders walk out as a real fight your squads can meet. */
    raid: RaidConfig;
    /** Threat level names by raid strength: below each number. */
    threatLevels: { name: string; below: number }[];
    /** Tier of each starting den, in order (missing entries = 1). */
    startTiers: number[];
    /** Cave tiers 1, 2, 3...: see CaveTier. */
    tiers: CaveTier[];
    /** Chance that the way down is broken by a choice event between two stages (the boss's lair always has one if any fits). */
    caveEventChance: number;
    /** Deeper caves that open up later: on this day of the village a new den of this tier appears, further out than the first ones, and first raids firstRaidAfter days later. */
    awaken: { day: number; tier: number; firstRaidAfter: number }[];
    /** A cave boss lands all its blows on one soldier (the most hurt), at this share of what it would spread over the squad: it can kill. */
    bossFocus: number;
    /** Extra share of soldier power per relic (0.08 = +8%). */
    relicPower: number;
    /** Share of the village's grievance lifted when a cave is cleared for good, per tier. */
    clearCalm: number;
  };
  growth: GrowthConfig;
  /** Holding a festival (Town tab): cost, calm, and how often. */
  festival: { coin: number; food: number; grievance: number; everyDays: number };
  /** Caravans to far markets: sell bulk goods for more than at home, but they take days and may meet bandits. */
  /** What each age of the world (index from the world map) does to the village: soldier power, workshop output and mana, as +shares. */
  ages?: { soldier: number[]; workshop: number[]; mana: number[]; workshopJobs: string[] };
  /** Alliances between player villages: share of an ally's soldier strength that rides to help against a raid (capped per ally), study speed per ally, most allies. */
  alliance?: { helpShare: number; helpCap: number; studyBonus: number; maxAllies: number };
  /**
   * Wars between villages. sackCooldownDays: a village can be sacked again only after this many days. lootPerSoldier: goods each fit attacker carries off;
   * coinShare / goodsShare: share of the victim's coin and of each good taken. chaseRadius: squads at their post or on guard go for enemies this close.
   * Computer villages: may declare war from day botDeclareFromDay, with botDeclareChance a day, on a village with botDeclareRatio times less power;
   * march when botAttackRatio times stronger; accept peace after botPeaceDays (sooner when losing). warUnrest: unrest for declaring a war.
   * deathShare: chance that a soldier struck down in a fight between villages dies (the rest are wounded and rest).
   */
  villageWar?: { sackCooldownDays: number; lootPerSoldier: number; coinShare: number; goodsShare: number; chaseRadius: number; botDeclareFromDay: number; botDeclareChance: number; botDeclareRatio: number; botAttackRatio: number; botPeaceDays: number; warUnrest: number; deathShare: number } & Partial<VillageWarMore>;
  /**
   * Caravans to far markets. days: the whole trip (half out, half back). At the far market a card asks what to do: the offer is the expected coin
   * times a random factor between offerLow and offerHigh. Waiting for a better price takes waitDays and raises the road danger by waitRisk.
   * Selling and buying: buySpend share of the coin buys the market's cheap good at its base price times buyPriceMult.
   * roadEventChance: chance a road card (bandits seen ahead) comes up on each leg; a detour round them adds detourDays.
   */
  caravan: { minAmount: number; maxAmount: number; days: number; priceMult: number; lossChance: number; lossShare: number; maxOut: number; places: string[]; offerLow: number; offerHigh: number; waitDays: number; waitRisk: number; buySpend: number; buyPriceMult: number; roadEventChance: number; detourDays: number; trade: CaravanTradeConfig };
  /**
   * Schemes and courtesies toward another village (Diplomacy tab). everyDays: days between two schemes against the same village. travelDays: days before
   * the first news comes back. steal: base success chance, minus perGuard for each guard on duty there and minus nightWatch while they keep a night watch (plus withEnvoy if your envoy is there),
   * never below minChance or above maxChance; takes foodShare of their food, at most maxFood. rumours: costs coin, adds unrest to them. lure: costs coin,
   * success rises with their regard of you, brings people. tribute: needs more field power than them; computer villages pay when yours is powerRatio times theirs.
   * feast: costs grain and coin, raises regard. caughtRegard: regard lost when a scheme is found out. regardDrift: regard fades toward 0 by this much a day.
   * grudgeWar: a computer village whose regard of you falls below this may declare war on you (grudgeWarChance a day).
   */
  schemes: {
    everyDays: number;
    travelDays: number;
    steal: { thieves: number; chance: number; perGuard: number; withEnvoy: number; minChance: number; maxChance: number; foodShare: number; maxFood: number };
    rumours: { coin: number; chance: number; unrest: number };
    lure: { coin: number; chance: number; perRegard: number; people: number };
    tribute: { powerRatio: number };
    feast: { grain: number; coin: number; regard: number };
    nightWatch: number;
    caughtRegard: number;
    regardDrift: number;
    grudgeWar: number;
    grudgeWarChance: number;
  };
  /** Goals that guide a new player, in order; a few are shown at a time. */
  goals: GoalDef[];
  /** Neighbour villages around each player's village. */
  hamlets: {
    count: number;
    minDistance: number;
    maxDistance: number;
    pop: [number, number];
    /** Share of a hamlet's people who would fight for it. */
    menShare: number;
    names: string[];
    gift: { coin: number; grain: number; opinion: number; everyDays: number };
    aid: { grainPerPop: number; opinion: number; minOpinion: number; everyDays: number };
    /** Opinion needed for a trade pact, and coin a day per hamlet person while it lasts (both sides gain). */
    pactOpinion: number;
    pactCoinPerPop: number;
    /** Joining you peacefully: opinion, hall level, and how much bigger your village must be. */
    inviteOpinion: number;
    inviteHall: number;
    invitePopRatio: number;
    /** A hamlet that is yours sends food and coin every day, per person. */
    yoursFoodPerPop: number;
    yoursCoinPerPop: number;
    /** Daily: opinion drifts toward 0 by this much; hamlets grow by this many people. */
    drift: number;
    growPerDay: number;
    /** Taking one by force: its defenders' strength per man (squad power units), unrest at home, and what the other hamlets think of it. */
    defencePerMan: number;
    conquestUnrest: number;
    conquestOpinion: number;
  };
  /**
   * Soldiers' gear, ranks and troop designs.
   * gear: every item a soldier can carry. attack adds to a soldier's power (0.3 = +30%), defence takes that share off the wounds they take,
   * ranged marks bows and the like. reach is the distance in tiles a weapon strikes from (squads fight at their soldiers' average reach). slot 'tool' is the worker tool. cost is paid once per soldier when a squad is equipped; needs = a building that must stand.
   * ranks: experience needed, power multiplier and coin to promote. Soldiers gain xpPerFightTick for every moment in a fight,
   * xpForWin for a fight won, and xpPerDrillDay at their post (Barracks needed) up to the rank drillCap.
   * tiers: quality tiers, Crude to Relic (index = GearItem.tier). stat scales attack, defence and the tool bonus; mat scales the materials of a craft;
   * value scales market price; durability scales how long it lasts; minRank = rank a soldier needs to wield it without penalty (missing ranks cost rankPenalty each, down to 50%);
   * minSmithy = smithy level (a Rune forge counts +1) and minSkill = crafter's smithing proficiency (0-100) needed to make it at that quality; craftable false = found, never forged.
   * smithing: how orders turn out (see SmithingConfig).
   * forge: each level makes one kind of gear forgeBonus better (attack and defence), up to forgeLevels, for forgeCost x the next level.
   */
  troops: {
    gear: Record<string, { name: string; slot: 'weapon' | 'armour' | 'shield' | 'tool'; attack: number; defence: number; ranged?: boolean; reach?: number; cost: Record<string, number>; needs?: string; desc: string }>;
    ranks: { name: string; xp: number; power: number; cost: number }[];
    xpPerFightTick: number;
    xpForWin: number;
    xpPerDrillDay: number;
    drillCap: number;
    tiers: GearTier[];
    smithing: SmithingConfig;
    wear: GearWearConfig;
    training: TrainingConfig;
    upkeep: SoldierUpkeepConfig;
    forgeLevels: number;
    forgeBonus: number;
    forgeCost: Record<string, number>;
    maxDesigns: number;
    designs: { name: string; weapon: string; armour: string; shield: string }[];
  };
  squads: {
    size: number;
    ticksPerTile: number;
    /** A squad on guard meets raids aimed within this many tiles of its spot. */
    guardRadius: number;
    /** Soldiers within this many tiles of a raid's target fight it. */
    defendRadius: number;
    /** A squad finds dens within this many tiles (scouting). */
    scoutRadius: number;
    /** Health regained per day by wounded soldiers, without and with a staffed Healer. */
    healPerDay: number;
    healerHealPerDay: number;
    /** Soldiers below this health cannot fight (they rest). */
    fitHp: number;
    /**
     * Live den fights. foePower: strength of one defender (the den's strength is split into this many).
     * maxFoes: most defenders that come out. reach: tiles at which squads and monsters hit each other.
     * aggro: monsters go for squads this close to their den. evenFightTicks: how long an even fight takes.
     * woundShare: health a squad loses over an even fight (share of its soldiers' total). giveUpTicks: monsters go back in when nobody has come near for this long.
     * leash: den monsters never chase further than this many tiles from their den; past it they let go and walk home.
     */
    battle: { foePower: number; maxFoes: number; reach: number; aggro: number; leash: number; foeTicksPerTile: number; evenFightTicks: number; woundShare: number; giveUpTicks: number };
    /** Each soldier fights as a unit from his formation slot. step: tiles he may step off his slot to reach a foe. */
    engage: { step: number };
    brawl: BrawlConfig;
    tactics: TacticsConfig;
    roles: RolesConfig;
    stances: StancesConfig;
    moves: MovesConfig;
  };
}

/** What a soldier is good at, from the weapon he carries (and whether he has a shield). */
export type CombatRole = 'spear' | 'breaker' | 'archer' | 'skirmisher' | 'fighter';

/** Combat roles from gear. All effects are multipliers (1 = no change). */
export interface RolesConfig {
  /** Weapon id to role; any other weapon (or none) makes a plain fighter. */
  weapons: Record<string, CombatRole>;
  /** Role names and one-line help, for the page. */
  names: Record<CombatRole, { name: string; help: string }>;
  /** Arrows and shots that hit a soldier with a shield from the front. */
  shieldArrows: number;
  /** A charge into spearmen standing still and facing it lands this much of its run-in damage. */
  braceCharge: number;
  /** Axes, maces and swords against a squad in a shield wall. */
  breakWall: number;
  /** An archer whose line to the target is blocked by his own side shoots this well. */
  blockedShot: number;
  /** How close (tiles) a friend must stand to the line of fire to block it. */
  lineWidth: number;
}

/** One stance: multipliers on the damage a squad deals and takes. */
export interface StanceDef {
  name: string;
  help: string;
  attack: number;
  taken: number;
}

/** How squads fight: their stance, falling back, skirmishing and rallying. */
export interface StancesConfig {
  defs: Record<'hold' | 'press' | 'skirmish' | 'fallback' | 'rally', StanceDef>;
  /** Pressing squads go after enemies this many tiles away by themselves. */
  pressRange: number;
  /** Skirmishers step back when a melee enemy comes this close (tiles). */
  keepAway: number;
  /** Leaving a melee: every enemy in reach gets a free blow worth this many ticks of blows... */
  freeBlowTicks: number;
  /** ...unless another of your squads stands this close (tiles) to cover the retreat. */
  coverRadius: number;
  /** Rallying squads regain this much spirit per tick, even with enemies near. */
  rallyPerTick: number;
  /** A running squad can be rallied early when no enemy is this close (tiles). */
  rallyClear: number;
}

/** One special move. needs: the role at least one fit soldier must have ('shield' = a shield or a spear, 'melee' = any hand weapon). */
export interface MoveDef {
  name: string;
  help: string;
  needs: CombatRole | 'shield' | 'melee';
  /** Ticks before it can be used again. */
  cooldown: number;
  /** Ticks it lasts. */
  ticks: number;
  /** Damage multiplier while it lasts (volley: archers' shots; brace: damage taken). */
  mult: number;
}

export type MovesConfig = Record<'volley' | 'brace' | 'charge', MoveDef>;

/** How a formation changes a squad. All are multipliers (1 = no change). */
export interface FormationDef {
  name: string;
  help: string;
  /** Damage the squad deals. */
  attack: number;
  /** Damage it takes from the sides and back. */
  taken: number;
  /** Damage it takes from the front (a shield wall is strong here). */
  front: number;
  /** Damage it takes from arrows and shots. */
  ranged: number;
  /** Ticks per tile while walking (2 = half speed). */
  speed: number;
  /** Strength of its charge (0 = cannot charge). */
  charge: number;
  /** Turns to face new enemies by itself (a shield wall holds the way you set it). */
  turns: boolean;
}

/** Positioning in live fights: facing, flanks, charges, formations and fighting spirit. */
export interface TacticsConfig {
  /** Damage multiplier for blows from the side and from behind. */
  flank: number;
  rear: number;
  /** Tiles a squad must run before hitting the enemy for its run to count as a charge. */
  chargeTiles: number;
  /** A charge lands this many ticks' worth of blows at once (times the formation's charge). */
  chargeTicks: number;
  /** A charged enemy is knocked down and cannot strike back for this long. */
  stunTicks: number;
  /** How fast a squad turns to face a new enemy (radians per tick). */
  turnRate: number;
  /** Fighting spirit lost per share of the squad's health lost (blows from the side/back count flank/rear times more). */
  moraleHit: number;
  /** Fighting spirit lost when one of the squad falls. */
  moraleDeath: number;
  /** At this spirit the squad breaks and runs home; it rallies after routTicks. */
  routAt: number;
  routTicks: number;
  /** Spirit regained per tick when no enemy is near. */
  rallyPerTick: number;
  /** Monsters: spirit lost per share of their health lost, and when one of their own falls; they run at foeBreakAt. */
  foeMoraleHit: number;
  foeMoraleDeath: number;
  foeBreakAt: number;
  /** A monster that runs is gone from the fight after this many ticks. */
  fleeTicks: number;
  /** Melee blows on archers hurt this much more (they have no business in a brawl). */
  meleeOnArchers: number;
  /** Ticks a blow stays on screen. */
  hitShowTicks: number;
  formations: Record<'line' | 'shieldwall' | 'loose' | 'wedge', FormationDef>;
  /** Ground effects on squads standing in woods and on rocky ground. */
  terrain: { forest: TerrainDef; rock: TerrainDef };
}

/** What a kind of ground does to squads (and how walkers route over it). */
export interface TerrainDef {
  name: string;
  /** Walking a tile of it takes this many times longer (also how much walkers avoid it). */
  move: number;
  /** Melee damage taken by a squad standing on it (1 = normal). */
  taken: number;
  /** Arrow damage taken by a squad standing on it. */
  rangedTaken: number;
  /** Charges by a squad that starts its run here or ends it on it hit this much (0 = no charge). */
  charge: number;
}


/** Your own spy network in other villages: it adds to what you know of them, up to `weight`. */
export interface IntelNetworkConfig {
  /** How much a full network (1.0) adds to what you know of a village. */
  weight: number;
  /** Network lost every day everywhere (spies get found out, news goes stale). */
  decayPerDay: number;
  /** A squad of yours within this many tiles of their town hall watches them: network gained per squad per day. */
  scoutRange: number;
  scoutPerDay: number;
  /** Sending a spy: cost, base chance, chance lost per squad they keep, network gained, and how much they like you less if the spy is caught. */
  spyCost: { coin: number };
  spyChance: number;
  spyPerSquad: number;
  spyGain: number;
  caughtRegard: number;
}

/** Raids on single buildings, holding ground, and the war score. */
export interface VillageWarMore {
  /** Soldiers must stand this many ticks next to an enemy building, with no enemy squad within raidGuard tiles, to raid it. */
  raidTicks: number;
  raidRange: number;
  raidGuard: number;
  /** Share of each good the raided building holds (food for a granary or farm, materials for a storehouse, coin for a market) that is carried off, up to lootPerSoldier each. */
  raidShare: number;
  /** An enemy squad that walks within this many tiles of a squad of yours standing its ground is drawn into a fight before it can go on. */
  holdRadius: number;
  /** War score (-100..100): points per enemy soldier killed (minus your own lost), per sack and per raid (minus theirs). */
  scorePerKill: number;
  scorePerSack: number;
  scorePerRaid: number;
  /** Computer villages: chance each day to send one squad to raid a building when not much weaker. */
  botRaidChance: number;
  botRaidRatio: number;
  /** Peace deals: coin you can ask for per point of war score; how far ahead they may be and still take a white peace; the war score needed to take their whole village (computer villages only); days of truce after a peace. */
  peaceCoinPerScore: number;
  peaceWhiteMax: number;
  takeoverScore: number;
  truceDays: number;
  /** War reparations in a village peace: coin a day the loser pays until the truce ends, and the war score it costs. */
  reparationsPerDay: number;
  reparationsScore: number;
  embargoScore: number;
  pactScore: number;
  /** Humiliating the loser: anger (grievance) added to its people, and the war score it costs. */
  humiliateGrievance: number;
  humiliateScore: number;
}

export interface GearTier {
  id: string;
  name: string;
  stat: number;
  mat: number;
  value: number;
  durability: number;
  minRank: number;
  minSmithy: number;
  minSkill: number;
  craftable: boolean;
}

/**
 * Gear wear, repair, loot and trade. Wear is 0..100 per item (100 = new).
 * perHp: wear per point of health a soldier loses (shields and armour take it all, weapons weaponShare of it; better tiers last longer).
 * conditionPenalty: a broken (0) item gives (1 - penalty) of its stat. toolWornDur: wear left on a quality tool that gives out.
 * repairMat: share of the item's materials for a repair from 0 to 100; repairCoin: share of its value in coin. autoBelow: daily auto-repair threshold.
 * loot: winnerShare = chance a victor takes each fallen foe's item, recoverShare = chance the village recovers its own fallen's items from a monster fight,
 * lootWear = wear taken off looted items, sackShare / raidShare = share of the armoury carried off in a sack / raid (most valuable first).
 * trade: items on a trader's cart (count, top tier), the cart sells at buyMult x value.
 */
export interface GearWearConfig {
  perHp: number;
  weaponShare: number;
  conditionPenalty: number;
  toolWornDur: number;
  repairMat: number;
  repairCoin: number;
  autoBelow: number;
  loot: { winnerShare: number; recoverShare: number; lootWear: number; sackShare: number; raidShare: number };
  trade: { stock: number; maxTier: number; buyMult: number };
}

export interface SmithingConfig {
  /** Each missing rank cuts a soldier's gear stats by this share (never below 50%). */
  rankPenalty: number;
  /** Dwarves count as this many points more skilled, and have a chance to forge one tier better than ordered (never above Masterwork). */
  dwarfSkillBonus: number;
  dwarfUpgradeChance: number;
  /** Dwarven tools of this tier or better sell for value x mult. */
  dwarvenToolMinTier: number;
  dwarvenToolMult: number;
  /** Most smithy orders queued at once, and most items in one order. */
  maxOrders: number;
  maxQty: number;
  /** Selling an item at a Market pays this share of its value. */
  sellShare: number;
}

/**
 * Soldier training. stats: each of the seven trainable stats, perLevel = how much one level adds (0.08 = +8%).
 * strength = hit power; health = wounds taken shrink; initiative = harder charges; morale = squads lose heart slower;
 * speed = squads march faster; sight = squads see further (sightTilesPerUnit tiles per +100%); skill = gear works better and rank needs for fine gear count less.
 * levelPoints: points needed for level 1, 2, ... (the last is the top level). drillPoints: points a soldier gains a day drilling
 * at the post (needs a Barracks; each extra Barracks level adds barracksBonus). coinPerLevel x (level + 1): coin to buy the next level at once.
 */
export interface TrainingConfig {
  stats: Record<'strength' | 'health' | 'initiative' | 'morale' | 'speed' | 'sight' | 'skill', { name: string; perLevel: number; desc: string }>;
  levelPoints: number[];
  drillPoints: number;
  barracksBonus: number;
  coinPerLevel: number;
  sightTilesPerUnit: number;
}

/**
 * What a soldier costs a day on top of a villager's food: coin = coinBase + coinPerRank x rank + coinPerLoad x loadout weight (attack + defence of the gear carried, times tier quality)
 * + coinPerTrainLevel x total training levels. meals = extra villager-meals eaten: mealsBase + mealsPerRank x rank + mealsPerLoad x loadout weight.
 */
export interface SoldierUpkeepConfig {
  coinBase: number;
  coinPerRank: number;
  coinPerLoad: number;
  coinPerTrainLevel: number;
  mealsBase: number;
  mealsPerRank: number;
  mealsPerLoad: number;
}

/** Live monster raids (config.monsters.raid). */
export interface RaidConfig {
  /** Raiders turn on a squad this many tiles from them (and chase it up to twice as far). */
  sight: number;
  /** Your squads at their post or on guard go out to meet raiders this many tiles from them. */
  respond: number;
  /** Your land reaches this many tiles past your outermost buildings: squads at their post or on guard go out to any raider inside it, however far from them. */
  land: number;
  /** Every this many ticks, raiders whose target is gone (building removed, workers gone home) pick a new one. */
  retargetTicks: number;
  /** Raiders who reach their target plunder for this many ticks; then the damage is done and they go home. */
  plunderTicks: number;
  /** A raid ends after this many ticks whatever happens (they go home with what they have). */
  maxTicks: number;
}

/** One village law. Missing effect = no change. */
export interface LawDef {
  name: string;
  desc: string;
  /** Laws that cannot stand beside this one (enacting it needs the other repealed first). */
  excludes: string[];
  /** Food eaten, as a multiplier on top of the rations slider. */
  eat?: number;
  /** Work speed of everyone, as a multiplier on top of the work hours slider. */
  output?: number;
  /** Work speed by job group (config.workforce.groups key). */
  groupOutput?: Record<string, number>;
  /** Extra coin each villager pays per day. */
  coinPerVillager?: number;
  /** Flat unrest added (negative calms). */
  unrest?: number;
  /** What each village faction (config folk.factions key) thinks of it, -3 (hated) .. +3 (loved). */
  approval: Record<string, number>;
}

/** Living woods (see GameConfig.forest). */
export interface ForestConfig {
  /** 1 = woods run out and grow back; 0 = endless wood (the old way). Sight in thick woods works either way. */
  depletion: number;
  /** Wood a forest tile holds before it is felled. */
  woodPerTile: number;
  /** Woodcutter camp workers walk to the nearest forest within this many tiles of the camp, cut there and carry the wood home. Nothing left in reach: the camp stops. */
  campReach: number;
  /** Hand gatherers look this far from the town hall when nothing is left within the normal gather radius. */
  gatherFarRadius: number;
  /** A stump can grow back into forest after this many days... */
  regrowDays: number;
  /** ...with this chance each day (not in winter)... */
  regrowChance: number;
  /** ...when at least this many of its 8 neighbours are living forest. */
  regrowNeighbours: number;
  /** Woodcutter camp level needed to mark forest for clearing (cleared ground never grows back). */
  clearLevel: number;
  /** Wood a marked tile still yields when cleared (the rest is burnt with the brush, so clearing is quick). */
  clearWood: number;
  /** Most tiles one village may have marked for clearing at once. */
  clearMaxMarked: number;
  /**
   * Sight through woods. Thickness = forest tiles in the 3 by 3 around a tile (0..9). Thick woods (at or above
   * denseAt) are seen only from `dense` times the normal sight, medium woods (at or above midAt) from `mid`
   * times, thin woods from `sparse` times. Within `near` tiles you always see. Squads in thick woods are also
   * noticed by monsters only that much closer.
   */
  sight: { midAt: number; denseAt: number; sparse: number; mid: number; dense: number; near: number };
}

/**
 * Blow by blow (Totally Accurate / Bannerlord feel): every fighter swings on his own rhythm and blows shove.
 * The average damage over a fight stays what evenFightTicks gives; only how it comes changes.
 */
export interface BrawlConfig {
  /** Off: damage drips every tick as before (no swings, no shoves). */
  on: boolean;
  /** Ticks a blow is raised before it lands, and ticks to recover after (10 ticks = 1 second). */
  windup: number;
  recover: number;
  /** Each fighter's rhythm is off by up to this many ticks, so a line does not swing as one. */
  jitter: number;
  /** Share of blows that miss (dodged) and that land heavy (critMult x); the rest vary by +-spread. Averages stay the same. */
  miss: number;
  crit: number;
  critMult: number;
  spread: number;
  /** Tiles a blow shoves its victim per share of his life it takes (heavier attackers shove more), at most maxKnock off his spot. */
  knock: number;
  maxKnock: number;
  /** Share of the shove a fighter walks back each tick. */
  spring: number;
  /** A blow taking this share of a fighter's life while his own blow is raised breaks his swing. */
  stagger: number;
  /** Shield bearers catch this share of blows from the front; a caught blow does blockMult. */
  block: number;
  blockMult: number;
  /** A soldier below this share of life, with a fresher mate within coverReach tiles: the mate steps in and takes the blow. */
  cover: number;
  coverReach: number;
  /** Tiles each body keeps to itself: fighters closer than this are pushed apart (0 = they may stack). */
  room: number;
  /** Ticks a blow stays listed for the screen. */
  showTicks: number;
}
