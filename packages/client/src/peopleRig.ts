// The people rig: poses the owner's character art at its own size (32 x 64 art pixels, nothing shrunk or
// resampled), so a posed person still looks exactly like the owner's drawing.
//
// How a frame is made (all pure functions on RGBA pixels, cached by the caller):
//  1. Each facing of a dressed sheet is cut into parts once: the BODY (head, chest, hips and any skirt, the
//     owner's own pixels), the two ARMS and two LEGS (taken out of the picture), and the two FEET (the owner's
//     feet for that facing). Arms and legs are drawn again in every frame from "strips": the owner's own arm
//     and leg pixels from the front view, row by row, so sleeves, trousers, boots, skin and shading come along.
//  2. A pose says where the hands and feet go (in body space: forward, up, out) and how the body moves (bob,
//     sway, lean, breath, nod, a glance to the side). Elbows and knees are found with two-bone IK in 3D, then
//     every joint is projected to the screen for the facing (a light top-down view), so ONE pose works for all
//     8 facings: a step forward is a stride in profile and a longer, lower leg seen from the front.
//  3. Each limb is drawn along its two bones by mapping every screen pixel back to a strip pixel (nearest,
//     never blended), gets its own 1-pixel outline (so an arm in front of the chest reads as a clean shape),
//     and the parts are stacked back to front by depth. Far limbs in profile are a shade darker.
//  4. One last pass makes the outside outline exactly one pixel all round, and removes stray single pixels.
import { RAW_H, RAW_TOP, RAW_W } from './peopleKit';
import type { PropKind, ToolPose } from './peopleRoutines';
import { cutShift, drawShift, findLegs, leanDx, type ShiftCut, type ShiftPose } from './peopleShift';
import { paintProp, paintTool, toolOutlined } from './peopleToolArt';
import { paintWalk, type WalkArt, WALK_HEAD_ROWS, WALK_HIP_ROW, WALK_OFF } from './peopleWalk';

/** A posed frame: wide and tall enough for a raised axe or a cast rod. */
export const PW = 72;
export const PH = 96;
/** Where the raw (dressed) frame's top-left sits in a posed frame; the feet's middle is at (AX, AY). */
export const BX = 20;
export const BY = 22;
/** Middle of the feet in a posed frame (art pixels): x between the art's columns 15 and 16, y = sole row. */
export const AX = BX + 16;
export const AY = BY + RAW_TOP + 61;

/** How much a step toward the viewer moves down the screen (the light top-down look of the art). */
const E = 0.35;
const S2 = Math.SQRT1_2;
/** Forward direction of each facing on screen: x right, z toward the viewer. */
const FWD: [number, number][] = [[0, 1], [S2, S2], [1, 0], [S2, -S2], [0, -1], [-S2, -S2], [-1, 0], [-S2, S2]];

/** A point in body space: f forward, u up, l to the person's left. Art pixels. */
export type V3 = [number, number, number];
/** A pose offset for a hand or foot: forward, up, outward (away from the body's middle). */
export type Reach = [number, number, number];

/** One body pose. All numbers are art pixels; anything left out stays at rest. */
export interface Pose {
  /** Body down (+) or up (-): hips, chest and head together. Feet stay on the ground, so knees bend. */
  bob?: number;
  /** Walk frame (0-7) of the drawn walk cycle (peopleWalk.ts), used in exact mode when the rig has one. */
  stride?: number;
  /** In a walk frame: hands busy, so the arms hang instead of swinging. */
  strideCarry?: boolean;
  /** Body sideways toward the person's left (+), feet planted: a weight shift. */
  sway?: number;
  /** Lean forward (+): the head moves this far, the chest half as far. */
  lean?: number;
  /** Head down (+) or up (-) on its own. */
  nod?: number;
  /** Glance: show the head of the next facing round (+1 clockwise on screen, -1 the other way). */
  look?: number;
  /**
   * Breath (1): chest, shoulders and head one pixel up in the jointed rig. Exact mode: 1 = the head (with its
   * neck) one pixel down onto the shoulders, 2 = head and chest down onto the leg tops (peopleShift.breathAt
   * gives the 4-frame cycle 0, 1, 2, 1).
   */
  breathe?: number;
  /** Hands: offset from hanging at the side (forward, up, out). */
  hR?: Reach;
  hL?: Reach;
  /** Feet: offset from standing (forward, up, out). */
  fR?: Reach;
  fL?: Reach;
  /** Toes down (+) or up (-), degrees: a foot pushing off or landing on the heel. */
  tR?: number;
  tL?: number;
  /** A skirt or coat hem swings this many pixels toward the person's left (+). */
  swish?: number;
  /** Elbows: bend out to the side (+) instead of back. */
  elbowOut?: number;
  /**
   * The working hand and the other one, and the feet on the same sides: the working hand is the one nearer
   * the viewer (right hand, or left when facing left), so one routine reads right in every facing. These
   * win over hR/hL/fR/fL.
   */
  hMain?: Reach;
  hOff?: Reach;
  fMain?: Reach;
  fOff?: Reach;
  tMain?: number;
  tOff?: number;
  // ---- Exact (pixel-shift) mode only, see peopleShift.ts. Screen order: [screen-left leg, screen-right leg]. ----
  /** Whole figure up this many pixels, feet included (the walk's bob). */
  hop?: number;
  /** Leg blobs lifted (px up, sliding under the hips). When set, `bob` is the jointed rig's and is ignored. */
  lift?: [number, number];
  /** Feet moved sideways (screen px, + right), sheared over the leg. */
  kick?: [number, number];
}

/** The working hand for a facing: the one nearer the viewer. */
export function mainSide(facing: number): 'R' | 'L' {
  return facing >= 5 ? 'L' : 'R';
}

/** A pose with hMain/hOff/fMain/fOff turned into the right and left hands and feet for a facing. */
function sided(p: Pose, facing: number): Pose {
  if (!p.hMain && !p.hOff && !p.fMain && !p.fOff && p.tMain === undefined && p.tOff === undefined) return p;
  const m = mainSide(facing) === 'R';
  const q: Pose = { ...p };
  if (p.hMain) q[m ? 'hR' : 'hL'] = p.hMain;
  if (p.hOff) q[m ? 'hL' : 'hR'] = p.hOff;
  if (p.fMain) q[m ? 'fR' : 'fL'] = p.fMain;
  if (p.fOff) q[m ? 'fL' : 'fR'] = p.fOff;
  if (p.tMain !== undefined) q[m ? 'tR' : 'tL'] = p.tMain;
  if (p.tOff !== undefined) q[m ? 'tL' : 'tR'] = p.tOff;
  return q;
}

