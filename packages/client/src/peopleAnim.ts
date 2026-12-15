// Animation for the owner's people: the sheets only hold one standing picture per facing, so walking and
// working poses are made from that picture. Pure functions on RGBA pixels (testable, no canvas):
//  - the legs are split down the middle and swung, lifted and bent (a walk cycle that follows distance walked),
//  - the upper body bobs, leans and dips (work swings, breathing),
// and a pose is a small record, so the same frame can be posed any number of ways. Tools are drawn on top
// by peopleTools.ts at the matching moment of the same cycle.
import { FH, FW, ROW } from './peopleKit';

/** One body pose, in art pixels of the dressed frame (2 art pixels = 1 pixel on screen). */
export interface Pose {
  /** Upper body: up (negative) or down (positive). */
  up: number;
  /** Upper body: lean toward the way the person faces (screen right when facing right; none when facing the viewer). */
  lean: number;
  /** Each leg (A = left half on screen, B = right half): sideways swing (positive = to screen right) and how far the foot is lifted. */
  swingA: number;
  swingB: number;
  liftA: number;
  liftB: number;
}

export const STAND: Pose = { up: 0, lean: 0, swingA: 0, swingB: 0, liftA: 0, liftB: 0 };

/** Poses in one walk cycle, one idle breath, one work swing. */
export const WALK_STEPS = 8;
export const WORK_STEPS = 6;
export const IDLE_STEPS = 2;
/** Tiles walked per full walk cycle (two steps). */
export const CYCLE_TILES = 0.9;

/** Frames are padded above the head by 6 rows (see peopleKit TOP). */
const CROTCH = ROW.crotch + 6;
const SOLE = ROW.sole + 6;
const LEG_LEN = SOLE - CROTCH;

/** How far apart the legs swing, by facing: sideways views scissor, front and back views lift. */
const SWING_BY_FACING = [1, 3, 6, 3, 1, 3, 6, 3];
const LIFT_BY_FACING = [6, 5, 4, 5, 6, 5, 4, 5];

/** Pose `step` (0..WALK_STEPS-1) of the walk cycle for a facing. */
export function walkPose(facing: number, step: number): Pose {
  const th = (step / WALK_STEPS) * Math.PI * 2;
  const s = Math.sin(th);
  const c = Math.cos(th);
  const sw = SWING_BY_FACING[facing]!;
  const lf = LIFT_BY_FACING[facing]!;
  return {
    // Highest when the legs pass each other, lowest at full stride.
    up: -Math.round(2 * (1 - Math.abs(s))) + 1,
    lean: Math.abs(s) > 0.7 ? 1 : 0,
    // Legs spread apart at full stride and close as they pass (the halves are the screen's left and right).
    swingA: -Math.round(sw * Math.abs(s)),
    swingB: Math.round(sw * Math.abs(s)),
    liftA: Math.round(lf * Math.max(0, c)),
    liftB: Math.round(lf * Math.max(0, -c)),
  };
}

/** A slow breath: the whole upper body rises one screen pixel and falls again. */
export function idlePose(step: number): Pose {
  return step % IDLE_STEPS === 1 ? { ...STAND, up: -1 } : STAND;
}

export type WorkStyle = 'chop' | 'strike' | 'bend' | 'cast' | 'still';

/** Which kind of motion a job uses. */
export function workStyleOf(job: string | null | undefined): WorkStyle {
  switch (job) {
    case 'wood':
    case 'stone':
    case 'mining':
      return 'chop';
    case 'build':
    case 'smith':
    case 'smithy':
      return 'strike';
    case 'food':
    case 'herbs':
      return 'bend';
    case 'fishing':
      return 'cast';
    case 'herding':
    case 'hunting':
      return 'still';
    default:
      return 'strike';
  }
}

/**
 * Pose `step` (0..WORK_STEPS-1) of a work swing. Steps: 0 ready, 1 wind up, 2 top of the swing, 3 strike,
 * 4 impact, 5 recover. Legs stand slightly apart and braced.
 */
