// Growing the village: town hall levels, building upgrades, the village's own
// research (Scholars at a School) and magic (Mystics at a Shrine, spells).
// All numbers come from config.growth.
import { allyStudy } from './alliance';
import type { Building, Realm } from '@game/shared';
import { buildingsUnlockedBy, checkDiscoveries, isDiscovered } from './discovery';
import { log } from './log';
import { checkUnlocks } from './unlocks';
import { buildingHousing, buildingsOf, villagersOf, type World } from './world';

const day = (world: World) => Math.floor(world.tick / world.config.time.ticksPerDay);

// ---- Town hall ----

export function hallName(world: World, realm: Realm): string {
  return world.config.growth.hall[realm.hall - 1]?.name ?? 'Village hut';
}

export function hallProblem(world: World, realm: Realm): string | null {
  const next = world.config.growth.hall[realm.hall];
  if (!next) return 'Your hall is as grand as it gets.';
  const people = villagersOf(world, realm.id).length;
  if (people < next.minPop) return `Needs ${next.minPop} people (you have ${people}).`;
  const missing = Object.entries(next.cost).filter(([r, n]) => (realm.stock[r] ?? 0) < n);
  if (missing.length) return `Needs ${missing.map(([r, n]) => `${n} ${world.config.resources[r]?.name.toLowerCase() ?? r}`).join(', ')}.`;
  return null;
}

export function upgradeHall(world: World, realm: Realm): string | null {
  const problem = hallProblem(world, realm);
  if (problem) return problem;
  const next = world.config.growth.hall[realm.hall]!;
  for (const [r, n] of Object.entries(next.cost)) realm.stock[r] = (realm.stock[r] ?? 0) - n;
  realm.hall += 1;
  log(world, realm.id, 'unlock', `Your hut is now a ${next.name}! ${next.desc}`);
  return null;
}

// ---- Building upgrades ----

/** Highest level this building type can reach. */
export function maxLevelOf(world: World, type: string): number {
  return world.config.buildings[type]?.maxLevel ?? world.config.growth.upgrade.maxLevel;
}

/** Cost of the next upgrade: a share of the building's own cost, plus the level's extra investment. */
export function upgradeCost(world: World, b: Building): Record<string, number> {
  const def = world.config.buildings[b.type];
  const u = world.config.growth.upgrade;
  const mult = u.costMult[b.level] ?? 0;
  const out: Record<string, number> = {};
  for (const [r, n] of Object.entries(def?.cost ?? {})) out[r] = Math.ceil(n * mult);
  for (const [r, n] of Object.entries(u.extraCost?.[b.level] ?? {})) out[r] = (out[r] ?? 0) + n;
  return out;
}

/** Output per worker at a level, as a multiplier (1 at level 1). */
export function levelOutput(world: World, level: number): number {
  return 1 + (level - 1) * world.config.growth.upgrade.outputPerLevel;
}

/** Coin a day a building costs because of its level (level 1 is usually free). */
export function levelMaintenance(world: World, level: number): number {
  const m = world.config.growth.upgrade.maintenance ?? [];
  return m[Math.min(level, m.length) - 1] ?? 0;
}

export function upgradeProblem(world: World, realm: Realm, b: Building | undefined): string | null {
  if (!b || b.realmId !== realm.id) return 'No such building.';
  const def = world.config.buildings[b.type];
  if (!def || (!(def.output && def.workers) && !def.housingLevels)) return 'This building cannot be upgraded.';
  if (!b.built) return 'Finish building it first.';
  if (b.level >= maxLevelOf(world, b.type)) return 'Already at the highest level.';
  if (realm.hall < b.level + 1) return `Needs a ${world.config.growth.hall[b.level]?.name ?? 'bigger hall'} first (upgrade your hall).`;
  const missing = Object.entries(upgradeCost(world, b)).filter(([r, n]) => (realm.stock[r] ?? 0) < n);
  if (missing.length) return `Needs ${missing.map(([r, n]) => `${n} ${world.config.resources[r]?.name.toLowerCase() ?? r}`).join(', ')}.`;
  return null;
}

export function upgradeBuilding(world: World, realm: Realm, b: Building | undefined): string | null {
  const problem = upgradeProblem(world, realm, b);
  if (problem || !b) return problem;
  for (const [r, n] of Object.entries(upgradeCost(world, b))) realm.stock[r] = (realm.stock[r] ?? 0) - n;
  b.level += 1;
  const def = world.config.buildings[b.type]!;
  log(world, realm.id, 'built', `${def.name} upgraded to level ${b.level}: ${def.housingLevels ? `now houses ${buildingHousing(world.config, b)} people` : `each worker makes ${Math.round((levelOutput(world, b.level) - 1) * 100)}% more`}. Upkeep ${levelMaintenance(world, b.level)} coin a day.`, { x: b.x, y: b.y, buildingId: b.id });
  checkUnlocks(world, realm);
  return null;
}

// ---- Research ----

