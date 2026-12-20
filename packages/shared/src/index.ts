// Shared types and the network protocol, used by sim, server and client.
// Everything here is plain data that serialises to JSON and back exactly.

/** Bumped whenever the client/server message format changes. */
export const PROTOCOL_VERSION = 1;

/** Resource ids come from the game config (grain, wood, planks, coin, ...). */
export type ResourceKind = string;

export type Stock = Record<ResourceKind, number>;

/** Job ids come from the game config (food, wood, milling, build, ...). */
export type JobKind = string;

/** Headcount per job (how many people are assigned to it). Missing jobs count as 0. */
export type Headcounts = Record<JobKind, number>;

/** A realm's workforce plan: fixed headcounts per job, locks, and where newcomers go. */
export interface Workforce {
  /** People assigned to each job. Everyone else is in the idle pool. */
  jobs: Headcounts;
  /** Day each group's assignment stops being locked (changing it before then costs extra). */
  lockedUntil: Record<string, number>;
  /** New villagers (births, arrivals) join this group automatically; null = idle pool. */
  autoAssign: string | null;
}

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
  blocked: { status: 'noInput' | 'outputFull' | 'noForest'; reason: string } | null;
  /** Damaged by a raid, fire or storm: it works again once builders repair it (built is false meanwhile). */
  damaged: string | null;
  /** Upgrade level, 1 to 3: each level above 1 makes it work faster. */
  level: number;
  /** Footprint size in tiles (size x size); x, y is its door, the bottom-middle tile. Missing = 1 (older saves). */
  size?: number;
}

/**
 * working: doing its job. idle: no workers. noInput: missing an ingredient.
 * outputFull: storage for its product is full. waiting: a site with no builders.
 * construction: being built. ok: needs no workers (huts, houses).
 */
export type BuildingStatus = 'working' | 'idle' | 'noInput' | 'outputFull' | 'noForest' | 'waiting' | 'construction' | 'ok';

export type LogType = 'birth' | 'death' | 'starvation' | 'shortage' | 'built' | 'placed' | 'idle' | 'blocked' | 'info' | 'season' | 'trade' | 'coin' | 'unrest' | 'sickness' | 'event' | 'raid' | 'den' | 'unlock' | 'squad' | 'work' | 'people' | 'knowledge';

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
  /** The den it is about (for the Locate button). */
  denId?: number;
}

export type VillagerState = 'idle' | 'toWork' | 'working' | 'toStore' | 'toFetch' | 'toRest' | 'resting';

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
  /** Given name and family name, whether she is a woman, and the game day they were born (negative = before the village). */
  name?: string;
  female?: boolean;
  born?: number;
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
  /** Ingredients picked up at a store and carried to the workshop (given back if the trip is cut short). */
  fetched?: Record<string, number> | null;
  /** Ticks of work left in the villager's tool (0 = no tool). */
  tool: number;
  /** The job this villager is assigned to (the workforce plan), or null when in the idle pool. */
  role: JobKind | null;
  /** Proficiency per job group, 0..100. */
  skill: Record<string, number>;
  /** Retraining: work is slowed by `penalty` (0..1) on day `penaltyFrom`, recovering fully over `penaltyDays` days. */
  penalty: number;
  penaltyFrom: number;
  penaltyDays: number;
  /** Squad (soldiers only). */
  /** The job held before going to the idle pool (moving them on costs retraining from there), or null. */
  prevRole: JobKind | null;
  squadId: number | null;
  /** Soldier health 0..1 (wounded soldiers recover over days). */
  hp: number;
  /** In a live fight: his swing and how far blows have shoved him (see FightState). */
  fx?: FightState;
  /** Days of sickness left (0 = healthy). Sick villagers rest and do not work. */
  sick: number;
  /** On strike today (high unrest). */
  striking: boolean;
  /** Which race they belong to (config.peoples.kinds key) and its subrace. */
  people: string;
  sub: string;
  /** Small number that picks skin, hair and beard from their people's looks. */
  looks: number;
  /** In a province village built from a site: the PersonRec id this villager stands for. */
  personId?: number;
  /** Character traits and faction lean (see sim folkRoll). Rolled from the seed when they first appear. */
  traits?: string[];
  lean?: Record<string, number>;
  /** Soldiers: experience, rank (config.troops.ranks index) and the gear they carry. */
  xp?: number;
  rank?: number;
  kit?: Kit;
  /** The real items behind kit (tier, wear, maker); kit always names the same types. */
  items?: Partial<Record<'weapon' | 'armour' | 'shield', GearItem>>;
  /** Quality tier (config.troops.tiers index) of the tool in hand. */
  toolTier?: number;
  /** The quality tool in hand (returns worn to the armoury when it gives out). */
  toolItem?: GearItem;
  /** Soldiers: training points per stat (levels come from config.troops.training.levelPoints). */
  train?: Partial<Record<TrainStat, number>>;
}

/** The stats a soldier can be trained in. */
export type TrainStat = 'strength' | 'health' | 'initiative' | 'morale' | 'speed' | 'sight' | 'skill';

/**
 * One physical piece of gear: a weapon, armour, shield or tool.
 * tier indexes config.troops.tiers (0 Crude .. 4 Relic); dur is 0..100 wear (100 = new); maker is the people who forged it ('' = unknown).
 */
export interface GearItem {
  id: number;
  type: string;
  tier: number;
  dur: number;
  maker?: string;
}

/** A standing Smithy order: make qty of one item type at one quality tier into the armoury, then go back to plain tools. */
export interface SmithOrder {
  id: number;
  type: string;
  tier: number;
  qty: number;
  done: number;
}

/** The gear one soldier carries (config.troops.gear ids; '' = nothing in that slot). */
export interface Kit {
  weapon: string;
  armour: string;
  shield: string;
}

/** One side's record of a war between two villages. */
export interface VillageWar {
  with: number;
  since: number;
  kills: number;
  losses: number;
  sacked: number;
  wasSacked: number;
  lastSack: number;
  /** Buildings of theirs you raided, and of yours they raided. */
  raided?: number;
  wasRaided?: number;
  /** Who declared this war (a realm id) and the reason given, for the alert the other side sees. */
  by?: number;
  why?: string;
  /** They offered peace (a white peace when there is no deal with it). */
  peaceOffer?: boolean;
  /** What they ask of you for that peace. */
  peaceDeal?: VillagePeaceDeal;
}

