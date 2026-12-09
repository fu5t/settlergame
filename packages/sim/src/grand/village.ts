// The village layer: the foundation under nations and the world map.
// Every land province holds one Village with the same state and the same monthly loop, whoever owns it
// (a person's village, a computer's, a conquered one). Nations and the world act on villages through
// control (control.ts), directives (directives.ts) and local events (villageEvents.ts).
//
// The village loop never uses the world's shared random stream: it draws from a hash of
// (seed, day, village, purpose), so adding this layer cannot change how the rest of a world plays out.
import type { Character, GrandWorld, Province, Village } from '@game/shared';
import { leadershipControl } from './control';
import { personName } from './names';
import { VILLAGES, type VillageConfig } from './villageConfig';
import { cfgOf, charOf, DAYS_PER_MONTH, glog } from './world';

export function vcfg(world: GrandWorld): VillageConfig {
  return cfgOf(world).villages ?? VILLAGES;
}

/** Owner keys: a realm is "n<id>", a character acting for themselves "c<id>". */
export const nKey = (id: number): string => `n${id}`;
export const cKey = (id: number): string => `c${id}`;
export function keyNation(key: string): number | null {
  return key.startsWith('n') ? Number(key.slice(1)) : null;
}

function strHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** A repeatable 0..1 number for this village, day and purpose (does not touch the world's random stream). */
export function vrand(world: GrandWorld, id: number, salt: string): number {
  let h = (Math.imul(world.seed | 0, 0x9e3779b1) ^ Math.imul(world.day + 1, 0x85ebca6b) ^ Math.imul(id + 7, 0xc2b2ae35) ^ strHash(salt)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));

export function villageOf(world: GrandWorld, province: number): Village | undefined {
  return world.villages?.[province];
}

/** The owner whose writ runs here now: an occupier if there is one, else the owning realm. */
export function holderKey(p: Province): string | null {
  const id = p.controller ?? p.owner;
  return id === null ? null : nKey(id);
}

function newVillage(world: GrandWorld, p: Province): Village {
  const cfg = vcfg(world);
  const dev = p.dev.tax + p.dev.prod + p.dev.man;
  const pop = Math.max(8, Math.round(dev * cfg.popPerDev * (0.8 + vrand(world, p.id, 'pop') * 0.4)));
  return {
    id: p.id,
    name: p.name,
    pop,
    men: Math.round(pop * cfg.menShare),
    wealth: Math.round(pop * 0.5),
    food: 70,
    leader: null,
    support: cfg.leader.startSupport,
    notables: [],
    backer: null,
    holder: holderKey(p),
    realmId: null,
    garrison: {},
    standing: {},
    fear: 10,
    defiance: 0,
    pending: null,
    last: {},
  };
}

/** One village per province (sea zones get an empty placeholder so the list is indexed by province id). */
export function initVillages(world: GrandWorld): void {
  world.villages = world.provinces.map((p) => newVillage(world, p));
}

/** Old saves have no villages: make them (and keep new provinces covered). */
export function ensureVillages(world: GrandWorld): void {
  if (!world.villages) initVillages(world);
  for (let i = world.villages!.length; i < world.provinces.length; i++) world.villages!.push(newVillage(world, world.provinces[i]!));
}

/** A fresh local character (a village leader or a notable). */
export function makeLocal(world: GrandWorld, v: Village, tag: string): Character {
  const cfg = cfgOf(world);
  const p = world.provinces[v.id]!;
  let n = 0;
  const rng = () => vrand(world, v.id, `${tag}${n++}`);
  const { name, dynasty } = personName(rng, p.race);
  const skill = () => Math.min(6, Math.floor((rng() + rng() + rng()) * 2.4));
  const traitIds = Object.keys(cfg.traits);
  const traits: string[] = [];
  for (let i = 0; i < (rng() < 0.6 ? 1 : 2); i++) {
    const t = traitIds[Math.floor(rng() * traitIds.length)]!;
    if (!traits.includes(t)) traits.push(t);
  }
  const ages = vcfg(world).leader.age;
  const c: Character = {
    id: world.nextId++,
    name,
    dynasty,
    race: p.race,
    sub: p.sub,
    born: world.day - Math.floor((ages[0] + rng() * (ages[1] - ages[0])) * 365),
    adm: skill(),
    dip: skill(),
    mil: skill(),
    mag: skill(),
    traits,
    nation: p.owner,
    rank: 'elder',
    gold: 10,
    prestige: 0,
    favour: 0,
    ambition: Object.keys(cfg.ambitions)[Math.floor(rng() * Object.keys(cfg.ambitions).length)]!,
    alive: true,
    player: null,
    village: null,
    faction: null,
    tribute: true,
    levy: null,
    used: {},
  };
  world.characters.push(c);
  return c;
}

/** The village leader, made on first need. Villages a person leads have that person as leader. */
export function leaderOf(world: GrandWorld, v: Village): Character {
  let c = charOf(world, v.leader);
  if (c?.alive) return c;
  c = makeLocal(world, v, 'lead');
  v.leader = c.id;
  v.support = vcfg(world).leader.startSupport;
  return c;
}

/** The leader if there is a living one (never creates). */
export function leaderIf(world: GrandWorld, v: Village): Character | undefined {
  const c = charOf(world, v.leader);
  return c?.alive ? c : undefined;
}

/** The village view tells the village layer how a person's detailed village is doing. */
export function syncVillage(world: GrandWorld, c: Character, realmId: number | null): void {
  if (!c.village || !world.villages) return;
  const v = world.villages[c.village.province];
  if (!v) return;
  v.pop = c.village.pop;
  v.men = c.village.men;
  v.wealth = c.village.wealth;
  v.leader = c.id;
  v.realmId = realmId ?? c.village.realmId;
}

/** Tie persons' villages to their characters (a village a person leads is led by that person). */
function linkPlayerVillages(world: GrandWorld): void {
  for (const c of world.characters) {
    if (!c.alive || !c.village) continue;
    const v = world.villages![c.village.province];
    if (!v) continue;
    v.leader = c.id;
    if (c.village.realmId !== null) v.realmId = c.village.realmId;
  }
}

/** Fighters an owner has in the village: men posted there, plus its armies standing in it. */
export function garrisonOf(world: GrandWorld, v: Village, key: string): number {
  let men = v.garrison[key] ?? 0;
  if (key.startsWith('c')) {
    // A person's war band standing in the village is their hard power there.
    const b = charOf(world, Number(key.slice(1)))?.band;
    if (b && b.at === v.id && !b.path.length) men += b.men;
  }
  const nation = keyNation(key);
  if (nation !== null) {
    const scale = vcfg(world).control.armyScale;
    for (const a of world.armies) {
      if (a.nation !== nation || a.at !== v.id || a.path.length) continue;
      for (const r of a.regiments) men += r.men * scale;
    }
  }
  return men;
}

/** Every owner key that has a stake here right now: holder, owner, garrisons, armies and recorded standings. */
export function ownerKeys(world: GrandWorld, v: Village): string[] {
  const p = world.provinces[v.id]!;
  const keys = new Set<string>();
  if (p.owner !== null) keys.add(nKey(p.owner));
  if (p.controller !== null) keys.add(nKey(p.controller));
  for (const k of Object.keys(v.garrison)) keys.add(k);
  for (const k of Object.keys(v.standing)) keys.add(k);
  for (const a of world.armies) if (a.at === v.id && !a.path.length) keys.add(nKey(a.nation));
  return [...keys];
}

/** How much the village adds to its province's unrest each month (hunger, defiance, a leadership that does not back the holder). */
export function unrestPressure(world: GrandWorld, p: Province, loyalty: number): number {
  const v = world.villages?.[p.id];
  if (!v) return 0;
  const k = vcfg(world).pressure;
  const hunger = (1 - v.food / 100) * k.hunger;
  const defiance = (v.defiance / 100) * k.defiance;
  const disloyal = loyalty < 50 ? ((50 - loyalty) / 50) * k.disloyal : ((loyalty - 50) / 50) * k.loyal;
  return hunger + defiance + disloyal;
}

function isPlayerRealm(world: GrandWorld, nation: number | null): boolean {
  return nation !== null && !!world.nations[nation]?.player;
}

/** The light background step for one village: food, people, fighters and wealth drift by `s` of a month. Villages with a detailed sim keep their own people and coin; food is shared. */
function driftStep(world: GrandWorld, v: Village, p: Province, s: number): void {
  const cfg = vcfg(world);
  const dev = p.dev.tax + p.dev.prod + p.dev.man;
  const capacity = Math.max(8, dev * cfg.popPerDev * (1 - p.devastation / 100));
  let posted = 0;
  for (const k of Object.keys(v.garrison)) posted += v.garrison[k] ?? 0;
  const need = v.pop + posted * cfg.soldierEats;
  const target = clamp((capacity / Math.max(1, need)) * 100, 0, 100);
  v.food = clamp(v.food + (target - v.food) * cfg.foodSpeed * s, 0, 100);
  if (v.realmId !== null) return;
  const fed = (v.food - 50) / 50;
  const grow = (fed >= 0 ? cfg.growth * fed * Math.max(0, 1 - v.pop / capacity) : cfg.growth * fed) * s;
  v.pop = Math.max(5, v.pop * (1 + grow));
  v.men = Math.round(v.pop * cfg.menShare);
  v.wealth = v.wealth * Math.pow(cfg.wealthKeep, s) + v.pop * cfg.wealthPerPop * (1 + p.dev.prod / 10) * s;
}

/** Background simulation of every village, every `abstract.every` days: no tiles, no walking, just the numbers (EU-style). The tile-level view of a village is drawn only when someone looks into it. */
export function villagesDay(world: GrandWorld): void {
  const every = Math.max(1, Math.round(vcfg(world).abstract.every));
  if (world.day % every !== 0 || !world.villages) return;
  const s = every / DAYS_PER_MONTH;
  for (const p of world.provinces) {
    const v = p.sea ? undefined : world.villages[p.id];
    if (v) driftStep(world, v, p, s);
  }
}

/** One month of village life for one village (raids; people, food and wealth drift daily). */
function lifeMonth(world: GrandWorld, v: Village, p: Province): void {
  const cfg = vcfg(world);
  const detailed = v.realmId !== null;
  // Monster lairs next door raid the village; garrisons and the holder's hard power turn them away.
  const holder = holderKey(p);
  for (const nid of p.neighbors) {
    const lair = world.provinces[nid]?.lair;
    if (!lair || lair.threat <= 0 || vrand(world, v.id, `raid${nid}`) >= cfg.raid.chancePerThreat * lair.threat) continue;
    const defended = holder ? garrisonOf(world, v, holder) / Math.max(1, v.pop * cfg.control.garrisonRatio) : 0;
    const harm = lair.threat * (1 - clamp(defended, 0, 0.9));
    if (!detailed) {
      v.pop = Math.max(5, v.pop - v.pop * cfg.raid.peoplePerThreat * harm);
      v.wealth = Math.max(0, v.wealth - v.wealth * cfg.raid.wealthPerThreat * harm);
    }
    p.unrest += harm * 0.1;
    v.fear = clamp(v.fear + 3, 0, 100);
    if (isPlayerRealm(world, p.owner)) glog(world, p.owner, 'village', `Raiders from the ${cfgOf(world).lairs[lair.kind]?.name ?? 'lair'} next door hit ${v.name}${defended > 0.5 ? ', but the garrison drove them off' : ''}.`, p.id);
    break;
  }
}

/** A village that changed hands is wary of its new holder: it remembers being taken. */
function holderChanged(world: GrandWorld, v: Village, p: Province, to: string | null): void {
  const cfg = vcfg(world).standing;
  const from = v.holder;
  v.holder = to;
  if (to === null || from === null) return;
  if (v.garrison[from]) delete v.garrison[from];
  const s = (v.standing[to] ??= { opinion: 0, trust: 0, respect: 0 });
  s.opinion = clamp(s.opinion + cfg.conqueredOpinion, -100, 100);
  s.trust = clamp(s.trust + cfg.conqueredTrust, -100, 100);
  v.defiance = clamp(v.defiance + 10, 0, 100);
  void p;
}

/** The leader died (or is gone): a notable steps up, or the village finds someone; goodwill toward owners is partly forgotten. */
function leaderGone(world: GrandWorld, v: Village): void {
  const keeps = vcfg(world).standing.successorKeeps;
  v.notables = v.notables.filter((n) => charOf(world, n.char)?.alive);
  const best = [...v.notables].sort((a, b) => b.support - a.support)[0];
  if (best) {
    v.leader = best.char;
    v.notables = v.notables.filter((n) => n !== best);
    v.support = best.support;
    // The backer's friend is in charge: the village's view of the backer rises, of everyone else fades.
    for (const k of Object.keys(v.standing)) {
      const s = v.standing[k]!;
      s.opinion *= keeps;
      s.trust *= keeps;
    }
    if (best.backer) {
      const s = (v.standing[best.backer] ??= { opinion: 0, trust: 0, respect: 0 });
      s.opinion = clamp(s.opinion + 15, -100, 100);
      s.trust = clamp(s.trust + 15, -100, 100);
    }
  } else {
    v.leader = null;
    leaderOf(world, v);
    for (const k of Object.keys(v.standing)) {
      const s = v.standing[k]!;
      s.opinion *= keeps;
      s.trust *= keeps;
    }
  }
}

/** Every village lives one month. */
export function villagesMonth(world: GrandWorld): void {
  ensureVillages(world);
  linkPlayerVillages(world);
  for (const p of world.provinces) {
    if (p.sea) continue;
    const v = world.villages![p.id]!;
    v.name = p.name;
    const holder = holderKey(p);
    if (holder !== v.holder) holderChanged(world, v, p, holder);
    if (v.leader !== null && !leaderIf(world, v)) leaderGone(world, v);
    lifeMonth(world, v, p);
    v.fear = clamp(v.fear - 1, 0, 100);
    v.defiance = clamp(v.defiance - 1, 0, 100);
  }
}

/** Unrest the village adds to a province its realm holds (reads the leadership's backing of that realm). */
export function villageUnrest(world: GrandWorld, nation: { id: number }, p: Province): number {
  return unrestPressure(world, p, leadershipControl(world, world.villages![p.id]!, nKey(nation.id)));
}