export type RGBA = [number, number, number, number];
type Strip = { rows: RGBA[][]; knee: number };
type Sprite = { px: RGBA[]; xs: number[]; ys: number[]; ax: number; ay: number };
type Side = 'R' | 'L';

/** One facing, cut into parts. Coordinates are raw-frame pixels (x 0..31, y 0..69). */
interface FacingRig {
  body: Uint8ClampedArray;
  /** The facing exactly as drawn (nothing cut). */
  full: Uint8ClampedArray;
  /** Rest positions of shoulders, hands, hips and ankles on screen (raw-frame pixels). */
  shoulder: Record<Side, [number, number]>;
  hand: Record<Side, [number, number]>;
  hip: Record<Side, [number, number]>;
  ankle: Record<Side, [number, number]>;
  foot: Record<Side, Sprite | null>;
  /** Last row of a skirt or coat (raw), or -1. */
  hem: number;
  /** Pixel-shift groups (legs under the crotch gap, head, torso) for exact mode. */
  shift: ShiftCut;
}

export interface Rig {
  facings: FacingRig[];
  /** The drawn walk cycle for this sheet (absent for robes, whose legs stay hidden). */
  walk?: WalkArt;
  arm: Record<Side, Strip>;
  leg: Record<Side, Strip>;
  armLen: [number, number];
  legLen: [number, number];
}

const T = RAW_TOP;
const W = RAW_W;
const H = RAW_H;
const lum = (r: number, g: number, b: number): number => 0.299 * r + 0.587 * g + 0.114 * b;
/** The outline colour: the owner's own near-black. */
export const INK: RGBA = [6, 4, 8, 255];

/**
 * exact: people are the owner's drawing exactly as drawn, moved as a whole (no bent limbs), until hand-drawn
 * animation frames exist. false: the jointed rig (arms and legs rebuilt and bent by code).
 */
export const rigMode = { exact: true };

function plainData(img: Map<number, RGBA>): Uint8ClampedArray {
  const d = new Uint8ClampedArray(PW * PH * 4);
  for (const [k, c] of img) d.set(c, k * 4);
  return d;
}

/**
 * Arm pixels to take out of each facing (art columns x0..x1, art rows y0..y1): A = the arm on the screen's left,
 * B = on the right. In profile only the near arm shows (A holds it).
 */
type Rect = [number, number, number, number];
const ARM_CUT: { A: Rect | null; B: Rect | null }[] = [
  { A: [1, 9, 18, 39], B: [22, 30, 18, 39] },
  { A: [1, 9, 19, 39], B: [21, 28, 22, 39] },
  { A: [12, 21, 28, 38], B: null },
  { A: [4, 11, 20, 39], B: [22, 29, 22, 39] },
  { A: [1, 9, 19, 39], B: [22, 30, 19, 39] },
  { A: [3, 11, 20, 39], B: [21, 27, 21, 39] },
  { A: [12, 20, 28, 38], B: null },
  { A: [1, 9, 20, 39], B: [21, 29, 21, 39] },
];
/** Profile facings (one arm and one leg seen, the other behind). */
const PROFILE = [false, false, true, false, false, false, true, false];
/** The near side in profile. */
const NEAR: (Side | null)[] = [null, null, 'R', null, null, null, 'L', null];
/** First art row of the legs (everything from here down is redrawn, except a skirt). */
const LEG_ROW = 39;
const SHOULDER_ROW = 18;
const HAND_ROW = 37;
const SOLE = 61;
/** Rows of thigh hidden under the hips. */
const HIP_IN = 4;

function px(d: Uint8ClampedArray, x: number, y: number): RGBA | null {
  if (x < 0 || y < 0 || x >= W || y >= H) return null;
  const i = (y * W + x) * 4;
  return d[i + 3]! >= 128 ? [d[i]!, d[i + 1]!, d[i + 2]!, 255] : null;
}
const isInk = (c: RGBA | null): boolean => !!c && lum(c[0], c[1], c[2]) < 34;

/** Last row of a skirt or coat in a frame (raw rows), or -1: the gap between the legs is filled. */
function hemOf(d: Uint8ClampedArray): number {
  let hem = -1;
  for (let y = LEG_ROW + 1 + T; y < SOLE + T - 3; y++) {
    let filled = 0;
    for (const x of [14, 15, 16, 17]) { const c = px(d, x, y); if (c && !isInk(c)) filled++; }
    if (filled >= 3) hem = y; else break;
  }
  return hem;
}

/** A strip: the solid, non-outline pixels of a region, row by row from the top. */
function stripOf(d: Uint8ClampedArray, x0: number, x1: number, y0: number, y1: number, knee: number): Strip {
  const rows: RGBA[][] = [];
  for (let y = y0; y <= y1; y++) {
    // From the first to the last coloured pixel: the owner's lines inside the limb stay (muscle, seams).
    let l = -1, r = -1;
    for (let x = x0; x <= x1; x++) { const c = px(d, x, y); if (c && !isInk(c)) { if (l < 0) l = x; r = x; } }
    const row: RGBA[] = [];
    for (let x = l; l >= 0 && x <= r; x++) row.push(px(d, x, y) ?? INK);
    if (row.length) rows.push(row);
    else if (rows.length) rows.push(rows[rows.length - 1]!);
  }
  if (!rows.length) rows.push([[120, 100, 80, 255]]);
  // Even out ragged rows: a strip row is never more than one pixel wider or narrower than the one above.
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1]!.length, b = rows[i]!.length;
    if (b > a + 1) rows[i] = rows[i]!.slice(0, a + 1);
  }
  return { rows, knee: Math.min(rows.length - 1, Math.max(1, knee)) };
}

/** Middle column of the solid pixels of a region at a row (or the region's middle). */
function midAt(d: Uint8ClampedArray, x0: number, x1: number, y: number): number {
  let s = 0, n = 0;
  for (let x = x0; x <= x1; x++) if (px(d, x, y)) { s += x; n++; }
  return n ? s / n : (x0 + x1) / 2;
}