/** One side's half of a village peace: coin it pays, or its whole village taken over, and other terms. */
export interface VillageTerms {
  coin: number;
  takeover: boolean;
  /** The payer pays coin every day until the truce ends. */
  reparations?: boolean;
  /** The payer is shamed: its people grow angry (grievance). */
  humiliate?: boolean;
  /** The payer is embargoed by the payee until the truce ends (no caravans or visiting traders either way). */
  embargo?: boolean;
  /** The payer signs a trade pact with the payee (tariff cut, order priority) and lifts any embargo. */
  pact?: boolean;
}

/** Terms of a peace between villages, put by one village to the other: what it asks of them, and what it gives in return. */
export interface VillagePeaceDeal extends VillageTerms {
  /** What the village making the offer gives in return (same kinds of terms, the other way). */
  give?: VillageTerms;
}

/** A kind of soldier the player designs: a name and the gear its soldiers should carry. */
export interface TroopDesign extends Kit {
  id: number;
  name: string;
  /** Lowest quality tier the design accepts (default Standard). */
  tier?: number;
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
  /** Run by the computer (a neighbour village, not a player). */
  computer?: boolean;
  /** Taken over by this village in a war: its people and buildings are theirs now, and it plays no more. */
  conqueredBy?: number;
  /** No new war with these villages before this day (village id -> day). */
  truceUntil?: Record<number, number>;
  /** War reparations this village owes: coin a day to village `to` until day `until`. */
  reparations?: { to: number; perDay: number; until: number }[];
  hutId: number;
  stock: Stock;
  workforce: Workforce;
  /** Soldiers' squads. */
  squads: Squad[];
  /** Kinds of soldier the player has designed, spare gear in store, and how far each kind of gear has been improved at the forge. */
  troopDesigns?: TroopDesign[];
  /** Old saves only (counts by type): turned into items on load. */
  armoury?: Record<string, number>;
  /** The armoury: every spare gear item (and quality tool) the village holds. */
  items?: GearItem[];
  /** Smithy orders, worked first to last. */
  smithOrders?: SmithOrder[];
  /** Repair worn gear automatically each day (missing = on). */
  autoRepair?: boolean;
  /** Gear on the trader's cart while it calls at the market. */
  traderGear?: GearItem[];
  forge?: Record<string, number>;
  /** Wars with other villages: since which day, soldiers killed and lost, times sacked (by us / them), and a peace offer waiting from them. */
  wars?: VillageWar[];
  /** Buildings this realm can build (unlocked), for "New: ..." log lines. */
  unlocked: string[];
  /** Town hall level (1 = the first hut): higher levels unlock buildings, upgrades and more storage. */
  hall: number;
  /** The village's own learning: finished studies, the one in progress and its points. */
  /** Village studies: discovered (shown in the School) by growing the economy, then done once the School finishes them. */
  research: { done: string[]; current: string | null; progress: number; discovered: string[] };
  /** Spells in effect: spell id -> day it ends. */
  spells: Record<string, number>;
  /** Town works finished: work id -> level (roads, walls, gardens...). */
  works?: Record<string, number>;
  /** Caravans out on the road: goods sold in a far market, coin coming back on day `back`. */
  caravans?: Caravan[];
  /** The Market's own store (separate from the village stores): what caravans carry out and bring home. */
  marketStock?: Record<string, number>;
  /** Caravans you own (the first Market brings one; more are bought). Missing = the starting number. */
  fleet?: number;
  /** Purchase orders waiting for you (Trade pop-up, Orders tab). */
  orders?: TradeOrder[];
  /** Your buy requests (shopping list) and their latest results. */
  buys?: BuyReq[];
  /** Traders visiting your Market (Traders tab). */
  traders?: VisitingTrader[];
  /** Trade reputation: rises when you fill orders, falls when you let them lapse. */
  tradeRep?: number;
  /** Trade pacts with other villages (realm ids): cheaper tariffs, safer roads, orders from that village come first. */
  tradePacts?: number[];
  /** Villages that have offered you a trade pact. */
  pactOffers?: number[];
  /** Embargoes this village has put on others: realm id -> last day. Blocks caravans and traders both ways. */
  embargo?: Record<number, number>;
  /** Next id for orders and traders (kept per village so the world's own id counter is untouched). */
  tradeSeq?: number;
  /** Figures at the start of the year, for the yearly chronicle in the log. */
  /** Winter figures: taken when winter starts, and the report written when it ends (shown as a pop-up). */
  winterStart?: { year: number; pop: number; deaths: number; unrest: number };
  winterReport?: { id: number; year: number; pop: number; popStart: number; deaths: number; food: number; fuel: number; unrest: number; unrestStart: number };
  yearStart?: { year: number; pop: number; births: number; deaths: number; produced: number; coin: number; studies: number; goals: number; hamlets: number };
  /** The faith of the land the village stands on (world map religion id). */
  faith?: string;
  /** The age of the world (from the world map): later ages bring better guns and workshops, and weaker magic. */
  age?: number;
  /** A steward who runs the village (buildings, jobs, trade, events, squads) when its leader is away, or always. Missing = off. */
  steward?: 'off' | 'away' | 'always';
  /** What the steward may do. Missing keys = allowed. */
  stewardRules?: StewardRules;
  /** Envoys you keep in other player villages: realm id -> last day. */
  envoys?: Record<number, number>;
  /** Spy network in each other village (0..1): grows from spies sent and squads scouting near them, fades a little each day. */
  spies?: Record<number, number>;
  /** Player villages allied with this one, and offers of alliance waiting for an answer (from those villages). */
  allies?: number[];
  allyOffers?: number[];
  /** What each other village thinks of this one (their realm id -> -100..100). Schemes, feasts and tribute move it; computer villages act on it. */
  regard?: Record<number, number>;
  /** Day this village last schemed against each other village (realm id -> day): one scheme each a few days. */
  schemeDay?: Record<number, number>;
  /** The magic of the land the village stands on (from the world map): strongest school and how strong (0-3). */
  magic: { school: string; power: number };
  /** Small villages around yours (in your part of the land): befriend, trade with, or take them over. */
  hamlets: Hamlet[];
  /** Goals reached (ids from config.goals), in order. */
  goals: string[];
  /** Units of goods produced so far (all kinds), for stats. */
  produced: number;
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
  /** Where stock came from and went today, per resource then cause (for the top-bar breakdown). Old saves lack it. */
  flow?: Record<string, Record<string, number>>;
  /** The same for the last full day. */
  lastDayFlow?: Record<string, Record<string, number>>;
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
  /** Relics brought up from cleared deep caves: each makes every soldier a little stronger (missing = 0). */
  relics?: number;
  /** How many of the late-awakening caves (config monsters.awaken) have been placed for this realm (missing = 0). */
  awakened?: number;
  /** The three policy sliders, each a level from 0 (very low) to 4 (very high). */
  policy: Policy;
  /** Village laws in force (config laws.defs keys; missing = none). */
  laws?: string[];
  /** Day each law was last enacted or repealed (missing = never): it cannot change again for config laws.cooldownDays. */
  lawDay?: Record<string, number>;
  /** Story flags, with the day they run out (0 = never). */
  flags: Record<string, number>;
  /** Events waiting for a decision. */
  events: PendingEvent[];
  /** Follow-up events booked for a later day. */
  scheduled: { event: string; day: number; ctx?: EventCtx }[];
  /** Day the last event card appeared. */
  lastEventDay: number;
  /** Day the realm was founded (raids grow with the village's age). */
  founded: number;
  /** The race and subrace that founded the realm. */
  founders: string;
  foundersSub: string;
  /** 0..1: how used to each other the village's peoples are. */
  familiarity: number;
}

