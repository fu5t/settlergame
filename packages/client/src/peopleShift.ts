// Pixel-shift animation of the owner's people (art/anim-research/METHOD.md): every frame is made by moving the
// facing's OWN pixels, in whole groups, by whole pixels. Nothing is rotated, scaled, redrawn, borrowed from
// another facing or filled in. The one rule: a part may slide UNDER the part it hangs from (overlap), never pull
// away from it (gap). Draw order: far leg, near leg, body, head, so whatever a moving part uncovers is another
// of the owner's pixels or empty ground, never a hole.
//
// Groups, found by code on every dressed sheet (so outfits work too):
//  - legs: the two pixel blobs under the crotch gap (front, back and the diagonals). They only ever move UP (the
//    top slides under the hips) and their foot may be sheared sideways row by row (neighbouring rows differ by
//    at most one pixel, the foot rows move as one block with the ankle).
//  - profile legs: both legs are one blob in the owner's side views, so they cannot stride apart without
//    hand-drawn frames. Placeholder: the blob's feet slide back a pixel while a foot is planted (so the feet
//    stay put on the ground as the body moves on) and step forward again at each contact.
//  - head: rows above the neck. It may drop one pixel onto the neck (a nod or a breath), never rise off it.
//  - torso and arms: everything else. It may drop a pixel onto the leg tops (a dip), or shear one pixel
//    sideways at the shoulders (a lean).
// Pure functions on RGBA pixels (raw dressed frames, RAW_W x RAW_H), cached by the caller (peopleRig.ts).
import { RAW_TOP, ROW } from './peopleKit';

export type RGBA = [number, number, number, number];

/** One leg blob: pixel indices (y * w + x) and its rows. */
export interface LegBlob {
  px: number[];
  top: number;
  bottom: number;
  /** Mean x, to tell the screen-left blob from the screen-right one. */
  cx: number;
}

/** A facing cut into groups for pixel-shift animation. Rows are raw-frame rows (RAW_TOP rows above the art). */
export interface ShiftCut {
  w: number;
  h: number;
  /** The facing exactly as dressed. */
  src: Uint8ClampedArray;
  /** First row of the legs under the crotch gap (or under the shorts in profile), -1 when none found. */
  crotch: number;
  /** Screen-left blob first. Profile: one blob (both legs as the owner drew them). Robe to the feet: none. */
  legs: LegBlob[];
  /** Leg pixel flags (y * w + x). */
  legMask: Uint8Array;
  profile: boolean;
  /** Rows above this are the head (hat and neck included). */
  neck: number;
  /** Lowest solid row (the ground line). Rows from sole - 1 down never dip with the torso. */
  sole: number;
  /** Enclosed see-through pixels of the drawing at rest (worked out on first use): a frame may not add more. */
  holes?: number;
}

/** How the groups move in one frame. All whole pixels; anything left out stays at rest. */
export interface ShiftPose {
  /** Whole figure up (feet included): the walk's bob. */
  hop?: number;
  /** Leg blobs (screen-left, screen-right) lifted this many pixels: they slide up under the hips. */
  lift?: [number, number];
  /** Foot of each leg blob moved sideways (screen px, + right), sheared over the leg from 0 at its top. */
  kick?: [number, number];
  /** Head down (0 or 1) onto the neck, on top of the torso's own drop. */
  head?: number;
  /** Torso, arms and head down (0 or 1) onto the leg tops. */
  torso?: number;
  /** Upper-body lean, screen px at the shoulders (-1, 0 or 1): head and shoulders shift, the hips stay. */
  lean?: number;
}

const solid = (d: Uint8ClampedArray, i: number): boolean => d[i * 4 + 3]! >= 128;

/** Rows from the sole up that move as one block with the ankle (owner's ankle row 57, sole 61). */
const FOOT_ROWS = 4;

/** 4-connected pieces of the solid pixels in rows y0.. (index lists). */
function piecesBelow(d: Uint8ClampedArray, w: number, h: number, y0: number): number[][] {
  const seen = new Uint8Array(w * h);
  const out: number[][] = [];
  for (let y = y0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = y * w + x;
    if (seen[s] || !solid(d, s)) continue;
    const piece: number[] = [];
    const st = [s];
    seen[s] = 1;
    while (st.length) {
      const i = st.pop()!;
      piece.push(i);
      const ix = i % w, iy = (i - ix) / w;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const X = ix + dx, Y = iy + dy;
        if (X < 0 || X >= w || Y < y0 || Y >= h) continue;
        const j = Y * w + X;
        if (!seen[j] && solid(d, j)) { seen[j] = 1; st.push(j); }
      }
    }
    out.push(piece);
  }
  return out;
}