/** Cut one facing of a dressed sheet (RAW_W x RAW_H) into its parts. */
function cutFacing(d: Uint8ClampedArray, facing: number, hem: number, legTop: number): FacingRig {
  const body = new Uint8ClampedArray(d);
  const clear = (x: number, y: number): void => { body[(y * W + x) * 4 + 3] = 0; };
  const shoulder = {} as Record<Side, [number, number]>;
  const hand = {} as Record<Side, [number, number]>;
  const cut = ARM_CUT[facing]!;
  const profile = PROFILE[facing]!;
  // Which side is which: the person's left is on the screen's right when they face the viewer, and so on.
  const leftIsScreenRight = FWD[facing]![1] > 0.1;
  const rectOf = (s: Side): Rect | null => (profile ? (NEAR[facing] === s ? cut.A : null) : (s === 'L') === leftIsScreenRight ? cut.B : cut.A);
  for (const s of ['R', 'L'] as Side[]) {
    const r = rectOf(s);
    if (!r) continue;
    const [x0, x1, y0, y1] = r;
    shoulder[s] = [midAt(d, x0, x1, y0 + T + 4), SHOULDER_ROW + T];
    hand[s] = [midAt(d, x0, x1, HAND_ROW + T - 2), HAND_ROW + T];
    for (let y = y0 + T; y <= y1 + T; y++) for (let x = x0; x <= x1; x++) clear(x, y);
    // The owner's dark line between arm and body goes with the arm (the body gets a fresh outline).
    if (!profile) {
      for (let pass = 0; pass < 2; pass++) {
        const drop: [number, number][] = [];
        for (let y = y0 + T; y <= y1 + T; y++) for (let x = x0 - 2; x <= x1 + 2; x++) {
          if (x >= x0 && x <= x1) continue;
          const c = px(body, x, y);
          if (!isInk(c)) continue;
          const open = (xx: number, yy: number): boolean => !px(body, xx, yy);
          if (open(x - 1, y) || open(x + 1, y)) drop.push([x, y]);
        }
        for (const [x, y] of drop) clear(x, y);
      }
    }
  }
  if (profile) {
    // The forearm and hand hung over the hips: fill the hole row by row from the body behind and in front of
    // it, repeating the few columns next to the hole (a belt or a hem carries on across).
    const s = NEAR[facing]!;
    const [x0, x1, y0, y1] = cut.A!;
    for (let y = y0 + T; y <= y1 + T; y++) {
      const band = (from: number, step: number): RGBA[] => {
        const b: RGBA[] = [];
        for (let x = from; x >= 0 && x < W && b.length < 3; x += step) { const c = px(d, x, y); if (c && !isInk(c)) b.push(c); else if (b.length) break; }
        return b;
      };
      const back = band(x0 - 1, -1), front = band(x1 + 1, 1);
      const mid = (x0 + x1) / 2;
      // Only inside the body: this row's own edges, the front edge no further out than just above the hand.
      const spanOf = (yy: number): [number, number] => {
        let l = W, r = -1;
        for (let x = 0; x < W; x++) if (px(d, x, yy)) { l = Math.min(l, x); r = x; }
        return [l, r];
      };
      const [L, R] = spanOf(y);
      const [La, Ra] = spanOf(y0 + T - 1);
      const lo = Math.max(x0, L + 1, s === 'L' ? La + 1 : 0), hi = Math.min(x1, R - 1, s === 'R' ? Ra - 1 : W);
      for (let x = lo; x <= hi; x++) {
        const useBack = back.length > 0 && (x < mid || !front.length);
        const b = useBack ? back : front;
        // No body beside the hole in this row: carry the row above down.
        const c = b.length ? b[Math.abs(useBack ? x - x0 : x1 - x) % b.length]! : px(body, x, y - 1);
        if (!c) continue;
        const i = (y * W + x) * 4; body[i] = c[0]; body[i + 1] = c[1]; body[i + 2] = c[2]; body[i + 3] = 255;
      }
    }
    const o: Side = s === 'R' ? 'L' : 'R';
    shoulder[o] = [shoulder[s]![0], shoulder[s]![1]];
    hand[o] = [hand[s]![0], hand[s]![1]];
  }
  // Legs: everything below the hips (a skirt or coat stays with the body).
  const keep = hem >= 0 ? hem : LEG_ROW + T - 1;
  // Leg sides: split at the gap between the legs (front, back and three-quarter views).
  let split = 16;
  {
    // Under a skirt the legs only show at the boots.
    const y = hem >= 0 ? Math.min(hem + 2, SOLE + T - 3) : 46 + T;
    let best = -1, bl = 0;
    for (let x = 8; x < 24; x++) {
      let n = 0;
      while (x + n < 24 && (!px(d, x + n, y) || isInk(px(d, x + n, y)))) n++;
      // A gap between two legs: solid on both sides (not the open ground beside the feet).
      const solid = (q: number): boolean => { for (let i = q; i >= 0 && i < W && Math.abs(i - q) < 8; i += q < x ? -1 : 1) if (px(d, i, y) && !isInk(px(d, i, y))) return true; return false; };
      if (n > bl && solid(x - 1) && solid(x + n)) { bl = n; best = x; }
    }
    if (best >= 0 && bl >= 1) split = best + bl / 2;
  }
  const hip = {} as Record<Side, [number, number]>;
  const ankle = {} as Record<Side, [number, number]>;
  const foot = { R: null, L: null } as Record<Side, Sprite | null>;
  for (const s of ['R', 'L'] as Side[]) {
    const screenLeft = (s === 'R') === leftIsScreenRight;
    const onSide = (x: number): boolean => profile || (x < split) === screenLeft;
    // Lowest row of this side's foot.
    let sole = -1;
    for (let y = H - 1; y > LEG_ROW + T && sole < 0; y--) for (let x = 0; x < W; x++) if (onSide(x) && px(d, x, y)) { sole = y; break; }
    if (sole < 0) sole = SOLE + T;
    if (profile) sole = SOLE + T;
    const top = sole - 4;
    const xs: number[] = [], ys: number[] = [], pxs: RGBA[] = [];
    for (let y = top; y <= sole; y++) for (let x = 0; x < W; x++) {
      if (!onSide(x)) continue;
      const c = px(d, x, y);
      if (c && !isInk(c)) { xs.push(x); ys.push(y); pxs.push(c); }
    }
    const lx0 = profile || screenLeft ? 0 : Math.ceil(split);
    const lx1 = profile || !screenLeft ? W - 1 : Math.floor(split);
    const ax = midAt(d, lx0, lx1, top - 1);
    // The hip joint sits inside the hips, HIP_IN rows above where the leg shows, so a swinging thigh turns
    // under the body instead of opening a gap.
    hip[s] = [hem >= 0 ? ax : midAt(d, lx0, lx1, LEG_ROW + T + 1), LEG_ROW + T - HIP_IN];
    ankle[s] = [ax, top];
    foot[s] = pxs.length ? { px: pxs, xs, ys, ax, ay: top } : null;
  }
  for (let y = keep + 1; y < H; y++) for (let x = 0; x < W; x++) clear(x, y);
  return { body, full: d, shoulder, hand, hip, ankle, foot, hem, shift: cutShift(d, W, H, profile, legTop) };
}