export type SquadOrderKind = 'post' | 'move' | 'attack' | 'guard' | 'scout' | 'engage';

/** How a squad stands: a plain line, a tight shield wall, spread out loose, or a wedge for charging. */
export type Formation = 'line' | 'shieldwall' | 'loose' | 'wedge';

/** How a squad fights: hold its ground, press forward, skirmish (strike and step back), fall back, or rally. */
export type Stance = 'hold' | 'press' | 'skirmish' | 'fallback' | 'rally';

/** A squad's special moves, each with a wait before it can be used again. */
export type SquadMoveKind = 'volley' | 'brace' | 'charge';

/** A spot a squad walks to after its current one (shift + right-click). */
export interface Waypoint {
  x: number;
  y: number;
  face?: number;
}

export interface SquadOrder {
  kind: SquadOrderKind;
  x: number;
  y: number;
  /** Neighbour village being taken by force. */
  hamletId?: number;
  /** Den being attacked. */
  denId?: number;
  /** One den creature out roaming being hunted down (its den and camp-local id). */
  prey?: { denId: number; occId: number };
  /** Enemy village being attacked. */
  targetRealm?: number;
  /** One building of that enemy village to raid (instead of the town hall). */
  buildingId?: number;
  /** A live fight being joined (packs of animals, defenders of a village). */
  battleId?: number;
  /** One enemy in a live fight to go for ('engage'). */
  foeId?: number;
  /** Which way to face on arrival (radians, 0 = east, PI/2 = south). */
  face?: number;
  /** Further spots to walk to, in turn, after this one (move orders only). */
  queue?: Waypoint[];
  /** Name of the player who gave it. */
  by: string;
  tick: number;
}

/** Soldiers that move and fight together, under the player's direct orders. */
export interface Squad {
  id: number;
  name: string;
  order: SquadOrder;
  /** Where the squad is (its leader's tile). */
  x: number;
  y: number;
  path: Tile[];
  moveTicks: number;
  /** marching, holding (at its target), fighting. */
  state: 'marching' | 'holding' | 'fighting';
  /** Which troop design this squad follows (Realm.troopDesigns id). */
  design?: number;
  /** How the soldiers stand (missing = line). */
  formation?: Formation;
  /** Which way the squad faces (radians, 0 = east). Blows from the side and back hurt more. */
  facing?: number;
  /** Fighting spirit 0..1 (missing = 1). At the bottom the squad breaks and runs. */
  morale?: number;
  /** Daily drill focus at the post (a TrainStat), and the squad's cached average training multipliers. */
  drill?: TrainStat;
  stats?: { speed: number; sight: number; initiative: number; morale: number };
  /** Running away until this tick: no orders until they rally. */
  routUntil?: number;
  /** Tiles walked since it last fought: a squad that runs into the enemy charges. */
  run?: number;
  /** Ticks spent raiding a building unopposed. */
  raidTicks?: number;
  /** Turned aside by an enemy squad holding its ground: fight it, then carry on with the order. */
  diverted?: boolean;
  /** How it fights (missing = hold). */
  stance?: Stance;
  /** Special moves: the tick each one is ready again. */
  moveReady?: Partial<Record<SquadMoveKind, number>>;
  /** A special move under way, until this tick. */
  act?: { move: SquadMoveKind; until: number };
  /** Stepping back (skirmish): keeps facing this way (radians) instead of turning its back. */
  backstep?: number;
}

/** One den defender in a live battle. */
export interface Foe {
  id: number;
  kind: string;
  x: number;
  y: number;
  path: Tile[];
  moveTicks: number;
  hp: number;
  maxHp: number;
  power: number;
  /** Squad it is going for, if any. */
  target: number | null;
  /** Which way it faces (radians). */
  facing?: number;
  /** Fighting spirit 0..1 (missing = 1); when it breaks, the foe runs. */
  morale?: number;
  /** Knocked off its feet by a charge until this tick: it cannot strike back. */
  stunUntil?: number;
  /** Strikes from this far (archers among village defenders). Missing = melee. */
  reach?: number;
  /** Running away (broken); gone from the fight at fleeUntil. */
  fleeing?: boolean;
  fleeUntil?: number;
  /** The cave's master, met at the bottom of an expedition: bigger, and never loses heart. */
  boss?: boolean;
  /** The camp occupant this foe is (den defenders and raiders), so the camp loses those who fall. */
  occ?: number;
  /** Where its current path leads (so it re-routes as soon as its goal moves). */
  goal?: Tile;
  /** Its swing and how far blows have shoved it (see FightState). */
  fx?: FightState;
}

