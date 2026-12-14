import { describe, expect, it } from 'vitest';
import { defaultConfig } from '@game/sim';
import { hasBuildingArt, paintBanners, shrinkPixels } from '../src/buildingArt';

describe('building art', () => {
  it('has a picture for every building type (roads are drawn as ground)', () => {
    const types = Object.keys(defaultConfig().buildings).filter((t) => t !== 'road');
    expect(types.filter((t) => !hasBuildingArt(t))).toEqual([]);
    expect(hasBuildingArt('nothing')).toBe(false);
  });

  it('paints banner cloth in the realm colour and leaves the rest', () => {
    const d = new Uint8ClampedArray([255, 0, 255, 255, 170, 0, 170, 255, 120, 80, 40, 255]);
    paintBanners(d, [0, 100, 200]);
    expect([...d]).toEqual([0, 100, 200, 255, 0, 66, 132, 255, 120, 80, 40, 255]);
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