const blobOf = (px: number[], w: number): LegBlob => {
  let top = Infinity, bottom = -1, sx = 0;
  for (const i of px) { const y = Math.floor(i / w); top = Math.min(top, y); bottom = Math.max(bottom, y); sx += i % w; }
  return { px, top, bottom, cx: sx / px.length };
};

/** Lowest solid row of a frame, or -1. */
function soleOf(d: Uint8ClampedArray, w: number, h: number): number {
  for (let y = h - 1; y >= 0; y--) for (let x = 0; x < w; x++) if (solid(d, y * w + x)) return y;
  return -1;
}

/**
 * The legs under the crotch gap: the first row (going down from the hips) from which the figure below splits into
 * two pieces that both reach the ground. Returns the row and the two blobs (screen-left first), or null when the
 * legs never part (profile, a robe to the feet).
 */
export function findLegs(d: Uint8ClampedArray, w: number, h: number): { crotch: number; legs: LegBlob[] } | null {
  const sole = soleOf(d, w, h);
  if (sole < 0) return null;
  // A real crotch leaves at least this much leg below it (not just two toes apart).
  const minLeg = 12;
  // A piece "reaches the ground" within the foot rows: on the diagonals the far foot stands a few rows higher
  // than the near one (the owner's ground plane in perspective).
  const reach = (p: number[]): boolean => p.some((i) => Math.floor(i / w) >= sole - FOOT_ROWS);
  for (let y = ROW.waist + RAW_TOP + 2; y <= sole - minLeg; y++) {
    const ground = piecesBelow(d, w, h, y).filter(reach).sort((a, b) => b.length - a.length);
    if (ground.length >= 2 && ground[1]!.length >= 20) {
      const legs = ground.slice(0, 2).map((p) => blobOf(p, w)).sort((a, b) => a.cx - b.cx);
      // Any smaller piece that also stands on the ground (a split toe, a boot cuff) goes with the nearer leg, so
      // nothing that touches the ground ever moves with the body.
      for (const p of ground.slice(2)) {
        const c = blobOf(p, w);
        const to = Math.abs(c.cx - legs[0]!.cx) <= Math.abs(c.cx - legs[1]!.cx) ? 0 : 1;
        legs[to] = blobOf(legs[to]!.px.concat(p), w);
      }
      return { crotch: y, legs };
    }
  }
  return null;
}

/** Profile legs: everything from `top` down that reaches the ground (a hand hanging lower stays with the body). */
function profileLegs(d: Uint8ClampedArray, w: number, h: number, top: number): LegBlob | null {
  const sole = soleOf(d, w, h);
  const px: number[] = [];
  for (const p of piecesBelow(d, w, h, top)) if (p.some((i) => Math.floor(i / w) >= sole - 2)) px.push(...p);
  return px.length ? blobOf(px, w) : null;
}

/**
 * The row the head group ends above: just under the neck's narrowest rows (where the shoulders widen), so a head
 * dropping a pixel takes its whole neck along and only overlaps the shoulders; the neck never shrinks.
 */
export function neckCut(d: Uint8ClampedArray, w: number): number {
  const y0 = ROW.chin + RAW_TOP - 2, y1 = ROW.shoulder + RAW_TOP + 1;
  const width = (y: number): number => {
    let l = -1, r = -1;
    for (let x = 0; x < w; x++) if (solid(d, y * w + x)) { if (l < 0) l = x; r = x; }
    return l < 0 ? 0 : r - l + 1;
  };
  let m = Infinity, at = -1;
  for (let y = y0; y <= y1; y++) { const v = width(y); if (v > 0 && v < m) { m = v; at = y; } }
  if (at < 0) return ROW.neck + RAW_TOP;
  let y = at;
  while (y + 1 <= y1 && width(y + 1) <= m + 1) y++;
  return y + 1;
}

/**
 * Cut one dressed facing into pixel-shift groups. `profile`: a side view (legs drawn as one blob).
 * `legTop`: in profile, the first leg row (under the shorts); found from the front view's crotch by the caller.
 */
export function cutShift(d: Uint8ClampedArray, w: number, h: number, profile: boolean, legTop: number): ShiftCut {
  const legMask = new Uint8Array(w * h);
  let legs: LegBlob[] = [];
  let crotch = -1;
  if (!profile) {
    const f = findLegs(d, w, h);
    if (f) { legs = f.legs; crotch = f.crotch; }
  } else {
    const b = profileLegs(d, w, h, legTop);
    if (b) { legs = [b]; crotch = legTop; }
  }
  for (const b of legs) for (const i of b.px) legMask[i] = 1;
  return { w, h, src: d, crotch, legs, legMask, profile, neck: neckCut(d, w), sole: soleOf(d, w, h) };
}


