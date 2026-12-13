// Creating worlds and realms, lookups, and save/restore.
import { personName } from './grand/names';
import { ensureFolk } from './folkRoll';
import { goalProgress } from './goals';
import { createHamlets } from './hamlets';
import { Terrain, type Building, type BuildingType, type Realm, type Tile, type Villager, type WorldState } from '@game/shared';
import { defaultConfig, resourceIds, type GameConfig } from './config';
import { migrateArmoury, syncItems } from './gear';
import { initialMarket } from './market';
import { createDens } from './monsters';
import { jobCapacity } from './assign';
import { reconcile, sharesToHeadcounts, welcomeNewcomer } from './workforce';
import { unlockedAll } from './unlocks';
import { chooseSpawn, generateTerrain, inBounds, isWalkable, tilesWithin } from './map';
import { random } from './rng';

export type World = WorldState<GameConfig>;

/** Save format version. Bump it and add a step to migrateWorld whenever the world's shape changes. */
export const SAVE_VERSION = 7;

export function createWorld(seed: number, config: GameConfig): World {
  const terrain = generateTerrain(seed, config);
  const world: World = {
    version: SAVE_VERSION,
    config: JSON.parse(JSON.stringify(config)) as GameConfig,
    seed,
    tick: 0,
    // Different stream from the terrain generator, still fully decided by the seed.
    rngState: (seed ^ 0x9e3779b9) | 0,
    width: config.map.width,
    height: config.map.height,
    terrain,
    realms: [],
    buildings: [],
    villagers: [],
    nextId: 1,
    log: [],
    market: initialMarket(config),
    harvestQuality: 1,
    harvestHinted: false,
    dens: [],
    incidents: [],
  };
  const [lo, hi] = config.seasons.harvestQuality;
  world.harvestQuality = lo + random(world) * (hi - lo);
  return world;
}

/** A full stockpile record: every resource in the config, at the given amounts or 0. */
export function fullStock(config: GameConfig, amounts: Record<string, number> = {}): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of resourceIds(config)) out[r] = amounts[r] ?? 0;
  return out;
}

/** Put a building (or construction site) on the map. No checks: callers validate. */
export function addBuilding(world: World, realmId: number, type: BuildingType, x: number, y: number, built: boolean): Building {
  const def = world.config.buildings[type];
  if (!def) throw new Error(`Unknown building type ${type}`);
  const b: Building = {
    id: world.nextId++,
    realmId,
    type,
    x,
    y,
    built,
    workDone: 0,
    workNeeded: built ? 0 : Math.round(def.buildDays * world.config.time.ticksPerDay),
    placedAt: world.tick,
    // Starts as 'working' so that, if nobody comes to work, the first update logs it as idle.
    status: built ? (def.workers > 0 ? 'working' : 'ok') : 'construction',
    statusReason: '',
    blocked: null,
    damaged: null,
    level: 1,
    size: def.size ?? 1,
  };
  world.buildings.push(b);
  return b;
}

/** The square a building covers: top-left corner and side. Its x, y is the door (bottom-middle tile). */
export function footprint(b: { x: number; y: number; size?: number }): { x0: number; y0: number; s: number } {
  const s = b.size ?? 1;
  return { x0: b.x - Math.floor((s - 1) / 2), y0: b.y - (s - 1), s };
}

/** The square a building of this size would cover with its door on x, y. */
export function footprintAt(x: number, y: number, size: number): { x0: number; y0: number; s: number } {
  return footprint({ x, y, size });
}

/** Does the building cover this tile? */
export function covers(b: { x: number; y: number; size?: number }, x: number, y: number): boolean {
  const f = footprint(b);
  return x >= f.x0 && x < f.x0 + f.s && y >= f.y0 && y < f.y0 + f.s;
}

/** The building standing on a tile, if any. */
export function buildingOn(world: World, x: number, y: number) {
  return world.buildings.find((b) => covers(b, x, y));
}

