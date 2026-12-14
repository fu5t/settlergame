import { describe, expect, it } from 'vitest';
import { facingOf, personKindOf, sheetOf, villageLeaders } from '../src/peopleArt';
import { groundMiddle } from '../src/treeArt';

describe('people art', () => {
  it('faces the way they walk (sheet order as seen: front, down-right, right, up-right, back, up-left, left, down-left)', () => {
    expect(facingOf(1, 1)).toBe(0); // straight down the screen
    expect(facingOf(1, 0)).toBe(1); // down-right
    expect(facingOf(1, -1)).toBe(2); // right: the owner's frame 2 looks right
    expect(facingOf(0, -1)).toBe(3); // up-right
    expect(facingOf(-1, -1)).toBe(4); // up
    expect(facingOf(-1, 0)).toBe(5); // up-left
    expect(facingOf(-1, 1)).toBe(6); // left
    expect(facingOf(0, 1)).toBe(7); // down-left
  });

  it('farmers wear Farmer art, the leader VillageLeader art, others the base', () => {
    expect(personKindOf('food', false)).toBe('farmer');
    expect(personKindOf('herding', false)).toBe('farmer');
    expect(personKindOf('wood', false)).toBe('base');
    expect(personKindOf(null, false)).toBe('base');
    expect(personKindOf('food', true)).toBe('leader');
    expect(sheetOf('farmer', true, 4)).toBe(sheetOf('farmer', true, 4));
    expect(sheetOf('farmer', true, 0)).not.toBe(sheetOf('farmer', false, 0));
  });

  it('each village leader is its eldest non-soldier', () => {
    const ids = villageLeaders([
      { id: 1, realmId: 1, role: 'guard', born: -900 },
      { id: 2, realmId: 1, role: 'wood', born: -500 },
      { id: 3, realmId: 1, role: 'food', born: -700 },
      { id: 4, realmId: 2, role: null },
      { id: 5, realmId: 2, role: null },
    ]);
    expect([...ids].sort()).toEqual([3, 4]);
  });
});

describe('pine art', () => {
  it('finds the middle of a ground diamond', () => {
    // A 9 x 5 diamond: widest row 2, bottom tip row 4.
    const w = 9, h = 5;
    const d = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (Math.abs(x - 4) / 4.5 + Math.abs(y - 2) / 2.5 <= 1) d[(y * w + x) * 4 + 3] = 255;
    expect(groundMiddle(d, w, h)).toEqual({ x: 4.5, y: 2.75 });
  });
});
