import { describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION, Terrain } from './index';

describe('shared', () => {
  it('exposes a protocol version', () => {
    expect(PROTOCOL_VERSION).toBeGreaterThanOrEqual(1);
  });
  it('has four terrain codes', () => {
    expect(Object.keys(Terrain)).toEqual(['Grass', 'Forest', 'Rock', 'Water']);
  });
});
