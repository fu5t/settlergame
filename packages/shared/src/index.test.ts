import { describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION, RESOURCE_KINDS } from './index';

describe('shared', () => {
  it('exposes a protocol version', () => {
    expect(PROTOCOL_VERSION).toBeGreaterThanOrEqual(1);
  });
  it('lists the three resources of this slice', () => {
    expect([...RESOURCE_KINDS].sort()).toEqual(['food', 'stone', 'wood']);
  });
});