/** Realm fields added in roadmap M7 (unrest, policies, events). */
function newRealmM7(config: GameConfig, day: number): Pick<Realm, 'unrest' | 'unrestParts' | 'grievance' | 'policy' | 'flags' | 'events' | 'scheduled' | 'lastEventDay' | 'founded'> {
  return { unrest: config.unrest.start, unrestParts: {}, grievance: 0, policy: { ...config.policy.default }, flags: {}, events: [], scheduled: [], lastEventDay: -999, founded: day };
}

export interface NewRealm {
  owner: string;
  name: string;
  /** Founding race (config.peoples.kinds key) and subrace; defaults from config. */
  people?: string;
  sub?: string;
}

/** Add a realm: one hut and the starting villagers and stockpile. Returns the realm. */
export function addRealm(world: World, player: NewRealm): Realm {
  const config = world.config;
  const others = world.realms.map((r) => hutOf(world, r));
  const spawn = chooseSpawn(world, config, others);
  const realmId = world.nextId++;
  const hut = addBuilding(world, realmId, 'hut', spawn.x, spawn.y, true);
  // The hut is big: make sure it stands on open ground.
  const hf = footprint(hut);
  for (let y = hf.y0; y < hf.y0 + hf.s; y++) for (let x = hf.x0; x < hf.x0 + hf.s; x++) if (inBounds(world, x, y)) world.terrain[y * world.width + x] = Terrain.Grass;
  const realm: Realm = {
    id: realmId,
    name: player.name,
    owner: player.owner,
    hutId: hut.id,
    stock: fullStock(config, config.start.stock),
    workforce: { jobs: { ...config.workforce.start }, lockedUntil: {}, autoAssign: 'resources' },
    squads: [],
    items: [],
    smithOrders: [],
    unlocked: [],
    produced: 0,
    daysWithoutFood: 0,
    birthProgress: 0,
    births: 0,
    deaths: 0,
    dayStartStock: fullStock(config, config.start.stock),
    lastDayChange: null,
    tradedToday: {},
    foodVariety: 0,
    warnedOn: {},
    ...newRealmM7(config, Math.floor(world.tick / config.time.ticksPerDay)),
    faction: null,
    agents: [],
    founders: player.people && config.peoples.kinds[player.people] ? player.people : config.peoples.default,
    foundersSub: '',
    familiarity: 1,
    hall: 1,
    research: { done: [], current: null, progress: 0, discovered: [] },
    spells: {},
    magic: { school: '', power: 1 },
    hamlets: [],
    goals: [],
  };
  const race = config.peoples.kinds[realm.founders]!;
  realm.foundersSub = player.sub && race.subraces[player.sub] ? player.sub : Object.keys(race.subraces)[0]!;
  world.realms.push(realm);
  for (let i = 0; i < config.start.villagers; i++) spawnVillager(world, realm, false);
  reconcile(world, realm);
  realm.unlocked = unlockedAll(world, realm);
  createDens(world, realm);
  createHamlets(world, realm);
  return realm;
}

/** A new villager standing near the realm's hut. Newcomers join the idle pool or the auto-assign group. */
export function spawnVillager(world: World, realm: Realm, newcomer = true, people?: string, sub?: string, age?: number): Villager {
  const hut = hutOf(world, realm);
  const spots = tilesWithin(world, hut.x, hut.y, 2).filter((t) => isWalkable(world, t.x, t.y));
  const spot = spots[Math.floor(random(world) * spots.length)] ?? hut;
  const villager: Villager = {
    id: world.nextId++,
    realmId: realm.id,
    x: spot.x,
    y: spot.y,
    state: 'idle',
    job: null,
    path: [],
    moveTicks: 0,
    carrying: null,
    carryAmount: 0,
    // Staggered so the whole village does not rest at the same moment.
    energy: 0.5 + random(world) * 0.5,
    progress: 0,
    batchPaid: false,
    tool: 0,
    sick: 0,
    striking: false,
    role: null,
    skill: {},
    penalty: 0,
    penaltyFrom: 0,
    penaltyDays: 0,
    prevRole: null,
    squadId: null,
    hp: 1,
    people: people ?? realm.founders,
    sub: sub ?? (people && people !== realm.founders ? Object.keys(world.config.peoples.kinds[people]?.subraces ?? {})[0] ?? '' : realm.foundersSub),
    looks: (world.nextId * 7919) % 1000,
  };
  nameVillager(world, villager, idDice(world.seed, villager.id), age);
  world.villagers.push(villager);
  ensureFolk(world, villager);
  if (newcomer) welcomeNewcomer(world, realm, villager);
  return villager;
}