/** Build the rig of a dressed sheet: `frames` are the 8 facings, each RAW_W x RAW_H. */
export function buildRig(frames: Uint8ClampedArray[]): Rig {
  const front = frames[0]!;
  const hem = hemOf(front);
  // Side views draw both legs as one blob: they start two rows under the front view's crotch (under the shorts),
  // or under a skirt's hem.
  const fc = findLegs(front, W, H);
  const sideLegTop = Math.max(fc ? fc.crotch + 2 : LEG_ROW + T + 1, hem >= 0 ? hem + 1 : 0);
  const facings = frames.map((d, f) => cutFacing(d, f, hem >= 0 ? Math.max(hem, hemOf(d)) : -1, sideLegTop));
  const legTop = (hem >= 0 ? hem + 1 : LEG_ROW + T);
  const legEnd = 55 + T;
  const kneeRow = 46 + T;
  // Under a skirt or coat the upper leg is hidden: those strip rows stay empty, so a striding leg only
  // shows below the hem and keeps its true length.
  const hidden = legTop - (LEG_ROW + T);
  const knee = Math.max(1, kneeRow - (LEG_ROW + T + 1) - hidden);
  const legStrip = (x0: number, x1: number): Strip => {
    const st = stripOf(front, x0, x1, legTop + 1, legEnd, knee);
    for (let i = 0; i < hidden; i++) st.rows.unshift([]);
    st.knee += hidden;
    // Thigh rows hidden under the hips: copies of the first leg row.
    for (let i = 0; i < HIP_IN + 1; i++) st.rows.unshift(hidden ? [] : st.rows[0]!);
    st.knee += HIP_IN + 1;
    return st;
  };
  const leg = { R: legStrip(0, 15), L: legStrip(16, 31) };
  const arm = {
    R: stripOf(front, 0, 9, SHOULDER_ROW + T, HAND_ROW + T + 1, 10),
    L: stripOf(front, 22, 31, SHOULDER_ROW + T, HAND_ROW + T + 1, 10),
  };
  return { facings, arm, leg, armLen: [10, 10], legLen: [8, 8] };
}

// ---- Posing ----

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V3): number => Math.hypot(a[0], a[1], a[2]);

/** Two-bone IK: the middle joint for a limb from `root` reaching `target`, bending toward `hint`. */
export function ik(root: V3, target: V3, a: number, b: number, hint: V3): V3 {
  const v = sub(target, root);
  let d = norm(v);
  if (d < 1e-6) return add(root, mul(hint, a / Math.max(1e-6, norm(hint))));
  const dir = mul(v, 1 / d);
  d = Math.min(d, a + b - 1e-3);
  const along = (a * a - b * b + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, a * a - along * along));
  let p = sub(hint, mul(dir, dot(hint, dir)));
  const pn = norm(p);
  p = pn < 1e-6 ? [0, 0, 0] : mul(p, 1 / pn);
  return add(add(root, mul(dir, along)), mul(p, h));
}

/** Screen offset (x, y) and depth z (toward the viewer) of a body-space vector for a facing. */
export function project(v: V3, facing: number): [number, number, number] {
  const [fx, fz] = FWD[facing]!;
  const lx = fz, lz = -fx;
  const x = v[0] * fx + v[2] * lx;
  const z = v[0] * fz + v[2] * lz;
  return [x, -v[1] + E * z, z];
}

type Layer = { z: number; px: Map<number, RGBA>; outline: boolean; keepRing?: (x: number, y: number) => boolean; late?: boolean };

const key = (x: number, y: number): number => y * PW + x;

/** Draw a limb along joints j0 -> j1 -> j2 (posed-frame pixels) from its strip. */
function drawLimb(strip: Strip, j: [number, number][], shade: number, mirror: boolean): Map<number, RGBA> {
  const out = new Map<number, RGBA>();
  const n = strip.rows.length;
  const segs: [number, number, number, number][] = [[0, 1, 0, strip.knee], [1, 2, strip.knee, n - 1]];
  let maxW = 0;
  for (const r of strip.rows) maxW = Math.max(maxW, r.length);
  const xs = j.map((p) => p[0]), ys = j.map((p) => p[1]);
  const x0 = Math.floor(Math.min(...xs) - maxW), x1 = Math.ceil(Math.max(...xs) + maxW);
  const y0 = Math.floor(Math.min(...ys) - maxW), y1 = Math.ceil(Math.max(...ys) + maxW);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    let best: RGBA | null = null, bestScore = Infinity;
    for (const [ia, ib, r0, r1] of segs) {
      const A = j[ia]!, B = j[ib]!;
      const vx = B[0] - A[0], vy = B[1] - A[1];
      const len = Math.hypot(vx, vy) || 1e-6;
      const ux = vx / len, uy = vy / len;
      const t = (x - A[0]) * ux + (y - A[1]) * uy;
      let d = (x - A[0]) * uy - (y - A[1]) * ux;
      if (mirror) d = -d;
      if (t < (ia === 0 ? -1.5 : -1.2) || t > len + (ib === 2 ? 0.49 : 1.2)) continue;
      const row = Math.round(r0 + Math.min(1, Math.max(0, t / len)) * (r1 - r0));
      const cells = strip.rows[Math.min(n - 1, Math.max(0, row))]!;
      const w = cells.length;
      const c = Math.floor(d + w / 2);
      if (c < 0 || c >= w) continue;
      // Prefer the segment whose middle line is closer (a crisp crease at the elbow or knee).
      const score = Math.abs(d) / w + (t < 0 || t > len ? 0.5 : 0);
      if (score < bestScore) {
        bestScore = score;
        const p = cells[c]!;
        best = shade === 1 ? p : [Math.round(p[0] * shade), Math.round(p[1] * shade), Math.round(p[2] * shade), 255];
      }
    }
    if (best && x >= 0 && y >= 0 && x < PW && y < PH) out.set(key(x, y), best);
  }
  return out;
}

