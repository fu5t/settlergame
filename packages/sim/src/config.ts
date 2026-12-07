// THE ONE PLACE FOR TUNABLE NUMBERS.
// Every balance value and every piece of content data (resources, jobs,
// buildings and their recipes) lives here. Adding a building or a recipe means
// adding data here, not changing rules code. Values that differ from the brief
// or roadmap are marked "CHANGED" with a reason.

import { migrantEvents, PEOPLES, type PeoplesConfig } from './content/peoples';
import { AGE_EVENTS, FAITH_EVENTS, PEOPLE_EVENTS } from './content/peopleEvents';
export type { PeopleDef, PeoplesConfig, PeopleTraits, SubraceDef } from './content/peoples';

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
}

/** What choosing an event option does. Negative resources are losses (never below zero, except coin). */
export interface EventEffects {
  resources?: Record<string, number>;
  /** Lose this share of each resource. Keys '*food' and '*goods' mean every resource of that storage class. */
  loseShare?: Record<string, number>;
  /** Added to lingering unrest (negative calms people). */
  unrest?: number;
  /** Flags to set, with how many days they last (0 = for good). */
  setFlags?: Record<string, number>;
  clearFlags?: string[];
  /** Another event that will follow after some days (a chain). */
  followUp?: { event: string; inDays: number };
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
}

