// Positioning in live fights: which way a squad faces, blows from the side and back,
// charges, formations and fighting spirit (morale). Shared by den fights, hunts and
// fights between villages. Pure arithmetic, no dice.
import { Terrain, type Formation, type Squad } from '@game/shared';
import { terrainAt } from './map';
import type { FormationDef, TacticsConfig, TerrainDef } from './configTypes';
import type { World } from './world';

export type Side = 'front' | 'flank' | 'rear';
type P = { x: number; y: number };

export const tactics = (world: World): TacticsConfig => world.config.squads.tactics;

export const FORMATIONS: Formation[] = ['line', 'shieldwall', 'loose', 'wedge'];

export function formationOf(world: World, s: Squad): FormationDef {
  const t = tactics(world);
  return t.formations[s.formation ?? 'line'] ?? t.formations.line;
}

/** Angle from a to b (radians, 0 = east, PI/2 = south). */
export const angleTo = (a: P, b: P): number => Math.atan2(b.y - a.y, b.x - a.x);

/** a - b wrapped into -PI..PI. */
export function angleDiff(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Where a blow from `from` lands on someone at `at` facing `facing`: front (within 60 degrees), side, or back (beyond 120 degrees). */
export function sideOf(at: P, facing: number | undefined, from: P): Side {
  if (facing === undefined) return 'front';
  if (Math.abs(from.x - at.x) < 0.01 && Math.abs(from.y - at.y) < 0.01) return 'front';
  const d = Math.abs(angleDiff(angleTo(at, from), facing));
  return d <= Math.PI / 3 ? 'front' : d <= (Math.PI * 2) / 3 ? 'flank' : 'rear';
}

export function sideMult(world: World, side: Side): number {
  const t = tactics(world);
  return side === 'rear' ? t.rear : side === 'flank' ? t.flank : 1;
}

/** Damage a squad takes from a blow landing on `side`, after its formation. */
export function takenMult(world: World, s: Squad, side: Side, ranged: boolean): number {
  const f = formationOf(world, s);
  const dir = side === 'front' ? f.front : f.taken;
  return dir * (ranged ? f.ranged : 1) * groundTaken(world, s, ranged);
}

/** Damage taken by anyone standing here: woods hide from arrows, rocks give the upper hand. */
export function groundTaken(world: World, at: P, ranged: boolean): number {
  const g = groundOf(world, at);
  return g ? (ranged ? g.rangedTaken : g.taken) : 1;
}

/** The kind of ground under this tile, if it is woods or rocks (open grass has no effect). */
export function groundOf(world: World, at: P): TerrainDef | null {
  const t = terrainAt(world, Math.round(at.x), Math.round(at.y));
  const g = tactics(world).terrain;
  return t === Terrain.Forest ? g.forest : t === Terrain.Rock ? g.rock : null;
}

/** How much longer a step onto this tile takes. */
export const groundMove = (world: World, at: P): number => groundOf(world, at)?.move ?? 1;

/** A charge into a squad hits this much: woods and rocks under either side break it up. */
export function groundCharge(world: World, attacker: P, target: P): number {
  return Math.min(groundOf(world, attacker)?.charge ?? 1, groundOf(world, target)?.charge ?? 1);
}

/** Turn toward an angle, at most turnRate per tick. */
export function turnToward(world: World, facing: number | undefined, want: number): number {
  if (facing === undefined) return want;
  const d = angleDiff(want, facing);
  const step = tactics(world).turnRate;
  return Math.abs(d) <= step ? want : facing + Math.sign(d) * step;
}

export const moraleOf = (s: { morale?: number }): number => s.morale ?? 1;

export function isRouting(world: World, s: Squad): boolean {
  return (s.routUntil ?? -1) > world.tick;
}

/** Spirit lost from taking `share` of the squad's health, landing on `side`. */
export function moraleLoss(world: World, share: number, side: Side): number {
  return share * tactics(world).moraleHit * sideMult(world, side);
}
