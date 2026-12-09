// What one village knows about another: guesses that get vaguer with distance and sharper with friendship.
import type { Realm } from '@game/shared';
import type { World } from './world';
import { log } from './log';
import { random } from './rng';
import { addRegard } from './schemes';
import type { GameConfig } from './config';

/** How well you know a place (0..1): 1 = exact numbers. */
export function intelAccuracy(c: GameConfig, from: { x: number; y: number }, at: { x: number; y: number }, opts: { opinion?: number; pact?: boolean; ally?: boolean; envoy?: boolean; yours?: boolean; network?: number }): number {
  const k = c.intel;
  if (!k || opts.yours) return 1;
  const d = Math.hypot(at.x - from.x, at.y - from.y);
  let a = k.base - d * k.lossPerTile;
  if (opts.envoy) a += k.envoy;
  if (opts.pact) a += k.pact;
  if (opts.ally) a += k.ally;
  a += Math.max(0, opts.opinion ?? 0) * k.perOpinion;
  // Spies work however far away the village is: they add on top of what you would know anyway.
  return Math.min(1, Math.max(k.min, Math.min(1, a)) + Math.max(0, opts.network ?? 0));
}

/** A guess at a number: a range around a slightly-off centre. Stable for ten days at a time, so it does not flicker. */
export function estimate(value: number, accuracy: number, seed: number, day: number): [number, number] {
  if (accuracy >= 0.995) return [Math.round(value), Math.round(value)];
  const spread = value * (1 - accuracy) * 1.2 + (1 - accuracy) * 4;
  let h = (seed * 2654435761 + Math.floor(day / 10) * 40503) >>> 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  const jitter = (((h >>> 0) % 1000) / 1000 - 0.5) * spread;
  const mid = value + jitter;
  return [Math.max(0, Math.round(mid - spread / 2)), Math.max(1, Math.round(mid + spread / 2))];
}

/** Send an envoy to another player village: costs coin, lets you see it clearly for a while. */
export function sendEnvoyToRealm(world: World, realm: Realm, to: number): string | null {
  const other = world.realms.find((r) => r.id === to);
  if (!other || other.id === realm.id) return 'Pick another village.';
  const k = world.config.intel;
  const day = Math.floor(world.tick / world.config.time.ticksPerDay);
  if ((realm.envoys?.[to] ?? -1) >= day) return `Your envoy is still in ${other.name}.`;
  for (const [r, n] of Object.entries(k.envoyCost)) if ((realm.stock[r] ?? 0) < n) return `An envoy needs ${n} ${r}.`;
  for (const [r, n] of Object.entries(k.envoyCost)) realm.stock[r] = (realm.stock[r] ?? 0) - n;
  realm.envoys ??= {};
  realm.envoys[to] = day + k.envoyDays;
  return null;
}

/** What your spies and studies add to what you know of another village (already weighted, 0 to about 0.55). */
export function networkBonus(c: GameConfig, me: Realm, otherId: number): number {
  const n = c.intel?.network;
  if (!n) return 0;
  let studies = 0;
  for (const id of me.research?.done ?? []) studies += c.growth.research[id]?.effects.intel ?? 0;
  return Math.min(1, me.spies?.[otherId] ?? 0) * n.weight + studies;
}

/** Send a spy to another village: costs coin; may be caught (they like you less). Grows your network there. */
export function sendSpy(world: World, realm: Realm, to: number): string | null {
  const other = world.realms.find((r) => r.id === to);
  if (!other || other.id === realm.id) return 'Pick another village.';
  const n = world.config.intel.network;
  for (const [r, amt] of Object.entries(n.spyCost)) if ((realm.stock[r] ?? 0) < amt) return `A spy needs ${amt} ${r}.`;
  for (const [r, amt] of Object.entries(n.spyCost)) realm.stock[r] = (realm.stock[r] ?? 0) - amt;
  const chance = Math.max(0.1, n.spyChance - other.squads.length * n.spyPerSquad);
  realm.spies ??= {};
  if (random(world) < chance) {
    realm.spies[to] = Math.min(1, (realm.spies[to] ?? 0) + n.spyGain);
    log(world, realm.id, 'trade', `Your spy settled in ${other.name}. Your network there is now ${Math.round(realm.spies[to]! * 100)}%.`);
  } else {
    addRegard(realm, other.id, n.caughtRegard);
    log(world, realm.id, 'trade', `Your spy was caught in ${other.name}. They think less of you now.`);
    log(world, other.id, 'trade', `Your guards caught a spy from ${realm.name}.`);
  }
  return null;
}

/** End of day: squads near another village's hall watch it; every network fades a little. */
export function intelEndOfDay(world: World, realm: Realm): void {
  const n = world.config.intel?.network;
  if (!n) return;
  realm.spies ??= {};
  for (const other of world.realms) {
    if (other.id === realm.id) continue;
    const hall = world.buildings.find((b) => b.id === other.hutId);
    const watching = hall ? realm.squads.filter((s) => Math.hypot(s.x - hall.x, s.y - hall.y) <= n.scoutRange).length : 0;
    const now = Math.max(0, Math.min(1, (realm.spies[other.id] ?? 0) + watching * n.scoutPerDay - n.decayPerDay));
    if (now > 0) realm.spies[other.id] = now;
    else delete realm.spies[other.id];
  }
}
