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

import { bumpStanding, leadershipCommand, leadershipControl, physicalControl, villageControl } from '../src/grand/control';

/** A realm, one of its land provinces next to its capital, and the village there. */
function setup() {
  const w = fresh();
  const n = w.nations.find((x) => w.provinces.filter((p) => p.owner === x.id).length >= 3)!;
  const p = w.provinces.find((q) => q.owner === n.id && q.id !== n.capital)!;
  return { w, n, p, v: w.villages![p.id]!, key: nKey(n.id) };
}

describe('dual control (phase 2)', () => {
  it('physical and leadership control are separate scores for each owner', () => {
    const { w, v, key, p } = setup();
    const before = villageControl(w, v, key);
    expect(before.physical).toBeGreaterThan(0);
    // A garrison raises hard power but does not buy love.
    v.garrison[key] = 500;
    const garrisoned = villageControl(w, v, key);
    expect(garrisoned.physical).toBeGreaterThan(before.physical);
    expect(garrisoned.leadership).toBe(before.leadership);
    // A hostile leadership stays hostile under the guns.
    bumpStanding(w, v, key, { opinion: -90, trust: -90, respect: -90 });
    const sour = villageControl(w, v, key);
    expect(sour.leadership).toBeLessThan(25);
    expect(sour.physical).toBe(garrisoned.physical);
    // A rival's army in the village cuts into the holder's hard power.
    const other = w.nations.find((x) => x.id !== p.owner)!;
    v.garrison[nKey(other.id)] = 500;
    expect(physicalControl(w, v, key)).toBeLessThan(garrisoned.physical);
    expect(physicalControl(w, v, nKey(other.id))).toBeGreaterThan(0);
  });

  it('works for any owner key, including a person', () => {
    const { w, v } = setup();
    const ruler = w.characters.find((c) => c.alive && c.nation !== null && c.rank !== 'ruler')!;
    const c = villageControl(w, v, `c${ruler.id}`);
    expect(c.physical).toBe(0);
    expect(c.leadership).toBeGreaterThan(0);
  });

  it('a hostile village adds unrest to its province', () => {
    const calm = setup();
    const angry = setup();
    bumpStanding(angry.w, angry.v, angry.key, { opinion: -100, trust: -100, respect: -100 });
    angry.v.defiance = 80;
    runGrandDays(calm.w, 30);
    runGrandDays(angry.w, 30);
    expect(angry.w.provinces[angry.p.id]!.unrest).toBeGreaterThan(calm.w.provinces[calm.p.id]!.unrest);
  });

  it('leadership diplomacy: gifts win leaders; a backed figure can be installed', () => {
    const { w, n, v, key } = setup();
    n.treasury = 1000;
    n.authority = 100;
    const before = leadershipControl(w, v, key);
    expect(leadershipCommand(w, n.ruler, v.id, 'gift', 40).ok).toBe(true);
    expect(leadershipControl(w, v, key)).toBeGreaterThan(before);
    // Cooldown stops spamming.
    expect(leadershipCommand(w, n.ruler, v.id, 'gift', 40).ok).toBe(false);
    w.day += 100;
    expect(leadershipCommand(w, n.ruler, v.id, 'install').ok).toBe(false); // nobody backed yet
    expect(leadershipCommand(w, n.ruler, v.id, 'sponsor').ok).toBe(true);
    expect(v.notables[0]!.backer).toBe(key);
    // Tries until it takes (it can fail and then costs goodwill): the notable must end up leading.
    for (let i = 0; i < 12 && v.backer !== key; i++) {
      w.day += 100;
      n.treasury = 1000;
      n.authority = 100;
      if (!v.notables.length) leadershipCommand(w, n.ruler, v.id, 'sponsor');
      else leadershipCommand(w, n.ruler, v.id, 'install');
    }
    expect(v.backer).toBe(key);
    expect(leadershipControl(w, v, key)).toBeGreaterThan(before);
  });

  it('removing a leader needs hard power and angers the village', () => {
    const { w, n, v, key, p } = setup();
    n.treasury = 500;
    n.authority = 100;
    v.garrison[key] = 0;
    // Make the owner's writ weak so physical control is low.
    p.fort = 0;
    const weak = leadershipCommand(w, n.ruler, v.id, 'remove');
    if (physicalControl(w, v, key) < 55) expect(weak.ok).toBe(false);
    v.garrison[key] = 1000;
    const r = leadershipCommand(w, n.ruler, v.id, 'remove');
    expect(r.ok).toBe(true);
    expect(v.fear).toBeGreaterThan(10);
  });
});
