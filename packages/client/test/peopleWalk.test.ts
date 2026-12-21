import { describe, expect, it } from 'vitest';
import { paintWalk, shadeDown, WALK_CH, WALK_CW, WALK_MAP_H, WALK_MAP_W, WALK_OFF, WALK_OUTLINE, type RGBA } from '../src/peopleWalk';
import { WALK_DATA } from '../src/peopleWalkData';

/** A map with one pixel set in walk cell (variant 0, facing f, frame fr) at (cx, cy). */
function mapWith(f: number, fr: number, cx: number, cy: number, rgb: [number, number, number]): Uint8ClampedArray {
  const m = new Uint8ClampedArray(WALK_MAP_W * WALK_MAP_H * 4);
  const i = ((f * WALK_CH + cy) * WALK_MAP_W + fr * WALK_CW + cx) * 4;
  m[i] = rgb[0]; m[i + 1] = rgb[1]; m[i + 2] = rgb[2]; m[i + 3] = 255;
  return m;
}
const flat = (drop: number): number[][][][] => [0, 1].map(() => Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => [drop, 0, 0, 0, 0])));

describe('drawn walk (map of the dressed sheet)', () => {
  it('has 8 frames x 8 facings x 2 arm modes for every sheet', () => {
    expect(Object.keys(WALK_DATA).length).toBe(13);
    for (const d of Object.values(WALK_DATA)) {
      expect(d.length).toBe(2);
      for (const v of d) { expect(v.length).toBe(8); for (const f of v) expect(f.length).toBe(8); }
    }
  });
  it('the body bobs only a few pixels', () => {
    for (const d of Object.values(WALK_DATA)) for (const v of d) for (const f of v) for (const e of f) expect(Math.abs(e[0]!)).toBeLessThanOrEqual(3);
  });
  it('a pixel shows the dressed pixel it names, shaded for a far limb', () => {
    const src: RGBA = [200, 150, 100, 255];
    const got: [number, number, RGBA][] = [];
    // facing 2, x 3, y 40, one shade darker, a leg
    paintWalk({ map: mapWith(5, 4, 20, 45, [3, 40, 2 | (1 << 3) | 64]), data: flat(1) }, 0, 5, 4,
      (f, x, y) => (f === 2 && x === 3 && y === 40 ? src : null), (x, y, c) => got.push([x, y, c]));
    expect(got).toEqual([[20 - WALK_OFF, 45, shadeDown(src, 1)]]);
  });
  it('outline pixels are the outline colour', () => {
    const got: RGBA[] = [];
    paintWalk({ map: mapWith(0, 0, 10, 30, [0, 0, 128]), data: flat(0) }, 0, 0, 0, () => null, (_x, _y, c) => got.push(c));
    expect(got).toEqual([WALK_OUTLINE]);
  });
  it('under a robe the legs show only below the hem', () => {
    const n = (cy: number): number => {
      let k = 0;
      paintWalk({ map: mapWith(0, 0, 10, cy, [1, 1, 64]), data: flat(0) }, 0, 0, 0, () => [1, 2, 3, 255], () => k++, 50);
      return k;
    };
    expect(n(45)).toBe(0);
    expect(n(55)).toBe(1);
  });
});
