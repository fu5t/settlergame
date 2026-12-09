// Background village simulation (daily abstract step) and caravans to neighbours.
import { describe, expect, it } from 'vitest';
import { defaultGrandConfig } from '../src/grand/config';
import { dispatchCommand, dispatchProblem } from '../src/grand/dispatch';
import { runGrandDays } from '../src/grand/tick';
import { villagesDay } from '../src/grand/village';
import { createGrandWorld, restoreGrand, serializeGrand } from '../src/grand/world';

describe('background villages', () => {
  it('drift every day without a month passing, and starving villages shrink', () => {
    const w = createGrandWorld(7, defaultGrandConfig());
    const p = w.provinces.find((q) => !q.sea && w.villages![q.id]!.realmId === null)!;
    const v = w.villages![p.id]!;
    v.food = 10;
    const pop = v.pop;
    w.day = 3;
    villagesDay(w);
    expect(v.food).toBeGreaterThan(10 - 1e-9);
    w.day = 4;
    for (let i = 0; i < 9; i++) { w.day++; villagesDay(w); }
    expect(v.pop).not.toBe(pop);
  });

  it('every day step is deterministic and survives a save', () => {
    const a = createGrandWorld(7, defaultGrandConfig());
    runGrandDays(a, 40);
    const b = restoreGrand(serializeGrand(a));
    runGrandDays(a, 20);
    runGrandDays(b, 20);
    expect(serializeGrand(b)).toBe(serializeGrand(a));
  });

  it('a caravan fills the larder, builds goodwill and has a cooldown', () => {
    const w = createGrandWorld(7, defaultGrandConfig());
    const c = w.characters.find((x) => x.alive && x.nation !== null && w.nations[x.nation!]!.ruler === x.id)!;
    const n = w.nations[c.nation!]!;
    n.treasury = 500;
    const p = w.provinces.find((q) => q.owner === n.id)!;
    const v = w.villages![p.id]!;
    v.food = 20;
    expect(dispatchProblem(w, c.id, p.id)).toBeNull();
    expect(dispatchCommand(w, c.id, p.id).ok).toBe(true);
    expect(v.food).toBeGreaterThan(20);
    expect(n.treasury).toBeLessThan(500);
    expect(dispatchCommand(w, c.id, p.id).ok).toBe(false);
  });
});
