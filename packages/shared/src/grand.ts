// Grand campaign: the world map of provinces and the nations that own them.
// Plain data only (the server's state is exactly this, saved as JSON).

/** Terrain of a map cell or province. Index into GrandConfig.terrains order. */
export type GTerrain = 'ocean' | 'lake' | 'plains' | 'farmland' | 'forest' | 'hills' | 'mountains' | 'marsh' | 'desert' | 'steppe' | 'tundra';

export interface GMap {
  w: number;
  h: number;
  /** Province id per cell (land or sea), row by row. */
  prov: number[];
  /** Terrain code per cell (index into GrandConfig.terrainOrder). */
  terrain: number[];
}

export interface Province {
  id: number;
  name: string;
  /** Sea zones are provinces too (no owner, no people). */
  sea: boolean;
  terrain: GTerrain;
  /** Centre (in cells) and size. */
  cx: number;
  cy: number;
  cells: number;
  /** Neighbouring land provinces and sea zones. */
  neighbors: number[];
  coastal: boolean;
  region: number;
  /** Development, EU4-style: tax (taxes), production (goods and trade), manpower (soldiers). */
  dev: { tax: number; prod: number; man: number };
  /** The people living here: race and subrace (their culture), and their faith. */
  race: string;
  sub: string;
  religion: string;
  /** Trade good produced (GrandConfig.goods key). */
  good: string;
  /** Magic affinity by school, 0 (none) to 3 (very strong). */
  magic: Record<string, number>;
  /** A famous place of power, if any (GrandConfig.wonders key). */
  site: string | null;
  owner: number | null;
  /** The lord who holds it for the owner (a character), or null when it is crown land. */
  lord: number | null;
  /** Who holds it now (an occupier in war), or null. */
  controller: number | null;
  /** Nations with a core here (they consider it rightfully theirs). */
  cores: number[];
  claims: number[];
  buildings: string[];
  /** Building being built: type and day it finishes. */
  building: { type: string; done: number } | null;
  /** Local unrest; rebels rise from it. */
  unrest: number;
  /** 0..100: war damage that lowers taxes and growth until it heals. */
  devastation: number;
  /** Fort level from buildings and terrain (sieges take longer). */
  fort: number;
  /** Monster lair in an unowned wild province (threat 0 = none). */
  lair: { kind: string; threat: number } | null;
  /** Rebels holding the province: their numbers, the day they rose, and what they want. */
  revolt?: { men: number; since: number; kind: 'peasants' | 'separatists' | 'horde'; leader?: number | null; /** For a monster horde: the lair kind it came from. */ lair?: string } | null;
}

/** Something the crown asks of a village leader: clear a lair, pay gold, or show soldiers. */
export interface CrownTask {
  kind: 'lair' | 'gold' | 'men';
  /** The lair's province (kind lair). */
  province?: number;
  /** Gold to pay or soldiers to show. */
  amount: number;
  /** Day it must be done by. */
  due: number;
  reward: { favour: number; prestige: number; gold: number };
  text: string;
  /** True once the deadline was stretched because the village could not yet meet the ask. */
  graced?: boolean;
}

/** A player's own war band: their village soldiers out on the world map. */
export interface WarBand {
  at: number;
  /** Provinces still to march through (next first). */
  path: number[];
  /** Days toward the next province. */
  progress: number;
  men: number;
  /** Men when it set out (it breaks and runs home below 40%). */
  mustered: number;
  /** Men lost since the village last counted (the village wounds that many soldiers). */
  casualties: number;
  /** Marching home to be stood down. */
  returning: boolean;
  /** Fighting the lair in the province it stands in. */
  fighting: boolean;
  /** While the realm is at war, the band marches as an army on the map (this army's id): it fights enemy armies it meets and besieges their towns. */
  army?: number;
  /** Hired swords in the band (counted in men; they fall first and leave when the band stands down). */
  mercs?: number;
  /** The province it last marched in from (it comes in at that side of the map). */
  from?: number;
  /** Last world-map day it stood on the ground as real squads in a province someone was looking inside: that day and the next it fights there live, not by the numbers. */
  onSite?: number;
}

