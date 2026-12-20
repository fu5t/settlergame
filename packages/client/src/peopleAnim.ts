// Animation for the owner's people: the sheets hold one standing picture per facing, so walking and working
// poses are made from that picture. The pose is applied to the SMALL picture (after shrinking, before the
// outline), and only ever moves whole parts by whole pixels:
//  - head, chest and hips are three stiff pieces (lean moves the head most, the chest half as much),
//  - each leg is two stiff pieces (thigh and shin) split down the middle of the legs,
// then one clean outline goes round the result. So a pixel of the body never changes colour from frame to
// frame, it only moves, and the outline is always exactly one pixel wide (no smear, no "melting").
// Pure functions on RGBA pixels (testable, no canvas).
import { LINE } from './peopleKit';

/** One body pose, in screen pixels of the small figure. */
export interface Pose {
  /** Head and body: up (negative) or down (positive). Positive also reads as crouching. */
  up: number;
  /** Lean toward the way the person faces (screen right when facing right). Facing the viewer, a lean bows the head. */
  lean: number;
  /** Each foot (A = left half on screen, B = right half): sideways move and lift (negative = up). */
  ax: number;
  ay: number;
  bx: number;
  by: number;
  /** Head and body slide sideways over the feet (weight shift), screen pixels. */
  sway?: number;
  /** Head alone nods down (positive) or up (negative), e.g. a breath or looking at the ground. */
  nod?: number;
}

export const STAND: Pose = { up: 0, lean: 0, ax: 0, ay: 0, bx: 0, by: 0 };

/** Build a pose quickly: up, lean, feet, sway, nod. */
export function P(up: number, lean: number, ax = 0, ay = 0, bx = 0, by = 0, sway = 0, nod = 0): Pose {
  return { up, lean, ax, ay, bx, by, sway, nod };
}

/** Poses in one walk cycle (two steps). */
export const WALK_STEPS = 8;
/** Tiles walked per full walk cycle (two steps). */
export const CYCLE_TILES = 0.9;

/**
 * Rows of the small figure (dressed frame of 72 art rows shrunk by 2; the base's rig, see peopleKit ROW,
 * plus 6 padding rows on top, halved).
 */
export const SROW = { neck: 9, waist: 17, crotch: 22, knee: 27, sole: 33 } as const;

/** Which way a facing looks sideways on screen: 1 right, -1 left, 0 toward or away from the viewer. */
export function sideOf(facing: number): number {
  return facing === 1 || facing === 2 || facing === 3 ? 1 : facing === 5 || facing === 6 || facing === 7 ? -1 : 0;
}

/** Profile facings (straight left or right): the legs overlap, so each leg is drawn as a copy of both. */
export function isProfile(facing: number): boolean {
  return facing === 2 || facing === 6;
}

/**
 * Pose `step` (0..WALK_STEPS-1) of the walk cycle for a facing. In profile the near leg (B) and the far leg
 * (A) swing past each other: each foot is planted and slides back, then lifts and swings forward. Front and
 * back views lift the feet in turn and rock the body over the planted foot; diagonals do a little of both.
 * The body is highest as the feet pass each other.
 */
export function walkPose(facing: number, step: number): Pose {
  const side = sideOf(facing);
  const th = ((step % WALK_STEPS) / WALK_STEPS) * Math.PI * 2;
  const s = Math.sin(th);
  const c = Math.cos(th);
  const passing = Math.abs(c) < 0.5;
  if (isProfile(facing)) {
    // Near foot: forward at step 0, back at step 4, swinging (lifted) on the way forward.
    const near = Math.round(2 * c);
    const nearLift = s < -0.3 ? -Math.round(2 * Math.min(1, -s * 1.3)) : 0;
    const farLift = s > 0.3 ? -Math.round(2 * Math.min(1, s * 1.3)) : 0;
    return { up: passing ? -1 : 0, lean: 0, ax: -near * side, ay: farLift, bx: near * side, by: nearLift };
  }
  const spread = side !== 0 ? Math.round(Math.abs(c)) : 0;
  const liftA = s > 0.3 ? -Math.round(2 * Math.min(1, s * 1.4)) : 0;
  const liftB = s < -0.3 ? -Math.round(2 * Math.min(1, -s * 1.4)) : 0;
  // Front and back: the body rocks one pixel over the foot that is down.
  const sway = side ? 0 : s > 0.5 ? -1 : s < -0.5 ? 1 : 0;
  return { up: passing ? -1 : 0, lean: 0, ax: -spread, ay: liftA, bx: spread, by: liftB, sway };
}

/** A stable id for a pose, for caching. */
export function poseKey(p: Pose): string {
  return `${p.up},${p.lean},${p.ax},${p.ay},${p.bx},${p.by},${p.sway ?? 0},${p.nod ?? 0}`;
}