/** Dice of their own for each villager (names and ages never change the world's own dice). */
function idDice(seed: number, id: number): (w: World) => number {
  let h = (Math.imul(seed ^ 0x5bd1e995, 31) + id * 2654435761) >>> 0;
  return () => {
    h = (Math.imul(h ^ (h >>> 15), 2246822507) + 0x9e3779b9) >>> 0;
    h = (h ^ (h >>> 13)) >>> 0;
    return h / 4294967296;
  };
}

/** Give a villager a name, a gender and a birthday (adults 16-50 unless an age is given). */
export function nameVillager(world: World, v: Villager, rnd: (w: World) => number, age?: number): void {
  const r = () => rnd(world);
  const { name, dynasty } = personName(r, v.people);
  v.female = r() < 0.5;
  v.name = `${v.female ? feminine(name, v.people) : name} ${dynasty}`;
  const years = age ?? 16 + Math.floor(r() * 35);
  const yearDays = world.config.seasons.daysPerSeason * 4;
  v.born = Math.floor(world.tick / world.config.time.ticksPerDay) - years * yearDays - Math.floor(r() * yearDays);
}

/** A woman's form of a given name, where the language has one ("Borin" -> "Borina"). */
function feminine(name: string, people: string): string {
  if (/[aei]$/.test(name)) return name;
  if (people === 'orcs') return `${name}a`;
  if (people === 'elves') return `${name}iel`.replace(/([aeiou])iel$/, '$1l');
  if (people === 'dwarves') return `${name}a`;
  if (people === 'halflings') return `${name.replace(/o$/, '')}ie`;
  return /[nr]$/.test(name) ? `${name}a` : `${name}e`;
}

/** Years old, by the village calendar (a year is four seasons). */
export function villagerAge(world: Pick<World, 'tick' | 'config'>, v: Villager): number {
  const yearDays = world.config.seasons.daysPerSeason * 4;
  return Math.max(0, Math.floor((Math.floor(world.tick / world.config.time.ticksPerDay) - (v.born ?? 0)) / yearDays));
}

export function getRealm(world: World, realmId: number): Realm | undefined {
  return world.realms.find((r) => r.id === realmId);
}

/** id -> building, rebuilt when the buildings list is replaced or changes length (looked up for every villager each tick). */
const buildingIndex = new WeakMap<World, { list: Building[]; length: number; byId: Map<number, Building> }>();

export function getBuilding(world: World, id: number): Building | undefined {
  let idx = buildingIndex.get(world);
  if (!idx || idx.list !== world.buildings || idx.length !== world.buildings.length) {
    idx = { list: world.buildings, length: world.buildings.length, byId: new Map(world.buildings.map((b) => [b.id, b])) };
    buildingIndex.set(world, idx);
  }
  return idx.byId.get(id);
}

export function hutOf(world: World, realm: Realm): Tile {
  const hut = getBuilding(world, realm.hutId);
  if (!hut) throw new Error(`Realm ${realm.id} has no hut`);
  return { x: hut.x, y: hut.y };
}

export function villagersOf(world: World, realmId: number): Villager[] {
  return world.villagers.filter((v) => v.realmId === realmId);
}

export function buildingsOf(world: World, realmId: number): Building[] {
  return world.buildings.filter((b) => b.realmId === realmId);
}

/** Housing one building gives at its level. */
export function buildingHousing(config: World['config'], b: { type: string; level?: number }): number {
  const def = config.buildings[b.type];
  if (!def) return 0;
  const lv = def.housingLevels;
  return lv?.length ? lv[Math.min(b.level ?? 1, lv.length) - 1]! : def.housing;
}