export function studyProblem(world: World, realm: Realm, id: string): string | null {
  const r = world.config.growth.research[id];
  if (!r) return 'Unknown study.';
  if (realm.research.done.includes(id)) return 'Already learned.';
  if (!isDiscovered(world, realm, id)) return 'Not discovered yet.';
  if (!buildingsOf(world, realm.id).some((b) => b.built && world.config.buildings[b.type]?.job === 'scholar')) return 'Build a School first: research is done only there.';
  if (realm.hall < r.hall) return `Needs a ${world.config.growth.hall[r.hall - 1]?.name ?? 'bigger hall'}.`;
  const missing = r.requires.filter((x) => !realm.research.done.includes(x));
  if (missing.length) return `First learn ${missing.map((x) => world.config.growth.research[x]?.name ?? x).join(', ')}.`;
  return null;
}

export function setStudy(world: World, realm: Realm, id: string): string | null {
  const problem = studyProblem(world, realm, id);
  if (problem) return problem;
  if (realm.research.current !== id) realm.research.progress = 0;
  realm.research.current = id;
  return null;
}

// ---- Magic ----

export function castProblem(world: World, realm: Realm, id: string): string | null {
  const s = world.config.growth.spells[id];
  if (!s) return 'Unknown spell.';
  if (s.school && realm.magic?.school !== s.school) return `Only where the land's magic is ${s.school}.`;
  if (!buildingsOf(world, realm.id).some((b) => b.built && b.type === 'shrine')) return 'Build a Shrine first.';
  if ((realm.spells[id] ?? -1) >= day(world)) return 'Already in effect.';
  if ((realm.stock.mana ?? 0) < s.mana) return `Needs ${s.mana} mana (you have ${Math.floor(realm.stock.mana ?? 0)}).`;
  if (s.smite && !world.dens.some((d) => d.discoveredBy.includes(realm.id) && day(world) >= d.quietUntil)) return 'You know of no active den.';
  return null;
}

export function cast(world: World, realm: Realm, id: string): string | null {
  const problem = castProblem(world, realm, id);
  if (problem) return problem;
  const s = world.config.growth.spells[id]!;
  realm.stock.mana = (realm.stock.mana ?? 0) - s.mana;
  realm.flags.cast_spell = 0;
  if (s.days > 0) realm.spells[id] = day(world) + s.days;
  if (s.heal) for (const v of villagersOf(world, realm.id)) v.sick = 0;
  if (s.unrest) realm.grievance += s.unrest;
  if (s.smite) {
    const hut = buildingsOf(world, realm.id).find((b) => b.type === 'hut') ?? { x: 0, y: 0 };
    const den = world.dens
      .filter((d) => d.discoveredBy.includes(realm.id) && day(world) >= d.quietUntil)
      .sort((a, b) => Math.hypot(a.x - hut.x, a.y - hut.y) - Math.hypot(b.x - hut.x, b.y - hut.y))[0];
    if (den) den.threat *= 1 - s.smite;
  }
  log(world, realm.id, 'knowledge', `${s.name}: ${s.desc}`);
  return null;
}

function activeSpells(world: World, realm: Realm): string[] {
  const today = day(world);
  return Object.entries(realm.spells ?? {})
    .filter(([, until]) => until >= today)
    .map(([id]) => id);
}

// ---- Festivals ----

export function festivalProblem(world: World, realm: Realm): string | null {
  const f = world.config.festival;
  const last = realm.warnedOn.festival;
  if (last !== undefined && day(world) - last < f.everyDays) return `The last festival was ${day(world) - last} days ago: wait ${f.everyDays - (day(world) - last)} more days.`;
  const food = (realm.stock.grain ?? 0) + (realm.stock.bread ?? 0) + (realm.stock.fish ?? 0);
  if ((realm.stock.coin ?? 0) < f.coin || food < f.food) return `A festival needs ${f.coin} coin and ${f.food} food.`;
  return null;
}

export function holdFestival(world: World, realm: Realm): string | null {
  const problem = festivalProblem(world, realm);
  if (problem) return problem;
  const f = world.config.festival;
  realm.stock.coin = (realm.stock.coin ?? 0) - f.coin;
  let left = f.food;
  for (const r of ['bread', 'fish', 'grain']) {
    const take = Math.min(left, realm.stock[r] ?? 0);
    realm.stock[r] = (realm.stock[r] ?? 0) - take;
    left -= take;
  }
  realm.grievance += f.grievance;
  realm.warnedOn.festival = day(world);
  log(world, realm.id, 'people', 'A festival! Music, food and dancing in the square. People are happier (unrest falls).');
  return null;
}

// ---- Town works ----

export function workLevel(realm: Realm, id: string): number {
  return realm.works?.[id] ?? 0;
}

