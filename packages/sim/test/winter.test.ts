import { describe, expect, it } from 'vitest';
import { carryCapacityFor } from '../src/growth';
import { calm, newWorld, runDays } from './helpers';

describe('end of winter report', () => {
  it('is written when spring starts, not before', () => {
    const w = newWorld(5, 1, calm);
    const r = w.realms[0]!;
    runDays(w, 119);
    expect(r.winterReport).toBeUndefined();
    runDays(w, 2);
    expect(r.winterReport?.year).toBe(1);
    expect(r.winterReport?.id).toBe(120);
    expect(r.winterStart).toBeUndefined();
  });
});

describe('baskets', () => {
  it('double what a food carrier takes per trip once studied, not other goods', () => {
    const w = newWorld(5, 1, calm);
    const r = w.realms[0]!;
    expect(carryCapacityFor(w, r, 'grain')).toBe(1);
    r.research.done.push('baskets');
    expect(carryCapacityFor(w, r, 'grain')).toBe(2);
    expect(carryCapacityFor(w, r, 'wood')).toBe(1);
  });
});