export interface Character {
  id: number;
  /** Your spy network in each other realm (nation id -> 0..1): adds to what you know of their lands. Fades every month. */
  spies?: Record<string, number>;
  name: string;
  dynasty: string;
  race: string;
  sub: string;
  /** Birth day (world day number; negative = before the campaign began). */
  born: number;
  /** Skills 0..6: administration, diplomacy, war, and magic. */
  adm: number;
  dip: number;
  mil: number;
  mag: number;
  /** Traits (GrandConfig.traits keys). */
  traits: string[];
  /** The nation they serve (or rule), or null for none. */
  nation: number | null;
  /** Rank in that nation (GrandConfig.ranks key): elder, reeve, lord, councillor, ruler. */
  rank: string;
  /** Personal wealth, renown, and standing with the ruler (-100..100). */
  gold: number;
  prestige: number;
  favour: number;
  /** What they want (GrandConfig.ambitions key) — drives the computer's lords. */
  ambition: string;
  alive: boolean;
  /** Player id when a person plays this character. */
  player: string | null;
  /** Their own village: province it stands in and the village-view realm id (players), or null. */
  village: { province: number; realmId: number | null; name: string; pop: number; men: number; wealth: number; hall?: number; quality?: number; ranged?: number } | null;
  /** Faction they lead or belong to, if any. */
  faction: number | null;
  /** Their mother or father, when known (players' children). */
  parent?: number;
  /** Players: paying tribute to the crown (true) or withholding it. */
  tribute: boolean;
  /** Days decisions were last taken (cooldowns), by decision id. */
  used: Record<string, number>;
  /** Players: the regiment of their village's men serving in the realm's war, or null. */
  levy: number | null;
  /** Players: gold last month's province taxes paid them as Reeve/Lord (shown in the village view). */
  rankIncome?: number;
  /** Players: their war band on the map, if mustered. */
  band?: WarBand | null;
  /** Players: what the crown has asked of them, if anything. */
  task?: CrownTask | null;
}

export interface Faction {
  id: number;
  nation: number;
  /** What it wants (GrandConfig.factionGoals key): a new ruler, more power for an estate, independence, a policy. */
  goal: string;
  /** Who leads it and who backs it. */
  leader: number;
  members: number[];
  /** Candidate for the throne when the goal is a new ruler. */
  candidate: number | null;
  /** 0..100: how strong it is against the crown. Over 100 it acts (ultimatum, then revolt). */
  power: number;
  /** Day it sent its ultimatum, if any. */
  ultimatum: number | null;
}

/** What a village's leaders think of one owner (a realm "n<id>" or a character "c<id>"), each -100..100. */
export interface Standing {
  opinion: number;
  trust: number;
  respect: number;
}

/** What an owner asked of a village and has not yet been answered (the village refused; the owner must enforce or let it pass). */
export interface PendingDirective {
  owner: string;
  kind: string;
  amount: number;
  building?: string;
  day: number;
  deadline: number;
}

/** A local figure who could lead the village, and who backs them. */
export interface Notable {
  char: number;
  /** 0..100: how much the villagers would follow them. */
  support: number;
  /** Owner key who sponsors them, or null. */
  backer: string | null;
}

/**
 * One village: the foundation every layer sits on. Every land province holds one. Day-to-day life (people,
 * food, wealth, raids, local events) runs here; nations and the world act on it through control and orders.
 * Control is never stored: it is worked out per owner from garrisons (physical) and standing (leadership).
 */