export function workProblem(world: World, realm: Realm, id: string): string | null {
  const def = world.config.growth.works[id];
  if (!def) return 'No such work.';
  if (realm.hall < def.hall) return `Needs a ${world.config.growth.hall[def.hall - 1]?.name ?? 'bigger hall'}.`;
  const cost = def.levels[workLevel(realm, id)];
  if (!cost) return 'Finished: nothing more to add.';
  const missing = Object.entries(cost).filter(([r, n]) => (realm.stock[r] ?? 0) < n);
  if (missing.length) return `Needs ${missing.map(([r, n]) => `${n} ${world.config.resources[r]?.name.toLowerCase() ?? r}`).join(', ')}.`;
  return null;
}

export function buildWork(world: World, realm: Realm, id: string): string | null {
  const problem = workProblem(world, realm, id);
  if (problem) return problem;
  const def = world.config.growth.works[id]!;
  const level = workLevel(realm, id);
  for (const [r, n] of Object.entries(def.levels[level]!)) realm.stock[r] = (realm.stock[r] ?? 0) - n;
  realm.works = { ...(realm.works ?? {}), [id]: level + 1 };
  log(world, realm.id, 'unlock', `${def.name} ${level + 1 > 1 ? `(level ${level + 1}) ` : ''}finished. ${def.desc}`);
  return null;
}

/** The sum of one effect over all finished works. */
export function worksEffect(world: World, realm: Realm, key: 'output' | 'defence' | 'unrest' | 'storage' | 'prestige'): number {
  let total = 0;
  for (const [id, level] of Object.entries(realm.works ?? {})) total += (world.config.growth.works[id]?.per[key] ?? 0) * level;
  return total;
}

// ---- Effects used by the rest of the sim ----

/** Work speed from the building's level, the village's research and spells in effect. */
export function growthMultiplier(world: World, realm: Realm, job: string, building: Building | undefined, resource?: string): number {
  const g = world.config.growth;
  let m = levelOutput(world, building?.level ?? 1);
  let extra = 0;
  let mana = 0;
  for (const id of realm.research?.done ?? []) {
    const fx = g.research[id]?.effects;
    extra += fx?.jobOutput?.[job] ?? 0;
    mana += fx?.mana ?? 0;
  }
  for (const id of activeSpells(world, realm)) extra += g.spells[id]?.jobOutput?.[job] ?? 0;
  if (resource !== 'mana' && job !== 'scholar') extra += worksEffect(world, realm, 'output');
  const ages = world.config.ages;
  const age = realm.age ?? 0;
  if (ages && ages.workshopJobs.includes(job)) extra += ages.workshop[age] ?? 0;
  m *= 1 + extra;
  if (resource === 'mana') m *= Math.max(0.1, (g.manaByPower[realm.magic?.power ?? 1] ?? 1) * (1 + mana + (ages?.mana[age] ?? 0)));
  return m;
}

export function growthDefence(world: World, realm: Realm): number {
  return activeSpells(world, realm).reduce((s, id) => s + (world.config.growth.spells[id]?.defence ?? 0), 0) + worksEffect(world, realm, 'defence');
}

export function growthStorage(world: World, realm: Realm): number {
  const g = world.config.growth;
  let extra = g.hall[(realm.hall ?? 1) - 1]?.storage ?? 0;
  for (const id of realm.research?.done ?? []) extra += g.research[id]?.effects.storage ?? 0;
  return extra + worksEffect(world, realm, 'storage');
}

/** How many units a villager carries per trip for this resource (baskets etc. help food). */
export function carryCapacityFor(world: World, realm: Realm, res: string): number {
  const base = world.config.villager.carryCapacity;
  if (world.config.resources[res]?.storage !== 'food') return base;
  let extra = 0;
  for (const id of realm.research?.done ?? []) extra += world.config.growth.research[id]?.effects.carryFood ?? 0;
  return base * (1 + extra);
}

export function taxMultiplier(world: World, realm: Realm): number {
  return 1 + (realm.research?.done ?? []).reduce((s, id) => s + (world.config.growth.research[id]?.effects.tax ?? 0), 0);
}

/** End of day: study points become progress, mana is capped. */
export function growthEndOfDay(world: World, realm: Realm): void {
  const g = world.config.growth;
  const lore = (realm.stock.lore ?? 0) * allyStudy(world, realm);
  realm.stock.lore = 0;
  checkDiscoveries(world, realm);
  const cur = realm.research.current;
  if (cur && g.research[cur]) {
    realm.research.progress += lore;
    if (realm.research.progress >= g.research[cur]!.cost) {
      realm.research.done.push(cur);
      realm.research.current = null;
      realm.research.progress = 0;
      const opens = buildingsUnlockedBy(world, cur).map((t) => world.config.buildings[t]?.name ?? t);
      log(world, realm.id, 'knowledge', `Your scholars finished ${g.research[cur]!.name}: ${g.research[cur]!.desc}${opens.length ? ` New to build: ${opens.join(', ')}.` : ''} Choose the next study in the Town tab.`);
      checkUnlocks(world, realm);
    }
  }
  realm.stock.mana = Math.min(g.manaCap, realm.stock.mana ?? 0);
}
