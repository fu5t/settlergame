// What one village knows about another: guesses that get vaguer with distance and sharper with friendship.
import type { Realm } from '@game/shared';
import type { World } from './world';
import type { GameConfig } from './config';

/** How well you know a place (0..1): 1 = exact numbers. */
export function intelAccuracy(c: GameConfig, from: { x: number; y: number }, at: { x: number; y: number }, opts: { opinion?: number; pact?: boolean; ally?: boolean; envoy?: boolean; yours?: boolean }): number {
  const k = c.intel;
  if (!k || opts.yours) return 1;
  const d = Math.hypot(at.x - from.x, at.y - from.y);
  let a = k.base - d * k.lossPerTile;
  if (opts.envoy) a += k.envoy;
  if (opts.pact) a += k.pact;
  if (opts.ally) a += k.ally;
  a += Math.max(0, opts.opinion ?? 0) * k.perOpinion;
  return Math.max(k.min, Math.min(1, a));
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
