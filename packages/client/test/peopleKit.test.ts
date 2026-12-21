import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { classify, CLOTH, dressFrame, dressRaw, FH, FW, HAIR, hairMask, hexRgb, OUTLINE, type Outfit, RAW_TOP, ROW, shrinkPerson, SKIN } from '../src/peopleKit';
import { banditOutfit, bodyOf, soldierOutfit, workerOutfit } from '../src/peopleLooks';

/** A tiny stand-in sheet: 8 facings of a block figure in the base's colours (skin, hair, grey shorts, outline). */
function sheet(): Uint8ClampedArray {
  const px = new Uint8ClampedArray(256 * 64 * 4);
  const put = (x: number, y: number, c: [number, number, number]) => {
    const i = (y * 256 + x) * 4;
    px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = 255;
  };
  for (let f = 0; f < 8; f++) {
    for (let y = 2; y <= 61; y++) {
      for (let x = 10; x <= 21; x++) {
        const edge = x === 10 || x === 21 || y === 2 || y === 61;
        const c: [number, number, number] = edge ? [0, 0, 1] : y <= 5 ? [0xca, 0x5b, 0x2c] : y >= ROW.waist && y < ROW.crotch ? [0x77, 0x82, 0x85] : [0xe0, 0x63, 0x42];
        put(f * 32 + x, y, c);
      }
    }
  }
  return px;
}
const at = (px: Uint8ClampedArray, x: number, y: number) => [px[(y * FW + x) * 4]!, px[(y * FW + x) * 4 + 1]!, px[(y * FW + x) * 4 + 2]!, px[(y * FW + x) * 4 + 3]!];

describe('dressing the character base', () => {
  it('reads outline, hair, skin and cloth from the base colours', () => {
    expect(classify(0, 0, 1, 255, 20, false)).toBe(OUTLINE);
    expect(classify(0xca, 0x5b, 0x2c, 255, 4, false)).toBe(HAIR);
    expect(classify(0xf9, 0xaf, 0x7a, 255, 4, false)).toBe(SKIN); // a lit forehead is skin
    expect(classify(0xe0, 0x63, 0x42, 255, 30, false)).toBe(SKIN);
    expect(classify(0x77, 0x82, 0x85, 255, 30, false)).toBe(CLOTH);
  });

  it('puts a tunic on the body, keeps feet on the bottom row and the frame size fixed', () => {
    const src = sheet();
    const plain = dressFrame(src, 256, 0, { skin: '#e06342', hair: '#ca5b2c' }, false);
    const dressed = dressFrame(src, 256, 0, { skin: '#e06342', hair: '#ca5b2c', top: '#2040c0', legs: '#403020' }, false);
    expect(plain.length).toBe(FW * FH * 4);
    // Chest: blue tunic instead of skin.
    const chest = at(dressed, 16, FH - 64 + 20);
    expect(chest[2]!).toBeGreaterThan(chest[0]!);
    // Feet still end on the same row in both.
    const lastSolid = (px: Uint8ClampedArray) => { let r = -1; for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) if (px[(y * FW + x) * 4 + 3]! > 0) r = y; return r; };
    expect(lastSolid(dressed)).toBe(lastSolid(plain));
  });

  it('makes short peoples shorter and tall ones taller, feet staying put', () => {
    const src = sheet();
    const top = (px: Uint8ClampedArray) => { for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) if (px[(y * FW + x) * 4 + 3]! > 0) return y; return -1; };
    const base = top(dressFrame(src, 256, 0, { skin: '#e06342', hair: '#ca5b2c' }, false));
    expect(top(dressFrame(src, 256, 0, { skin: '#e06342', hair: '#ca5b2c', height: -6 }, false))).toBe(base + 6);
    expect(top(dressFrame(src, 256, 0, { skin: '#e06342', hair: '#ca5b2c', height: 3 }, false))).toBe(base - 3);
  });

  it('recolours skin to the people (an orc is green)', () => {
    const px = dressFrame(sheet(), 256, 0, { skin: '#6a8a4a', hair: '#1a1a14' }, false);
    const c = at(px, 16, FH - 64 + 20);
    expect(c[1]!).toBeGreaterThan(c[0]!);
  });

  it('dresses soldiers in the realm colour by age, and workers by job', () => {
    const b = bodyOf(undefined, undefined, 3, false);
    expect(soldierOutfit(b, 0, 'mail', '#b03030').tabard).toBe('#b03030');
    expect(soldierOutfit(b, 2, '', '#b03030').hat?.kind).toBe('shako');
    expect(workerOutfit(b, 'scholar', false).robe).toBe(true);
    expect(workerOutfit(b, null, true).robe).toBe(true); // women wear a skirt
    expect(hexRgb('#ff8000')).toEqual([255, 128, 0]);
  });
});