/**
 * The foot sprite placed with its ankle at (x, y). `tip` (degrees) tips the toes down (+) or up (-): each column
 * moves up or down by how far it is toward the toes (a shear, so the foot keeps its own pixels and length).
 */
function drawFoot(sp: Sprite, x: number, y: number, tip: number, side: number, shade: number): Map<number, RGBA> {
  const out = new Map<number, RGBA>();
  const k = side ? Math.tan((Math.max(-45, Math.min(60, tip)) * Math.PI) / 180) : 0;
  for (let i = 0; i < sp.px.length; i++) {
    const dx = sp.xs[i]! - Math.round(sp.ax), dy = sp.ys[i]! - sp.ay;
    const toward = dx * side; // columns toward the toes are positive
    const sh = Math.round((toward + (tip < 0 ? 2 : 0)) * k);
    const p = sp.px[i]!;
    const c: RGBA = shade === 1 ? p : [Math.round(p[0] * shade), Math.round(p[1] * shade), Math.round(p[2] * shade), 255];
    const X = Math.round(x) + dx, Y = Math.round(y) + dy + sh;
    if (X >= 0 && Y >= 0 && X < PW && Y < PH) out.set(key(X, Y), c);
  }
  return out;
}

/** A 1-pixel ring round a layer's pixels (not where `skip` says, e.g. where an arm joins the shoulder). */
function ringOf(layer: Map<number, RGBA>, skip?: (x: number, y: number) => boolean): number[] {
  const ring: number[] = [];
  const seen = new Set<number>();
  for (const k0 of layer.keys()) {
    const x = k0 % PW, y = Math.floor(k0 / PW);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const X = x + dx, Y = y + dy;
      if (X < 0 || Y < 0 || X >= PW || Y >= PH) continue;
      const k1 = key(X, Y);
      if (layer.has(k1) || seen.has(k1)) continue;
      seen.add(k1);
      if (skip && skip(X, Y)) continue;
      ring.push(k1);
    }
  }
  return ring;
}

/** A posed frame, and where the hands and the tool's tip ended up (posed-frame pixels). */
export interface Posed {
  data: Uint8ClampedArray;
  /** Hands in posed-frame pixels, and their depth (toward the viewer). */
  hands: Record<Side, [number, number, number]>;
  /** The tool's far end (for chips, sparks and the fishing line), or null. */
  tip: [number, number] | null;
}

/** What is in the hands for a frame. */
export interface Holding {
  tool?: ToolPose | null;
  held?: PropKind | null;
}

/**
 * A pose in exact mode: only what whole-pixel shifts of the owner's own pixels can show (METHOD.md). The
 * jointed rig's hands, glances and sways are left out; a bob (or breathe 2) dips the torso and head a pixel onto
 * the leg tops, a nod (or breathe 1) drops the head with its neck onto the shoulders, a lean shears the shoulders a pixel
 * toward the facing (front and back views dip the head instead). Never anything up off the part below.
 */
export function exactShift(p: Pose, facing: number): ShiftPose {
  const walking = !!p.lift || !!p.kick;
  // A walk frame's bob and lean are the jointed rig's: in exact mode the walk is the legs and the hop only.
  const lean = walking ? 0 : p.lean ?? 0;
  const dx = leanDx(facing, lean);
  const br = p.breathe ?? 0;
  const sp: ShiftPose = {
    hop: Math.max(0, Math.min(1, Math.round(p.hop ?? 0))),
    torso: br >= 2 || (!walking && (p.bob ?? 0) >= 1) ? 1 : 0,
    head: br >= 1 || (p.nod ?? 0) >= 1 || (!dx && lean >= 1 && facing % 4 === 0) ? 1 : 0,
    lean: dx,
  };
  if (p.kick) sp.kick = p.kick;
  if (p.lift) sp.lift = p.lift;
  else if (!PROFILE[facing]) {
    // A foot raised by the jointed-rig keys (a tap, a weight shift): that leg lifts a pixel or two.
    const up = (r?: Reach): number => Math.max(0, Math.min(2, Math.round(r?.[1] ?? 0)));
    const rLeft = FWD[facing]![1] > 0.1; // the person's right leg is on the screen's left when facing the viewer
    const a = up(p.fR), b = up(p.fL);
    if (a || b) sp.lift = rLeft ? [a, b] : [b, a];
  }
  return sp;
}

/**
 * Pose one facing of a rig. `tool` (optional) is painted from the grip hand; `toolZ` decides whether it is in
 * front of the body. Returns PW x PH pixels, the feet's middle at (AX, AY).
 */