/**
 * One fighter's body in a live fight: blows come in swings (wind up, strike, recover) and shove.
 * ox/oy: tiles he is pushed off his spot (springs back); wind: tick his raised blow lands; next: earliest
 * tick he can raise the next one; down: knocked off his feet until this tick.
 */
export interface FightState {
  ox: number;
  oy: number;
  wind?: number;
  next: number;
  down?: number;
}

/** One blow in a live fight, for the screen: who swung (soldier = villager id, monster = foe id), at whom, and what came of it. */
export interface Blow {
  tick: number;
  by: 'squad' | 'foe';
  u: number;
  to: number;
  /** 'hit' plain; 'miss' dodged; 'block' on a shield; 'crit' a heavy one; 'stagger' broke his swing; 'cover' a mate stepped in; 'charge' ran in; 'kill' the last one. */
  out: 'hit' | 'miss' | 'block' | 'crit' | 'stagger' | 'cover' | 'charge' | 'kill';
  /** Share of the victim's life it took (0..1). */
  dmg: number;
}

/** A live raid: its target and how it is going. */
export interface RaidInfo {
  /** Target tile and what it is ("the Field"). */
  tx: number;
  ty: number;
  what: string;
  /** Strength when it set out. */
  strength: number;
  /** The village had early warning (a Watchtower). */
  warned: boolean;
  /** Tick the first raider reached the target (plundering since then). */
  at?: number;
  /** Squads that went out to meet it. */
  met?: number[];
  /** Squads going out to it right now (refreshed every few ticks), for the fight bar. */
  answering?: number[];
}

/** One blow in a live fight, kept a short while so the screen can show it (swing, arrow, FLANK!). */
export interface BattleHit {
  tick: number;
  /** 'squad': one of your squads struck a foe; 'foe': a foe struck a squad. */
  by: 'squad' | 'foe';
  from: number;
  to: number;
  amount: number;
  /** Something worth calling out. */
  tag?: 'flank' | 'rear' | 'charge' | 'shot' | 'break' | 'pursuit';
}

/** A live fight at a monster den: the den's defenders come out, your squads fight them where they stand, and you can move squads about while it lasts. */
export interface DenBattle {
  id: number;
  realmId: number;
  denId: number;
  x: number;
  y: number;
  start: number;
  foes: Foe[];
  /** How many came out at the start. */
  total: number;
  /** Last tick any of your squads was close: after a while with nobody near, the monsters go back in. */
  lastContact: number;
  /** What the fight is about: a den (default), taking a neighbour village by force, or a pack being hunted. */
  kind?: 'den' | 'hamlet' | 'pack' | 'raid';
  /** A monster raid on the village (kind 'raid'): where it is going and how it stands. */
  raid?: RaidInfo;
  /** The neighbour village being taken (kind 'hamlet'). */
  hamletId?: number;
  /** Shown in the fight bar ("the wolf pack", "Elmford"). */
  label?: string;
  /** A fight with den monsters caught out in the open (not at the den). */
  field?: boolean;
  /** Expedition fights: the stage being fought (0-based) and how many stages the cave has. */
  stage?: number;
  stages?: number;
  /** Expedition waiting for a choice between two stages (cave event uid); done once it is decided. */
  pause?: { uid: number; done?: boolean };
  /** Recent blows, for the screen. */
  hits?: BattleHit[];
  /** Every single blow of the last moments (soldier by soldier), for the screen. */
  blows?: Blow[];
}

export interface Policy {
  tax: number;
  rations: number;
  workHours: number;
}

/** The steward's standing orders: each switch lets it do one kind of thing. keepCoin: never spend below this. maxTax: highest tax level it may set (0-4). */
export interface StewardRules {
  build?: boolean;
  jobs?: boolean;
  trade?: boolean;
  events?: boolean;
  soldiers?: boolean;
  policy?: boolean;
  growth?: boolean;
  neighbours?: boolean;
  /** Which buildings it may place (missing = any). */
  only?: string[];
  keepCoin?: number;
  maxTax?: number;
}

/** Someone from outside who comes to a village on foot (or with a cart) and leaves again. */
export interface Visitor {
  id: number;
  realmId: number;
  kind: 'merchant' | 'trader';
  x: number;
  y: number;
  path: Tile[];
  moveTicks: number;
  /** Where they came in (they leave the same way). */
  fromX: number;
  fromY: number;
  leaving: boolean;
  /** The event they belong to (merchant), or the tick they leave (trader). */
  eventUid: number | null;
  until: number | null;
}

export interface PendingEvent {
  uid: number;
  /** Event id in the config. */
  event: string;
  /** Tick it appeared, and the tick it decides itself with the safe default. */
  tick: number;
  deadline: number;
  /** Who or what the event is about (another village, a caravan) and a number its text and effects use. */
  ctx?: EventCtx;
}

/** What an event card is about: another village (realm id), one of your caravans (its id), and a number (loot, an offer). */
export interface EventCtx {
  realm?: number;
  caravan?: number;
  n?: number;
  /** Cave expedition events: the den the party is in. */
  den?: number;
}

