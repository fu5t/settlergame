// The walk cycle (8 frames, after the reference packs): legs stride and arms swing, redrawn from the owner's
// own limb pixels by scripts/people-walk.py. The game keeps only a MAP per sheet: each walk pixel names the
// pixel of the dressed sheet it shows (x, y, facing), how many shades darker (far limbs), or the outline. So
// every outfit, skin and hair colour walks with the same frames.
import { WALK_DATA } from './peopleWalkData';

/** Walk cells: 48 x 64, the owner's 32-wide figure at x + 8. Rows: 8 facings arms swinging, then 8 hands busy. */
export const WALK_CW = 48;
export const WALK_CH = 64;
export const WALK_OFF = 8;
export const WALK_FRAMES = 8;
export const WALK_MAP_W = WALK_CW * WALK_FRAMES;
export const WALK_MAP_H = WALK_CH * 16;
/** Rows of the head (art rows): drawn straight from the dressed facing, bobbing, so hats and hoods stay whole. */
export const WALK_HEAD_ROWS = 12;
/** Last art row of the walk's upper body (the hips); a robe's skirt below it comes from the dressed facing. */
export const WALK_HIP_ROW = 37;

export interface WalkArt {
  map: Uint8ClampedArray;
  /** A robe or skirt (code costume): the body stays as dressed, only the arms swing and the feet step under the hem. */
  robe?: boolean;
  /** [variant][facing][frame] = [drop, right hand x, y, left hand x, y] (walk-cell pixels). */
  data: number[][][][];
}

export type RGBA = [number, number, number, number];
export const WALK_OUTLINE: RGBA = [14, 10, 12, 255];

/** A pixel one shade darker (far limbs in shadow), `n` times. */
export function shadeDown(c: RGBA, n: number): RGBA {
  let [r, g, b] = c;
  for (let i = 0; i < n; i++) { r *= 0.78; g *= 0.76; b *= 0.82; }
  return [Math.round(r), Math.round(g), Math.round(b), c[3]];
}

/**
 * Paint walk frame `frame` of `facing` (variant 0 arms swing, 1 hands busy). `src(f, x, y)` gives the dressed
 * art pixel of facing f at art coordinates (null if empty); `put` gets art coordinates relative to the
 * owner's 32-wide frame (x may run from -8 to 39).
 */
export function paintWalk(w: WalkArt, variant: number, facing: number, frame: number,
  src: (f: number, x: number, y: number) => RGBA | null, put: (x: number, y: number, c: RGBA) => void, hem = -1,
  hemX: [number, number] = [-99, 99]): number {
  const drop = w.data[variant]![facing]![frame]![0]!;
  const row = variant * 8 + facing;
  for (let cy = 0; cy < WALK_CH; cy++) {
    for (let cx = 0; cx < WALK_CW; cx++) {
      const i = ((row * WALK_CH + cy) * WALK_MAP_W + frame * WALK_CW + cx) * 4;
      if (w.map[i + 3]! < 128) continue;
      const b = w.map[i + 2]!;
      if (hem >= 0) {
        // Robe: the upper body and arms, and the legs below the hem (the skirt itself comes from the dressed facing).
        const y = cy - drop;
        if (y < WALK_HEAD_ROWS) continue;
        if (b & 64 ? y <= hem : !(b & 32) && y > WALK_HIP_ROW) continue;
        // feet only peek out under the hem, never beside it (a foot out past the skirt reads as a loose leg)
        if (b & 64 && (cx - WALK_OFF < hemX[0] - 1 || cx - WALK_OFF > hemX[1] + 1)) continue;
      } else if (cy - drop < WALK_HEAD_ROWS) continue; // the head comes whole from the dressed facing
      let c: RGBA | null;
      if (b & 128) c = WALK_OUTLINE;
      else {
        c = src(b & 7, w.map[i]!, w.map[i + 1]!);
        if (!c) continue;
        const d = (b >> 3) & 3;
        if (d) c = shadeDown(c, d);
      }
      put(cx - WALK_OFF, cy, c);
    }
  }
  return drop;
}

/** The walk data for a sheet name, or null if it has none. */
export function walkDataOf(name: string): number[][][][] | null {
  return WALK_DATA[name] ?? null;
}