export interface Village {
  /** Equals the province id. */
  id: number;
  name: string;
  pop: number;
  /** Fit fighters at home. */
  men: number;
  wealth: number;
  /** 0..100: how well the village feeds itself. */
  food: number;
  /** The leader (a character), or null until one is needed. */
  leader: number | null;
  /** 0..100: how firmly the villagers accept their leader. */
  support: number;
  notables: Notable[];
  /** Owner key that put the current leader in place (their sponsor), or null. */
  backer: string | null;
  /** Owner key that held it last month (a change means the village changed hands). */
  holder: string | null;
  /** Village-view realm id when this village is simulated in detail (a person's or a computer's), else null. */
  realmId: number | null;
  /** Men posted here by an owner key. */
  garrison: Record<string, number>;
  /** Leadership attitude by owner key (missing = the baseline for that owner). */
  standing: Record<string, Standing>;
  /** 0..100: fear of authority here; and how emboldened people are to defy it. */
  fear: number;
  defiance: number;
  pending: PendingDirective | null;
  /** Cooldowns by key (day it last happened). */
  last: Record<string, number>;
  /** Event chains in progress: the next step arrives on `due` (a world day); `path` lists the steps so far. Missing on old saves. */
  chains?: { event: string; due: number; path: string[] }[];
  /** The Site that is this village (GrandWorld.sites). Missing on old saves until they load. */
  siteId?: number;
}

/** What kind of place a site is. Town and manor are room to grow (nothing makes them yet). */
export type SiteKind = 'village' | 'hamlet' | 'camp' | 'lair' | 'ruin' | 'town' | 'manor';

/** How closely a site is simulated: tile by tile (someone is there), summarised daily (next door), or monthly (far away). */
export type SiteDetail = 'live' | 'near' | 'far';

/**
 * One person (or creature) who belongs to a site, in a shape both the world map and the tile village share.
 * When a site is looked at, each record becomes a villager; when nobody looks any more, the villagers are written back.
 */
export interface PersonRec {
  /** Stable for this person across visits (a site-local number, not a tile-world id). */
  id: number;
  name: string;
  female: boolean;
  /** Village day they were born on (same calendar as tile villagers). */
  born: number;
  /** Race and subrace (village config peoples keys). */
  people: string;
  sub: string;
  looks: number;
  /** Proficiency per job group, 0..100. */
  skill: Record<string, number>;
  /** Character traits (config folk.traits keys), rolled when they are first remembered. */
  traits: string[];
  /** How strongly they lean to each village faction, 0..100 (config folk.factions keys), rolled with the traits. */
  lean: Record<string, number>;
}

/** What a site looked like the last time someone was there. */
export interface SiteSummary {
  /** Village day it was written. */
  day: number;
  /** The province's people (Village.pop) then: if it has grown or shrunk since, so does the crowd. */
  pop: number;
  buildings: { type: string; x: number; y: number; level: number }[];
  stock: Record<string, number>;
}

/**
 * Any place on the map: a village, a hamlet, a camp, a monster lair or a ruin. It sits in a province, may have an
 * owner, and remembers who lives there and what stood there once someone has visited. A site with no roster
 * has never been visited (or was forgotten); looking inside builds it afresh from the province's numbers.
 */
export interface Site {
  id: number;
  province: number;
  kind: SiteKind;
  /** World-map position (map cells) it stands at. */
  cell: { x: number; y: number };
  /** Owner key ("n<id>" a realm, "c<id>" a character) or null (the wilds). */
  owner: string | null;
  /** Lair or camp: what lives there (GrandConfig.lairs key) and how dangerous it is. */
  creature?: string;
  threat?: number;
  /** The people (or creatures) who live here, remembered from the last visit; null = never visited. */
  roster: PersonRec[] | null;
  summary: SiteSummary | null;
  /** How closely it is simulated right now (worked out daily). */
  detail: SiteDetail;
  /** World day it was last looked at (picks which remembered sites to forget first), or null. */
  visited: number | null;
  /** True while someone is looking inside it (set by the server). */
  watched?: boolean;
  /** Next free PersonRec id here. */
  nextPerson: number;
}

export interface Estate {
  id: string;
  /** 0..100: how happy they are with the crown. */
  loyalty: number;
  /** 0..100: how much power they hold. Over 80 with low loyalty is dangerous. */
  influence: number;
  /** Privileges granted (GrandConfig.privileges keys). */
  privileges: string[];
}

export interface Regiment {
  id: number;
  /** Unit type (GrandConfig.units key). */
  unit: string;
  /** Soldiers in it (full = GrandConfig.army.regimentSize). */
  men: number;
  /** 0..1 */
  morale: number;
  /** Experience 0..100 (veterans fight better). */
  xp: number;
}