/**
 * Draw one frame of a cut facing. `put(x, y, c)` gets raw-frame coordinates (may be outside the frame by a few
 * pixels), back to front: later calls cover earlier ones.
 */
export function drawShift(cut: ShiftCut, sp: ShiftPose, put: (x: number, y: number, c: RGBA) => void): void {
  paint(cut, fitBody(cut, fitKick(cut, sp)), put);
}

/**
 * A dropped head or a lean may not close a gap the drawing leaves open (a hair lock landing on the shoulder
 * would leave a see-through pinhole): that facing then keeps its head (and shoulders) where they are.
 */
function fitBody(cut: ShiftCut, sp: ShiftPose): ShiftPose {
  if (!sp.head && !sp.lean) return sp;
  cut.holes ??= holesOf(cut, {});
  const ok = (p: ShiftPose): boolean => holesOf(cut, { ...p, hop: 0 }) <= cut.holes!;
  if (ok(sp)) return sp;
  const noHead = { ...sp, head: 0 };
  if (sp.head && ok(noHead)) return noHead;
  const noLean = { ...sp, lean: 0 };
  if (sp.lean && ok(noLean)) return noLean;
  return { ...sp, head: 0, lean: 0 };
}

/** Enclosed see-through pixels (not reachable from the frame's edge) in a frame of a cut drawn with `sp`. */
export function holesOf(cut: ShiftCut, sp: ShiftPose): number {
  const m = 6, W = cut.w + 2 * m, H = cut.h + 2 * m;
  const a = new Uint8Array(W * H);
  paint(cut, sp, (x, y) => { if (x + m >= 0 && y + m >= 0 && x + m < W && y + m < H) a[(y + m) * W + x + m] = 1; });
  const out = new Uint8Array(W * H);
  const st = [0];
  out[0] = 1;
  while (st.length) {
    const i = st.pop()!;
    const x = i % W, y = (i - x) / W;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const X = x + dx, Y = y + dy;
      if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
      const j = Y * W + X;
      if (!out[j] && !a[j]) { out[j] = 1; st.push(j); }
    }
  }
  let n = 0;
  for (let i = 0; i < W * H; i++) if (!a[i] && !out[i]) n++;
  return n;
}

/**
 * A lifted foot may not touch the other leg and close the gap between them (a see-through slit the drawing
 * doesn't have): its sideways kick steps a pixel at a time away from the other leg (screen-left leg to the left,
 * screen-right leg to the right) until the frame has no more enclosed holes than the drawing at rest.
 */
function fitKick(cut: ShiftCut, sp: ShiftPose): ShiftPose {
  const lift = sp.lift ?? [0, 0];
  if (cut.profile || cut.legs.length < 2 || (!lift[0] && !lift[1])) return sp;
  cut.holes ??= holesOf(cut, {});
  const kick: [number, number] = [sp.kick?.[0] ?? 0, sp.kick?.[1] ?? 0];
  const away = [-1, 1];
  for (let n = 0; n < 8; n++) {
    const p: ShiftPose = { ...sp, kick: [kick[0], kick[1]] };
    if (holesOf(cut, { ...p, hop: 0 }) <= cut.holes) return p;
    for (const k of [0, 1]) if (lift[k] && kick[k]! * away[k]! < 2) kick[k] = kick[k]! + away[k]!;
  }
  return sp;
}