export interface ResearchDef {
  name: string;
  desc: string;
  /** Study points needed (Scholars at a School make about 1 a day each). */
  cost: number;
  hall: number;
  requires: string[];
  effects: { jobOutput?: Record<string, number>; tax?: number; mana?: number; storage?: number };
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
  /** Building upgrades: cost multiplier per level (of the building's own cost) and extra output per level. */
  upgrade: { maxLevel: number; costMult: number[]; outputPerLevel: number };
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
  placement: { maxDistanceFromHut: number; nearbyRadius: number };
  /** Roads and walking: how much faster people walk on a road, and how much they avoid cutting through buildings. */
  roads: { speed: number; throughBuildingCost: number };
  /**
   * What you know of other villages. Your guess of their people and fighters is right to within
   * (1 - accuracy); accuracy starts at base, falls with distance, rises with friendship, a pact or an envoy.
   */
  intel: { base: number; lossPerTile: number; min: number; envoy: number; pact: number; ally: number; perOpinion: number; envoyCost: { coin: number }; envoyDays: number; envoyOpinion: number };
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
    /** Raid strength per monster sprite, and monsters' walking speed. */
    strengthPerMonster: number;
    monsterTicksPerTile: number;
    /** Length of a fight on screen. */
    fightTicks: number;
    /** Threat level names by raid strength: below each number. */
    threatLevels: { name: string; below: number }[];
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
  villageWar?: { sackCooldownDays: number; lootPerSoldier: number; coinShare: number; goodsShare: number; chaseRadius: number; botDeclareFromDay: number; botDeclareChance: number; botDeclareRatio: number; botAttackRatio: number; botPeaceDays: number; warUnrest: number; deathShare: number };
  caravan: { minAmount: number; maxAmount: number; days: number; priceMult: number; lossChance: number; lossShare: number; maxOut: number; places: string[] };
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
   * ranged weapons strike from rangedReach tiles. cost is paid once per soldier when a squad is equipped; needs = a building that must stand.
   * ranks: experience needed, power multiplier and coin to promote. Soldiers gain xpPerFightTick for every moment in a fight,
   * xpForWin for a fight won, and xpPerDrillDay at their post (Barracks needed) up to the rank drillCap.
   * forge: each level makes one kind of gear forgeBonus better (attack and defence), up to forgeLevels, for forgeCost x the next level.
   */
  troops: {
    gear: Record<string, { name: string; slot: 'weapon' | 'armour' | 'shield'; attack: number; defence: number; ranged?: boolean; cost: Record<string, number>; needs?: string; desc: string }>;
    ranks: { name: string; xp: number; power: number; cost: number }[];
    xpPerFightTick: number;
    xpForWin: number;
    xpPerDrillDay: number;
    drillCap: number;
    rangedReach: number;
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
    /** Health lost per soldier in a fight won (times how close it was) and lost (times how outmatched, up to 2x). Full health is 1. */
    winHpLoss: number;
    loseHpLoss: number;
    /**
     * Live den fights. foePower: strength of one defender (the den's strength is split into this many).
     * maxFoes: most defenders that come out. reach: tiles at which squads and monsters hit each other.
     * aggro: monsters go for squads this close to their den. evenFightTicks: how long an even fight takes.
     * woundShare: health a squad loses over an even fight (share of its soldiers' total). giveUpTicks: monsters go back in when nobody has come near for this long.
     */
    battle: { foePower: number; maxFoes: number; reach: number; aggro: number; foeTicksPerTile: number; evenFightTicks: number; woundShare: number; giveUpTicks: number };
  };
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
    herbs: { name: 'Herbs', nourishment: 0, spoilPerDay: 0.01, storage: 'goods', basePrice: 2, color: '#6ab86a' },
    hide: { name: 'Hide', nourishment: 0, spoilPerDay: 0, storage: 'goods', basePrice: 4, color: '#a8784a' },
    bone: { name: 'Bone', nourishment: 0, spoilPerDay: 0, storage: 'goods', basePrice: 3, color: '#e8e0c8' },
    lore: { name: 'Study', nourishment: 0, spoilPerDay: 0, storage: 'none', basePrice: 0, color: '#a0b8e0' },
    mana: { name: 'Mana', nourishment: 0, spoilPerDay: 0, storage: 'none', basePrice: 0, color: '#9a6ae8' },
    essence: { name: 'Essence', nourishment: 0, spoilPerDay: 0, storage: 'goods', basePrice: 12, color: '#b070e0' },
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
    herbs: { name: 'Herbs', group: 'Materials', help: 'Gather healing herbs in the forest (used by the Healer).', gather: { terrain: ['forest'], output: 'herbs', perDay: 0.6, season: 'forage' } },
    scholar: { name: 'Scholars', group: 'Crafts', help: 'Study at a School: every day of study brings your village\'s own research closer (Town tab). Needs a School.', gather: null },
    mystic: { name: 'Mystics', group: 'Other', help: 'Tend a Shrine and gather mana from the land\'s magic, for spells (Town tab). Stronger where the land\'s magic is strong. Needs a Shrine.', gather: null },
    healing: { name: 'Healing', group: 'Other', help: 'Staff a Healer, who treats the sick with herbs (or coin when there are none). Needs a Healer.', gather: null, duty: true },
    guard: { name: 'Soldiers', group: 'Other', help: 'Soldiers, in squads of 5 that you command in the Security tab. Squads on guard meet raiders; you can send them to clear dens.', gather: null, duty: true, soldier: true },
    build: { name: 'Builders', group: 'Other', help: 'Builders put up your construction sites (repairs first, then oldest first). With no sites they wait.', gather: null },
  },
  workforce: {
    groups: {
      resources: { name: 'Resources', jobs: ['food', 'fishing', 'wood', 'stone', 'mining', 'herbs'], help: 'Farming, fishing, wood, stone, ore and herbs.', requires: [] },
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
    road: b({ name: 'Road', group: 'Civic', desc: 'People walk twice as fast on it. Click and drag to lay a line of road.', cost: {}, buildDays: 0.1, size: 1, fireRisk: 0, sicknessRisk: 1 }),
    house: b({ name: 'House', group: 'Civic', desc: '+6 housing, so the village can grow.', cost: { wood: 20, stone: 5 }, buildDays: 3, housing: 6 }),
    /** CHANGED output 2 -> 3 grain (M6): with seasons a farm yields almost nothing for a quarter of the year. */
    farm: b({ name: 'Farm', group: 'Food', desc: 'Grain. Strong in autumn, almost nothing in winter.', cost: { wood: 15 }, buildDays: 2, workers: 3, job: 'food', output: { resource: 'grain', perDay: 3, season: 'farm' } }),
    fishinghut: b({ name: 'Fishing hut', group: 'Food', desc: 'Fish all year, less in winter. Next to water.', cost: { wood: 12 }, buildDays: 1, workers: 2, job: 'fishing', output: { resource: 'fish', perDay: 2, season: 'fish' }, needsNearby: 'water' }),
    woodcutter: b({ name: 'Woodcutter camp', group: 'Materials', desc: 'Wood. Near forest.', cost: { wood: 10 }, buildDays: 1, workers: 3, job: 'wood', output: { resource: 'wood', perDay: 2, season: null }, needsNearby: 'forest' }),
    quarry: b({ name: 'Quarry', group: 'Materials', desc: 'Stone. Near rock.', cost: { wood: 20 }, buildDays: 2, workers: 3, job: 'stone', output: { resource: 'stone', perDay: 1.5, season: null }, needsNearby: 'rock' }),
    mine: b({ name: 'Mine', group: 'Materials', requires: ['quarry'], desc: 'Ore for metal. Near rock.', cost: { wood: 20, stone: 5 }, buildDays: 2, workers: 3, job: 'mining', output: { resource: 'ore', perDay: 1.2, season: null }, needsNearby: 'rock' }),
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
  },
  roads: {
    /** People walk this many times faster on a road tile. */
    speed: 2,
    /** Walking across a building counts as this many tiles, so people go round it (or use its door). */
    throughBuildingCost: 3,
  },
  policy: {
    levels: ['Very low', 'Low', 'Normal', 'High', 'Very high'],
    default: { tax: 2, rations: 2, workHours: 2 },
    tax: { coinPerVillager: [0, 0.05, 0.1, 0.2, 0.3], unrest: [-6, -3, 0, 12, 28] },
    rations: { eat: [0.75, 0.9, 1, 1.15, 1.3], unrest: [18, 7, 0, -4, -8], sickness: [1.8, 1.3, 1, 0.85, 0.75] },
    workHours: { output: [0.75, 0.9, 1, 1.15, 1.3], unrest: [-6, -3, 0, 12, 28], sickness: [0.8, 0.9, 1, 1.4, 1.9] },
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
    /** Roadmap default: an undecided event takes its mildest option after 3 game days. */
    decideDays: 3,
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
      merchant: {
        title: 'A wandering merchant',
        text: 'A merchant with a mule cart stops at the hut. He sells good iron tools and southern spices, and is in no hurry.',
        weight: 3,
        trigger: { minDay: 5 },
        options: [
          { label: 'Buy 4 tools', result: 'You bought 4 tools from the merchant.', cost: { coin: 40 }, effects: { resources: { tools: 4 } } },
          { label: 'Buy spices for a feast', result: 'Spiced stew for everyone. Spirits lift.', cost: { coin: 15 }, effects: { unrest: -8 } },
          { label: 'Send him on his way', result: 'The merchant moved on.', effects: {}, safe: true },
        ],
      },
      plague_rumour: {
        title: 'Rumour of plague',
        text: 'Travellers say a coughing sickness is spreading in the next valley. People are frightened.',
        weight: 2,
        trigger: { minDay: 12, minPop: 15, notFlags: ['plague_near', 'quarantine'] },
        options: [
          { label: 'Close the roads (10 days)', result: 'The roads are closed. Fewer will fall sick, but people chafe at it.', effects: { setFlags: { quarantine: 10 } } },
          { label: 'Carry on as usual', result: 'Life goes on, and the sickness creeps closer.', effects: { setFlags: { plague_near: 10 }, sicken: 2 } },
          { label: 'Boil water and wait', result: 'People boil their water and keep apart a little.', effects: { setFlags: { plague_near: 5 }, unrest: 2 }, safe: true },
        ],
      },
      bumper_harvest: {
        title: 'A bumper harvest',
        text: 'The fields are heavy with grain this year. There is more than the farmers can carry in.',
        weight: 3,
        trigger: { seasons: [2], buildings: ['farm'] },
        options: [
          { label: 'Bring it all in', result: 'Extra grain brought into store.', effects: { resources: { grain: 50 } }, safe: true },
          { label: 'Hold a harvest feast', result: 'A great feast. Everyone is in good spirits.', effects: { resources: { grain: 20 }, unrest: -12 } },
          { label: 'Sell the surplus to traders', result: 'Traders paid well for the surplus.', effects: { resources: { coin: 40 } } },
        ],
      },
      blight: {
        title: 'Blight in the fields',
        text: 'Black spots are spreading across the crops. If it is not stopped, more of the harvest will rot.',
        weight: 2,
        trigger: { seasons: [1, 2], buildings: ['farm'], notFlags: ['blight'] },
        options: [
          { label: 'Burn the sick fields', result: 'The sick fields were burned. The blight is stopped.', effects: { resources: { grain: -15 } }, safe: true },
          { label: 'Hope it passes', result: 'The blight spread: farms yield less for 15 days.', effects: { setFlags: { blight: 15 } } },
          { label: 'Hire a hedge-witch', result: 'The hedge-witch muttered over the fields, and the blight withered.', cost: { coin: 25 }, effects: {} },
        ],
      },
      humming_stone: {
        title: 'The humming stone',
        text: 'Quarry workers have broken into a hollow. A pale stone inside hums when you touch it, and nobody wants to work near it.',
        weight: 2,
        trigger: { buildings: ['quarry'], once: true, minDay: 10 },
        options: [
          { label: 'Dig it out', result: 'The stone was carried to the hut. It still hums at night.', effects: { setFlags: { stone_dug: 0 }, unrest: 3, followUp: { event: 'stone_glows', inDays: 5 } } },
          { label: 'Sell it to a scholar', result: 'A scholar from the city paid well for the stone and took it away.', effects: { resources: { coin: 30 } } },
          { label: 'Wall up the hollow', result: 'The hollow was walled up. The quarry goes quiet.', effects: { unrest: -2 }, safe: true },
        ],
      },
      stone_glows: {
        title: 'The stone glows',
        text: 'The humming stone has begun to glow. Children say it whispers. Some want it gone; others want to listen.',
        weight: 1,
        trigger: { chainOnly: true, flags: ['stone_dug'] },
        options: [
          { label: 'Study it', result: 'Your wisest people sit with the stone through the night.', cost: { coin: 10 }, effects: { followUp: { event: 'stone_awakens', inDays: 6 } } },
          { label: 'Bury it in the forest', result: 'The stone was buried deep in the forest.', effects: { clearFlags: ['stone_dug'], threat: 2 }, safe: true },
        ],
      },
      stone_awakens: {
        title: 'Something wakes in the stone',
        text: 'A calm voice speaks from the stone: it was a guardian of this land, and it offers its blessing in return for a home.',
        weight: 1,
        trigger: { chainOnly: true, flags: ['stone_dug'] },
        options: [
          { label: 'Accept the blessing', result: 'The guardian is pleased. The village feels safer, and the monsters stay back.', effects: { setFlags: { stone_blessing: 0 }, threat: -6, resources: { essence: 5 } }, safe: true },
          { label: 'Break the stone', result: 'The stone shattered. A shard of pure essence was left behind, and the forest howled.', effects: { clearFlags: ['stone_dug'], resources: { essence: 15 }, threat: 5, unrest: 6 } },
        ],
      },
      bandits: {
        title: 'Bandits demand tribute',
        text: 'A band of armed men waits at the edge of the fields. They want coin, or they will take what they like.',
        weight: 2,
        trigger: { minDay: 20, minPop: 22 },
        options: [
          { label: 'Pay 25 coin', result: 'The bandits took the coin and left.', cost: { coin: 25 }, effects: { unrest: 3 } },
          { label: 'Refuse: guards to the fields', result: 'The bandits raided the stores. Guards kept the losses down.', effects: { steal: 0.12, unrest: 2 }, safe: true },
        ],
      },
      travelling_healer: {
        title: 'A travelling healer',
        text: 'A healer with a bag of roots and bottles offers to see your sick.',
        weight: 3,
        trigger: { sick: true },
        options: [
          { label: 'Pay her to treat everyone', result: 'The healer treated everyone who was sick.', cost: { coin: 15 }, effects: { cure: 99 } },
          { label: 'Buy her herbs', result: 'You bought a bag of herbs.', cost: { coin: 10 }, effects: { resources: { herbs: 12 } } },
          { label: 'Thank her and decline', result: 'The healer went on her way.', effects: {}, safe: true },
        ],
      },
      storehouse_fire: {
        title: 'Fire!',
        text: 'Smoke is pouring from a storehouse. Wooden roofs nearby could catch.',
        weight: 1.5,
        trigger: { buildings: ['storehouse'], minDay: 15 },
        weightMods: { perFlammable: 0.08, ifBuilt: { well: 0.35 } },
        incident: 'fire',
        options: [
          { label: 'Bucket line!', result: 'A bucket line saved most of it. Some goods burned and the storehouse needs repair.', effects: { loseShare: { '*goods': 0.08 }, damage: 1, sicken: 1 }, safe: true },
          { label: 'Pull it down to stop the spread', result: 'The storehouse was pulled down before the fire spread. Much was lost.', effects: { loseShare: { '*goods': 0.2 }, damage: 1 } },
        ],
      },
      village_fire: {
        title: 'Fire in the village',
        text: 'A cooking fire got out of hand. Flames are climbing a wooden wall.',
        weight: 1,
        trigger: { minDay: 15 },
        weightMods: { perFlammable: 0.1, ifBuilt: { well: 0.35 } },
        incident: 'fire',
        options: [
          { label: 'Everyone to the buckets', result: 'The fire is out. One building needs repair.', effects: { damage: 1, unrest: 2 }, safe: true },
          { label: 'Pay neighbours to help', result: 'Neighbours helped put it out fast. Nothing was badly damaged.', cost: { coin: 15 }, effects: {} },
        ],
      },
      storm: {
        title: 'A storm is coming',
        text: 'Black clouds over the hills. Fishermen say it will be a bad one.',
        weight: 2,
        trigger: { seasons: [1, 2, 3], minDay: 8, notFlags: ['storm'] },
        incident: 'storm',
        options: [
          { label: 'Tie down the roofs', result: 'Roofs held. Fishing and fields are poor for a few days.', cost: { wood: 10 }, effects: { setFlags: { storm: 3 } } },
          { label: 'Shelter and wait', result: 'The storm tore at a roof. Fishing and fields are poor for a few days.', effects: { setFlags: { storm: 3 }, damage: 1 }, safe: true },
        ],
      },
      festival: {
        title: 'The people want a festival',
        text: 'It has been a long season. The villagers ask for a festival with music and food.',
        weight: 2,
        trigger: { seasons: [1, 2], minPop: 15, minDay: 20 },
        options: [
          { label: 'A grand festival', result: 'A grand festival! People will talk of it for weeks.', cost: { grain: 25, coin: 10 }, effects: { unrest: -18 } },
          { label: 'A small one', result: 'A modest evening of songs.', cost: { grain: 10 }, effects: { unrest: -7 } },
          { label: 'No time for that', result: 'No festival this year. People grumble.', effects: { unrest: 5 }, safe: true },
        ],
      },
      pilgrim: {
        title: 'A pilgrim with a new belief',
        text: 'A pilgrim preaches of the Lantern, a god who rewards honest work. Some villagers listen closely.',
        weight: 2,
        trigger: { minDay: 15, once: true },
        options: [
          { label: 'Let her preach', result: 'The Lantern faith spreads. People feel hopeful, for now.', effects: { unrest: -6, setFlags: { new_faith: 0 }, followUp: { event: 'faith_schism', inDays: 20 } } },
          { label: 'Give her bread and send her on', result: 'The pilgrim moved on.', effects: {}, safe: true },
          { label: 'Drive her out', result: 'The pilgrim was driven out. Some villagers think that was cruel.', effects: { unrest: 4 } },
        ],
      },
      faith_schism: {
        title: 'Old ways and new',
        text: 'Lantern followers and those of the old ways are quarrelling in the fields.',
        weight: 1,
        trigger: { chainOnly: true, flags: ['new_faith'] },
        options: [
          { label: 'Build a shared shrine', result: 'A shrine for both faiths. The quarrel cools.', cost: { stone: 15, coin: 10 }, effects: { setFlags: { shrine: 0 } } },
          { label: 'Let them argue it out', result: 'The quarrel drags on for a while.', effects: { setFlags: { schism: 12 } }, safe: true },
        ],
      },
      deserter: {
        title: 'A deserter asks for shelter',
        text: 'A soldier who ran from a lord\'s army begs to stay. He is strong and willing to work.',
        weight: 2,
        trigger: { minDay: 10, once: true },
        options: [
          { label: 'Take him in', result: 'The deserter joined the village.', effects: { villagers: 1, setFlags: { deserter: 0 }, followUp: { event: 'deserter_hunted', inDays: 10 } } },
          { label: 'Turn him away', result: 'The deserter went on alone.', effects: {}, safe: true },
        ],
      },
      deserter_hunted: {
        title: 'Soldiers at the gate',
        text: 'Riders from the lord\'s army are looking for a deserter. They know he is here.',
        weight: 1,
        trigger: { chainOnly: true, flags: ['deserter'] },
        options: [
          { label: 'Pay them to leave', result: 'The riders took the coin and forgot what they saw.', cost: { coin: 20 }, effects: { clearFlags: ['deserter'] } },
          { label: 'Hand him over', result: 'The deserter was taken away. People are uneasy.', effects: { villagers: -1, unrest: 4, clearFlags: ['deserter'] }, safe: true },
        ],
      },
      lost_child: {
        title: 'A child lost in the forest',
        text: 'A girl went berry-picking and has not come back. It is getting dark.',
        weight: 2,
        trigger: { minDay: 8, minPop: 12 },
        options: [
          { label: 'Send a search party', result: 'The search party found her by a stream, and some herbs on the way.', effects: { unrest: -4, resources: { herbs: 4 } } },
          { label: 'Light fires and wait', result: 'She found her own way home at dawn, cold and frightened.', effects: { unrest: 3 }, safe: true },
        ],
      },
      tavern_brawl: {
        title: 'A brawl at the tavern',
        text: 'Two families came to blows over a spilled cup. Benches are broken and both sides want justice.',
        weight: 3,
        trigger: { minDay: 20, buildings: ['tavern'] },
        options: [
          { label: 'Pay for the damage yourself', result: 'You paid for new benches. Both families grumble but shake hands.', cost: { coin: 20 }, effects: { unrest: -4 } },
          { label: 'Close the tavern for a week', result: 'The tavern is shut for a week. Quiet, and sulky.', effects: { unrest: 5 } },
          { label: 'Let them sort it out', result: 'They sorted it out, loudly. A shed was damaged in the scuffle.', effects: { damage: 1, unrest: 2 }, safe: true },
        ],
      },
      wandering_bard: {
        title: 'A wandering bard',
        text: 'A bard with a battered lute offers to play in the square for a few nights, for coin and a bed.',
        weight: 2,
        trigger: { minDay: 15, minPop: 20 },
        options: [
          { label: 'Pay for three nights of songs', result: 'Three nights of songs and dancing. People hum at work.', cost: { coin: 15 }, effects: { unrest: -8 } },
          { label: 'Ask for songs about your village', result: 'The bard will sing of your village on the road. Travellers may come.', cost: { coin: 30 }, effects: { unrest: -4, villagers: 1 } },
          { label: 'No coin for songs', result: 'The bard moved on, singing about stingy villages.', effects: {}, safe: true },
        ],
      },
      old_map: {
        title: 'An old map in the school',
        text: 'A scholar found a map in a donated book. It marks a "cache of the old kings" a day\'s walk away.',
        weight: 2,
        trigger: { minDay: 30, buildings: ['school'], once: true },
        options: [
          { label: 'Send five people to dig', result: 'They came back with an old chest: coins and a little metal.', effects: { resources: { coin: 45, metal: 6 } } },
          { label: 'Sell the map to a collector', result: 'A collector paid well for the map.', effects: { resources: { coin: 25 } }, safe: true },
        ],
      },
      shrine_vision: {
        title: 'A vision at the shrine',
        text: 'A mystic woke in the night speaking of a river of light under the village. The others want to hold a vigil.',
        weight: 2,
        trigger: { minDay: 30, buildings: ['shrine'] },
        options: [
          { label: 'Hold the vigil (5 days)', result: 'The vigil drew mana up from the deep: the shrine hums.', effects: { resources: { mana: 30, herbs: 2 } } },
          { label: 'Call it a bad dream', result: 'The mystics are disappointed, but work goes on.', effects: { unrest: 1 }, safe: true },
        ],
      },
      market_fair: {
        title: 'A travelling fair',
        text: 'A fair of stalls and wagons asks to set up by your market for a few days. They will pay for the ground and buy food.',
        weight: 2,
        trigger: { minDay: 25, minPop: 25, buildings: ['market'] },
        options: [
          { label: 'Welcome them, and sell them bread', result: 'The fair bought bread and paid ground rent. Good days.', effects: { resources: { coin: 50, bread: -20 }, unrest: -3 } },
          { label: 'Charge only ground rent', result: 'The fair paid its ground rent and moved on.', effects: { resources: { coin: 20 } }, safe: true },
        ],
      },
      wedding: {
        title: 'A wedding',
        text: 'Two of your oldest families are joining by marriage. They ask whether the village will hold the feast.',
        weight: 3,
        trigger: { minDay: 20, minPop: 22 },
        options: [
          { label: 'A feast for everyone', result: 'A grand feast: the whole village danced till dawn.', cost: { grain: 25 }, effects: { unrest: -10 } },
          { label: 'A gift from the village', result: 'You sent the couple a cart of wood and a pot of coin.', cost: { coin: 10, wood: 10 }, effects: { unrest: -4 } },
          { label: 'Let the families pay', result: 'A small wedding. The families notice the village gave nothing.', effects: { unrest: 2 }, safe: true },
        ],
      },
      hard_winter_wolves: {
        title: 'Wolves in the snow',
        text: 'Hungry wolves circle the fields at night. Tracks lead toward the dens.',
        weight: 3,
        trigger: { minDay: 90, seasons: [3] },
        options: [
          { label: 'Pay hunters to thin them', result: 'The hunters brought back hides and bones. The dens are quieter.', cost: { coin: 20 }, effects: { resources: { hide: 5, bone: 3 }, threat: -2 } },
          { label: 'Keep everyone indoors at night', result: 'Indoors at night: slower work, but no one is hurt.', effects: { unrest: 3 }, safe: true },
          { label: 'Ignore them', result: 'The wolves grow bold, and the dens grow stronger.', effects: { threat: 3 } },
        ],
      },
      mine_collapse: {
        title: 'A tunnel gives way',
        text: 'Part of the mine collapsed with a roar. Two miners are hurt and the shaft is blocked.',
        weight: 2,
        trigger: { minDay: 25, buildings: ['mine'] },
        options: [
          { label: 'Shore it up with good timber', result: 'New beams in the shaft. The miners trust it again.', cost: { planks: 15 }, effects: { sicken: 1, unrest: -2 } },
          { label: 'Dig them out and carry on', result: 'The miners are out, bruised. The shaft is damaged.', effects: { sicken: 2, damage: 1 }, safe: true },
        ],
      },
      rich_vein: {
        title: 'A rich vein',
        text: 'Miners struck a seam of bright ore. Digging it out fast means long hours.',
        weight: 2,
        trigger: { minDay: 25, buildings: ['mine'] },
        options: [
          { label: 'Double shifts for a week', result: 'Long hours, a pile of ore. The miners are tired and grumbling.', effects: { resources: { ore: 30 }, unrest: 4 } },
          { label: 'Dig it out at the usual pace', result: 'The vein will keep. Some good ore already.', effects: { resources: { ore: 10 } }, safe: true },
        ],
      },
      masterwork: {
        title: 'A smith\'s masterwork',
        text: 'Your smith wants to forge a set of fine tools, the kind that last a lifetime. It would eat a lot of metal.',
        weight: 2,
        trigger: { minDay: 30, buildings: ['smithy'] },
        options: [
          { label: 'Give her the metal', result: 'Beautiful tools: the village is proud of them.', cost: { metal: 8 }, effects: { resources: { tools: 8 }, unrest: -2 } },
          { label: 'Ordinary tools will do', result: 'The smith shrugs and goes back to ordinary work.', effects: {}, safe: true },
        ],
      },
      drought: {
        title: 'A dry summer',
        text: 'No rain for weeks. The fields are cracking and the stream is low.',
        weight: 2,
        trigger: { minDay: 30, seasons: [1], notFlags: ['blight'] },
        options: [
          { label: 'Dig ditches from the river', result: 'Hard work with spades, but the fields drink again.', cost: { wood: 20, stone: 10 }, effects: { unrest: 2 } },
          { label: 'Pray for rain', result: 'The rain came late. The harvest will be thin for a while.', effects: { setFlags: { blight: 12 } }, safe: true },
        ],
      },
      rival_family: {
        title: 'A rival family',
        text: 'The richest family in the village says it should have a voice in how things are run. Others are listening.',
        weight: 2,
        trigger: { minDay: 60, minPop: 40, once: true },
        options: [
          { label: 'Give them a seat at the moot', result: 'They have a seat at the moot and pay their share gladly.', effects: { resources: { coin: 40 }, unrest: -3 } },
          { label: 'Buy them off', result: 'Coin changed hands. They are quiet, for now.', cost: { coin: 60 }, effects: { unrest: -6 } },
          { label: 'Refuse them', result: 'You refused. They are sulking, and so are their friends.', effects: { unrest: 8 }, safe: true },
        ],
      },
      crown_quartermaster: {
        title: "The crown's quartermaster",
        text: "A royal officer rides in with a wagon and a writ: the realm is at war and the army is hungry. He asks what your village will give.",
        weight: 6,
        trigger: { minDay: 10, flags: ['realm_at_war'], notFlags: ['crown_asked'] },
        options: [
          { label: 'Fill his wagon with grain', result: 'The wagon rolls away full. The crown will hear of it (favour +6).', cost: { grain: 40 }, effects: { setFlags: { crown_helped: 60, crown_asked: 40 } } },
          { label: 'Give coin instead', result: 'Coin for the war chest. The crown will hear of it (favour +6).', cost: { coin: 30 }, effects: { setFlags: { crown_helped: 60, crown_asked: 40 } } },
          { label: 'Send him away with nothing', result: 'The officer leaves with an empty wagon and a sour face (favour -6).', effects: { setFlags: { crown_refused: 60, crown_asked: 40 }, unrest: -2 }, safe: true },
        ],
      },
      twins: {
        title: 'Twins!',
        text: 'Twins were born in the village, both healthy and loud. The midwife says it is a lucky sign.',
        weight: 2,
        trigger: { minDay: 20, minPop: 15 },
        options: [
          { label: 'Give the parents a gift of grain', result: 'The parents are grateful. Two new villagers!', cost: { grain: 10 }, effects: { villagers: 2, unrest: -3 } },
          { label: 'Congratulations', result: 'Two new villagers!', effects: { villagers: 2 }, safe: true },
        ],
      },
    },
  },
  monsters: {
    densPerRealm: 2,
    kinds: {
      wolves: { name: 'Wolf den', monsters: 'Dire wolves', terrain: 'forest', drops: { hide: 0.4, bone: 0.2 } },
      trolls: { name: 'Troll cave', monsters: 'Cave trolls', terrain: 'rock', drops: { bone: 0.4, essence: 0.08 } },
      drowners: { name: 'Drowner nest', monsters: 'Drowners', terrain: 'shore', drops: { essence: 0.12, hide: 0.2 } },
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
    monsterTicksPerTile: 3,
    fightTicks: 90,
    threatLevels: [
      { name: 'Low', below: 9 },
      { name: 'Medium', below: 14 },
      { name: 'High', below: 20 },
      { name: 'Severe', below: 1e9 },
    ],
  },
  growth: {
    hall: [
      { name: 'Village hut', desc: 'Where it all starts.', cost: {}, minPop: 0, storage: 0 },
      { name: 'Village hall', desc: 'A proper hall for the moot. Unlocks the School, the Shrine and level 2 buildings. +60 storage.', cost: { wood: 70, stone: 40, coin: 20 }, minPop: 25, storage: 60 },
      { name: 'Town hall', desc: 'Stone walls and a bell tower: a real town. Unlocks level 3 buildings and deeper studies. +120 storage. +1 prestige a month.', cost: { planks: 60, stone: 120, coin: 60, tools: 5 }, minPop: 40, storage: 120, prestige: 1 },
      { name: 'Keep', desc: 'A stone keep: the seat of a lord. +200 storage, and the crown takes you seriously: +3 prestige a month.', cost: { planks: 100, stone: 200, metal: 20, coin: 150 }, minPop: 60, storage: 200, prestige: 3 },
    ],
    upgrade: { maxLevel: 3, costMult: [0, 1.5, 2.5], outputPerLevel: 0.4 },
    research: {
      rotation: { name: 'Crop rotation', desc: 'Rest a field every third year: farms give +20%.', cost: 20, hall: 2, requires: [], effects: { jobOutput: { food: 0.2 } } },
      nets: { name: 'Better nets', desc: 'Fishing +25%.', cost: 15, hall: 2, requires: [], effects: { jobOutput: { fishing: 0.25 } } },
      felling: { name: 'Felling saws', desc: 'Wood and sawmills +20%.', cost: 20, hall: 2, requires: [], effects: { jobOutput: { wood: 0.2, sawing: 0.2 } } },
      ledgers: { name: 'Ledgers', desc: 'Written accounts: taxes bring in +25% coin.', cost: 25, hall: 2, requires: [], effects: { tax: 0.25 } },
      masonry: { name: 'Masonry', desc: 'Quarries and mines +25%.', cost: 30, hall: 2, requires: ['felling'], effects: { jobOutput: { stone: 0.25, mining: 0.25 } } },
      herblore: { name: 'Herb lore', desc: 'Herbs and healing +30%.', cost: 25, hall: 2, requires: [], effects: { jobOutput: { herbs: 0.3, healing: 0.3 } } },
      mysteries: { name: 'Lesser mysteries', desc: 'Mystics understand the land: mana +30%.', cost: 25, hall: 2, requires: [], effects: { mana: 0.3 } },
      cellars: { name: 'Cellars', desc: 'Dug cellars: +80 storage for everything.', cost: 35, hall: 2, requires: ['masonry'], effects: { storage: 80 } },
      bellows: { name: 'Bellows', desc: 'Smelters and smithies +30%.', cost: 45, hall: 3, requires: ['masonry'], effects: { jobOutput: { smelting: 0.3, smithing: 0.3 } } },
      ovens: { name: 'Brick ovens', desc: 'Mills and bakeries +30%.', cost: 40, hall: 3, requires: ['rotation'], effects: { jobOutput: { milling: 0.3, baking: 0.3 } } },
      academy: { name: 'Village academy', desc: 'Scholars teach scholars: study +40%.', cost: 50, hall: 3, requires: ['ledgers'], effects: { jobOutput: { scholar: 0.4 } } },
      greater: { name: 'Greater mysteries', desc: 'Mana +60%.', cost: 60, hall: 3, requires: ['mysteries'], effects: { mana: 0.6 } },
    },
    manaByPower: [0.5, 1, 1.6, 2.4],
    manaCap: 150,
    spells: {
      bless: { name: 'Bless the fields', desc: 'Farms, fishing and herbs +40% for 15 days.', mana: 30, days: 15, jobOutput: { food: 0.4, fishing: 0.4, herbs: 0.4 } },
      ward: { name: 'Ward the village', desc: 'A ring of old signs: +12 defence against raids for 20 days.', mana: 40, days: 20, defence: 12 },
      mend: { name: 'Healing light', desc: 'Every sick villager is healed at once.', mana: 25, days: 0, heal: true },
      smite: { name: 'Curse the den', desc: 'Halve the threat of the nearest monster den you know of.', mana: 50, days: 0, smite: 0.5 },
      haste: { name: 'Quickening', desc: 'Builders and crafters +30% for 10 days.', mana: 35, days: 10, jobOutput: { build: 0.3, milling: 0.3, baking: 0.3, sawing: 0.3, smelting: 0.3, smithing: 0.3 } },
      greenwake: { name: 'Greenwake', desc: 'The land wakes green: farms, herbs and woodcutters +50% for 15 days.', mana: 45, days: 15, school: 'Verdant magic', jobOutput: { food: 0.5, herbs: 0.5, wood: 0.5 } },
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
  caravan: { minAmount: 40, maxAmount: 400, days: 12, priceMult: 1.4, lossChance: 0.12, lossShare: 0.5, maxOut: 2, places: ['the river towns', 'the southern ports', 'the hill holds', 'the great autumn fair', 'the capital', 'the salt road markets'] },
  goals: [
    { id: 'wood', text: 'Build a Woodcutter camp', hint: 'Build tab (B), Materials. Place it next to forest.', check: { kind: 'build', type: 'woodcutter', count: 1 }, reward: { stone: 10 } },
    { id: 'farms', text: 'Build 3 Farms', hint: 'Build tab, Food. Farms give most in autumn: start early.', check: { kind: 'build', type: 'farm', count: 3 }, reward: { grain: 20 } },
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
    { id: 'upgrade', text: 'Upgrade a workplace', hint: 'Click a farm, woodcutter or workshop on the map and press Upgrade.', check: { kind: 'upgrade' }, reward: { coin: 20 } },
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
  villageWar: { sackCooldownDays: 5, lootPerSoldier: 15, coinShare: 0.25, goodsShare: 0.12, chaseRadius: 8, botDeclareFromDay: 40, botDeclareChance: 0.01, botDeclareRatio: 2, botAttackRatio: 1.3, botPeaceDays: 12, warUnrest: 2, deathShare: 0.35 },
  troops: {
    gear: {
      club: { name: 'Club', slot: 'weapon', attack: 0, defence: 0, cost: {}, desc: 'A stout stick. Free, and every soldier has one.' },
      spear: { name: 'Spear', slot: 'weapon', attack: 0.2, defence: 0.05, cost: { wood: 1, metal: 1 }, desc: 'Cheap and steady: keeps foes at a distance.' },
      axe: { name: 'Axe', slot: 'weapon', attack: 0.3, defence: 0, cost: { wood: 1, metal: 1, tools: 1 }, needs: 'smithy', desc: 'Hits hard, guards nothing.' },
      sword: { name: 'Sword', slot: 'weapon', attack: 0.45, defence: 0.05, cost: { metal: 3 }, needs: 'smithy', desc: 'The best hand weapon. Costly metal.' },
      bow: { name: 'Bow', slot: 'weapon', attack: 0.15, defence: 0, ranged: true, cost: { wood: 2, planks: 1 }, desc: 'Strikes from a distance: archers hit before the enemy reaches them.' },
      crossbow: { name: 'Crossbow', slot: 'weapon', attack: 0.35, defence: 0, ranged: true, cost: { planks: 2, metal: 1 }, needs: 'smithy', desc: 'Slow but deadly at a distance.' },
      padded: { name: 'Padded coat', slot: 'armour', attack: 0, defence: 0.12, cost: { hide: 2 }, desc: 'Layers of hide and cloth.' },
      mail: { name: 'Mail shirt', slot: 'armour', attack: 0, defence: 0.25, cost: { metal: 3 }, needs: 'smithy', desc: 'Rings of iron. Good against cuts.' },
      plate: { name: 'Plate', slot: 'armour', attack: 0, defence: 0.4, cost: { metal: 6, coin: 10 }, needs: 'barracks', desc: 'Heavy plates over mail. The best armour.' },
      buckler: { name: 'Wooden shield', slot: 'shield', attack: 0, defence: 0.08, cost: { planks: 1 }, desc: 'Planks and a handle.' },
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
    rangedReach: 4,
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
    winHpLoss: 0.2,
    loseHpLoss: 0.4,
    battle: { foePower: 4, maxFoes: 8, reach: 1.5, aggro: 6, foeTicksPerTile: 4, evenFightTicks: 360, woundShare: 0.55, giveUpTicks: 600 },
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
