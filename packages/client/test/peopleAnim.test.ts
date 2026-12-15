import { describe, expect, it } from 'vitest';
import { FH, FW } from '../src/peopleKit';
import { poseFrame, STAND, walkPose, WALK_STEPS, workPose, workStyleOf } from '../src/peopleAnim';

function figure(): Uint8ClampedArray {
  const d = new Uint8ClampedArray(FW * FH * 4);
  const fill = (x0: number, x1: number, y0: number, y1: number): void => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = (y * FW + x) * 4; d[i] = 200; d[i + 1] = 100; d[i + 2] = 50; d[i + 3] = 255; }
  };
  fill(14, 21, 8, 49); // body
  fill(14, 17, 50, 67); // left leg
  fill(19, 22, 50, 67); // right leg
  return d;
}
const count = (d: Uint8ClampedArray): number => { let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]! > 0) n++; return n; };

describe('people animation', () => {
  it('standing pose keeps every pixel', () => {
    const f = figure();
    expect(count(poseFrame(f, 2, STAND))).toBe(count(f));
  });
  it('walk poses change the picture, loop, and never leave the frame empty', () => {
    const f = figure();
    const keys = new Set<string>();
    for (let s = 0; s < WALK_STEPS; s++) {
      const out = poseFrame(f, 2, walkPose(2, s));
      expect(count(out)).toBeGreaterThan(count(f) * 0.8);
      keys.add(Array.from(out).join(','));
    }
    expect(keys.size).toBeGreaterThan(3);
  });
  it('work poses exist for every style and jobs map to a style', () => {
    expect(workStyleOf('wood')).toBe('chop');
    expect(workStyleOf('food')).toBe('bend');
    expect(workStyleOf('fishing')).toBe('cast');
    for (const st of ['chop', 'strike', 'bend', 'cast', 'still'] as const) for (let i = 0; i < 6; i++) expect(count(poseFrame(figure(), 6, workPose(st, i)))).toBeGreaterThan(0);
  });
});
