// Village layer: one unified village per province, the same monthly loop everywhere.
import { describe, expect, it } from 'vitest';
import { defaultGrandConfig } from '../src/grand/config';
import { runGrandDays } from '../src/grand/tick';
import { createGrandWorld, restoreGrand, serializeGrand } from '../src/grand/world';
import { holderKey, leaderOf, nKey } from '../src/grand/village';

const fresh = () => createGrandWorld(11, defaultGrandConfig());

describe('villages (phase 1: unified state and loop)', () => {
  it('every province has a village with sane numbers', () => {
    const w = fresh();
    expect(w.villages!.length).toBe(w.provinces.length);
    for (const p of w.provinces.filter((q) => !q.sea)) {
      const v = w.villages![p.id]!;
      expect(v.id).toBe(p.id);
      expect(v.pop).toBeGreaterThan(0);
      expect(v.holder).toBe(holderKey(p));
    }
  });

  it('runs for years without breaking, and stays the same for the same seed', () => {
    const a = fresh();
    const b = fresh();
    runGrandDays(a, 360 * 3);
    runGrandDays(b, 360 * 3);
    expect(serializeGrand(a)).toBe(serializeGrand(b));
    for (const v of a.villages!) {
      expect(Number.isFinite(v.pop) && Number.isFinite(v.wealth) && Number.isFinite(v.food)).toBe(true);
      expect(v.food).toBeGreaterThanOrEqual(0);
      expect(v.food).toBeLessThanOrEqual(100);
    }
  });

  it('old saves without villages get them on load', () => {
    const w = fresh();
    const old = JSON.parse(serializeGrand(w)) as Record<string, unknown>;
    delete old.villages;
    const back = restoreGrand(JSON.stringify(old));
    expect(back.villages!.length).toBe(back.provinces.length);
    runGrandDays(back, 60);
  });

  it('a village that changes hands remembers being taken', () => {
    const w = fresh();
    const p = w.provinces.find((q) => !q.sea && q.owner !== null)!;
    const to = w.nations.find((n) => n.id !== p.owner)!.id;
    p.owner = to;
    p.controller = null;
    runGrandDays(w, 30);
    const v = w.villages![p.id]!;
    expect(v.holder).toBe(nKey(to));
    expect(v.standing[nKey(to)]!.opinion).toBeLessThan(0);
  });

  it('when the leader dies a successor takes over and goodwill is partly forgotten', () => {
    const w = fresh();
    const p = w.provinces.find((q) => !q.sea && q.owner !== null)!;
    const v = w.villages![p.id]!;
    const old = leaderOf(w, v);
    v.standing[nKey(p.owner!)] = { opinion: 60, trust: 60, respect: 0 };
    old.alive = false;
    runGrandDays(w, 30);
    expect(v.leader).not.toBe(old.id);
    expect(v.standing[nKey(p.owner!)]!.opinion).toBeLessThan(60);
  });
});