describe('shrinking a person', () => {
  it('keeps real colours (no blending) and puts a one-pixel outline round the figure', () => {
    // 4 x 4 art pixels: a 2 x 2 block of two colours, the rest solid red.
    const w = 4, h = 4;
    const src = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) src.set([200, 40, 40, 255], i * 4);
    src.set([40, 200, 40, 255], 0);
    src.set([40, 200, 40, 255], 4);
    const s = shrinkPerson(src, w, h, 2);
    expect(s.w).toBe(4);
    expect(s.h).toBe(2);
    const at = (x: number, y: number): number[] => Array.from(s.data.slice((y * s.w + x) * 4, (y * s.w + x) * 4 + 3));
    const top = at(1, 0);
    expect([[40, 200, 40], [200, 40, 40]]).toContainEqual(top); // one of its own colours, not a mix
    expect(at(2, 1)).toEqual([200, 40, 40]);
    expect(at(0, 0)).toEqual([38, 24, 20]); // the outline
  });
});

/** Read one of the owner's sheets (8-bit RGBA PNG, not interlaced) into RGBA pixels. */
function loadSheet(name: string): { px: Uint8ClampedArray; w: number } {
  const buf = readFileSync(join(__dirname, '../src/art/people', `${name}.png`));
  let p = 8, w = 0, h = 0;
  const idat: Buffer[] = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('ascii', p + 4, p + 8);
    const data = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4);
      if (data[8] !== 8 || data[9] !== 6 || data[12] !== 0) throw new Error(`${name}: expected 8-bit RGBA, not interlaced`);
    } else if (type === 'IDAT') idat.push(data);
    p += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const px = new Uint8ClampedArray(w * h * 4), st = w * 4;
  for (let y = 0; y < h; y++) {
    const f = raw[y * (st + 1)]!;
    for (let x = 0; x < st; x++) {
      const v = raw[y * (st + 1) + 1 + x]!;
      const a = x >= 4 ? px[y * st + x - 4]! : 0, b = y > 0 ? px[(y - 1) * st + x]! : 0, c = x >= 4 && y > 0 ? px[(y - 1) * st + x - 4]! : 0;
      const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
      const pred = f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : f === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? b : c) : 0;
      px[y * st + x] = (v + pred) & 255;
    }
  }
  return { px, w };
}

const lumOf = (p: ArrayLike<number>, i: number): number => 0.299 * p[i]! + 0.587 * p[i + 1]! + 0.114 * p[i + 2]!;
const spread = (v: number[], lo: number, hi: number): number => { const s = [...v].sort((a, b) => a - b); return s[Math.floor((s.length - 1) * hi)]! - s[Math.floor((s.length - 1) * lo)]!; };

