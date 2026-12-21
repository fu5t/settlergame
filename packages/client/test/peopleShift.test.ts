import { describe, expect, it } from 'vitest';
import { checkFrame } from '../src/frameCheck';
import { walkPose, WALK_STEPS } from '../src/peopleAnim';
import { RAW_H, RAW_TOP, RAW_W } from '../src/peopleKit';
import { BX, BY, buildRig, INK, PH, poseRig, PW, rigMode } from '../src/peopleRig';
import { breathAt, cutShift, drawShift, findLegs, holesOf, neckCut, walkShift } from '../src/peopleShift';

const T = RAW_TOP;
/** A plain test person at the owner's art size: head, neck, body, arms, legs apart, boots, a 1px dark outline. */
function figure(): Uint8ClampedArray {
  const d = new Uint8ClampedArray(RAW_W * RAW_H * 4);
  const fill = (x0: number, x1: number, y0: number, y1: number, c: number[]): void => {
    for (let y = y0 + T; y <= y1 + T; y++) for (let x = x0; x <= x1; x++) d.set([c[0]!, c[1]!, c[2]!, 255], (y * RAW_W + x) * 4);
  };
  fill(12, 19, 2, 10, [220, 170, 130]); // head
  fill(14, 17, 11, 12, [200, 150, 115]); // neck
  fill(10, 21, 13, 38, [90, 120, 80]); // body
  fill(10, 21, 30, 38, [70, 95, 60]); // shorts
  fill(5, 9, 15, 34, [100, 130, 90]); // arms
  fill(22, 26, 15, 34, [100, 130, 90]);
  fill(5, 9, 35, 36, [220, 170, 130]); // hands
  fill(22, 26, 35, 36, [220, 170, 130]);
  fill(9, 13, 39, 56, [110, 90, 70]); // legs
  fill(18, 22, 39, 56, [110, 90, 70]);
  fill(8, 13, 57, 60, [60, 50, 40]); // boots
  fill(18, 23, 57, 60, [60, 50, 40]);
  const solid = new Uint8Array(RAW_W * RAW_H);
  for (let i = 0; i < solid.length; i++) solid[i] = d[i * 4 + 3]! > 0 ? 1 : 0;
  for (let y = 1; y < RAW_H - 1; y++) for (let x = 1; x < RAW_W - 1; x++) {
    const i = y * RAW_W + x;
    if (!solid[i] && (solid[i - 1] || solid[i + 1] || solid[i - RAW_W] || solid[i + RAW_W])) d.set(INK, i * 4);
  }
  return d;
}
const art = figure();
const rig = buildRig(Array.from({ length: 8 }, () => figure()));
const colourKey = (d: Uint8ClampedArray, i: number): string => `${d[i]},${d[i + 1]},${d[i + 2]}`;
const exact = <R>(f: () => R): R => {
  const was = rigMode.exact;
  rigMode.exact = true;
  try { return f(); } finally { rigMode.exact = was; }
};
/** 8-connected pieces of the solid pixels of a posed frame. */
function pieces(d: Uint8ClampedArray): number {
  const seen = new Uint8Array(PW * PH);
  let n = 0;
  for (let s = 0; s < PW * PH; s++) {
    if (seen[s] || !d[s * 4 + 3]) continue;
    n++;
    const st = [s];
    seen[s] = 1;
    while (st.length) {
      const i = st.pop()!;
      const x = i % PW, y = (i - x) / PW;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy;
        if (X < 0 || Y < 0 || X >= PW || Y >= PH) continue;
        const j = Y * PW + X;
        if (!seen[j] && d[j * 4 + 3]) { seen[j] = 1; st.push(j); }
      }
    }
  }
  return n;
}

describe('pixel-shift groups', () => {
  it('finds the two legs under the crotch gap, screen-left first', () => {
    const f = findLegs(art, RAW_W, RAW_H)!;
    expect(f).not.toBeNull();
    // The outline row under the shorts (39) still joins the legs; they part on the next row.
    expect(f.crotch).toBe(40 + T);
    expect(f.legs.length).toBe(2);
    expect(f.legs[0]!.cx).toBeLessThan(f.legs[1]!.cx);
  });

  it('a side view keeps both legs as one blob under the shorts', () => {
    const c = cutShift(art, RAW_W, RAW_H, true, 40 + T);
    expect(c.legs.length).toBe(1);
    expect(c.legs[0]!.top).toBe(40 + T);
  });

  it('the head is cut under the neck, so a nod takes the whole neck along', () => {
    expect(neckCut(art, RAW_W)).toBe(12 + T);
  });

  it('the breath holds on its extremes: rest, head, head and chest, head', () => {
    expect([0, 699, 700, 859, 860, 1559, 1560, 1719, 1720].map(breathAt)).toEqual([0, 0, 1, 1, 2, 2, 1, 1, 0]);
  });

  it('walk: legs lift alternately 4, 2, 0, 0, 0, 2 (the other three frames later); diagonals kick the lifted foot back', () => {
    expect(Array.from({ length: 6 }, (_, i) => walkShift(0, i).lift)).toEqual([[4, 0], [2, 0], [0, 2], [0, 4], [0, 2], [2, 0]]);
    expect(walkShift(1, 0).kick).toEqual([-2, 0]);
    expect(walkShift(7, 0).kick).toEqual([2, 0]);
    expect(walkShift(0, 0).kick).toBeUndefined();
    expect(walkShift(2, 0).lift).toBeUndefined();
  });
});

