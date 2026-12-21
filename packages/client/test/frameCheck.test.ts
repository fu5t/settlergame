import { describe, expect, it } from 'vitest';
import { checkFrame, type CheckName, type CheckOpts, type Img, markFailures } from '../src/frameCheck';

// A synthetic stand-in for a dressed facing (32 x 70, same rows as the owner's base): head, neck, torso with an
// arm each side, hips, two legs, two feet; every part shaded in blocks, a 1-px dark outline all round.
const RW = 32, RH = 70, FW = 72, FH = 96, OX = 20, OY = 22;
type C = [number, number, number];
const HAIR: C = [90, 56, 30], SKIN: C = [230, 180, 140], CLOTH: C = [130, 120, 108], LEGS: C = [100, 88, 76], BOOT: C = [84, 60, 44];
const INKC: C = [10, 8, 12];

function partAt(x: number, y: number, hairFace = false): C | null {
  const inX = (a: number, b: number): boolean => x >= a && x <= b;
  if (y >= 8 && y <= 17 && inX(12, 19)) return hairFace || y < 11 ? HAIR : SKIN;
  if (y === 18 && inX(14, 17)) return SKIN;
  if (y >= 19 && y <= 38 && (inX(6, 9) || inX(22, 25))) return y >= 35 ? SKIN : CLOTH;
  if (y >= 19 && y <= 34 && inX(10, 21)) return CLOTH;
  if (y >= 35 && y <= 44 && inX(10, 21)) return LEGS;
  if (y >= 45 && y <= 58 && (inX(10, 14) || inX(17, 21))) return LEGS;
  if (y >= 59 && y <= 67 && (inX(8, 14) || inX(17, 23))) return BOOT;
  return null;
}
const shade = (c: C, x: number, y: number): C => {
  const k = ((x >> 2) % 3) + ((y >> 3) % 2);
  return c.map((v) => Math.round(v * (1 - 0.08 * k))) as C;
};

function figure(hairFace = false): Img {
  const data = new Uint8ClampedArray(RW * RH * 4);
  const on = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < RW && y < RH && partAt(x, y) !== null;
  for (let y = 0; y < RH; y++) for (let x = 0; x < RW; x++) {
    const p = partAt(x, y, hairFace);
    if (!p) continue;
    const edge = !on(x - 1, y) || !on(x + 1, y) || !on(x, y - 1) || !on(x, y + 1);
    data.set([...(edge ? INKC : shade(p, x, y)), 255], (y * RW + x) * 4);
  }
  return { w: RW, h: RH, data };
}
const REF = figure();

/** The reference placed into a posed-size frame (optionally moved), plus a pixel editor in reference coords. */
function frameOf(ref: Img = REF, dx = 0, dy = 0): Img & { set: (x: number, y: number, c: C | null) => void; get: (x: number, y: number) => C | null } {
  const data = new Uint8ClampedArray(FW * FH * 4);
  for (let y = 0; y < ref.h; y++) for (let x = 0; x < ref.w; x++) {
    const s = (y * ref.w + x) * 4;
    if (ref.data[s + 3]) data.set(ref.data.subarray(s, s + 4), ((OY + y + dy) * FW + OX + x + dx) * 4);
  }
  return {
    w: FW, h: FH, data,
    set(x, y, c) { data.set(c ? [...c, 255] : [0, 0, 0, 0], ((OY + y) * FW + OX + x) * 4); },
    get(x, y) { const i = ((OY + y) * FW + OX + x) * 4; return data[i + 3] ? [data[i]!, data[i + 1]!, data[i + 2]!] : null; },
  };
}
const OPTS: CheckOpts = { ox: OX, oy: OY };
const checks = (f: Img, opts: CheckOpts = OPTS): CheckName[] => [...new Set(checkFrame(f, REF, opts).failures.map((x) => x.check))];