function paint(cut: ShiftCut, sp: ShiftPose, put: (x: number, y: number, c: RGBA) => void): void {
  const { w, src } = cut;
  const hop = Math.round(sp.hop ?? 0);
  const at = (d: Uint8ClampedArray, i: number): RGBA => [d[i * 4]!, d[i * 4 + 1]!, d[i * 4 + 2]!, 255];
  // A leg blob moved up by `lift`, its rows sheared from 0 at the top to `k` at the ankle; the foot rows move
  // with the ankle as one block.
  const leg = (b: LegBlob, lift: number, k: number): void => {
    const ankle = b.bottom - FOOT_ROWS;
    for (const i of b.px) {
      const x = i % w, y = (i - x) / w;
      const sx = (k * (Math.min(y, ankle) - b.top)) / Math.max(1, ankle - b.top);
      put(x + Math.round(sx), y - Math.max(0, Math.round(lift)) - hop, at(src, i));
    }
  };
  // The lifted leg goes behind the planted one (it is the trailing leg, passing behind).
  const lift = sp.lift ?? [0, 0];
  const kick = sp.kick ?? [0, 0];
  const order = cut.legs.map((_, k) => k).sort((a, b) => (lift[b] ?? 0) - (lift[a] ?? 0));
  for (const k of order) {
    // Lifts are made for a full leg (22+ rows, crotch to sole); a short leg under a coat or tunic lifts half
    // as much, so its boot top never rises up to the hem.
    const b = cut.legs[k]!;
    const len = b.bottom - b.top + 1;
    const s = cut.profile || len >= 22 ? 1 : len >= 14 ? 0.5 : 0.25;
    leg(b, Math.round((lift[k] ?? 0) * s), Math.round((kick[k] ?? 0) * s));
  }
  // Body: torso and arms drop onto the leg tops, the head onto the neck; a lean shears the shoulders and head.
  const torso = Math.max(0, Math.min(1, Math.round(sp.torso ?? 0)));
  const head = torso + Math.max(0, Math.min(1, Math.round(sp.head ?? 0)));
  const lean = Math.max(-1, Math.min(1, Math.round(sp.lean ?? 0)));
  // The lean steps at the chest: rows from the shoulders up move, the belly and hips stay.
  const leanRow = ROW.shoulder + RAW_TOP + 6;
  const rows = src.length / 4 / w;
  const draw = (y0: number, y1: number, dy: number): void => {
    for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (cut.legMask[i] || !solid(src, i)) continue;
      // What stands on the ground (a robe's hem, feet under it) never sinks into it with a dip.
      put(x + (y < leanRow ? lean : 0), y + (y >= cut.sole - 1 ? 0 : dy) - hop, at(src, i));
    }
  };
  draw(cut.neck, rows, torso);
  draw(0, cut.neck, head);
}

/** Lean in screen px for a facing: sideways toward where it faces; front and back views can only dip. */
export function leanDx(facing: number, lean: number): number {
  const side = facing === 1 || facing === 2 || facing === 3 ? 1 : facing === 5 || facing === 6 || facing === 7 ? -1 : 0;
  if (!side || !lean) return 0;
  return side * (lean > 0 ? 1 : -1);
}

// ---- The animations (METHOD.md section 4) ----

/** Walk: 6 frames (two steps). Whole figure up 1 except on the two contact frames. */
export const WALK_HOP = [0, 1, 1, 0, 1, 1];
/** Leg A lift per frame; leg B is 3 frames behind. Legs only ever move up. */
export const WALK_LIFT = [4, 2, 0, 0, 0, 2];
/**
 * Side views (placeholder until hand-drawn legs exist): the feet slide back a pixel per frame while planted (the
 * body moves on over them) and come forward again at each contact. Screen px toward the facing.
 */
export const PROFILE_FOOT = [1, 0, -1, 1, 0, -1];

/** The pixel-shift part of walk frame `i` (0..5) for a facing. */
export function walkShift(facing: number, i: number): ShiftPose {
  const k = ((i % 6) + 6) % 6;
  const hop = WALK_HOP[k]!;
  if (facing === 2 || facing === 6) {
    const d = (facing === 2 ? 1 : -1) * PROFILE_FOOT[k]! + 0;
    return { hop, kick: [d, d] };
  }
  const a = WALK_LIFT[k]!, b = WALK_LIFT[(k + 3) % 6]!;
  // Diagonals: the lifted (trailing) foot swings back against the way of travel by half its lift.
  const back = facing === 1 || facing === 3 ? -1 : facing === 5 || facing === 7 ? 1 : 0;
  const p: ShiftPose = { hop, lift: [a, b] };
  if (back) p.kick = [Math.round((back * a) / 2) + 0, Math.round((back * b) / 2) + 0];
  return p;
}

/**
 * Idle breath, 4 frames held on the extremes (700 / 160 / 700 / 160 ms): rest, head down, head and chest
 * down, head down. Returns the `breathe` value for a pose (0 rest, 1 head down, 2 head and chest down).
 */
export const BREATH_MS = [700, 160, 700, 160];
export const BREATH_STEP = [0, 1, 2, 1];
export function breathAt(ms: number): number {
  const total = BREATH_MS.reduce((a, b) => a + b, 0);
  let t = ((ms % total) + total) % total;
  for (let k = 0; k < BREATH_MS.length; k++) { if (t < BREATH_MS[k]!) return BREATH_STEP[k]!; t -= BREATH_MS[k]!; }
  return 0;
}
