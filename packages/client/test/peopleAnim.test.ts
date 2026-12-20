import { describe, expect, it } from 'vitest';
import { isProfile, poseSmall, SROW, STAND, walkPose, WALK_STEPS } from '../src/peopleAnim';
import { LINE, outlineSmall } from '../src/peopleKit';
import { idleActAt, toolOf, workActAt } from '../src/peopleRoutines';

const W = 20, H = 36;
/** A small figure: body, two legs, each pixel a different colour so moves can be tracked. */
function figure(): Uint8ClampedArray {
  const d = new Uint8ClampedArray(W * H * 4);
  const fill = (x0: number, x1: number, y0: number, y1: number): void => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = (y * W + x) * 4; d[i] = 100 + x; d[i + 1] = 60 + y; d[i + 2] = 50; d[i + 3] = 255; }
  };
  fill(7, 12, 4, SROW.crotch); // head and body
  fill(7, 9, SROW.crotch + 1, SROW.sole); // left leg
  fill(10, 12, SROW.crotch + 1, SROW.sole); // right leg
  return d;
}
const count = (d: Uint8ClampedArray): number => { let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]! > 0) n++; return n; };
const colours = (d: Uint8ClampedArray): Set<string> => {
  const s = new Set<string>();
  for (let i = 0; i < d.length; i += 4) if (d[i + 3]! > 0) s.add(`${d[i]},${d[i + 1]},${d[i + 2]}`);
  return s;
};

describe('people animation', () => {
  it('standing pose keeps every pixel', () => {
    const f = figure();
    expect(Array.from(poseSmall(f, W, H, 0, STAND))).toEqual(Array.from(f));
  });

  it('walk poses only move pixels (no new colours, no smear), loop, and change the picture', () => {
    const f = figure();
    const src = colours(f);
    for (const facing of [0, 1, 3, 4]) {
      const keys = new Set<string>();
      for (let s = 0; s < WALK_STEPS; s++) {
        const out = poseSmall(f, W, H, facing, walkPose(facing, s));
        for (const c of colours(out)) expect(src.has(c)).toBe(true);
        expect(count(out)).toBeGreaterThan(count(f) * 0.85);
        keys.add(Array.from(out).join(','));
      }
      expect(keys.size).toBeGreaterThan(2);
    }
    // Profile: two legs drawn (the far one a shade darker), never a gap between body and legs.
    expect(isProfile(2)).toBe(true);
    for (let s = 0; s < WALK_STEPS; s++) {
      const out = poseSmall(f, W, H, 2, walkPose(2, s));
      let row = 0;
      for (let x = 0; x < W; x++) if (out[((SROW.crotch - 1) * W + x) * 4 + 3]! > 0) row++;
      expect(row).toBeGreaterThan(0);
    }
  });

  it('outline is exactly one pixel wide, even where the art already had a dark edge', () => {
    const d = new Uint8ClampedArray(W * H * 4);
    for (let y = 5; y < 15; y++) for (let x = 5; x < 15; x++) {
      const edge = x < 7 || x > 12 || y < 7 || y > 12; // a 2-pixel dark rim from the owner's lines
      d.set(edge ? [LINE[0], LINE[1], LINE[2], 255] : [200, 100, 50, 255], (y * W + x) * 4);
    }
    const o = outlineSmall(d, W, H);
    const isLine = (x: number, y: number): boolean => o[(y * W + x) * 4 + 3]! > 0 && o[(y * W + x) * 4] === LINE[0] && o[(y * W + x) * 4 + 1] === LINE[1];
    // Along the middle row: transparent, one line pixel, then the fill.
    const y = 10;
    let first = -1;
    for (let x = 0; x < W; x++) if (o[(y * W + x) * 4 + 3]! > 0) { first = x; break; }
    expect(isLine(first, y)).toBe(true);
    expect(isLine(first + 1, y)).toBe(false);
  });

  it('each job has its own loop of stages; mining and farming differ', () => {
    const tools = (job: string): Set<string> => {
      const s = new Set<string>();
      for (let t = 0; t < 40000; t += 100) {
        const a = workActAt(job, 5, 1, t);
        s.add(`${a.tool?.kind ?? '-'}:${a.tool?.angle ?? ''}:${a.held ?? ''}:${a.pose.up}`);
      }
      return s;
    };
    const mine = tools('mining');
    const farm = tools('food');
    expect(mine.size).toBeGreaterThan(5);
    expect(farm.size).toBeGreaterThan(5);
    expect([...mine].some((k) => farm.has(k) && !k.startsWith('-'))).toBe(false);
    expect(toolOf('mining')).not.toBe(toolOf('food'));
    // The fisher's loop has a wait, a bite, a fish on the line and a fish in hand.
    let fishOnLine = false, inHand = false, waiting = false;
    for (let t = 0; t < 60000; t += 50) {
      const a = workActAt('fishing', 2, 2, t);
      if (a.tool?.rod?.fish) fishOnLine = true;
      if (a.held === 'fish') inHand = true;
      if (a.tool?.rod && !a.tool.rod.fish && a.tool.rod.out > 0) waiting = true;
    }
    expect(fishOnLine && inHand && waiting).toBe(true);
    // Same time, same person: the same moment (no randomness).
    expect(workActAt('wood', 9, 6, 12345)).toEqual(workActAt('wood', 9, 6, 12345));
  });

  it('idle people do more than breathe: they turn, shift and stroll', () => {
    let turns = 0, moves = 0;
    for (let t = 0; t < 120000; t += 200) {
      const a = idleActAt(4, 0, t);
      if (a.turn || a.face !== undefined) turns++;
      if (a.ox) moves++;
    }
    expect(turns).toBeGreaterThan(10);
    expect(moves).toBeGreaterThan(5);
  });
});
