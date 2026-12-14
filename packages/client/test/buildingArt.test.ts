import { describe, expect, it } from 'vitest';
import { hasBuildingArt, shrinkPixels } from '../src/buildingArt';

describe('building art', () => {
  it('has the owner pictures for mine, quarry and woodcutter only', () => {
    expect(['mine', 'quarry', 'woodcutter'].every(hasBuildingArt)).toBe(true);
    expect(hasBuildingArt('farm')).toBe(false);
  });

  it('shrinks by whole blocks: average of solid pixels, clear when mostly clear', () => {
    // 4 x 2 picture, shrink 2: left block all red, right block one blue pixel (mostly clear).
    const px = (r: number, g: number, b: number, a: number) => [r, g, b, a];
    const src = new Uint8ClampedArray([
      ...px(200, 0, 0, 255), ...px(100, 0, 0, 255), ...px(0, 0, 255, 255), ...px(0, 0, 0, 0),
      ...px(200, 0, 0, 255), ...px(100, 0, 0, 255), ...px(0, 0, 0, 0), ...px(0, 0, 0, 0),
    ]);
    const s = shrinkPixels(src, 4, 2, 2);
    expect([s.w, s.h]).toEqual([2, 1]);
    expect([...s.data]).toEqual([150, 0, 0, 255, 0, 0, 0, 0]);
  });
});