/** A copy of the test figure with pixels in rows y0..y1 (art rows) moved `dy` rows (screen-right leg only: x >= 16). */
function shiftRightLeg(d: Uint8ClampedArray, y0: number, dy: number): Uint8ClampedArray {
  const o = new Uint8ClampedArray(d.length);
  for (let y = 0; y < RAW_H; y++) for (let x = 0; x < RAW_W; x++) {
    const i = (y * RAW_W + x) * 4;
    const move = x >= 16 && y >= y0 + T;
    const Y = move ? y + dy : y;
    if (Y >= 0 && Y < RAW_H && d[i + 3]) o.set(d.subarray(i, i + 4), (Y * RAW_W + x) * 4);
  }
  return o;
}
const lowest = (cut: ReturnType<typeof cutShift>, sp: object): number => {
  let low = -99;
  drawShift(cut, sp, (_x, y) => { low = Math.max(low, y); });
  return low;
};

describe('pixel-shift ground and gaps', () => {
  it('a far foot standing a few rows higher (diagonal views) is still a leg', () => {
    const d = shiftRightLeg(art, 41, -3);
    const f = findLegs(d, RAW_W, RAW_H)!;
    expect(f).not.toBeNull();
    expect(f.legs.length).toBe(2);
  });

  it('a breath or dip never moves what stands on the ground, legs found or not (a robe to the feet)', () => {
    const cut = cutShift(art, RAW_W, RAW_H, false, 0);
    expect(lowest(cut, { torso: 1, head: 1 })).toBe(lowest(cut, {}));
    const robe = cutShift(art, RAW_W, RAW_H, false, 0);
    robe.legs = [];
    robe.legMask.fill(0);
    expect(lowest(robe, { torso: 1 })).toBe(lowest(robe, {}));
  });

  it('a swung-back foot never closes the gap between the legs into a see-through slit', () => {
    // Boots one pixel apart: kicking the lifted foot toward the other leg would touch it.
    const d = new Uint8ClampedArray(art);
    const boot = [60, 50, 40, 255];
    for (let y = 57 + T; y <= 60 + T; y++) for (const x of [14, 15]) d.set(boot, (y * RAW_W + x) * 4);
    const cut = cutShift(d, RAW_W, RAW_H, false, 0);
    expect(cut.legs.length).toBe(2);
    const rest = holesOf(cut, {});
    for (const f of [1, 3, 5, 7]) for (let i = 0; i < 6; i++) {
      const W = RAW_W + 12, H = RAW_H + 12, a = new Uint8Array(W * H);
      drawShift(cut, { ...walkShift(f, i), hop: 0 }, (x, y) => { if (x + 6 >= 0 && y + 6 >= 0 && x + 6 < W && y + 6 < H) a[(y + 6) * W + x + 6] = 1; });
      const n = holesOf({ ...cut, src: toRgba(a, W, H), w: W, h: H, legs: [], legMask: new Uint8Array(W * H), profile: true, holes: undefined }, {});
      expect(n, `facing ${f} frame ${i}`).toBeLessThanOrEqual(rest);
    }
  });
});

function toRgba(a: Uint8Array, w: number, h: number): Uint8ClampedArray {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) if (a[i]) d.set([0, 0, 0, 255], i * 4);
  return d;
}

describe('exact mode frames (only the drawing\'s own pixels, moved by whole pixels)', () => {
  const poses = (f: number): object[] => [
    ...Array.from({ length: WALK_STEPS }, (_, s) => walkPose(f, s)),
    { breathe: 1 }, { breathe: 2 }, { nod: 1 }, { lean: 1 }, { lean: -1 }, { lean: 3, bob: 2 }, { fMain: [1, 1, 0] },
  ];

  it('no new colours, one piece, nothing below the feet, the hips never move', () => {
    const pal = new Set<string>();
    for (let i = 0; i < art.length; i += 4) if (art[i + 3]) pal.add(colourKey(art, i));
    const sole = BY + 61 + T;
    exact(() => {
      for (let f = 0; f < 8; f++) for (const p of poses(f)) {
        const d = poseRig(rig, f, p).data;
        for (let i = 0; i < d.length; i += 4) if (d[i + 3]) expect(pal.has(colourKey(d, i)), `facing ${f} ${JSON.stringify(p)}`).toBe(true);
        expect(pieces(d), `facing ${f} ${JSON.stringify(p)}`).toBe(1);
        for (let y = sole + 1; y < PH; y++) for (let x = 0; x < PW; x++) expect(d[(y * PW + x) * 4 + 3]).toBe(0);
      }
    });
  });

  it('walk frames move only the legs and a one-pixel bob', () => {
    exact(() => {
      for (let s = 0; s < WALK_STEPS; s++) {
        const p = walkPose(0, s);
        const d = poseRig(rig, 0, p).data;
        const hop = p.hop ?? 0;
        // Head and chest rows: the drawing exactly, raised by the bob.
        for (let y = 0; y < 30 + T; y++) for (let x = 0; x < RAW_W; x++) {
          const i = (y * RAW_W + x) * 4, j = ((BY + y - hop) * PW + BX + x) * 4;
          expect(d[j + 3], `step ${s} at ${x},${y}`).toBe(art[i + 3]);
          if (art[i + 3]) expect(colourKey(d, j)).toBe(colourKey(art, i));
        }
      }
    });
  });

  it('every walk and idle frame passes the frame checker', () => {
    const ref = { w: RAW_W, h: RAW_H, data: art };
    exact(() => {
      for (const f of [0, 1, 3, 4, 5, 7]) for (const p of poses(f)) {
        const r = checkFrame({ w: PW, h: PH, data: poseRig(rig, f, p).data }, ref, {
          ox: BX, oy: BY, extraColours: [[INK[0], INK[1], INK[2]]],
          planted: !(p as { lift?: unknown; hop?: unknown }).lift && !(p as { hop?: unknown }).hop,
        });
        expect(r.failures.map((x) => x.msg), `facing ${f} ${JSON.stringify(p)}`).toEqual([]);
      }
    });
  });
});
