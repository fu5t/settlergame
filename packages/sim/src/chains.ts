// Dynamic event chains for the village view: a follow-up is chosen from a weighted pool when the player
// decides, and the weights read the village as it is at that moment (unrest, guards, stores, season,
// people, and flags that remember earlier choices in the chain).
import type { Realm } from '@game/shared';
import type { ChainPick } from './configTypes';
import { seasonOf } from './economy';
import { guardsOnDuty } from './monsters';
import { random } from './rng';
import { activeFlags } from './unrest';
import type { World } from './world';

/** How likely one pool candidate is right now (0 = not a candidate). */
export function pickWeight(world: World, realm: Realm, c: ChainPick): number {
  const flags = activeFlags(world, realm);
  if (c.flags && !c.flags.every((f) => flags.includes(f))) return 0;
  if (c.notFlags && c.notFlags.some((f) => flags.includes(f))) return 0;
  const season = seasonOf(world).index;
  if (c.seasons && !c.seasons.includes(season)) return 0;
  let w = c.weight + (c.seasonBonus?.[season] ?? 0);
  w += (c.perUnrest ?? 0) * realm.unrest;
  if (c.perGuard) w += c.perGuard * guardsOnDuty(world, realm).length;
  for (const [r, per] of Object.entries(c.perStock ?? {})) w += (per * (realm.stock[r] ?? 0)) / 100;
  for (const [f, b] of Object.entries(c.flagBonus ?? {})) if (flags.includes(f)) w += b;
  const mult = c.peopleMult?.[realm.founders];
  if (mult !== undefined) w *= mult;
  return Math.max(0, w);
}

/** Pick the follow-up event from a pool (null: the story ends). Uses the world's seeded random. */
export function pickFollowUp(world: World, realm: Realm, pool: ChainPick[]): string | null {
  const ws = pool.map((c) => pickWeight(world, realm, c));
  const total = ws.reduce((a, b) => a + b, 0);
  if (total <= 0) return null;
  let roll = random(world) * total;
  for (let i = 0; i < pool.length; i++) {
    roll -= ws[i]!;
    if (roll < 0) return pool[i]!.event || null;
  }
  return null;
}
