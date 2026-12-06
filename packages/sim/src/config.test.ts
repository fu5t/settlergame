import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from './index';

describe('sim config', () => {
  it('matches the starting values in the brief', () => {
    expect(DEFAULT_CONFIG.time.ticksPerDay).toBe(600);
    expect(DEFAULT_CONFIG.map.width).toBe(64);
    expect(DEFAULT_CONFIG.start).toEqual({ villagers: 20, food: 40, wood: 30, stone: 10 });
  });
  it('is plain JSON (so worlds can be saved and restored exactly)', () => {
    expect(JSON.parse(JSON.stringify(DEFAULT_CONFIG))).toEqual(DEFAULT_CONFIG);
  });
});