export interface Army {
  id: number;
  nation: number;
  name: string;
  /** Province it is in, and the path it is marching along (next first). */
  at: number;
  path: number[];
  /** Days spent toward the next province. */
  progress: number;
  regiments: Regiment[];
  general: number | null;
  /** Holding a siege on the province it stands in. */
  siege: { province: number; days: number; progress: number } | null;
  /** Fighting in this battle, or null. */
  battle: number | null;
  /** Standing orders when nobody is giving them. */
  stance: 'hold' | 'defend' | 'aggressive';
  /** Retreating after a lost battle: cannot be stopped or engaged for a while. */
  retreating: boolean;
  /** A player's war band at war (that character leads it; the realm's AI never moves it). */
  ledBy?: number;
}

export interface Battle {
  id: number;
  province: number;
  started: number;
  /** Armies on each side. */
  attackers: number[];
  defenders: number[];
  /** Day of the battle (rounds fought). */
  round: number;
  /** Losses so far on each side. */
  lost: [number, number];
  /** Short story lines of how it went. */
  story: string[];
}

export interface War {
  id: number;
  name: string;
  attackers: number[];
  defenders: number[];
  /** Leaders of each side (first in the lists). */
  goal: { kind: string; province: number | null };
  started: number;
  /** The reason given for the war (casus belli), shown in the alert the defenders get. */
  why?: string;
  /** -100..100, positive favours the attackers. */
  score: number;
  /** Battles won per side, for the war score. */
  battles: [number, number];
  /** Score built up by the attackers holding the war goal. */
  ticking: number;
  /** A peace offer waiting for an answer: `from` (a side's leader) put `deal` (asks, and gives in return) to the other leader. */
  offer?: { from: number; deal: PeaceDeal };
}

export interface Relation {
  /** -200..200 */
  opinion: number;
  alliance: boolean;
  rival: boolean;
  marriage: boolean;
  /** Truce until this day (no new war). */
  truceUntil: number;
  /** Military access granted to the other. */
  access: boolean;
  /** A trade pact: merchants of both realms trade freely (both earn from it). */
  trade?: boolean;
  /** This realm has barred the other from its markets until this day (no trade pact income either way). */
  embargo?: number;
}

export interface Nation {
  id: number;
  name: string;
  adjective: string;
  color: string;
  /** Founding race and subrace: the "primary culture". Provinces of other peoples are harder to hold. */
  race: string;
  sub: string;
  religion: string;
  /** Government form (GrandConfig.governments key). */
  government: string;
  /** Government values, each -100..100 (GrandConfig.policies keys). Never set directly: decisions, laws and events nudge them, and they drift back slowly toward the nation's lean. */
  policies: Record<string, number>;
  capital: number;
  ruler: number;
  heir: number | null;
  treasury: number;
  /** Men available to recruit, and the maximum. */
  manpower: number;
  /** -3..3 */
  stability: number;
  /** 0..100 */
  prestige: number;
  /** 0..100: how accepted the ruler is. */
  legitimacy: number;
  /** Authority: political capital spent on decisions, reforms and diplomacy. */
  authority: number;
  /** War-weariness 0..20. */
  weariness: number;
  /** Knowledge progress: points toward the next level, and levels, per field (tech and magic schools). */
  research: Record<string, number>;
  levels: Record<string, number>;
  /** The field the nation is focusing on (gets extra points). */
  focus: string | null;
  estates: Estate[];
  /** Relations with other nations by id. */
  relations: Record<string, Relation>;
  /** Player id when a person plays this nation, else null (computer-run). */
  player: string | null;
  /** Computer personality (GrandConfig.personalities key). */
  ai: string;
  /** Last month's income and spending, by item (for the ledger). */
  ledger: Record<string, number>;
  /** Flags set by events, with the day they expire (0 = never). */
  flags: Record<string, number>;
  /** Nation still exists (false once all provinces are lost). */
  alive: boolean;
  /** Council seats: characters who advise the ruler (and lords who hold provinces sit on it when powerful). */
  council: number[];
}

export interface GEventChoice {
  label: string;
}