export function housingOf(world: World, realmId: number): number {
  return buildingsOf(world, realmId)
    .filter((b) => b.built)
    .reduce((sum, b) => sum + buildingHousing(world.config, b), 0);
}

/** The whole world as JSON text. Restoring it gives back an identical world. */
export function serializeWorld(world: World): string {
  return JSON.stringify(world);
}

export function restoreWorld(json: string): World {
  const world = migrateWorld(JSON.parse(json) as World);
  // Fights used to be settled the moment they began (gone since the combat engine, Dec 13): drop any
  // still in progress and free their squads; every fight is now a live one.
  const gone = world as unknown as { monsters?: unknown; fights?: unknown };
  delete gone.monsters;
  delete gone.fights;
  for (const r of world.realms) for (const s of r.squads) if (s.state === 'fighting') s.state = 'holding';
  // Older saves: people get traits the same way new ones do (from the seed and their number).
  for (const v of world.villagers) ensureFolk(world, v);
  return world;
}

function fillMissing(into: Record<string, unknown>, from: Record<string, unknown>): void {
  for (const [k, v] of Object.entries(from)) {
    const have = into[k];
    if (have === undefined) into[k] = v;
    else if (have && v && typeof have === 'object' && typeof v === 'object' && !Array.isArray(have) && !Array.isArray(v)) fillMissing(have as Record<string, unknown>, v as Record<string, unknown>);
  }
}