describe('frame checker', () => {
  it('passes the unchanged drawing, and the drawing moved as a whole', () => {
    const r = checkFrame(frameOf(), REF, OPTS);
    expect(r.failures).toEqual([]);
    expect(r.pass).toBe(true);
    expect(r.score).toBe(100);
    expect(r.metrics.components).toBe(1);
    expect(checkFrame(frameOf(REF, 1, 1), REF, OPTS).failures).toEqual([]);
    expect(checkFrame(frameOf(REF, -2, 0), REF, OPTS).failures).toEqual([]);
  });

  it('flags colours that are not in the drawing (unless allowed)', () => {
    const f = frameOf();
    for (let y = 20; y <= 33; y++) for (let x = 11; x <= 20; x++) f.set(x, y, [255, 0, 255]);
    const r = checkFrame(f, REF, OPTS);
    expect(r.failures.map((x) => x.check)).toContain('offModel');
    expect(r.failures.find((x) => x.check === 'offModel')!.px.length).toBeGreaterThan(50);
    expect(checks(f, { ...OPTS, extraColours: [[255, 0, 255]] })).not.toContain('offModel');
    // Darkened palette colours only count when asked for.
    const g = frameOf();
    for (let y = 20; y <= 33; y++) for (let x = 11; x <= 20; x++) g.set(x, y, CLOTH.map((v) => Math.round(v * 0.8)) as C);
    expect(checks(g)).toContain('offModel');
    expect(checks(g, { ...OPTS, shadeScales: [0.8] })).not.toContain('offModel');
  });

  it('flags invented pixels: drawing colours in places no shift explains', () => {
    const f = frameOf();
    for (let y = 36; y <= 43; y++) for (let x = 11; x <= 20; x++) f.set(x, y, shade(SKIN, x, y));
    const r = checkFrame(f, REF, OPTS);
    const inv = r.failures.find((x) => x.check === 'invented');
    expect(inv?.band).toBe('hips');
    expect(r.failures.map((x) => x.check)).not.toContain('offModel');
  });

  it('flags floating pieces', () => {
    const f = frameOf();
    f.set(-10, 30, INKC); f.set(-10, 31, INKC); f.set(-9, 30, SKIN);
    expect(checks(f)).toContain('components');
  });

  it('flags a head shifted sideways from the neck', () => {
    const f = frameOf();
    for (let y = 8; y <= 17; y++) {
      const row = Array.from({ length: RW }, (_, x) => f.get(x, y));
      for (let x = 0; x < RW; x++) f.set(x, y, null);
      for (let x = 0; x < RW - 2; x++) if (row[x]) f.set(x + 2, y, row[x]!);
    }
    const r = checkFrame(f, REF, OPTS);
    expect(r.failures.map((x) => x.check)).toContain('neck');
    expect(Math.abs(r.metrics.neckDx!)).toBeGreaterThan(1);
  });

  it('flags a head lifted off the neck', () => {
    const f = frameOf();
    for (let y = 5; y <= 17; y++) for (let x = 0; x < RW; x++) f.set(x, y, y <= 14 ? REF_AT(x, y + 3) : null);
    const r = checkFrame(f, REF, OPTS);
    expect(r.failures.some((x) => x.check === 'neck' && x.msg.includes('not joined'))).toBe(true);
    expect(r.failures.map((x) => x.check)).toContain('components');
  });

  it('flags feet not joined at the ankle', () => {
    const f = frameOf();
    for (let x = 0; x < RW; x++) f.set(x, 58, null);
    expect(checks(f)).toContain('ankle');
  });

  it('flags a flat one-colour backside (shading lost)', () => {
    const f = frameOf();
    for (let y = 36; y <= 43; y++) for (let x = 11; x <= 20; x++) f.set(x, y, LEGS);
    const r = checkFrame(f, REF, OPTS);
    expect(r.failures.some((x) => x.check === 'shading' && x.band === 'hips')).toBe(true);
  });

  it('flags outlines thicker than one pixel', () => {
    const f = frameOf();
    for (let y = 46; y <= 57; y++) { f.set(11, y, INKC); f.set(13, y, INKC); }
    expect(checks(f)).toContain('outline');
  });

  it('flags noisy hands (scattered pixels of unrelated colours)', () => {
    const f = frameOf();
    const junk: C[] = [[20, 200, 40], [240, 240, 30], [40, 60, 230], [250, 120, 200], [20, 200, 40], [240, 240, 30]];
    [[7, 29], [8, 31], [7, 33], [8, 35], [7, 37], [8, 30]].forEach(([x, y], i) => f.set(x!, y!, junk[i]!));
    const zones = [{ name: 'handL', frame: [OX + 6, OY + 28, OX + 9, OY + 38] as [number, number, number, number], ref: [6, 28, 9, 38] as [number, number, number, number] }];
    const r = checkFrame(f, REF, { ...OPTS, zones, extraColours: junk });
    expect(r.failures.some((x) => x.check === 'noise' && x.msg.startsWith('handL'))).toBe(true);
  });

  it('flags a missing arm', () => {
    const f = frameOf();
    for (let y = 19; y <= 38; y++) for (let x = 6; x <= 9; x++) f.set(x, y, null);
    const r = checkFrame(f, REF, OPTS);
    expect(r.failures.some((x) => x.check === 'limbMissing' && x.msg.startsWith('left'))).toBe(true);
  });

  it('flags a head that belongs to another facing', () => {
    const other = figure(true);
    const f = frameOf(other);
    const opts = { ...OPTS, heads: [REF, other], facing: 0 };
    expect(checks(f, opts)).toContain('headTurn');
    expect(checks(frameOf(), opts)).not.toContain('headTurn');
  });

  it('leaves masked tool pixels out', () => {
    const f = frameOf();
    const mask = new Uint8Array(FW * FH);
    for (let x = 26; x <= 45; x++) { f.set(x, 37, [200, 0, 200]); mask[(OY + 37) * FW + OX + x] = 1; }
    expect(checks(f)).toContain('offModel');
    expect(checkFrame(f, REF, { ...OPTS, mask }).failures).toEqual([]);
  });

  it('marks failures in red', () => {
    const f = frameOf();
    for (let y = 19; y <= 38; y++) for (let x = 6; x <= 9; x++) f.set(x, y, null);
    const r = checkFrame(f, REF, OPTS);
    const m = markFailures(f, r);
    const [x, y] = r.failures[0]!.px[0]!;
    expect([...m.data.subarray((y * FW + x) * 4, (y * FW + x) * 4 + 4)]).toEqual([255, 0, 0, 255]);
    expect(r.score).toBeLessThan(100);
  });
});

function REF_AT(x: number, y: number): C | null {
  const i = (y * RW + x) * 4;
  return REF.data[i + 3] ? [REF.data[i]!, REF.data[i + 1]!, REF.data[i + 2]!] : null;
}