/**
 * Pose a small figure (w x h RGBA, no outline yet). Every piece moves by whole pixels and keeps its pixels:
 * legs first (each split into thigh and shin; the shin takes the full foot move, the thigh half of it), then
 * hips, chest and head on top. When the body rises, the top row of each leg is repeated so it never splits
 * from the hips.
 */
export function poseSmall(src: Uint8ClampedArray, w: number, h: number, facing: number, p: Pose): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src.length);
  const alpha = (x: number, y: number): number => (x < 0 || x >= w || y < 0 || y >= h ? 0 : src[(y * w + x) * 4 + 3]!);
  const put = (sx: number, sy: number, dx: number, dy: number, shade = 1): void => {
    if (dx < 0 || dx >= w || dy < 0 || dy >= h || alpha(sx, sy) === 0) return;
    const s = (sy * w + sx) * 4;
    const d = (dy * w + dx) * 4;
    const line = src[s] === LINE[0] && src[s + 1] === LINE[1] && src[s + 2] === LINE[2];
    const k = line ? 1 : shade;
    out[d] = src[s]! * k; out[d + 1] = src[s + 1]! * k; out[d + 2] = src[s + 2]! * k; out[d + 3] = src[s + 3]!;
    if (near) near[dy * w + dx] = marking ? 1 : 0;
  };
  // Profile: which pixels the near leg covers, to draw a line where it passes in front of the far leg.
  let near: Uint8Array | null = null;
  let marking = false;
  const { neck, waist, crotch, knee } = SROW;
  // Middle of the legs, a few rows under the crotch.
  let sum = 0, n = 0;
  for (let y = crotch + 1; y < crotch + 5; y++) for (let x = 0; x < w; x++) if (alpha(x, y) > 0) { sum += x; n++; }
  const mid = n ? Math.round(sum / n) : w >> 1;
  const half = (v: number): number => Math.trunc(v / 2);
  const side = sideOf(facing);
  const sway = p.sway ?? 0;
  const up = p.up;
  // Legs (from the hip row down). Draw the leg that is lifted last, so the planted one stays behind it.
  // In profile both legs are a copy of the whole pair, the far one (A) a shade darker and behind.
  const twin = isProfile(facing);
  const legs: [boolean, number, number][] = [[true, p.ax, p.ay], [false, p.bx, p.by]];
  if (!twin && p.ay < p.by) legs.reverse();
  const hip = crotch - 1;
  if (twin) near = new Uint8Array(w * h);
  for (const [isA, fx, fy] of legs) {
    const shade = twin && isA ? 0.72 : 1;
    marking = twin && !isA;
    for (let y = hip; y < h; y++) {
      const shin = y >= knee;
      const dx = shin ? fx : half(fx);
      const dy = shin ? fy : half(fy);
      for (let x = 0; x < w; x++) {
        if (!twin && isA !== x < mid) continue;
        put(x, y, x + dx, y + dy, shade);
        // Rising body: stretch the top of the leg up to meet the hips.
        if (y === hip && up < 0) for (let k = 1; k <= -up; k++) put(x, y, x + dx, y + dy - k, shade);
      }
    }
  }
  if (near) {
    // The far leg gets a dark edge where the near leg crosses it (below the hips), so the two read apart.
    const edge: number[] = [];
    for (let y = crotch + 1; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (near[i] || out[i * 4 + 3] === 0) continue;
      if ((x > 0 && near[i - 1]) || (x < w - 1 && near[i + 1]) || near[i - w] || (y < h - 1 && near[i + w])) edge.push(i * 4);
    }
    for (const d of edge) { out[d] = LINE[0]; out[d + 1] = LINE[1]; out[d + 2] = LINE[2]; }
    near = null;
  }
  // Hips, chest, head.
  const leanX = side * p.lean;
  const bow = side === 0 ? Math.max(0, Math.ceil(p.lean / 2)) : 0;
  for (let y = 0; y < hip; y++) {
    let dx = sway;
    let dy = up;
    if (y < neck) { dx += side === 0 ? 0 : leanX; dy += bow + (p.nod ?? 0); }
    else if (y < waist) dx += side === 0 ? 0 : half(leanX);
    for (let x = 0; x < w; x++) put(x, y, x + dx, y + dy);
  }
  return out;
}

/** Where the working hand is for a pose, relative to the feet's middle (screen pixels). */
export function handOf(facing: number, p: Pose): { x: number; y: number; s: number } {
  const side = sideOf(facing);
  const s = side !== 0 ? side : facing === 0 ? 1 : -1;
  const x = s * (side !== 0 ? 5 : 6) + Math.trunc((p.lean * side) / 2) + (p.sway ?? 0);
  const y = -16 + p.up;
  return { x, y, s };
}