describe("dressing the owner's base sheets", () => {
  const sheets = { m: loadSheet('base_m'), f: loadSheet('base_f') };

  it('finds hair on the head in every facing of both sexes, and only on the head', () => {
    for (const { px, w } of Object.values(sheets)) {
      for (let f = 0; f < 8; f++) {
        const m = hairMask(px, w, f, false);
        let n = 0, low = 0;
        for (let i = 0; i < m.length; i++) if (m[i]) { n++; if (i / 32 > ROW.neck + 1) low++; }
        expect(n).toBeGreaterThan(12);
        expect(low).toBe(0);
      }
    }
  });

  it('recolours hair keeping its shading: every shade stays distinct, 70% of its light-to-dark range kept', () => {
    for (const { px, w } of Object.values(sheets)) {
      for (const hair of ['#3a2a1a', '#1a1a14', '#d8b060', '#e8e0c8', '#6b8a4a']) {
        for (let f = 0; f < 8; f++) {
          const m = hairMask(px, w, f, false);
          const d = dressRaw(px, w, f, { skin: '#e4b896', hair }, false);
          const bl: number[] = [], dl: number[] = [], bc = new Set<string>(), dc = new Set<string>();
          for (let y = 0; y < 64; y++) for (let x = 0; x < 32; x++) {
            if (!m[y * 32 + x]) continue;
            const si = (y * w + f * 32 + x) * 4, di = ((y + RAW_TOP) * 32 + x) * 4;
            bl.push(lumOf(px, si)); dl.push(lumOf(d, di));
            bc.add(`${px[si]},${px[si + 1]},${px[si + 2]}`); dc.add(`${d[di]},${d[di + 1]},${d[di + 2]}`);
            expect(lumOf(d, di)).toBeGreaterThanOrEqual(34); // never mistaken for the outline
          }
          expect(dc.size / bc.size).toBeGreaterThanOrEqual(0.7);
          expect(spread(dl, 0, 1) / spread(bl, 0, 1)).toBeGreaterThanOrEqual(0.7);
        }
      }
    }
  });

  it('dresses in cloth, not body paint: a few flat bands that keep the body\'s light and shade', () => {
    const b = bodyOf(undefined, undefined, 3, false);
    for (const [sex, { px, w }] of Object.entries(sheets)) {
      const fem = sex === 'f';
      for (const o of [workerOutfit(b, null, fem), workerOutfit(b, 'baking', fem), banditOutfit(b), soldierOutfit(b, 1, '', '#b03030')]) {
        for (let f = 0; f < 8; f++) {
          const d = dressRaw(px, w, f, o, false);
          // Chest and belly (rows 16-25): the owner's light and shade smoothed over 5 x 5 (skin and cloth each
          // against their own average), against the dressed colours there.
          const solid = (x: number, y: number): boolean => x >= 0 && x < 32 && px[(y * w + f * 32 + x) * 4 + 3]! >= 128 && lumOf(px, (y * w + f * 32 + x) * 4) >= 34;
          const grey = (i: number): boolean => Math.max(px[i]!, px[i + 1]!, px[i + 2]!) - Math.min(px[i]!, px[i + 1]!, px[i + 2]!) < 40;
          const avg = [0, 0], cnt = [0, 0];
          for (let y = ROW.shoulder; y < ROW.crotch; y++) for (let x = 0; x < 32; x++) if (solid(x, y)) { const i = (y * w + f * 32 + x) * 4, k = grey(i) ? 1 : 0; avg[k] += lumOf(px, i); cnt[k]++; }
          const rel = (i: number): number => { const k = grey(i) ? 1 : 0; return lumOf(px, i) - avg[k]! / Math.max(1, cnt[k]!); };
          const base: number[] = [], dressed: number[] = [], cols = new Set<string>();
          for (let y = 16; y <= 25; y++) for (let x = 0; x < 32; x++) {
            if (!solid(x, y)) continue;
            let s = 0, n = 0;
            for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (solid(x + dx, y + dy)) { s += rel(((y + dy) * w + f * 32 + x + dx) * 4); n++; }
            base.push(s / n);
            const di = ((y + RAW_TOP) * 32 + x) * 4;
            dressed.push(lumOf(d, di));
            cols.add(`${d[di]},${d[di + 1]},${d[di + 2]}`);
          }
          expect(cols.size).toBeGreaterThanOrEqual(3); // shading shows
          expect(cols.size).toBeLessThanOrEqual(5); // but no muscles: a few cloth bands
          expect(spread(dressed, 0.1, 0.9) / spread(base, 0.1, 0.9)).toBeGreaterThanOrEqual(0.7);
        }
      }
    }
  });

  it("never moves the owner's silhouette or outline", () => {
    const b = bodyOf(undefined, undefined, 3, false);
    for (const { px, w } of Object.values(sheets)) {
      const outfits: Outfit[] = [{ skin: '#7a9a5a', hair: '#1a1a14' }, workerOutfit(b, 'wood', false), workerOutfit(b, 'sawing', false)];
      for (const o of outfits) {
        for (let f = 0; f < 8; f++) {
          const d = dressRaw(px, w, f, o, false);
          for (let y = 0; y < 64; y++) for (let x = 0; x < 32; x++) {
            const si = (y * w + f * 32 + x) * 4, di = ((y + RAW_TOP) * 32 + x) * 4;
            expect(d[di + 3]! >= 128).toBe(px[si + 3]! >= 128);
            if (px[si + 3]! >= 128 && lumOf(px, si) < 34) expect([d[di], d[di + 1], d[di + 2]]).toEqual([px[si], px[si + 1], px[si + 2]]);
          }
        }
      }
    }
  });

  it('only recolours skin and hair on owner-dressed art (Farmer, VillageLeader)', () => {
    const { px, w } = loadSheet('farmer1_m');
    const d = dressRaw(px, w, 0, { skin: '#7a9a5a', hair: '#1a1a14' }, true);
    let same = 0, n = 0;
    for (let y = ROW.shoulder + 2; y < ROW.ankle; y++) for (let x = 0; x < 32; x++) {
      const si = (y * w + x) * 4, di = ((y + RAW_TOP) * 32 + x) * 4;
      if (px[si + 3]! < 128 || classify(px[si]!, px[si + 1]!, px[si + 2]!, 255, 99, true) === SKIN) continue;
      n++;
      if (d[di] === px[si] && d[di + 1] === px[si + 1] && d[di + 2] === px[si + 2]) same++;
    }
    expect(same).toBe(n);
    expect(n).toBeGreaterThan(200);
  });
});