/** Bring an older save up to the current format, one version at a time. */
export function migrateWorld(world: World): World {
  // Version 1 (milestones 1-4) -> 2 (roadmap M5): event log, building status, daily change.
  if (world.version === 1) {
    world.log = [];
    for (const b of world.buildings) {
      const def = world.config.buildings[b.type]!;
      b.status = b.built ? (def.workers > 0 ? 'idle' : 'ok') : 'construction';
      b.statusReason = '';
    }
    for (const r of world.realms) {
      r.dayStartStock = { ...r.stock };
      r.lastDayChange = null;
    }
    world.config.log = { maxEntries: 400, perRealmInSnapshot: 60, lowFoodDays: 2 };
    world.version = 2;
  }
  // Version 2 -> 3 (roadmap M6): many resources, jobs and buildings, coin, market, seasons.
  // The balance config is replaced with the new defaults (the old one has no recipes).
  if (world.version === 2) {
    const config = defaultConfig();
    const old = world as unknown as { config: { start: { villagers: number } } };
    config.start.villagers = old.config.start.villagers;
    world.config = config;
    const convert = (stock: Record<string, number>, extra: Record<string, number> = {}) => {
      const { food, ...rest } = stock;
      return fullStock(config, { ...rest, grain: food ?? 0, ...extra });
    };
    for (const r of world.realms) {
      r.stock = convert(r.stock, { coin: config.start.stock.coin ?? 0, tools: config.start.stock.tools ?? 0 });
      r.dayStartStock = { ...r.stock };
      r.lastDayChange = null;
      const old = r as unknown as { priorities: Record<string, number> };
      const p = old.priorities;
      old.priorities = { food: p.food ?? 0, fishing: 10, wood: p.wood ?? 0, stone: p.stone ?? 0, mining: 5, milling: 5, baking: 5, sawing: 5, smelting: 5, smithing: 5, build: p.build ?? 0 };
      r.tradedToday = {};
      r.foodVariety = 0;
      r.warnedOn = {};
    }
    for (const v of world.villagers) {
      if ((v.carrying as string) === 'food') v.carrying = 'grain';
      v.progress = 0;
      v.batchPaid = false;
      v.tool = 0;
    }
    for (const b of world.buildings) b.blocked = null;
    world.market = initialMarket(config);
    world.harvestQuality = 1;
    world.harvestHinted = false;
    world.version = 3;
  }
  // Version 3 -> 4 (roadmap M7): unrest and policies, sickness, events, monsters, damage.
  // The balance config is replaced with the new defaults (it gains the new sections and content).
  if (world.version === 3) {
    const config = defaultConfig();
    const old = world as unknown as { config: { start: { villagers: number } } };
    config.start.villagers = old.config.start.villagers;
    world.config = config;
    for (const r of world.realms) {
      r.stock = fullStock(config, r.stock);
      r.dayStartStock = fullStock(config, r.dayStartStock);
      const p = r as unknown as { priorities: Record<string, number> };
      p.priorities = { ...p.priorities, healing: 5, guard: 5 };
      Object.assign(r, newRealmM7(config, Math.floor(world.tick / config.time.ticksPerDay)));
    }
    for (const v of world.villagers) {
      v.sick = 0;
      v.striking = false;
    }
    for (const b of world.buildings) b.damaged = null;
    world.dens = [];
    world.incidents = [];
    // Dens appear for every realm; raids start a while after loading, never at once.
    for (const r of world.realms) createDens(world, r);
    world.version = 4;
  }
  // Version 4 -> 5 (feedback round 1): job sliders become fixed headcounts in groups,
  // with proficiency; soldiers in squads; visible monsters and fights.
  if (world.version === 4) {
    const config = defaultConfig();
    const old = world as unknown as { config: { start: { villagers: number } } };
    config.start.villagers = old.config.start.villagers;
    world.config = config;
    for (const d of world.dens) {
      d.warnedFor = -1;
      d.lastRaidDay = -1;
      d.raidAt = null;
    }
    const known = new Set(Object.values(config.workforce.groups).flatMap((g) => g.jobs));
    for (const v of world.villagers) {
      // Everyone keeps the job they had, so loading costs nobody retraining.
      v.role = v.job && known.has(v.job.kind) ? v.job.kind : null;
      v.skill = {};
      v.penalty = 0;
      v.penaltyFrom = 0;
      v.penaltyDays = 0;
      v.prevRole = null;
      v.squadId = null;
      v.hp = 1;
    }
    for (const r of world.realms) {
      const old = r as unknown as { priorities?: Record<string, number> };
      const shares = old.priorities ?? {};
      delete old.priorities;
      r.stock = fullStock(config, r.stock);
      r.dayStartStock = fullStock(config, r.dayStartStock);
      const people = world.villagers.filter((v) => v.realmId === r.id);
      // The old percentages, turned into headcounts for today's population.
      const capacity = jobCapacity(world, r, new Map());
      for (const j of known) if (!(j in capacity)) capacity[j] = 0;
      if ((shares.guard ?? 0) > 0) capacity.guard = Infinity;
      r.workforce = { jobs: sharesToHeadcounts(shares, people.length, capacity), lockedUntil: {}, autoAssign: 'resources' };
      r.squads = [];
      r.produced = 0;
      reconcile(world, r);
      for (const v of people) {
        v.penalty = 0;
        v.penaltyDays = 0;
      }
      r.unlocked = unlockedAll(world, r);
    }
    world.version = 5;
  }
  if (world.version === 5) {
    // Peoples: everyone so far is human; looks picked from the villager id (no random draws in a migration).
    const w = world as unknown as { villagers: { id: number; people?: string; sub?: string; looks?: number }[]; realms: { founders?: string; foundersSub?: string; familiarity?: number }[] };
    for (const v of w.villagers) {
      v.people ??= 'humans';
      v.sub ??= 'lowlanders';
      v.looks ??= (v.id * 7919) % 1000;
    }
    for (const r of w.realms) {
      r.founders ??= 'humans';
      r.foundersSub ??= 'lowlanders';
      r.familiarity ??= 1;
    }
    // The world keeps its own balance config: add the peoples and their migrant events.
    const fresh = defaultConfig();
    world.config.peoples ??= fresh.peoples;
    for (const [id, ev] of Object.entries(fresh.events.list)) if (id.startsWith("migrants_")) world.config.events.list[id] ??= ev;
    world.version = 6;
  }
  // Saves migrated to 6 by an earlier build lacked the peoples config.
  if (world.version === 6 && !world.config.peoples) {
    const fresh = defaultConfig();
    world.config.peoples = fresh.peoples;
    for (const [id, ev] of Object.entries(fresh.events.list)) if (id.startsWith("migrants_")) world.config.events.list[id] ??= ev;
  }
  if (world.version === 6) {
    // Feedback round 2: town hall levels, building upgrades, village research and magic.
    for (const b of world.buildings) (b as { level?: number }).level ??= 1;
    for (const r of world.realms) {
      const x = r as Partial<typeof r>;
      x.hall ??= 1;
      x.research ??= { done: [], current: null, progress: 0, discovered: [] };
      x.spells ??= {};
      x.magic ??= { school: '', power: 1 };
    }
    world.version = 7;
  }
  // The world keeps its own copy of the rules: anything added to the game since is filled in from today's defaults.
  fillMissing(world.config as unknown as Record<string, unknown>, defaultConfig() as unknown as Record<string, unknown>);
  for (const r of world.realms) r.stock = fullStock(world.config, r.stock);
  // Discovery-based research: studies already learned or under way stay known; the rest are discovered by milestones.
  for (const r of world.realms) {
    r.research.discovered ??= [...r.research.done, ...(r.research.current ? [r.research.current] : [])];
  }
  // Gear became real items: spare counts turn into items and kits get matching items.
  for (const r of world.realms) migrateArmoury(world, r);
  for (const v of world.villagers) syncItems(world, v);
  // New jobs are added to their workforce group (group job lists are arrays, which fillMissing skips).
  for (const [g, def] of Object.entries(defaultConfig().workforce.groups)) {
    const have = world.config.workforce.groups[g];
    if (have) for (const j of def.jobs) if (!have.jobs.includes(j)) have.jobs.splice(def.jobs.indexOf(j), 0, j);
  }
  // 0.3: the wolves-in-the-snow event gained "track them with your soldiers" (event options are a list, so fillMissing skips them).
  const wolves = world.config.events.list.hard_winter_wolves;
  const freshWolves = defaultConfig().events.list.hard_winter_wolves;
  if (wolves && freshWolves && !wolves.options.some((o) => o.effects.hunt)) wolves.options = freshWolves.options;
  // 0.2: the made-up small villages are gone (every neighbour is a real village now), and the goals about them are about real villages.
  if (world.config.hamlets.count > 0) {
    world.config.hamlets.count = 0;
    for (const r of world.realms) r.hamlets = [];
    const fresh = defaultConfig().goals;
    world.config.goals = world.config.goals.map((g) => (['gift', 'pact', 'hamlet', 'hamlets3'].includes(g.id) ? (fresh.find((f) => f.id === g.id) ?? g) : g));
  }
  for (const r of world.realms) if (!r.hamlets) createHamlets(world, r);
  for (const v of world.villagers) if (!v.name) nameVillager(world, v, idDice(world.seed, v.id));
  // 0.2: buildings got bigger. Older ones grow to their new size where there is room (huts first), else stay small.
  if (world.buildings.some((b) => b.size === undefined)) {
    const order = [...world.buildings].sort((a, b) => (a.type === 'hut' ? 0 : 1) - (b.type === 'hut' ? 0 : 1) || a.id - b.id);
    for (const b of order) {
      if (b.size !== undefined) continue;
      b.size = 1;
      const want = world.config.buildings[b.type]?.size ?? 1;
      for (let s = want; s > 1; s--) {
        const f = footprintAt(b.x, b.y, s);
        let fits = true;
        for (let y = f.y0; y < f.y0 + f.s && fits; y++) {
          for (let x = f.x0; x < f.x0 + f.s && fits; x++) {
            if (!inBounds(world, x, y) || world.terrain[y * world.width + x] === Terrain.Water) fits = false;
            else if (world.buildings.some((o) => o !== b && covers(o, x, y))) fits = false;
          }
        }
        if (fits) {
          b.size = s;
          break;
        }
      }
    }
  }
  // Older villages: goals they have already reached count as done, without rewards.
  for (const r of world.realms) r.goals ??= world.config.goals.filter((g) => { const [now, need] = goalProgress(world, r, g); return now >= need; }).map((g) => g.id);
  if (world.version !== SAVE_VERSION) {
    throw new Error(`Save version ${world.version} is not supported (expected ${SAVE_VERSION}).`);
  }
  return world;
}
