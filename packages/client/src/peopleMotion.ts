// Keeps track of how each person moves between frames, so animation follows what really happens:
// the walk cycle advances with the distance walked (feet never slide or run in place), the facing changes
// smoothly (looks a few tiles ahead along the path and holds a turn for a moment), and work swings run
// on the real clock, not on the server's tick snapshots (which used to make people jump).
import { facingOf } from './peopleArt';
import { CYCLE_TILES, idlePose, type Pose, STAND, WALK_STEPS, walkPose, WORK_STEPS, workPose, type WorkStyle } from './peopleAnim';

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
}

const motions = new Map<number, Motion>();
/** Milliseconds a turn is held before another turn is allowed. */
const TURN_HOLD = 140;
/** Milliseconds after the last step that count as still walking (bridges the gap between path tiles). */
const WALK_GRACE = 160;
/** Milliseconds per work swing step. */
export const WORK_STEP_MS = 140;

/**
 * Update and read one person's motion. (x, y) is their exact position in tiles; `want` is the facing the
 * caller would like (or -1 for none); `fallback` is used before they have ever faced anywhere.
 */
export function motionOf(id: number, x: number, y: number, want: number, fallback: number, now: number): { walking: boolean; dist: number; facing: number } {
  let m = motions.get(id);
  if (!m) {
    if (motions.size > 3000) motions.clear();
    m = { x, y, dist: 0, facing: fallback, turnedAt: -1e9, movedAt: -1e9, seen: now };
    motions.set(id, m);
  }
  const d = Math.hypot(x - m.x, y - m.y);
  if (d > 0.002 && d < 2.5) {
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

/** Which step of a work swing at time `now` (ms); `id` offsets people so a crew doesn't swing in unison. */
export function workStepAt(id: number, now: number): number {
  return Math.floor(now / WORK_STEP_MS + id * 2) % WORK_STEPS;
}

export function workPoseAt(style: WorkStyle, id: number, now: number): Pose {
  return workPose(style, workStepAt(id, now));
}

/** A slow breath (about 1.2 s up, 1.2 s down), different for each person. */
export function idlePoseAt(id: number, now: number): Pose {
  return idlePose(Math.floor(now / 1200 + id) % 2);
}

/** Someone resting: low and still, breathing slowly. */
export function restPoseAt(id: number, now: number): Pose {
  const breath = Math.floor(now / 1500 + id) % 2;
  return { ...STAND, up: 5 + breath, liftA: 4, liftB: 4 };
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
