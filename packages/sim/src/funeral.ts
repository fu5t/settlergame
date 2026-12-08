// Funeral house: the dead are remembered, and unburied dead spread sickness.
// Every villager who dies (sickness, hunger, raids, battle) is written in the realm's list of the dead.
// With a Funeral house they are buried each day; without one they pile up and raise the chance of disease.
import type { Realm, Villager } from '@game/shared';
import { log } from './log';
import { buildingsOf, type World } from './world';

const dayOf = (world: World) => Math.floor(world.tick / world.config.time.ticksPerDay);

/** Write down villagers who have just died (call before they are removed). */
export function recordDeaths(world: World, realm: Realm, gone: Villager[], cause: string): void {
  const dead = (realm.dead ??= []);
  const day = dayOf(world);
  for (const v of gone) {
    dead.push({ name: v.name ?? 'A villager', day, cause, buried: false, age: v.born === undefined ? undefined : Math.max(0, day - v.born) });
  }
  // Keep the list short: forget the oldest buried records first.
  const max = world.config.funeral.keepRecords;
  while (dead.length > max) {
    const i = dead.findIndex((d) => d.buried);
    dead.splice(i === -1 ? 0 : i, 1);
  }
}

export const unburiedCount = (realm: Realm): number => (realm.dead ?? []).filter((d) => !d.buried).length;

export const hasFuneralHouse = (world: World, realmId: number): boolean =>
  buildingsOf(world, realmId).some((b) => b.built && b.type === 'funeralhouse');

/** Multiplier on the daily chance of falling sick, from the dead who lie unburied. */
export function unburiedSicknessFactor(world: World, realm: Realm): number {
  const f = world.config.funeral;
  const over = unburiedCount(realm) - f.freeUnburied;
  return over <= 0 ? 1 : Math.min(f.maxSicknessFactor, 1 + over * f.sicknessPerUnburied);
}

/** Daily: a Funeral house buries up to its daily limit; a pile of unburied dead is warned about. */
export function funeralEndOfDay(world: World, realm: Realm): void {
  const f = world.config.funeral;
  const dead = realm.dead ?? [];
  if (hasFuneralHouse(world, realm.id)) {
    let n = 0;
    for (const d of dead) if (!d.buried && n < f.buryPerDay) { d.buried = true; n++; }
    return;
  }
  const open = unburiedCount(realm);
  if (open > f.freeUnburied && world.tick % (world.config.time.ticksPerDay * 3) < world.config.time.ticksPerDay) {
    log(world, realm.id, 'sickness', `${open} dead lie unburied and disease spreads faster. Build a Funeral house (Build tab, Civic).`);
  }
}
