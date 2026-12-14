import { describe, expect, it } from 'vitest';
import { classify, CLOTH, dressFrame, FH, FW, HAIR, hexRgb, OUTLINE, ROW, shrinkPerson, SKIN } from '../src/peopleKit';
import { bodyOf, soldierOutfit, workerOutfit } from '../src/peopleLooks';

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