/** A monster lair near a realm. */
/** A small neighbouring village on the map. */
export interface Hamlet {
  id: number;
  name: string;
  x: number;
  y: number;
  pop: number;
  /** Men who would defend it. */
  men: number;
  /** What its people think of you, -100..100. */
  opinion: number;
  /** free: on its own; pact: trades with you; yours: part of your village's lands. */
  status: 'free' | 'pact' | 'yours';
  /** Day of the last gift (one a week helps). */
  lastGift: number;
  /** Day they last sent you food in hard times. */
  lastAid?: number;
  /** Your envoy lives there until this day: you know much more about them. */
  envoyUntil?: number;
}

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
  /** Day a warning was given that a raid is gathering (-1 = none yet for the next raid). */
  warnedFor: number;
  /** Last raid day, for the den panel. */
  lastRaidDay: number;
  /** Where the next raid will strike, chosen when the warning is given (null until then). */
  raidAt: { x: number; y: number; what: string } | null;
  /** Cave tier: 1 lair, 2 cave, 3 deep warren (missing = 1). Deeper tiers have stronger monsters, more stages and better rewards. */
  tier?: number;
  /** Stages of the cave an expedition has fought through so far (missing = 0). Monsters retake one stage every few days. */
  depth?: number;
  /** Day the monsters retake the next cleared stage. */
  regrowDay?: number;
  /** An expedition under way: the realm, and the stage it is fighting (0-based). */
  expedition?: { realmId: number; stage: number; day: number; mods?: { next?: number; boss?: number; skip?: boolean; loot?: number; relics?: number }; seen?: string[] } | null;
  /** Cleared for good: it raids no more and became a site that yields every day. */
  cleared?: { day: number; realmId: number; site: string } | null;
  /** Who lives there and their routine (made on the den's first tick; missing in older saves until then). */
  camp?: Camp;
  /** What a realm's scouts last saw of the camp (a snapshot: it goes stale as the camp changes). */
  scout?: CampScout;
  /** A deal in force: the camp leaves this realm alone until the day (paid off), or trades with it (and grows bolder). */
  truce?: { realmId: number; until: number; kind: 'paid' | 'trade' };
  /** A plan for the next fight at the den: wait for the patrol to leave, ambush the patrol on its route, or lure part of the camp out. */
  plan?: { realmId: number; kind: 'wait' | 'ambush' | 'lure'; until: number };
}

/** A scout report on a living camp. */
export interface CampScout {
  realmId: number;
  day: number;
  /** Headcount, how many are out-goers, the leader's name and the daily routine (hours). */
  size: number;
  outers: number;
  chief: string | null;
  outFrom: number;
  outTo: number;
  sleepFrom: number;
  sleepTo: number;
}

/** What a camp dweller does: stays home (young, guard, sentry, chief) or goes out on the camp's route (hunter, patrol). */
export type CampRole = 'young' | 'guard' | 'sentry' | 'chief' | 'hunter' | 'patrol';

/** One creature or bandit living at a den. Home roles keep to their spot by the den; out-goers really walk out (sim/src/roam.ts) and back. */
export interface Occupant {
  /** Camp-local id. */
  id: number;
  name: string;
  role: CampRole;
  /** Out of the den: heading out (or roaming), or walking home. Unset = at home. */
  trip?: 'out' | 'back';
  /** Where it stands while out (tile). */
  x?: number;
  y?: number;
  /** Tiles still to walk, ticks into the current step, and where the walk goes. */
  path?: Tile[];
  moveTicks?: number;
  goal?: Tile;
  facing?: number;
}

/** A den's living camp: its occupants, where the home ones stand and the loop the out-goers walk. */
export interface Camp {
  occupants: Occupant[];
  /** Spots around the den the home occupants keep to (one per occupant slot, nearest first). */
  spots: Tile[];
  /** Old fixed loop (unused since out-goers roam for real; kept for old saves). */
  route: Tile[];
  nextId: number;
  /** Times it was beaten since it last moved: pressed hard enough, the camp moves farther away. */
  pressed: number;
  /** Occupants away in a fight or raid (battle id), so the camp knows who came back. at: a fight out in the open (survivors walk home from there). */
  away: { battle: number; ids: number[]; at?: Tile } | null;
  /** Tonight's outing: which leg, the spot the out-goers head for, when it began, when they move on, and whether they are heading home. */
  outing?: { leg: number; goal: Tile; start: number; legAt: number; wait?: number; back?: boolean };
  /** Out-goers stay home until this tick (soldiers drove them off). */
  calmUntil?: number;
  /** Last tick the camp's out-goers met villagers (so it does not repeat every few ticks). */
  metAt?: number;
}