export interface GPendingEvent {
  uid: number;
  event: string;
  nation: number;
  /** Province it concerns, if any. */
  province: number | null;
  /** The character it happens to (village leader events), or null for the realm's ruler. */
  character: number | null;
  day: number;
  deadline: number;
}

/** An event waiting to happen (the next link of a chain). */
export interface GScheduled {
  event: string;
  nation: number;
  province: number | null;
  character: number | null;
  day: number;
}

export interface GLogEntry {
  id: number;
  day: number;
  /** Nation it concerns, or null for the whole world. */
  nation: number | null;
  kind: string;
  text: string;
  province?: number;
}

export interface GrandWorld {
  kind: 'grand';
  /** The grand config this world was made with (a GrandConfig; kept in the save). */
  config: unknown;
  version: number;
  seed: number;
  rng: number;
  /** Days since the campaign began. */
  day: number;
  /** The age the world is in (index into GrandConfig.ages), from the most advanced realm's engineering. */
  age?: number;
  /** Year the campaign starts in (shown as the calendar). */
  startYear: number;
  /** Village tick when the campaign began (the map's calendar runs from there). */
  villageTick0: number;
  nextId: number;
  map: GMap;
  provinces: Province[];
  nations: Nation[];
  characters: Character[];
  factions: Faction[];
  armies: Army[];
  battles: Battle[];
  wars: War[];
  events: GPendingEvent[];
  /** Follow-up events of chains, by the day they happen. */
  scheduled: GScheduled[];
  log: GLogEntry[];
  /** One village per land province (the unified village layer). Missing in old saves: made on load. */
  villages?: Village[];
  /** Peoples on the move: bands that left a war-torn or crowded land looking for a new home. */
  migrations?: Migration[];
  /** Peace terms that run on after the war (reparations, tolls). Missing in old saves = none. */
  treaties?: Treaty[];
  /** Subject realms (vassals) and their overlords. Missing in old saves = none. */
  subjects?: Subject[];
  /** Every place on the map (villages, lairs, ruins...). Missing in old saves: made on load. */
  sites?: Site[];
}

/** A realm that answers to another: pays tribute, joins its wars, opens its roads. */
export interface Subject {
  subject: number;
  overlord: number;
  /** Day the bond began. */
  since: number;
  /** 0..100: how content the subject is. Low loyalty and enough strength = it breaks free. */
  loyalty: number;
  /** Share of the subject's monthly income sent to the overlord. */
  tribute: number;
  /** Integration progress 0..100 while the overlord is absorbing it, else null. At 100 it becomes the overlord's land. */
  integrate: number | null;
  /** Day the overlord may call its levies again. */
  levyReady?: number;
}

export interface Migration {
  id: number;
  race: string;
  sub: string;
  religion: string;
  /** How many people walk with it. */
  people: number;
  /** Where it is now, and the provinces still ahead (next first). The last one is where it means to settle. */
  at: number;
  path: number[];
  /** Province it left. */
  from: number;
  /** Times it was turned away, and where. */
  tries: number;
  turned?: number[];
  since: number;
}

// ---- Commands from players ----