export function poseRig(rig: Rig, facing: number, pose: Pose, hold?: Holding): Posed {
  const p = sided(pose, facing);
  const fr = rig.facings[facing]!;
  const layers: Layer[] = [];
  const profile = PROFILE[facing]!;
  const [fx] = FWD[facing]!;
  // Body offset: bob and sway in body space, then rounded so every part moves by whole pixels.
  const bodyV: V3 = [0, -(p.bob ?? 0), p.sway ?? 0];
  const [bxF, byF] = project(bodyV, facing);
  const bx = Math.round(bxF), by = Math.round(byF);
  const leanV: V3 = [p.lean ?? 0, 0, 0];
  const [lxF, lyF] = project(leanV, facing);
  const breathe = p.breathe ? 1 : 0;
  const ox = BX, oy = BY;

  const hands = {} as Record<Side, [number, number, number]>;
  const EXACT = rigMode.exact;
  if (EXACT && rig.walk && p.stride !== undefined) {
    // The drawn walk: legs stride and arms swing (peopleWalk.ts), every pixel taken from the dressed facings.
    const variant = p.strideCarry ? 1 : 0;
    const frame = ((p.stride % 8) + 8) % 8;
    const bodyPx = new Map<number, RGBA>();
    const put = (x: number, y: number, c: RGBA): void => {
      const X = BX + x, Y = BY + y + T;
      if (X >= 0 && Y >= 0 && X < PW && Y < PH) bodyPx.set(key(X, Y), c);
    };
    // Facings 5-7 are walked as 3-1 flipped (the walk maps do this whole), so the head and skirt come from there too.
    const dn = facing >= 5 ? 8 - facing : facing;
    const dfr = rig.facings[dn]!;
    const dpx = (x: number, y: number): RGBA | null => px(dfr.full, dn !== facing ? W - 1 - x : x, y);
    const robe = !!rig.walk.robe && dfr.hem >= 0;
    const hemSpan: [number, number] = [99, -99];
    if (robe) for (let x = 0; x < W; x++) if (dpx(x, dfr.hem)) { hemSpan[0] = Math.min(hemSpan[0], x); hemSpan[1] = Math.max(hemSpan[1], x); }
    const drop = rig.walk.data[variant]![facing]![frame]![0]!;
    if (robe) {
      // Robe or skirt: the dressed skirt from the hips to the hem, bobbing; above it and the feet from the walk.
      for (let y = WALK_HIP_ROW - 2 + T; y <= dfr.hem; y++) for (let x = 0; x < W; x++) {
        const c = dpx(x, y);
        if (c) put(x, y - T + drop, c);
      }
    }
    paintWalk(rig.walk, variant, facing, frame, (f, x, y) => px(rig.facings[f]!.full, x, y + T), put, robe ? dfr.hem - T : -1, robe ? [99, -99] : undefined);
    if (robe) {
      // Under a robe the drawn feet shuffle: each lifts one pixel in turn while the other carries the weight.
      const mid = (hemSpan[0] + hemSpan[1]) / 2;
      const lift = (left: boolean): number => (left ? (frame === 1 || frame === 2) : (frame === 5 || frame === 6)) ? 1 : 0;
      for (let y = dfr.hem + 1; y < H; y++) for (let x = 0; x < W; x++) {
        const c = dpx(x, y);
        if (c) put(x, y - T - lift(x < mid), c);
      }
    }
    {
      // The head (and any hat) whole from the dressed facing, bobbing with the body.
      for (let y = 0; y < WALK_HEAD_ROWS + T; y++) for (let x = 0; x < W; x++) {
        const c = dpx(x, y);
        if (c) put(x, y - T + drop, c);
      }
    }
    layers.push({ z: 0, px: bodyPx, outline: false });
    const hd = rig.walk.data[variant]![facing]![frame]!;
    for (const s of ['R', 'L'] as Side[]) {
      const [hx, hy] = s === 'R' ? [hd[1]!, hd[2]!] : [hd[3]!, hd[4]!];
      hands[s] = [BX + Math.round(hx) - WALK_OFF, BY + Math.round(hy) + T, project([0, 0, (s === 'L' ? 1 : -1) * 6], facing)[2]];
    }
  } else if (EXACT) {
    // The owner's drawing, moved only by whole groups of its own pixels (peopleShift.ts): legs lift and shear,
    // the head drops onto the neck, the torso onto the leg tops, the whole figure hops. Nothing is redrawn.
    // Hands hold tools where the drawing's hands are.
    const sh = exactShift(p, facing);
    const bodyPx = new Map<number, RGBA>();
    drawShift(fr.shift, sh, (x, y, c) => {
      const X = BX + x, Y = BY + y;
      if (X >= 0 && Y >= 0 && X < PW && Y < PH) bodyPx.set(key(X, Y), c);
    });
    layers.push({ z: 0, px: bodyPx, outline: false });
    const dy = (sh.torso ?? 0) - (sh.hop ?? 0);
    for (const s of ['R', 'L'] as Side[]) {
      const h = fr.hand[s];
      if (h) hands[s] = [BX + h[0], BY + h[1] + dy - 2, project([0, 0, (s === 'L' ? 1 : -1) * 6], facing)[2]];
    }
  } else {
    // ---- Body (head, chest, hips, skirt) ----
    const bodyPx = new Map<number, RGBA>();
    const headRows = 12 + T; // rows above this are the head
    const chestRows = 27 + T; // rows above this rise with a breath
    const lookFrame = p.look ? rig.facings[(((facing + (p.look > 0 ? 1 : -1)) % 8) + 8) % 8]! : null;
    const neckX = (d: Uint8ClampedArray): number => midAt(d, 0, W - 1, headRows - 1);
    const lookDx = lookFrame ? Math.round(neckX(fr.body) - neckX(lookFrame.body)) : 0;
    const nod = p.nod ?? 0;
    const swish = p.swish ?? 0;
    for (let y = 0; y < H; y++) {
      const head = y < headRows;
      const src = head && lookFrame ? lookFrame.body : fr.body;
      for (let x = 0; x < W; x++) {
        const c = px(src, head && lookFrame ? x - lookDx : x, y);
        if (!c) continue;
        let dx = bx, dy = by;
        if (head) { dx += Math.round(lxF); dy += Math.round(lyF) - breathe + nod + (fx === 0 && (p.lean ?? 0) > 0 ? Math.ceil((p.lean ?? 0) / 2) : 0); }
        else if (y < chestRows) { dx += Math.round(lxF / 2); dy += Math.round(lyF / 2) - breathe; }
        if (fr.hem >= 0 && y > LEG_ROW + T && y <= fr.hem && swish) {
          const k = (y - (LEG_ROW + T)) / Math.max(1, fr.hem - (LEG_ROW + T));
          dx += Math.round(project([0, 0, swish], facing)[0] * k);
        }
        const X = ox + x + dx, Y = oy + y + dy;
        if (X >= 0 && Y >= 0 && X < PW && Y < PH) bodyPx.set(key(X, Y), c);
        // Breathing in stretches the belly by a row so the chest never splits from the hips.
        if (breathe && !head && y === chestRows) {
          const Y2 = Y - 1;
          if (Y2 >= 0 && !bodyPx.has(key(X, Y2))) bodyPx.set(key(X, Y2), c);
        }
      }
    }
    layers.push({ z: 0, px: bodyPx, outline: false });

    // ---- Limbs ----
    const sides: Side[] = ['R', 'L'];
    const [a1, a2] = rig.armLen;
    for (const s of sides) {
      const sg = s === 'L' ? 1 : -1;
      const near = NEAR[facing];
      const hidden = profile && near !== s;
      // Arm: root at the shoulder (moves with the chest), target = rest hand + reach.
      const rest = fr.shoulder[s], restH = fr.hand[s];
      if (rest && restH) {
        const reach = (s === 'R' ? p.hR : p.hL) ?? [0, 0, 0];
        const root: V3 = [(p.lean ?? 0) / 2, breathe, 0];
        const handRest: V3 = [0, -(a1 + a2), 0];
        const target: V3 = [reach[0], -(a1 + a2) + reach[1] + (p.bob ?? 0) * 0, sg * reach[2]];
        const elbowHint: V3 = [-1, -0.3, sg * (0.25 + (p.elbowOut ?? 0))];
        const elbow = ik(root, add(target, root), a1, a2, elbowHint);
        const handP = add(target, root);
        const sc = (v: V3, restV: V3, restS: [number, number]): [number, number, number] => {
          const [dx, dy, dz] = project(sub(v, restV), facing);
          return [ox + restS[0] + dx + bx, oy + restS[1] + dy + by, dz + project([0, 0, sg * 6], facing)[2]];
        };
        const restElbowS: [number, number] = [(rest[0] + restH[0]) / 2, (rest[1] + restH[1]) / 2];
        const S = sc(root, [0, 0, 0], rest);
        const Ej = sc(elbow, [0, -a1, 0], restElbowS);
        const Hh = sc(handP, handRest, restH);
        // The grip: the middle of the fist, a little up from the knuckles.
        const el = Math.hypot(Hh[0] - Ej[0], Hh[1] - Ej[1]) || 1;
        hands[s] = [Hh[0] - ((Hh[0] - Ej[0]) / el) * 2, Hh[1] - ((Hh[1] - Ej[1]) / el) * 2, Hh[2]];
        const zArm = Math.max(S[2], Ej[2], Hh[2]);
        const shade = profile && hidden ? 0.8 : project([0, 0, sg * 6], facing)[2] < -1 ? 0.85 : 1;
        const lay = drawLimb(rig.arm[s], [[S[0], S[1]], [Ej[0], Ej[1]], [Hh[0], Hh[1]]], shade, false);
        // Depth: in front of the chest only when the arm is toward the viewer.
        const z = profile ? (hidden ? -10 : 5) : zArm > 2 ? 5 : -5 + zArm * 0.1;
        const sx = S[0], sy = S[1];
        layers.push({ z: z + (s === 'R' ? 0.01 : 0), px: lay, outline: true, keepRing: (x, y) => Math.hypot(x - sx, y - sy) < 3.2 && y <= sy + 2 });
      }
      // Leg: root at the hip (moves with the body), foot target on the ground.
      const hipS = fr.hip[s], ankS = fr.ankle[s];
      if (hipS && ankS) {
        const reach = (s === 'R' ? p.fR : p.fL) ?? [0, 0, 0];
        const legLen = ankS[1] - hipS[1];
        const l1 = Math.max(4, Math.round(legLen * 0.5)), l2 = legLen - l1;
        const root: V3 = [0, -(p.bob ?? 0), p.sway ?? 0];
        const ankleRest: V3 = [0, -legLen, 0];
        const target: V3 = [reach[0], -legLen + reach[1], sg * reach[2]];
        const knee = ik(root, target, l1, l2 + 0.2, [1, 0, sg * 0.1]);
        const sc = (v: V3, restV: V3, restS: [number, number]): [number, number, number] => {
          const [dx, dy, dz] = project(sub(v, restV), facing);
          return [ox + restS[0] + dx, oy + restS[1] + dy, dz + project([0, 0, sg * 5], facing)[2]];
        };
        const kneeRest: V3 = [0, -l1, 0];
        const kneeS: [number, number] = [hipS[0] + (ankS[0] - hipS[0]) * (l1 / legLen), hipS[1] + l1];
        const Hp = sc(root, [0, 0, 0], hipS);
        const K = sc(knee, kneeRest, kneeS);
        const A = sc(target, ankleRest, ankS);
        const hidden = profile && NEAR[facing] !== s;
        // The far leg sits in shadow (as in hand-drawn walk cycles): the two legs read apart as they cross.
        const shade = hidden ? 0.8 : project([0, 0, sg * 5], facing)[2] < -1 ? 0.85 : 1;
        const lay = drawLimb(rig.leg[s], [[Hp[0], Hp[1]], [K[0], K[1]], [A[0], A[1]]], shade, false);
        const ft = fr.foot[s] ?? (profile ? fr.foot[NEAR[facing]!] : null);
        if (ft) {
          const tip = (s === 'R' ? p.tR : p.tL) ?? 0;
          const side = profile ? fx : 0;
          for (const [k1, c] of drawFoot(ft, A[0], A[1], tip, side, shade)) lay.set(k1, c);
        }
        layers.push({ z: -20 + A[2] * 0.1 + (hidden ? -1 : 0), px: lay, outline: true });
      }
    }
  }

  // ---- Tool and things held ----
  let tip: [number, number] | null = null;
  const zTop = layers.filter((l) => l.outline).reduce((m, l) => Math.max(m, l.z), EXACT ? 0 : -99);
  const main = mainSide(facing);
  const sideX = Math.sign(project([1, 0, 0], facing)[0]);
  const tool = hold?.tool;
  if (tool && tool.kind !== 'none') {
    // ---- grip 'lead' (added by the work-routines helper; peopleRoutines.ts ToolPose.grip) ----
    // Exact mode, front three-quarter views: the near hand would push a tool across the belly, so a tool marked
    // grip 'lead' is held in the hand on the side the person faces, reaching out clear of the body.
    const lead: Side | null = hands.R && hands.L && sideX ? ((hands.R[0] - hands.L[0]) * sideX > 0 ? 'R' : 'L') : null;
    const g = (EXACT && tool.grip === 'lead' && lead ? hands[lead] : null) ?? hands[main];
    // ---- end grip 'lead' ----
    if (g) {
      const tl = new Map<number, RGBA>();
      // With the arm drawn as it is (exact mode) a tool only rocks in front of the hand: never over the head.
      const deg = EXACT && tool.kind !== 'rod' && tool.kind !== 'staff' ? Math.max(-90, Math.min(40, tool.angle)) : tool.angle;
      const a = (deg * Math.PI) / 180;
      const [dx, dy] = project([Math.cos(a), Math.sin(a), 0], facing);
      const dl = Math.hypot(dx, dy) || 1;
      // A tool pointing at (or away from) the viewer is foreshortened: shorter on screen.
      const k = Math.min(1, dl * 1.15);
      tip = paintTool(tool.kind, (x, y, c) => {
        const X = Math.round(x), Y = Math.round(y);
        if (X >= 0 && Y >= 0 && X < PW && Y < PH) tl.set(key(X, Y), c);
      }, g[0], g[1], (dx / dl) * k, (dy / dl) * k, sideX || (main === 'R' ? 1 : -1));
      // In front of the body unless the working hand is behind it.
      // (work-routines helper) Exact mode, seen from behind (facing 4): a tool held out in front is behind the body.
      const front = !(EXACT && facing === 4) && (profile || g[2] > -1.5);
      const lined = toolOutlined(tool.kind);
      layers.push({ z: front ? zTop + 0.5 : -6, px: tl, outline: lined, late: !lined });
    }
  }
  if (hold?.held) {
    const a = hands.R, b = hands.L;
    if (a && b) {
      const pl = new Map<number, RGBA>();
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      paintProp(hold.held, (x, y, c) => { if (x >= 0 && y >= 0 && x < PW && y < PH) pl.set(key(x, y), c); }, mx, my - 1, sideX < 0);
      layers.push({ z: Math.max(a[2], b[2]) > -2 || profile ? zTop + 0.6 : -6.5, px: pl, outline: false });
    }
  }

  // ---- Stack back to front, each limb with its own outline ----
  layers.sort((a, b) => a.z - b.z);
  const img = new Map<number, RGBA>();
  for (const L of layers) {
    if (L.late) continue;
    if (L.outline) {
      for (const k1 of ringOf(L.px, L.keepRing)) {
        // A ring only darkens what it crosses (body or another limb) or the empty air round it.
        img.set(k1, INK);
      }
    }
    for (const [k1, c] of L.px) img.set(k1, c);
  }
  if (!EXACT) thinLines(img);
  const data = EXACT ? plainData(img) : finish(img);
  if (!EXACT) {
    // Again after the outside ring: a thin gap between two limbs is filled with outline too.
    const m = new Map<number, RGBA>();
    for (let k = 0; k < PW * PH; k++) if (data[k * 4 + 3]! > 0) m.set(k, [data[k * 4]!, data[k * 4 + 1]!, data[k * 4 + 2]!, 255]);
    thinLines(m);
    for (const [k, c] of m) data.set(c, k * 4);
    // Outline pixels with no colour next to them (a doubled edge, a toe corner) are taken off.
    const dark = (k: number): boolean => data[k * 4 + 3]! > 0 && data[k * 4]! + data[k * 4 + 1]! + data[k * 4 + 2]! < 60;
    for (let pass = 0; pass < 3; pass++) {
      const off: number[] = [];
      for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
        const k = key(x, y);
        if (!dark(k)) continue;
        let near = false, open = false;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= PW || yy >= PH) { open = true; continue; }
          const j = key(xx, yy);
          if (data[j * 4 + 3] === 0) { if (dx === 0 || dy === 0) open = true; } else if (!dark(j)) near = true;
        }
        if (!near && open) off.push(k);
      }
      if (!off.length) break;
      for (const k of off) data[k * 4 + 3] = 0;
    }
  }
  // Thin things with no outline (a fishing rod) go on last: over the figure, or only round it when behind.
  for (const L of layers) {
    if (!L.late) continue;
    for (const [k1, c] of L.px) {
      const i = k1 * 4;
      if (L.z < 0 && data[i + 3]! > 0) continue;
      data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = 255;
    }
  }
  return { data, hands, tip };
}

