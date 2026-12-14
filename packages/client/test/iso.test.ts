import { describe, expect, it } from 'vitest';
import { diamond, iso, tileOfIso, unIso } from '../src/iso';

describe('isometric projection', () => {
  it('turns tile positions to iso pixels and back', () => {
    for (const [x, y] of [[0, 0], [3, 7], [12.5, 4.25], [-2, 5]] as const) {
      const p = iso(x, y);
      const t = unIso(p.x, p.y);
      expect(t.x).toBeCloseTo(x);
      expect(t.y).toBeCloseTo(y);
    }
    expect(iso(1, 0)).toEqual({ x: 16, y: 16 });
    expect(iso(0, 1)).toEqual({ x: -16, y: 16 });
  });

  it('tile diamonds cover every pixel exactly once, and picking matches what is drawn', () => {
    const hit = new Map<string, number>();
    const owner = new Map<string, string>();
    for (let ty = 0; ty < 4; ty++) {
      for (let tx = 0; tx < 4; tx++) {
        const ctx = {
          fillStyle: '',
          fillRect: (x: number, y: number, w: number) => {
            for (let i = 0; i < w; i++) {
              const k = `${x + i},${y}`;
              hit.set(k, (hit.get(k) ?? 0) + 1);
              owner.set(k, `${tx},${ty}`);
            }
          },
        } as unknown as CanvasRenderingContext2D;
        const c = iso(tx, ty);
        diamond(ctx, c.x, c.y, 16, '#000');
      }
    }
    expect([...hit.values()].every((n) => n === 1)).toBe(true);
    // Every pixel inside the middle tile (1,1)'s diamond picks tile (1,1).
    for (const [k, who] of owner) {
      const [px, py] = k.split(',').map(Number) as [number, number];
      const t = tileOfIso(px + 0.5, py + 0.5);
      expect(`${t.x},${t.y}`).toBe(who);
    }
    // 16 tiles of 256 pixels each.
    expect(hit.size).toBe(16 * 256);
  });
});