/** A recent raid or fire, for the map. */
export interface Incident {
  kind: 'raid' | 'fire' | 'storm' | 'warning' | 'loot' | 'order';
  /** Floating text (loot) or label. */
  text?: string;
  /** The den a raid warning is about (removed when the raid sets off). */
  denId?: number;
  /** Raid warnings: the tick the raid sets off, how many are coming, who, what they go for, where, and which way they come from. */
  due?: number;
  count?: number;
  who?: string;
  what?: string;
  tx?: number;
  ty?: number;
  from?: string;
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
  /** Living woods: wood left, stumps, tiles marked for clearing. Missing until the first tree falls. */
  forest?: ForestState;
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
  /** People visiting from outside: a wandering merchant, a market trader. Missing in older saves. */
  visitors?: Visitor[];
  /** Live fights at monster dens. Missing in older saves. */
  battles?: DenBattle[];
  /** Blows of the last moments in fights between villages (soldier by soldier), for the screen. */
  clashBlows?: Blow[];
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

/** Pull down one of your buildings (never the hut). Roads are free to remove; nothing is refunded. */
export interface DemolishCommand {
  type: 'Demolish';
  actor: string;
  realmId: number;
  buildingId: number;
}

export interface SetWorkforceCommand {
  type: 'SetWorkforce';
  actor: string;
  realmId: number;
  /** Headcount per job. */
  jobs: Headcounts;
  /** Group new villagers join (omit to keep, null for the idle pool). */
  autoAssign?: string | null;
}

/** Enact or repeal a village law. */
export interface SetLawCommand {
  type: 'SetLaw';
  actor: string;
  realmId: number;
  /** Law id from config laws.defs. */
  law: string;
  /** true = enact, false = repeal. */
  on: boolean;
}

export interface SquadOrderCommand {
  type: 'SquadOrder';
  actor: string;
  realmId: number;
  squadId: number;
  order: { kind: SquadOrderKind; x?: number; y?: number; denId?: number; occId?: number; hamletId?: number; targetRealm?: number; buildingId?: number; battleId?: number; foeId?: number; face?: number; queue?: boolean };
}

/** Change how a squad fights (hold, press, skirmish, fall back, rally). */
export interface SquadStanceCommand {
  type: 'SquadStance';
  actor: string;
  realmId: number;
  squadId: number;
  stance: Stance;
}

/** Use a squad's special move (volley, brace, charge). */
export interface SquadMoveCommand {
  type: 'SquadMove';
  actor: string;
  realmId: number;
  squadId: number;
  move: SquadMoveKind;
}

/** Change how a squad stands (line, shield wall, loose, wedge). */
export interface SquadFormationCommand {
  type: 'SquadFormation';
  actor: string;
  realmId: number;
  squadId: number;
  formation: Formation;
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

/** Send goods to another player's village. */
/** Something you asked traders to find for you (Trade pop-up, Buy requests). */
export interface BuyReq {
  id: number;
  resource: string;
  amount: number;
  /** Most you pay per unit, and the last day. */
  maxPrice: number;
  due: number;
  /** 'traders' = wait for visitors; otherwise the destination id of the caravan sent out. */
  mode: string;
  /** Destination name when a caravan went. */
  destName?: string;
  status: 'searching' | 'found' | 'road' | 'delivered' | 'partial' | 'failed';
  /** Goods brought in so far, coin spent on them, commission paid. */
  got: number;
  spent: number;
  fee: number;
  /** Caravan: day it is home. */
  back?: number;
  guard?: boolean;
  /** One line saying how it ended. */
  note?: string;
}
/** Someone wants goods by a day and pays above the market price. */
export interface TradeOrder {
  id: number;
  /** Who is asking (a neighbour village, a far market or the crown). */
  from: string;
  resource: string;
  amount: number;
  /** Coin paid when filled. */
  reward: number;
  /** Last day it can be filled. */
  due: number;
  /** Trade reputation gained (lost if it lapses). */
  rep: number;
}

/** A trader of one people who stops at your Market for a few days. */
export interface VisitingTrader {
  id: number;
  /** People id (humans, dwarves ...). */
  people: string;
  name: string;
  arrived: number;
  leaves: number;
  /** Goods on their cart, and how many are left. */
  sells: Record<string, number>;
  /** Goods they want to buy from you, and how many more they will take. */
  buys: Record<string, number>;
}

export interface Caravan {
  resource: string;
  amount: number;
  /** Where it went (flavour) and the day it comes back. */
  to: string;
  back: number;
  /** Coin it should bring home. */
  coin: number;
  /** An allied village whose roads it travels (safer, and the ally takes a small toll). */
  via?: number;
  /** Caravan id (for its event cards). Missing on caravans from older saves (those just come home). */
  id?: number;
  /** Day it set out, and the day it reaches the far market. */
  start?: number;
  arrive?: number;
  /** going: on the road out; market: at the far market, waiting for your word; home: on the way back. */
  stage?: 'going' | 'market' | 'home';
  /** What the far market offers for the goods today (coin). */
  offer?: number;
  /** Danger on the road: 1 = normal bandit chance, 2 = twice it, 0 = guarded. */
  risk?: number;
  /** Goods it bought at the far market to bring home, or the unsold goods it brings back. */
  wares?: { resource: string; amount: number };
  /** The good the far market sells cheaply (it may buy some on the way back). */
  cheap?: string;
  /** Times it waited for a better price. */
  waited?: number;
  /** Day the current leg (out or back) began, and whether a road card came up on it. */
  leg?: number;
  roadCard?: boolean;
  /** Trade pop-up caravans: destination id, whole trip in days, escorted. They draw from the Market store. */
  dest?: string;
  trip?: number;
  guarded?: boolean;
}

/** Schemes and courtesies toward another village: steal food, spread rumours, lure their people, demand tribute, hold a feast. Each starts a chain of event cards. */
export type SchemeKind = 'steal' | 'rumours' | 'lure' | 'tribute' | 'feast';
/** Put a peace deal to a village you are at war with (coin from them, or their whole village). */
export interface PeaceDealCommand {
  type: 'PeaceDeal';
  actor: string;
  realmId: number;
  to: number;
  coin: number;
  takeover: boolean;
  reparations?: boolean;
  humiliate?: boolean;
  embargo?: boolean;
  pact?: boolean;
  /** What you give them in return (two-sided deal). */
  give?: VillageTerms;
}
export interface SchemeCommand {
  type: 'Scheme';
  actor: string;
  realmId: number;
  to: number;
  kind: SchemeKind;
}

/** Send a caravan of goods to a far market (needs a Market). */
export interface CaravanCommand {
  type: 'Caravan';
  actor: string;
  realmId: number;
  resource: string;
  amount: number;
  /** Trade pop-up: destination id (taken from the Market store) and whether to hire an escort. Left out = old behaviour (village store). */
  dest?: string;
  guard?: boolean;
}

/** Post a buy request (shopping list): traders at your Market, or a caravan sent to a far market, bring goods into the Market store. */
export interface BuyRequestCommand {
  type: 'BuyRequest';
  actor: string;
  realmId: number;
  resource: string;
  amount: number;
  /** Most you pay per unit. */
  maxPrice: number;
  /** Days you give them. */
  days: number;
  /** Destination id for a caravan, or '' / left out to wait for visiting traders. */
  dest?: string;
  guard?: boolean;
}
/** Cancel a buy request that is still waiting for a trader (not one already on the road). */
export interface BuyCancelCommand {
  type: 'BuyCancel';
  actor: string;
  realmId: number;
  id: number;
}

/** Move goods between the village stores and the Market store (amount > 0 into the Market, < 0 back to the village), or buy another caravan (resource 'fleet'). */
export interface MarketMoveCommand {
  type: 'MarketMove';
  actor: string;
  realmId: number;
  resource: string;
  amount: number;
}

/** Fill or refuse a purchase order (goods come from the Market store). */
export interface OrderActCommand {
  type: 'OrderAct';
  actor: string;
  realmId: number;
  orderId: number;
  action: 'fill' | 'refuse';
}

/** Trade with a visiting trader through the Market store (amount > 0 buys from them, < 0 sells to them). */
export interface TraderDealCommand {
  type: 'TraderDeal';
  actor: string;
  realmId: number;
  traderId: number;
  resource: string;
  amount: number;
}

export interface GiveCommand {
  type: 'Give';
  actor: string;
  realmId: number;
  to: number;
  resource: string;
  amount: number;
}

/** Peaceful dealings with a neighbour village (taking one by force is a squad attack order). */
export interface HamletCommand {
  type: 'Hamlet';
  actor: string;
  realmId: number;
  hamletId: number;
  action: 'gift' | 'pact' | 'invite' | 'aid' | 'envoy';
}

/** Alliances between player villages: allies send riders when raiders come and share what their scholars learn. */
export interface AllianceCommand {
  type: 'Alliance';
  actor: string;
  realmId: number;
  to: number;
  action: 'propose' | 'accept' | 'decline' | 'break' | 'envoy' | 'spy' | 'war' | 'peace' | 'acceptPeace' | 'refusePeace' | 'pact' | 'acceptPact' | 'declinePact' | 'breakPact' | 'embargo' | 'lift';
}

export interface GrowthCommand {
  type: 'Growth';
  actor: string;
  realmId: number;
  /** Upgrade the town hall, upgrade a building, choose what to study, or cast a spell. */
  action: 'hall' | 'upgrade' | 'study' | 'cast' | 'festival' | 'work' | 'steward' | 'stewardRules';
  /** For 'stewardRules': the new rules. */
  rules?: StewardRules;
  buildingId?: number;
  id?: string;
  denId?: number;
}

/** Dealing with a living camp: scout it, pay it off, trade, or pick how to fight it (wait / ambush / lure). */
export interface CampOptionCommand {
  type: 'CampOption';
  actor: string;
  realmId: number;
  denId: number;
  option: string;
}

/** Mark forest tiles (a rectangle from x, y, w by h tiles) for clearing, or take the marks off. Needs a Woodcutter camp at level 2. */
export interface MarkClearCommand {
  type: 'MarkClear';
  actor: string;
  realmId: number;
  x: number;
  y: number;
  w?: number;
  h?: number;
  on: boolean;
}

/** Tile index (y * width + x) to a number, kept sparse. */
export type TileNumbers = Record<number, number>;

/** Living woods in the world state. */
export interface ForestState {
  /** Wood left on forest tiles that have been cut (missing = full). */
  wood: TileNumbers;
  /** Stumps: tile -> day it was felled (they may grow back). */
  felled: TileNumbers;
  /** Forest marked for clearing: tile -> realm id. */
  marked: TileNumbers;
  /** Bumped on every terrain change or mark. */
  rev: number;
  /** Recent terrain changes, oldest first: [rev, tile, new terrain code]. */
  edits: [number, number, number][];
}

/** What clients get of the woods with each update. */
export interface ForestView {
  rev: number;
  /** Recent terrain changes: [rev, tile, code]. Apply the ones newer than what you have. */
  edits: [number, number, number][];
  /** Stump tiles. */
  stumps: number[];
  /** Marked tiles as pairs: tile, realm id. */
  marked: number[];
}

export interface ClearDenCommand {
  type: 'ClearDen';
  actor: string;
  realmId: number;
  denId: number;
  /** 'drive' (default): send squads to beat the monsters back for a while. 'expedition': pay supplies and send every free squad down the cave to clear it for good. */
  mode?: 'drive' | 'expedition';
}

/** Soldiers' gear, ranks and designs (Soldiers tab). */
export interface TroopsCommand {
  type: 'Troops';
  actor: string;
  realmId: number;
  action: 'design' | 'deleteDesign' | 'assign' | 'equip' | 'promote' | 'forge' | 'order' | 'cancelOrder' | 'sell' | 'drill' | 'train' | 'repair' | 'autoRepair' | 'buyItem';
  squadId?: number;
  designId?: number;
  /** For 'design': the design to add (no designId) or change (with designId). */
  design?: { name: string; weapon: string; armour: string; shield: string; tier?: number };
  /** For 'forge': which gear to improve. For 'order': the item type to make. */
  gear?: string;
  /** For 'order': quality tier and quantity. For 'cancelOrder': orderId. For 'sell': itemId. */
  tier?: number;
  qty?: number;
  orderId?: number;
  itemId?: number;
  /** For 'drill' (squad's daily focus; empty = none) and 'train' (buy a level for the squad): the stat. */
  stat?: string;
}

export type Command = MarkClearCommand | BuyRequestCommand | BuyCancelCommand | OrderActCommand | TraderDealCommand | MarketMoveCommand | CampOptionCommand | SetLawCommand | PeaceDealCommand | SchemeCommand | TroopsCommand | DemolishCommand | AllianceCommand | CaravanCommand | GiveCommand | HamletCommand | GrowthCommand | PlaceBuildingCommand | SetWorkforceCommand | TradeCommand | SetPolicyCommand | ChooseEventCommand | ClearDenCommand | SquadOrderCommand | SquadFormationCommand | SquadStanceCommand | SquadMoveCommand;

export type CommandResult = { ok: true } | { ok: false; error: string };

// ---- Network protocol (JSON over WebSocket) ----

/** A command as a client sends it. The server fills in who is acting. */
export type ClientCommand =
  | Omit<MarkClearCommand, 'actor'>
  | Omit<PlaceBuildingCommand, 'actor'>
  | Omit<SetLawCommand, 'actor'>
  | Omit<SetWorkforceCommand, 'actor'>
  | Omit<SquadOrderCommand, 'actor'>
  | Omit<SquadFormationCommand, 'actor'>
  | Omit<SquadStanceCommand, 'actor'>
  | Omit<SquadMoveCommand, 'actor'>
  | Omit<TradeCommand, 'actor'>
  | Omit<SetPolicyCommand, 'actor'>
  | Omit<ChooseEventCommand, 'actor'>
  | Omit<ClearDenCommand, 'actor'>
  | Omit<CampOptionCommand, 'actor'>
  | Omit<GrowthCommand, 'actor'>
  | Omit<HamletCommand, 'actor'>
  | Omit<AllianceCommand, 'actor'>
  | Omit<GiveCommand, 'actor'>
  | Omit<CaravanCommand, 'actor'>
  | Omit<MarketMoveCommand, 'actor'>
  | Omit<BuyRequestCommand, 'actor'>
  | Omit<BuyCancelCommand, 'actor'>
  | Omit<OrderActCommand, 'actor'>
  | Omit<TraderDealCommand, 'actor'>
  | Omit<SchemeCommand, 'actor'>
  | Omit<PeaceDealCommand, 'actor'>
  | Omit<DemolishCommand, 'actor'>
  | Omit<TroopsCommand, 'actor'>;

export type ClientMessage =
  | { t: 'join'; name: string; token?: string; people?: string; sub?: string; game?: string; code?: string; admin?: string }
  | { t: 'cmd'; id: number; cmd: ClientCommand }
  | { t: 'setSpeed'; speed: number; id?: number }
  | { t: 'gcmd'; id: number; cmd: GrandCommand }
  | { t: 'chat'; text: string }
  /** Look inside a province (its tile village), or stop looking (null). */
  | { t: 'visit'; province: number | null }
  /** An order for your war band's squads in the province you are looking inside. */
  | { t: 'vcmd'; id: number; cmd: ClientCommand }
  /** Creative mode (owner and people they gave a key): the server checks the key on every message. */
  | { t: 'dev'; id: number; key: string; action: string; args?: Record<string, unknown> };

/** A chat line in a game. */
export interface ChatLine {
  from: string;
  realmId: number;
  text: string;
  /** Game tick it was said. */
  tick: number;
}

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
  /** Ticks this villager needs per tile right now (fewer on roads). Missing = the normal speed. */
  tpt?: number;
  state: VillagerState;
  job: JobKind | null;
  carrying: ResourceKind | null;
  hasTool: boolean;
  sick: boolean;
  striking: boolean;
  /** Assigned job (workforce plan), null = idle pool. */
  role: JobKind | null;
  /** Proficiency in the current group, 0..100, and work efficiency now (retraining), 0..1. */
  skill: number;
  eff: number;
  squadId: number | null;
  hp: number;
  /** In a live fight: swing and shove (soldiers only). */
  fx?: FightState;
  prevRole: JobKind | null;
  people: string;
  sub: string;
  looks: number;
  /** Name, woman or man, birth day (village days), the building they work at, and rest (0..1). */
  name?: string;
  female?: boolean;
  born?: number;
  bid?: number | null;
  /** Soldiers only: experience, rank and gear. */
  xp?: number;
  rank?: number;
  kit?: Kit;
  train?: Partial<Record<TrainStat, number>>;
  energy?: number;
  /** Traits, the faction they belong to (null = none), and their lean to each. */
  traits?: string[];
  fac?: string | null;
  lean?: Record<string, number>;
}

export interface PlayerView {
  playerId: string;
  name: string;
  realmId: number;
  online: boolean;
  /** A computer-run village. */
  bot?: boolean;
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
  /** People visiting from outside: a wandering merchant, a market trader. Missing in older saves. */
  visitors?: Visitor[];
  /** Live fights at monster dens. Missing in older saves. */
  battles?: DenBattle[];
  /** Blows of the last moments in fights between villages (soldier by soldier), for the screen. */
  clashBlows?: Blow[];
  /** Felled and regrown woods (missing until the first tree falls). */
  forest?: ForestView;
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
  /** The grand campaign as it is now (map, config, nations...), and the player's character in it. */
  grand: GrandWorld;
  characterId: number | null;
  /** Which game this is (servers can run several). */
  game?: GameInfo;
}

/** Looking inside a province from the world map. */
export interface VisitView {
  province: number;
  /** The village's name. */
  name: string;
  /**
   * home: your own village (just go back to it). live: a village on the shared village map (a friend's or a
   * computer neighbour's): watch `realmId` there with the normal state. sim: the province's own tile village,
   * built for the look (map below, then vstate messages).
   */
  mode: 'home' | 'live' | 'sim';
  realmId: number;
  /** How well you know the province (0..1): below `seeAt` you see the buildings only, below `clearAt` it is hazed. */
  know: number;
  seeAt: number;
  clearAt: number;
  /**
   * What lies past each side of the map: the next land province (walk on into it). `joined`: the two maps share
   * the land along that side, so it carries straight on.
   */
  edges?: Partial<Record<'n' | 'e' | 's' | 'w', { province: number; name: string; joined: boolean }>>;
  /** Your war band's camp realm here, when it stands in this province as squads you can order. */
  band?: number;
  width?: number;
  height?: number;
  terrain?: TerrainCode[];
  snapshot?: Snapshot;
}

/** A game on the server, as the launcher lists it. */
export interface GameInfo {
  id: string;
  name: string;
  solo: boolean;
  private: boolean;
  /** Invite code (only sent to players of that game). */
  code?: string;
  players: number;
  online: number;
  day: number;
  /** A creative world (testing realm): only people with a creative key see or join it. */
  creative?: boolean;
}

export type ServerMessage =
  | Welcome
  | { t: 'state'; snapshot: Snapshot }
  | { t: 'result'; id: number; ok: boolean; error?: string }
  /** Answer to setSpeed: the speed now in force (the old one if refused). */
  | { t: 'speed'; id?: number; ok: boolean; speed: number; error?: string }
  | { t: 'error'; error: string }
  /** The grand campaign's changing parts, sent when a day has passed. */
  | { t: 'gstate'; state: GrandState }
  /** The villages this player may see (their own, and a ruler's realm), sent with each day's state. */
  | { t: 'gvillages'; villages: Village[] }
  | { t: 'gresult'; id: number; ok: boolean; error?: string; message?: string }
  | { t: 'chat'; lines: ChatLine[] }
  /** Answer to a visit: what you are looking at, or null (closed or refused, with a reason). */
  | { t: 'visit'; view: VisitView | null; error?: string }
  /** The village you are looking inside, as it is now (only for a province with its own tile map). */
  | { t: 'vstate'; province: number; snapshot: Snapshot; /** Your war band's camp realm here (squads you can order), if it is here. */ band?: number }
  | { t: 'vresult'; id: number; ok: boolean; error?: string }
  /** Answer to a creative-mode message. */
  | { t: 'devresult'; id: number; ok: boolean; error?: string; message?: string; data?: unknown }
  /** A setting changed in creative mode: the new village and world map settings for this game. */
  | { t: 'config'; config: unknown; grandConfig: unknown };
export * from './grand';
import type { GrandCommand, GrandWorld, Village } from './grand';

/** Everything in the grand world except the fixed map and config. */
export type GrandState = Omit<GrandWorld, 'map' | 'config' | 'villages' | 'sites'>;
