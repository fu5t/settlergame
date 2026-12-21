import { describe, expect, it } from 'vitest';
import { STAND, walkPose, WALK_STEPS } from '../src/peopleAnim';
import { RAW_H, RAW_TOP, RAW_W } from '../src/peopleKit';
import { buildRig, INK, PH, poseRig, PW, rigMode } from '../src/peopleRig';
import { idleActAt, toolOf, workActAt } from '../src/peopleRoutines';

const T = RAW_TOP;
/** A plain test person at the owner's art size: head, body, arms, legs, a 1px dark outline. */
function figure(): Uint8ClampedArray {
  const d = new Uint8ClampedArray(RAW_W * RAW_H * 4);
  const fill = (x0: number, x1: number, y0: number, y1: number, c: number[]): void => {
    for (let y = y0 + T; y <= y1 + T; y++) for (let x = x0; x <= x1; x++) d.set([c[0]!, c[1]!, c[2]!, 255], (y * RAW_W + x) * 4);
  };
  fill(12, 19, 2, 11, [220, 170, 130]); // head
  fill(10, 21, 12, 38, [90, 120, 80]); // body
  fill(5, 9, 18, 36, [100, 130, 90]); // arms
  fill(22, 26, 18, 36, [100, 130, 90]);
  fill(5, 9, 37, 38, [220, 170, 130]); // hands
  fill(22, 26, 37, 38, [220, 170, 130]);
  fill(10, 14, 39, 58, [110, 90, 70]); // legs
  fill(17, 21, 39, 58, [110, 90, 70]);
  fill(9, 14, 59, 61, [60, 50, 40]); // boots
  fill(17, 22, 59, 61, [60, 50, 40]);
  // Outline: every empty pixel next to the figure.
  const solid = new Uint8Array(RAW_W * RAW_H);
  for (let i = 0; i < solid.length; i++) solid[i] = d[i * 4 + 3]! > 0 ? 1 : 0;
  for (let y = 1; y < RAW_H - 1; y++) for (let x = 1; x < RAW_W - 1; x++) {
    const i = y * RAW_W + x;
    if (!solid[i] && (solid[i - 1] || solid[i + 1] || solid[i - RAW_W] || solid[i + RAW_W])) d.set(INK, i * 4);
  }
  return d;
}
rigMode.exact = false;
const rig = buildRig(Array.from({ length: 8 }, () => figure()));
const key = (d: Uint8ClampedArray, i: number): string => `${d[i]},${d[i + 1]},${d[i + 2]}`;
const colours = (d: Uint8ClampedArray): Set<string> => {
  const s = new Set<string>();
  for (let i = 0; i < d.length; i += 4) if (d[i + 3]! > 0) s.add(key(d, i));
  return s;
};
const isInk = (d: Uint8ClampedArray, i: number): boolean => d[i + 3]! > 0 && d[i]! + d[i + 1]! + d[i + 2]! < 60;

describe('people animation rig', () => {
  it('poses use only the art colours (no blended pixels), far limbs a shade darker', () => {
    const art = colours(figure());
    // Far limbs are drawn a shade darker (in shadow), still from the art's own colours.
    for (const c of [...art]) for (const k of [0.8, 0.85]) art.add(c.split(',').map((v) => Math.round(+v * k)).join());
    for (const f of [0, 1, 4, 7]) for (let s = 0; s < WALK_STEPS; s++) {
      const out = poseRig(rig, f, walkPose(f, s)).data;
      for (const c of colours(out)) expect(art.has(c), `facing ${f} step ${s} colour ${c}`).toBe(true);
    }
  });

  it('the outline is one pixel: an outline pixel always has a coloured pixel beside it', () => {
    let worst = 0;
    for (let f = 0; f < 8; f++) for (let s = 0; s < WALK_STEPS; s++) {
      const d = poseRig(rig, f, walkPose(f, s)).data;
      let bad = 0;
      for (let y = 1; y < PH - 1; y++) for (let x = 1; x < PW - 1; x++) {
        const i = (y * PW + x) * 4;
        if (!isInk(d, i)) continue;
        let near = false;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const j = ((y + dy) * PW + x + dx) * 4;
          if (d[j + 3]! > 0 && !isInk(d, j)) near = true;
        }
        if (!near) bad++;
      }
      worst = Math.max(worst, bad);
    }
    expect(worst).toBe(0);
  });

  it('standing is steady and walking moves the legs', () => {
    const a = poseRig(rig, 2, STAND).data, b = poseRig(rig, 2, STAND).data;
    expect(Array.from(a)).toEqual(Array.from(b));
    const frames = Array.from({ length: WALK_STEPS }, (_, s) => Array.from(poseRig(rig, 2, walkPose(2, s)).data).join());
    expect(new Set(frames).size).toBeGreaterThanOrEqual(6);
  });

  it('the body keeps its size from frame to frame (no stretching)', () => {
    const count = (d: Uint8ClampedArray): number => { let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]! > 0) n++; return n; };
    const rest = count(poseRig(rig, 0, STAND).data);
    for (let s = 0; s < WALK_STEPS; s++) expect(Math.abs(count(poseRig(rig, 0, walkPose(0, s)).data) - rest) / rest).toBeLessThan(0.15);
  });
});

describe('exact drawing mode', () => {
  it('shows the drawing pixel for pixel, a step only dips it one pixel', () => {
    rigMode.exact = true;
    try {
      const art = figure();
      const a = poseRig(rig, 1, STAND).data, b = poseRig(rig, 1, walkPose(1, 1)).data;
      let same = 0, n = 0;
      for (let y = 0; y < RAW_H; y++) for (let x = 0; x < RAW_W; x++) {
        const i = (y * RAW_W + x) * 4;
        if (!art[i + 3]) continue;
        n++;
        const j = ((y + 22) * PW + x + 20) * 4;
        if (a[j] === art[i] && a[j + 1] === art[i + 1] && a[j + 2] === art[i + 2]) same++;
      }
      expect(same).toBe(n);
      expect(Array.from(a)).not.toEqual(Array.from(b));
    } finally { rigMode.exact = false; }
  });
});

describe('people routines', () => {
  it('each job has its own tool and a loop with several distinct stages', () => {
    expect(toolOf('wood')).toBe('axe');
    expect(toolOf('mining')).toBe('pick');
    expect(toolOf('fishing')).toBe('rod');
    for (const job of ['wood', 'mining', 'fishing', 'food', 'build', 'smithing']) {
      const seen = new Set<string>();
      for (let t = 0; t < 30000; t += 90) seen.add(JSON.stringify(workActAt(job, 3, 2, t)));
      expect(seen.size, job).toBeGreaterThanOrEqual(6);
    }
  });

  it('jobs look different from each other', () => {
    const sig = (job: string): string => Array.from({ length: 40 }, (_, i) => JSON.stringify(workActAt(job, 1, 2, i * 250))).join();
    expect(sig('wood')).not.toBe(sig('mining'));
    expect(sig('fishing')).not.toBe(sig('food'));
  });

  it('idle people move (breathing and fidgets), not a frozen sprite', () => {
    const seen = new Set<string>();
    for (let t = 0; t < 20000; t += 100) seen.add(JSON.stringify(idleActAt(5, 0, t)));
    expect(seen.size).toBeGreaterThanOrEqual(4);
  });
});
