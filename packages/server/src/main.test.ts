import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '@game/sim';
import { PROTOCOL_VERSION } from '@game/shared';

describe('server wiring', () => {
  it('can import both shared and sim packages', () => {
    expect(PROTOCOL_VERSION).toBe(1);
    expect(DEFAULT_CONFIG.time.ticksPerSecond).toBe(10);
  });
});
