// Village laws: standing rules the player enacts early (rations, rest days, militia duty, granary or private plots,
// the hearth tithe). Each law nudges food eaten, work speed, coin or unrest, and each village faction likes or hates
// it. A faction's approval turns into unrest in proportion to how many of the village's people belong to it, so a
// law the loud faction hates costs more. All numbers are in config laws.
import type { Realm } from '@game/shared';
import { dayNumber } from './economy';
import { leanFaction } from './folkRoll';
import { FOLK_DEFAULTS } from './grand/villageConfig';
import { groupOfJob } from './workforce';
import { villagersOf, type World } from './world';

export function lawsOf(realm: Realm): string[] {
  return realm.laws ?? [];
}

/** Days until this law may be changed again (0 = now). */
export function lawCooldownLeft(world: World, realm: Realm, law: string): number {
  const last = realm.lawDay?.[law];
  if (last === undefined) return 0;
  return Math.max(0, last + world.config.laws.cooldownDays - dayNumber(world));
}

/** Enact or repeal a law. Returns an error, or null when done. */
export function setLaw(world: World, realm: Realm, law: string, on: boolean): string | null {
  const def = world.config.laws.defs[law];
  if (!def || !Object.prototype.hasOwnProperty.call(world.config.laws.defs, law)) return 'Unknown law.';
  const have = lawsOf(realm);
  if (have.includes(law) === on) return on ? 'That law is already in force.' : 'That law is not in force.';
  const left = lawCooldownLeft(world, realm, law);
  if (left > 0) return `The people need ${left} more day${left === 1 ? '' : 's'} before ${def.name} can change again.`;
  if (on) {
    const clash = have.find((l) => def.excludes.includes(l) || world.config.laws.defs[l]?.excludes.includes(law));
    if (clash) return `${def.name} cannot stand beside ${world.config.laws.defs[clash]?.name ?? clash}: repeal that first.`;
  }
  realm.laws = on ? [...have, law] : have.filter((l) => l !== law);
  (realm.lawDay ??= {})[law] = dayNumber(world);
  return null;
}

/** Product of one effect over every law in force. */
function product(world: World, realm: Realm, pick: (d: import('./configTypes').LawDef) => number | undefined): number {
  let m = 1;
  for (const l of lawsOf(realm)) m *= pick(world.config.laws.defs[l] ?? ({} as never)) ?? 1;
  return m;
}

/** Food eaten multiplier from laws (1 = no change). */
export function lawEatMultiplier(world: World, realm: Realm): number {
  return lawsOf(realm).length ? product(world, realm, (d) => d.eat) : 1;
}

/** Work speed from laws for someone in this job (1 = no change). */
export function lawOutputMultiplier(world: World, realm: Realm, job: string): number {
  if (!lawsOf(realm).length) return 1;
  const group = groupOfJob(world.config, job);
  return product(world, realm, (d) => (d.output ?? 1) * (group ? (d.groupOutput?.[group] ?? 1) : 1));
}

/** Extra coin per villager per day from laws. */
export function lawCoinPerVillager(world: World, realm: Realm): number {
  let c = 0;
  for (const l of lawsOf(realm)) c += world.config.laws.defs[l]?.coinPerVillager ?? 0;
  return c;
}

/** Faction a villager belongs to (or null). */
function factionOfVillager(v: { lean?: Record<string, number> }): string | null {
  return v.lean ? leanFaction(FOLK_DEFAULTS, v.lean) : null;
}

/** How much each faction thinks of the laws in force (sum of approvals), and its share of the village. */
export function factionApproval(world: World, realm: Realm): Record<string, { approval: number; share: number }> {
  const people = villagersOf(world, realm.id);
  const out: Record<string, { approval: number; share: number }> = {};
  for (const f of Object.keys(FOLK_DEFAULTS.factions)) {
    let a = 0;
    for (const l of lawsOf(realm)) a += world.config.laws.defs[l]?.approval[f] ?? 0;
    out[f] = { approval: a, share: 0 };
  }
  for (const v of people) {
    const f = factionOfVillager(v);
    if (f && out[f]) out[f]!.share += 1 / people.length;
  }
  return out;
}

/** Unrest from laws: the laws' own unrest plus each faction's approval weighted by its share of the people. */
export function lawUnrest(world: World, realm: Realm): number {
  if (!lawsOf(realm).length) return 0;
  let u = 0;
  for (const l of lawsOf(realm)) u += world.config.laws.defs[l]?.unrest ?? 0;
  for (const { approval, share } of Object.values(factionApproval(world, realm))) u -= approval * share * world.config.laws.approvalUnrest;
  return u;
}
