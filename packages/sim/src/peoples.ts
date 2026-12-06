// Peoples (species): who lives in the village, and what that changes.
// Every effect is a sliding modifier from config.peoples; a mixed village
// averages them, so mixing gives breadth instead of one sharp edge.
import { Terrain, type Realm, type TerrainCode, type Villager } from '@game/shared';
import type { PeopleDef, PeopleTraits, SubraceDef } from './config';
import { dayNumber } from './economy';
import { log } from './log';
import { random } from './rng';
import { terrainAt, tilesWithin } from './map';
import { hutOf, spawnVillager, villagersOf, type World } from './world';

export function peopleDef(world: World, id: string): PeopleDef {
  const p = world.config.peoples;
  return p.kinds[id] ?? p.kinds[p.default]!;
}

export function subraceDef(world: World, race: string, sub: string): SubraceDef | undefined {
  return peopleDef(world, race).subraces[sub];
}

const traitCache = new WeakMap<object, Map<string, PeopleTraits>>();

/** A race's numbers with its subrace's applied on top (multiplied). */
export function traitsOf(world: World, race: string, sub: string): PeopleTraits {
  let cache = traitCache.get(world.config);
  if (!cache) traitCache.set(world.config, (cache = new Map()));
  const key = `${race}/${sub}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const r = peopleDef(world, race);
  const s: Partial<SubraceDef> = r.subraces[sub] ?? {};
  const mul = (a: Record<string, number>, b: Record<string, number> | undefined) => {
    const out = { ...a };
    for (const [k, v] of Object.entries(b ?? {})) out[k] = (out[k] ?? 1) * v;
    return out;
  };
  const t: PeopleTraits = {
    growth: r.growth * (s.growth ?? 1),
    appetite: r.appetite * (s.appetite ?? 1),
    cold: r.cold * (s.cold ?? 1),
    frailty: r.frailty * (s.frailty ?? 1),
    might: r.might * (s.might ?? 1),
    work: mul(r.work, s.work),
    learning: mul(r.learning, s.learning),
  };
  cache.set(key, t);
  return t;
}

const traitsOfV = (world: World, v: Villager) => traitsOf(world, v.people, v.sub);

/** Headcount per race. */
export function peopleMix(world: World, realm: Realm): Record<string, number> {
  const mix: Record<string, number> = {};
  for (const v of villagersOf(world, realm.id)) mix[v.people] = (mix[v.people] ?? 0) + 1;
  return mix;
}

/** Headcount per race and subrace ("dwarves/deep"). */
function fullMix(world: World, realm: Realm): Record<string, number> {
  const mix: Record<string, number> = {};
  for (const v of villagersOf(world, realm.id)) {
    const k = `${v.people}/${v.sub}`;
    mix[k] = (mix[k] ?? 0) + 1;
  }
  return mix;
}

/** Share of the largest race (1 = everyone is the same race). Subraces of one race are not strangers. */
export function cohesion(world: World, realm: Realm): number {
  const mix = Object.values(peopleMix(world, realm));
  const total = mix.reduce((a, b) => a + b, 0);
  return total ? Math.max(...mix) / total : 1;
}

/** Population-weighted average of a trait (appetite, growth, ...). */
export function averageOf(world: World, realm: Realm, pick: (p: PeopleTraits) => number): number {
  let sum = 0;
  let n = 0;
  for (const [k, c] of Object.entries(fullMix(world, realm))) {
    const [race, sub] = k.split('/') as [string, string];
    sum += pick(traitsOf(world, race, sub)) * c;
    n += c;
  }
  return n ? sum / n : pick(traitsOf(world, realm.founders, realm.foundersSub));
}

/** How fast this villager works at a job, from their people alone. */
export function peopleWork(world: World, v: Villager, job: string | null): number {
  if (!job) return 1;
  return traitsOfV(world, v).work[job] ?? 1;
}

export function peopleMight(world: World, v: Villager): number {
  return traitsOfV(world, v).might;
}

/**
 * Learning speed for a knowledge school: every people counts by its share,
 * plus a bonus for a close-knit (single-people) village.
 */
export function peopleLearning(world: World, realm: Realm, school: string): number {
  const base = averageOf(world, realm, (p) => p.learning[school] ?? 1);
  const c = cohesion(world, realm);
  return base * (1 + world.config.peoples.cohesionLearning * Math.max(0, (c - 0.5) / 0.5));
}

/** Unrest from living among strangers. */
export function strangersUnrest(world: World, realm: Realm): number {
  return world.config.peoples.mixUnrest * (1 - cohesion(world, realm)) * (1 - realm.familiarity);
}

/** A newborn's race and subrace: from one of the village's parents, weighted by how fast their people grow. */
export function birthPeople(world: World, realm: Realm): { people: string; sub: string } {
  const entries = Object.entries(fullMix(world, realm)).sort(([a], [b]) => (a < b ? -1 : 1));
  const weight = (k: string, c: number) => {
    const [race, sub] = k.split('/') as [string, string];
    return c * traitsOf(world, race, sub).growth;
  };
  const total = entries.reduce((s, [k, c]) => s + weight(k, c), 0);
  let r = random(world) * total;
  for (const [k, c] of entries) {
    r -= weight(k, c);
    if (r <= 0) {
      const [people, sub] = k.split('/') as [string, string];
      return { people, sub };
    }
  }
  return { people: realm.founders, sub: realm.foundersSub };
}

/** A band of `count` people arrives and joins the village. */
export function joinBand(world: World, realm: Realm, people: string, count: number, sub?: string): Villager[] {
  const pop = villagersOf(world, realm.id).length;
  const subs = Object.keys(peopleDef(world, people).subraces);
  // A band is one subrace; which one is drawn from the seed when not given.
  const kin = sub && subs.includes(sub) ? sub : subs[Math.floor(random(world) * subs.length)]!;
  const out: Villager[] = [];
  for (let i = 0; i < count; i++) out.push(spawnVillager(world, realm, true, people, kin));
  if (people !== realm.founders || cohesion(world, realm) < 1) {
    realm.familiarity = Math.max(0, realm.familiarity - (2 * count) / Math.max(1, pop + count));
  }
  return out;
}

export function peoplesEndOfDay(world: World, realm: Realm): void {
  const before = realm.familiarity;
  realm.familiarity = Math.min(1, realm.familiarity + world.config.peoples.familiarityPerDay);
  if (before < 0.75 && realm.familiarity >= 0.75 && cohesion(world, realm) < 0.95) {
    log(world, realm.id, 'people', `The village's peoples are getting used to each other (day ${dayNumber(world)}). Less grumbling about strangers.`);
  }
}

/** A short description of the mix, biggest first: "14 Humans, 5 Stonekin". */
export function mixText(world: World, realm: Realm): string {
  return Object.entries(peopleMix(world, realm))
    .sort((a, b) => b[1] - a[1])
    .map(([id, c]) => `${c} ${peopleDef(world, id).name}`)
    .join(', ');
}

/** Is there plenty of this terrain near the realm's hut (for migrant bands)? */
export function nearTerrain(world: World, realm: Realm, terrain: string): boolean {
  if (terrain === 'grass') return true;
  const code = ({ forest: Terrain.Forest, rock: Terrain.Rock, water: Terrain.Water } as Record<string, TerrainCode>)[terrain];
  if (code === undefined) return false;
  const hut = hutOf(world, realm);
  return tilesWithin(world, hut.x, hut.y, 10).filter((t) => terrainAt(world, t.x, t.y) === code).length >= 15;
}
