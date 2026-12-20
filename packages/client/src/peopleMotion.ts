// Keeps track of how each person moves between frames, so animation follows what really happens:
// the walk cycle advances with the distance walked (feet never slide or run in place), the facing changes
// smoothly (looks a few tiles ahead along the path and holds a turn for a moment), all on the real clock,
// not on the server's tick snapshots (which used to make people jump). People also
// wander a little off the straight line of their path (cosmetic only: where they really are is the sim's).
import { facingOf } from './peopleArt';
import { CYCLE_TILES, type Pose, WALK_STEPS, walkPose } from './peopleAnim';
import { hash } from './peopleRoutines';

interface Motion {
  x: number;
  y: number;
  /** Tiles walked, ever. */
  dist: number;
  facing: number;
  turnedAt: number;
  /** When the person last moved (ms). */
  movedAt: number;
  seen: number;
  /** Distance walked when this walk began. */
  startDist: number;
  /** Current drift off the path (tiles), eased toward its target. */
  ox: number;
  oy: number;
  /** When the drift was last eased (ms). */
  easedAt?: number;
}

const motions = new Map<number, Motion>();
/** Milliseconds a turn is held before another turn is allowed. */
const TURN_HOLD = 140;
/** Milliseconds after the last step that count as still walking (bridges the gap between path tiles). */
const WALK_GRACE = 160;
/**
 * Update and read one person's motion. (x, y) is their exact position in tiles; `want` is the facing the
 * caller would like (or -1 for none); `fallback` is used before they have ever faced anywhere.
 */
export function motionOf(id: number, x: number, y: number, want: number, fallback: number, now: number): { walking: boolean; dist: number; facing: number } {
  let m = motions.get(id);
  if (!m) {
    if (motions.size > 3000) motions.clear();
    m = { x, y, dist: 0, facing: fallback, turnedAt: -1e9, movedAt: -1e9, seen: now, startDist: 0, ox: 0, oy: 0 };
    motions.set(id, m);
  }
  const d = Math.hypot(x - m.x, y - m.y);
  if (d > 0.002 && d < 2.5) {
    if (now - m.movedAt > WALK_GRACE * 3) m.startDist = m.dist;
    m.dist += d;
    m.movedAt = now;
  }
  m.x = x;
  m.y = y;
  m.seen = now;
  if (want >= 0 && want !== m.facing && now - m.turnedAt > TURN_HOLD) {
    m.facing = want;
    m.turnedAt = now;
  }
  return { walking: now - m.movedAt < WALK_GRACE, dist: m.dist, facing: m.facing };
}

/** The walk pose for a distance walked. */
export function walkPoseAt(facing: number, dist: number): Pose {
  const step = Math.floor((dist / CYCLE_TILES) * WALK_STEPS) % WALK_STEPS;
  return walkPose(facing, step);
}

/** Smooth facing toward where the path leads: looks up to 3 tiles ahead from the exact position. */
export function lookAhead(fx: number, fy: number, path: number[]): number {
  if (path.length < 2) return -1;
  const k = Math.min(path.length / 2, 3) - 1;
  const tx = path[k * 2]!;
  const ty = path[k * 2 + 1]!;
  const dx = tx - fx;
  const dy = ty - fy;
  if (Math.abs(dx) + Math.abs(dy) < 0.05) return -1;
  return facingOf(dx, dy);
}

/** How far ahead (tiles) the path leads, and which way, from the exact position. */
function pathAhead(fx: number, fy: number, path: number[]): { dx: number; dy: number; left: number } {
  if (path.length < 2) return { dx: 0, dy: 0, left: 0 };
  const k = Math.min(path.length / 2, 3) - 1;
  let left = Math.hypot(path[0]! - fx, path[1]! - fy);
  for (let i = 2; i < path.length; i += 2) left += Math.hypot(path[i]! - path[i - 2]!, path[i + 1]! - path[i - 1]!);
  return { dx: path[k * 2]! - fx, dy: path[k * 2 + 1]! - fy, left };
}

/**
 * How far (tiles) a walking person drifts off the straight line of their path: a slow, uneven weave to one
 * side and the other, different for everyone, that fades in after they set off and out before they arrive
 * (so they still reach doors and fields exactly). Eased over time, so a turn in the path never snaps them.
 */
export function wanderOf(id: number, fx: number, fy: number, path: number[], now: number): { x: number; y: number } {
  const m = motions.get(id);
  if (!m) return { x: 0, y: 0 };
  let tx = 0, ty = 0;
  if (path.length >= 2) {
    const a = pathAhead(fx, fy, path);
    const len = Math.hypot(a.dx, a.dy);
    if (len > 0.05) {
      const amp = 0.18 + hash(id, 5) * 0.14;
      const d = m.dist;
      const wave = Math.sin(d * 0.85 + hash(id, 6) * 6.28) * 0.7 + Math.sin(d * 0.31 + hash(id, 8) * 6.28) * 0.3;
      const fade = Math.max(0, Math.min(1, (d - m.startDist) / 1.2, (a.left - 0.3) / 1.2));
      tx = (-a.dy / len) * amp * wave * fade;
      ty = (a.dx / len) * amp * wave * fade;
    }
  }
  const dt = Math.min(500, Math.max(0, now - (m.easedAt ?? now)));
  m.easedAt = now;
  const k = 1 - Math.exp(-dt / 260);
  m.ox += (tx - m.ox) * k;
  m.oy += (ty - m.oy) * k;
  return { x: m.ox, y: m.oy };
}
