import { describe, expect, it } from 'vitest';
import { pickFollowUp, pickWeight } from '../src/chains';
import { chooseEvent, openEvent } from '../src/events';
import { newWorld } from './helpers';

describe('dynamic follow-up pools (village view)', () => {
  it('weights read unrest, guards, stores, flags and season', () => {
    const w = newWorld();
    const r = w.realms[0]!;
    r.unrest = 0;
    const base = pickWeight(w, r, { event: 'x', weight: 0.2, perUnrest: 0.05 });
    r.unrest = 10;
    expect(pickWeight(w, r, { event: 'x', weight: 0.2, perUnrest: 0.05 })).toBeGreaterThan(base);
    expect(pickWeight(w, r, { event: 'x', weight: 1, flags: ['nope'] })).toBe(0);
    r.flags.good = 0;
    expect(pickWeight(w, r, { event: 'x', weight: 0.1, flagBonus: { good: 0.5 } })).toBeCloseTo(0.6);
    r.stock.grain = 200;
    expect(pickWeight(w, r, { event: 'x', weight: 0, perStock: { grain: 0.5 } })).toBeCloseTo(1);
  });

  it('picks only from the pool, or ends the story', () => {
    const w = newWorld();
    const r = w.realms[0]!;
    const seen = new Set<string | null>();
    for (let i = 0; i < 60; i++) seen.add(pickFollowUp(w, r, [{ event: 'a', weight: 1 }, { event: '', weight: 1 }]));
    expect([...seen].every((x) => x === 'a' || x === null)).toBe(true);
    expect(pickFollowUp(w, r, [{ event: 'a', weight: 0 }])).toBeNull();
  });

  it('choosing "Feed them" queues a follow-up from the pool (or none)', () => {
    const w = newWorld();
    const r = w.realms[0]!;
    r.stock.grain = 500;
    r.stock.coin = 500;
    openEvent(w, r, 'hungry_strangers');
    const uid = r.events[0]!.uid;
    expect(chooseEvent(w, r, uid, 0)).toBeNull();
    for (const s of r.scheduled) expect(['strangers_settle', 'strangers_thieves']).toContain(s.event);
  });
});