export function workPose(style: WorkStyle, step: number): Pose {
  const braced = { swingA: -2, swingB: 2, liftA: 0, liftB: 0 };
  const table: Record<WorkStyle, [number, number][]> = {
    // [up, lean]: rise back, drive down and forward.
    chop: [[0, 0], [-1, -1], [-2, -1], [2, 2], [3, 3], [1, 1]],
    strike: [[0, 0], [-1, 0], [-2, -1], [1, 2], [2, 2], [0, 1]],
    // Bending over a crop: down, hold, up.
    bend: [[2, 1], [4, 2], [5, 3], [5, 3], [4, 2], [3, 1]],
    cast: [[0, 0], [0, -1], [-1, -1], [0, 1], [0, 1], [0, 0]],
    still: [[0, 0], [0, 0], [-1, 0], [-1, 0], [0, 0], [0, 0]],
  };
  const [up, lean] = table[style][step % WORK_STEPS]!;
  return { up, lean, ...braced };
}

/** A stable id for a pose, for caching. */
export function poseKey(p: Pose): string {
  return `${p.up},${p.lean},${p.swingA},${p.swingB},${p.liftA},${p.liftB}`;
}

/** Which way a facing looks sideways on screen: 1 right, -1 left, 0 toward or away from the viewer. */
export function sideOf(facing: number): number {
  return facing === 1 || facing === 2 || facing === 3 ? 1 : facing === 5 || facing === 6 || facing === 7 ? -1 : 0;
}

/**
 * Pose a dressed frame (FW x FH RGBA). The legs (rows below the crotch) are split at their middle column and
 * each half is bent: shortened by its lift and sheared sideways by its swing, growing toward the foot. The
 * upper body is then laid over them, moved by `up` and `lean`. Feet stay on the ground unless lifted.
 */
export function poseFrame(src: Uint8ClampedArray, facing: number, p: Pose): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src.length);
  const at = (x: number, y: number): number => (y * FW + x) * 4;
  const alpha = (x: number, y: number): number => (x < 0 || x >= FW || y < 0 || y >= FH ? 0 : src[at(x, y) + 3]!);
  const copy = (sx: number, sy: number, dx: number, dy: number): void => {
    if (dx < 0 || dx >= FW || dy < 0 || dy >= FH || alpha(sx, sy) === 0) return;
    const s = at(sx, sy);
    const d = at(dx, dy);
    out[d] = src[s]!; out[d + 1] = src[s + 1]!; out[d + 2] = src[s + 2]!; out[d + 3] = src[s + 3]!;
  };
  // Middle column of the legs, a few rows under the crotch.
  let sum = 0, n = 0;
  for (let y = CROTCH + 4; y < CROTCH + 9; y++) for (let x = 0; x < FW; x++) if (alpha(x, y) > 0) { sum += x; n++; }
  const mid = n ? sum / n : FW / 2;
  const side = sideOf(facing) || 1;
  // The hips (a few rows above the crotch) stay with the legs so the body never splits when it rises.
  const HIP = 3;
  for (let y = CROTCH - HIP; y < SOLE + 4; y++) {
    for (let x = 0; x < FW; x++) {
      if (alpha(x, y) === 0) continue;
      const a = x < mid; // half A is the left half on screen
      const lift = a ? p.liftA : p.liftB;
      const swing = a ? p.swingA : p.swingB;
      const t = Math.max(0, y - CROTCH) / LEG_LEN;
      // Backward bend: a lifted leg is shorter, so rows below the crotch squeeze together.
      const dy = lift > 0 && y >= CROTCH ? CROTCH + Math.round((y - CROTCH) * ((LEG_LEN - lift) / LEG_LEN)) : y;
      copy(x, y, x + Math.round(swing * t), dy);
    }
  }
  // Upper body over the legs.
  const lean = p.lean * side;
  for (let y = 0; y < CROTCH; y++) {
    const dy = y + p.up;
    for (let x = 0; x < FW; x++) {
      if (alpha(x, y) === 0) continue;
      const k = (CROTCH - y) / CROTCH;
      copy(x, y, x + Math.round(lean * (0.3 + k)), dy);
    }
  }
  return out;
}