export type GrandCommand =
  | { type: 'Build'; actor: string; province: number; building: string }
  | { type: 'Develop'; actor: string; province: number; kind: 'tax' | 'prod' | 'man' }
  | { type: 'SetFocus'; actor: string; field: string | null }
  | { type: 'Recruit'; actor: string; province: number; unit: string; count: number }
  | { type: 'MoveArmy'; actor: string; army: number; to: number }
  | { type: 'ArmyStance'; actor: string; army: number; stance: Army['stance'] }
  | { type: 'SplitArmy'; actor: string; army: number }
  | { type: 'MergeArmies'; actor: string; armies: number[] }
  | { type: 'Diplomacy'; actor: string; action: string; target: number }
  | { type: 'Retrain'; actor: string; army: number; regiment: number; unit: string }
  | { type: 'DeclareWar'; actor: string; target: number; goal: string; province: number | null }
  /** terms 'deal': your own peace deal (provinces you hold of theirs, and gold). */
  | { type: 'OfferPeace'; actor: string; war: number; terms: string; provinces: number[]; gold?: number; returns?: number[]; liberate?: number[]; clauses?: string[]; give?: PeaceDeal }
  | { type: 'EstateAction'; actor: string; estate: string; action: string; privilege?: string }
  | { type: 'ChooseEvent'; actor: string; uid: number; option: number }
  | { type: 'Decision'; actor: string; decision: string }
  /** Village leader's actions. */
  | { type: 'Petition'; actor: string; rank: string }
  | { type: 'Tribute'; actor: string; pay: boolean }
  /** Do (or refuse) what the crown asked. */
  | { type: 'CrownTask'; actor: string; action: 'deliver' | 'refuse' }
  /** Break with a bad king and join the other side of the realm's war. */
  | { type: 'Defect'; actor: string }
  /** Send gold to the ruler for favour. */
  | { type: 'Gift'; actor: string; gold: number }
  /** Pay for spies in another realm: you see its lands, armies and buildings better. */
  | { type: 'Spy'; actor: string; target: number }
  /** Use your spy network in a realm: sow discord, forge a claim, or turn its subjects against it. */
  | { type: 'Scheme'; actor: string; target: number; scheme: string }
  /** Send (or call home) your village's men to fight in the realm's war. */
  | { type: 'SendLevy'; actor: string; send: boolean }
  | { type: 'ClearLair'; actor: string; province: number }
  /** Your own war band of village soldiers: muster it, march it (right-click on the map), or bring it home. */
  | { type: 'Band'; actor: string; action: 'muster' | 'move' | 'home' | 'hire'; to?: number }
  /** Move money between your village's coin and your own purse (gold) on the world map. */
  | { type: 'Purse'; actor: string; action: 'deposit' | 'withdraw'; gold: number }
  /** Ruler: settle a cleared wild province next to the realm. */
  | { type: 'Settle'; actor: string; province: number }
  /** Leadership diplomacy in a village: gift (win its leaders), back (a notable), install (put your backed notable in charge), remove (push out the leader). */
  | { type: 'Leadership'; actor: string; province: number; action: 'gift' | 'sponsor' | 'install' | 'remove'; gold?: number }
  /** Orders to a village you hold: send, enforce a refused one, or let it pass. kind: tribute, levy, build, aid, garrison. */
  | { type: 'Directive'; actor: string; province: number; kind: string; amount?: number; building?: string; action: 'send' | 'enforce' | 'ignore' }
  /** Send a caravan of food and goods to a neighbouring village: goodwill with its leaders and a fuller larder. */
  | { type: 'Dispatch'; actor: string; province: number; kind: 'caravan' }
  | { type: 'StartFaction'; actor: string; goal: string }
  | { type: 'JoinFaction'; actor: string; faction: number }
  | { type: 'LeaveFaction'; actor: string }
  | { type: 'PressFaction'; actor: string };

export interface GrandResult {
  ok: boolean;
  error?: string;
  /** A short message to show (e.g. "Peace accepted"). */
  message?: string;
}

/** A peace deal one side puts to the other: land it holds of theirs, gold and other terms. Empty = white peace. */
export interface PeaceDeal {
  /** Provinces the loser cedes to the winner. */
  provinces: number[];
  /** Lump sum of gold paid at once. */
  gold: number;
  /** Provinces handed back to a realm of the winner's side that has a core there. */
  returns?: number[];
  /** Provinces set free: their people rule themselves. */
  liberate?: number[];
  /** Other terms (GrandConfig.peace.clauses keys): reparations, tolls, annul, humiliate. subjugate makes the loser your subject. */
  clauses?: string[];
  /** What the side making the offer gives in return: the same kinds of terms, the other way (its own land the other side holds, gold, clauses). */
  give?: PeaceDeal;
}

/** A term of a past peace that runs on: the payer sends a share of its income every month until `until`. */
export interface Treaty {
  /** PeaceDeal clause that made it: 'reparations' (share of all income) or 'tolls' (share of goods and trade). */
  kind: string;
  from: number;
  to: number;
  share: number;
  until: number;
}