/**
 * Lines inside the figure stay one pixel wide: where two limb rings meet (a leg crossing the other), a dark
 * pixel with no colour round it takes the colour of the nearest limb beside it.
 */
function thinLines(img: Map<number, RGBA>): void {
  const dark = (c: RGBA | undefined): boolean => !!c && c[0] + c[1] + c[2] < 60;
  for (let pass = 0; pass < 3; pass++) {
    const fix: [number, RGBA][] = [];
    for (const [k, c] of img) {
      if (!dark(c)) continue;
      const x = k % PW, y = (k - x) / PW;
      let lonely = true;
      for (let dy = -1; dy <= 1 && lonely; dy++) for (let dx = -1; dx <= 1; dx++) {
        const n = img.get(key(x + dx, y + dy));
        if (!n || !dark(n)) { lonely = false; break; }
      }
      if (!lonely) continue;
      for (let r = 2; r < 5; r++) {
        const a = img.get(key(x + r, y)), b = img.get(key(x - r, y));
        const pick = a && !dark(a) ? a : b && !dark(b) ? b : null;
        if (pick) { fix.push([k, pick]); break; }
      }
    }
    if (!fix.length) break;
    for (const [k, c] of fix) img.set(k, c);
  }
}

/**
 * The outside outline: exactly one pixel all round. Dark pixels on the outside edge are taken off (the owner's
 * line and a limb's ring can sit side by side), lone pixels go, then one ring goes round.
 */
