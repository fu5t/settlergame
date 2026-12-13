// The grand campaign world: creating it, its random numbers, its log and its calendar.
import type { Character, GLogEntry, GrandWorld, Nation, Province } from '@game/shared';
import { ensureVillages, initVillages } from './village';
import { ensureSites, initSites } from './sites';
import { nextRandom } from '../rng';
import { defaultGrandConfig, type GrandConfig } from './config';
import { generateMap } from './mapgen';
import { generateNations } from './nations';

/** 2: places are Sites (made from villages and lairs on load). */
export const GRAND_VERSION = 2;

export function cfgOf(world: GrandWorld): GrandConfig {
  return world.config as GrandConfig;
}

/** A random number in 0..1 from the world's seeded generator. */
export function grandRandom(world: GrandWorld): number {
  const [v, next] = nextRandom(world.rng);
  world.rng = next;
  return v;
}

export function grandInt(world: GrandWorld, min: number, max: number): number {
  return min + Math.floor(grandRandom(world) * (max - min + 1));
}

export function pickOf<T>(world: GrandWorld, list: readonly T[]): T | undefined {
  return list.length ? list[Math.floor(grandRandom(world) * list.length)] : undefined;
}

export function glog(world: GrandWorld, nation: number | null, kind: string, text: string, province?: number): void {
  const entry: GLogEntry = { id: world.nextId++, day: world.day, nation, kind, text, ...(province !== undefined ? { province } : {}) };
  world.log.push(entry);
  if (world.log.length > 600) world.log.splice(0, world.log.length - 500);
}

const MONTHS = ['Thawmonth', 'Seedmonth', 'Bloommonth', 'Greenmonth', 'Sunmonth', 'Highsun', 'Harvest', 'Goldleaf', 'Fallow', 'Mistmonth', 'Frostmonth', 'Deepwinter'];
export const DAYS_PER_MONTH = 30;
export const DAYS_PER_YEAR = 360;

export function calendar(world: GrandWorld): { year: number; month: number; day: number; text: string } {
  const year = world.startYear + Math.floor(world.day / DAYS_PER_YEAR);
  const inYear = world.day % DAYS_PER_YEAR;
  const month = Math.floor(inYear / DAYS_PER_MONTH);
  const day = (inYear % DAYS_PER_MONTH) + 1;
  return { year, month, day, text: `${day} ${MONTHS[month]} ${year}` };
}

export function ageOf(world: GrandWorld, c: Character): number {
  return Math.floor((world.day - c.born) / DAYS_PER_YEAR);
}

export function nationOf(world: GrandWorld, id: number | null | undefined): Nation | undefined {
  return id === null || id === undefined ? undefined : world.nations[id];
}

export function charOf(world: GrandWorld, id: number | null | undefined): Character | undefined {
  if (id === null || id === undefined) return undefined;
  return world.characters.find((c) => c.id === id);
}

export function provincesOf(world: GrandWorld, nation: number): Province[] {
  return world.provinces.filter((p) => p.owner === nation);
}

export function devOf(p: Province): number {
  return p.dev.tax + p.dev.prod + p.dev.man;
}

/** A new campaign: the map, the nations and their people of rank. */
export function createGrandWorld(seed: number, config: GrandConfig): GrandWorld {
  const { map, provinces } = generateMap(seed, config);
  const world: GrandWorld = {
    kind: 'grand',
    config,
    version: GRAND_VERSION,
    seed,
    rng: (seed * 2654435761) | 0,
    day: 0,
    startYear: config.nations.startYear,
    villageTick0: 0,
    nextId: 1,
    map,
    provinces,
    nations: [],
    characters: [],
    factions: [],
    armies: [],
    battles: [],
    wars: [],
    events: [],
    scheduled: [],
    log: [],
  };
  generateNations(world);
  initVillages(world);
  initSites(world);
  glog(world, null, 'world', `The year is ${world.startYear}. ${world.nations.length} realms share the continent; the wilds between them belong to monsters.`);
  return world;
}

export function serializeGrand(world: GrandWorld): string {
  return JSON.stringify(world);
}

function fillMissing(into: Record<string, unknown>, from: Record<string, unknown>): void {
  for (const [k, v] of Object.entries(from)) {
    const have = into[k];
    if (have === undefined) into[k] = v;
    else if (have && v && typeof have === 'object' && typeof v === 'object' && !Array.isArray(have) && !Array.isArray(v)) fillMissing(have as Record<string, unknown>, v as Record<string, unknown>);
  }
}

export function restoreGrand(json: string): GrandWorld {
  const world = JSON.parse(json) as GrandWorld;
  if (world.kind !== 'grand') throw new Error('Not a grand campaign save.');
  // Saves keep their own copy of the rules; anything added to the game since is filled in from today's defaults.
  fillMissing(world.config as unknown as Record<string, unknown>, defaultGrandConfig() as unknown as Record<string, unknown>);
  world.villageTick0 ??= 0;
  world.scheduled ??= [];
  ensureVillages(world);
  for (const c of world.characters) c.levy ??= null;
  for (const p of world.provinces) p.revolt ??= null;
  for (const e of world.events) e.character ??= null;
  // Version 1 had no sites: every village and lair becomes one. (Newer saves load untouched: the daily update keeps sites in step.)
  if (world.version === 1 || !world.sites) ensureSites(world);
  if (world.version === 1) world.version = 2;
  if (world.version !== GRAND_VERSION) throw new Error(`Grand save version ${world.version} is not supported (expected ${GRAND_VERSION}).`);
  return world;
}
