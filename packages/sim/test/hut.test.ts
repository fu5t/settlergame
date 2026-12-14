import { describe, expect, it } from 'vitest';
import { applyCommand, lawCooldownLeft, lawsOf, rationMultiplier, unrestCauses, restoreWorld, serializeWorld, runTicks, villagersOf } from '../src/index';
import { calm, newWorld } from './helpers';

function setup() {
  const w = newWorld(5, 1, calm);
  const r = w.realms[0]!;
  const people = villagersOf(w, r.id);
  return { w, r, people };
}

describe('Village people: traits and leans', () => {
  it('gives every villager traits and a lean, the same for the same seed', () => {
    const a = setup();
    const b = setup();
    expect(a.people.length).toBeGreaterThan(0);
    for (const v of a.people) {
      expect(v.traits!.length).toBeGreaterThan(0);
      expect(Object.keys(v.lean!).length).toBe(4);
    }
    expect(a.people.map((v) => v.traits)).toEqual(b.people.map((v) => v.traits));
  });

  it('old saves without traits get them on load', () => {
    const { w } = setup();
    const copy = JSON.parse(serializeWorld(w));
    for (const v of copy.villagers) {
      delete v.traits;
      delete v.lean;
    }
    const back = restoreWorld(JSON.stringify(copy));
    expect(back.villagers.every((v) => v.traits && v.lean)).toBe(true);
    expect(back.villagers.map((v) => v.traits)).toEqual(w.villagers.map((v) => v.traits));
  });
});

describe('Village laws', () => {
  it('a law changes its numbers, calms or angers by faction, and holds a cooldown', () => {
    const { w, r } = setup();
    const actor = r.owner;
    const eat0 = rationMultiplier(w, r);
    const res = applyCommand(w, { type: 'SetLaw', actor, realmId: r.id, law: 'fairShares', on: true });
    expect(res.ok).toBe(true);
    expect(rationMultiplier(w, r)).toBeCloseTo(eat0 * 0.9);
    // cooldown: cannot repeal at once
    expect(applyCommand(w, { type: 'SetLaw', actor, realmId: r.id, law: 'fairShares', on: false }).ok).toBe(false);
    // exclusive laws
    applyCommand(w, { type: 'SetLaw', actor, realmId: r.id, law: 'commonGranary', on: true });
    expect(applyCommand(w, { type: 'SetLaw', actor, realmId: r.id, law: 'privatePlots', on: true }).ok).toBe(false);
    expect(applyCommand(w, { type: 'SetLaw', actor, realmId: r.id, law: 'nope', on: true }).ok).toBe(false);
    // a faction that loves a law makes the village calmer than one that hates it
    r.laws = [];
    const base = unrestCauses(w, r, false).laws!;
    r.laws = ['restDays'];
    const calmer = unrestCauses(w, r, false).laws!;
    expect(calmer).toBeLessThan(base);
    // after the cooldown it can change; old saves (no laws field) load
    runTicks(w, w.config.time.ticksPerDay * (w.config.laws.cooldownDays + 1));
    expect(lawCooldownLeft(w, r, 'fairShares')).toBe(0);
    delete (r as { laws?: string[] }).laws;
    const back = restoreWorld(serializeWorld(w));
    expect(lawsOf(back.realms[0]!)).toEqual([]);
  });
});