function finish(img: Map<number, RGBA>): Uint8ClampedArray {
  const solid = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < PW && y < PH && img.has(key(x, y));
  for (let pass = 0; pass < 2; pass++) {
    const outside = new Uint8Array(PW * PH);
    const stack: number[] = [];
    for (let x = 0; x < PW; x++) stack.push(x, 0, x, PH - 1);
    for (let y = 0; y < PH; y++) stack.push(0, y, PW - 1, y);
    while (stack.length) {
      const y = stack.pop()!, x = stack.pop()!;
      if (x < 0 || y < 0 || x >= PW || y >= PH || outside[y * PW + x] || solid(x, y)) continue;
      outside[y * PW + x] = 1;
      stack.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1);
    }
    const out = (x: number, y: number): boolean => x < 0 || y < 0 || x >= PW || y >= PH || outside[y * PW + x] === 1;
    const peel: number[] = [];
    for (const [k1, c] of img) {
      const x = k1 % PW, y = Math.floor(k1 / PW);
      const nb = (solid(x - 1, y) ? 1 : 0) + (solid(x + 1, y) ? 1 : 0) + (solid(x, y - 1) ? 1 : 0) + (solid(x, y + 1) ? 1 : 0);
      const edge = out(x - 1, y) || out(x + 1, y) || out(x, y - 1) || out(x, y + 1);
      if (nb <= 1 || (edge && lum(c[0], c[1], c[2]) < 34 && nb < 4)) peel.push(k1);
    }
    for (const k1 of peel) img.delete(k1);
  }
  const data = new Uint8ClampedArray(PW * PH * 4);
  for (const [k1, c] of img) { const i = k1 * 4; data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = 255; }
  const ring: number[] = [];
  for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
    if (solid(x, y)) continue;
    if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) ring.push(key(x, y));
  }
  for (const k1 of ring) { const i = k1 * 4; data[i] = INK[0]; data[i + 1] = INK[1]; data[i + 2] = INK[2]; data[i + 3] = 255; }
  return data;
}
