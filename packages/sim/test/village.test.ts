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

import { answerDirective, complianceScore, directiveCommand, sendDirective } from '../src/grand/directives';
import { villagesMonth } from '../src/grand/village';

describe('directives and pushback (phase 3)', () => {
  it('a loyal village obeys: tribute moves gold from village to treasury', () => {
    const { w, n, v, key, p } = setup();
    p.fort = 0;
    bumpStanding(w, v, key, { opinion: 100, trust: 100, respect: 100 });
    v.wealth = 500;
    n.authority = 100;
    const gold = n.treasury;
    const r = sendDirective(w, n, v.id, 'tribute');
    expect(r.ok && !r.refused).toBe(true);
    expect(n.treasury).toBeGreaterThan(gold);
    expect(v.wealth).toBeLessThan(500);
  });

  it('a hostile village refuses even with a strong garrison', () => {
    const { w, n, v, key } = setup();
    bumpStanding(w, v, key, { opinion: -100, trust: -100, respect: -100 });
    v.defiance = 60;
    v.garrison[key] = 40;
    n.authority = 100;
    const r = sendDirective(w, n, v.id, 'tribute');
    expect(r.refused).toBe(true);
    expect(v.pending).not.toBeNull();
    // Sending a second order before answering is blocked.
    expect(sendDirective(w, n, v.id, 'levy').ok).toBe(false);
  });

  it('leader traits and authority change the score', () => {
    const { w, n, v } = setup();
    const lead = leaderOf(w, v);
    lead.traits = [];
    const plain = complianceScore(w, v, n, 'tribute');
    lead.traits = ['greedy'];
    expect(complianceScore(w, v, n, 'tribute')).toBeLessThan(plain);
    n.authority = 0;
    const low = complianceScore(w, v, n, 'aid');
    n.authority = 100;
    expect(complianceScore(w, v, n, 'aid')).toBeGreaterThan(low);
  });

  it('letting a small village defy you costs standing there and spreads defiance to neighbours', () => {
    const { w, n, p, v, key } = setup();
    // Find a neighbour of the same realm to watch.
    const nb = p.neighbors.map((i) => w.provinces[i]!).find((q) => !q.sea && q.owner === n.id);
    expect(nb).toBeDefined();
    const watcher = w.villages![nb!.id]!;
    v.pop = 40;
    v.pending = { owner: key, kind: 'tribute', amount: 0, day: w.day, deadline: w.day + 60 };
    const respect = (w.villages![v.id]!.standing[key]?.respect ?? 0);
    const authority = (n.authority = 50);
    const def = watcher.defiance;
    expect(answerDirective(w, n, v.id, 'ignore').ok).toBe(true);
    expect(v.standing[key]!.respect).toBeLessThan(respect);
    expect(n.authority).toBeLessThan(authority);
    expect(watcher.defiance).toBeGreaterThan(def);
    expect(v.pending).toBeNull();
  });

  it('forcing it works but costs unrest, goodwill, legitimacy and men; needs hard power', () => {
    const { w, n, p, v, key } = setup();
    bumpStanding(w, v, key, { opinion: -100, trust: -100, respect: -100 });
    v.defiance = 60;
    n.authority = 100;
    v.wealth = 300;
    v.pending = { owner: key, kind: 'tribute', amount: 0, day: w.day, deadline: w.day + 60 };
    v.garrison[key] = 0;
    p.fort = 0;
    const rival = nKey(w.nations.find((x) => x.id !== n.id)!.id);
    v.garrison[rival] = 1000;
    const weakTry = answerDirective(w, n, v.id, 'enforce');
    expect(weakTry.ok).toBe(false);
    expect(weakTry.error).toContain('hard power');
    delete v.garrison[rival];
    v.garrison[key] = 60;
    const unrest = p.unrest;
    const legit = n.legitimacy;
    const gold = n.treasury;
    const op = v.standing[key]!.opinion;
    expect(answerDirective(w, n, v.id, 'enforce').ok).toBe(true);
    expect(n.treasury).toBeGreaterThan(gold);
    expect(p.unrest).toBeGreaterThan(unrest);
    expect(n.legitimacy).toBeLessThan(legit);
    expect(v.standing[key]!.opinion).toBeLessThan(op);
  });

  it('an unanswered refusal counts as let pass at the deadline; only rulers send orders', () => {
    const { w, n, v, key } = setup();
    v.pending = { owner: key, kind: 'tribute', amount: 0, day: w.day, deadline: w.day + 30 };
    runGrandDays(w, 40);
    expect(v.pending).toBeNull();
    const lord = w.characters.find((c) => c.alive && c.nation === n.id && c.rank !== 'ruler')!;
    expect(directiveCommand(w, lord.id, v.id, 'tribute', 'send').ok).toBe(false);
  });

  it('computer realms send orders on their own and the world still runs', () => {
    const w = fresh();
    runGrandDays(w, 360 * 2);
    villagesMonth(w);
    expect(w.villages!.every((v) => Number.isFinite(v.defiance) && Number.isFinite(v.fear))).toBe(true);
    expect(w.log.some((l) => l.kind === 'village') || w.villages!.some((v) => Object.keys(v.standing).length > 0)).toBe(true);
  });
});

import { applyVillageEvent, eventOdds, pickVillageEvent } from '../src/grand/villageEvents';

describe('stat-weighted village events (phase 4)', () => {
  const chanceOf = (w: ReturnType<typeof fresh>, id: number, ev: string) => eventOdds(w, w.villages![id]!).find((o) => o.id === ev)!.chance;

  it('warm, fed villages get helpful odds; fearful hostile garrisoned ones get trouble odds', () => {
    const warm = setup();
    const cold = setup();
    bumpStanding(warm.w, warm.v, warm.key, { opinion: 100, trust: 100, respect: 100 });
    warm.v.food = 100;
    bumpStanding(cold.w, cold.v, cold.key, { opinion: -100, trust: -100, respect: -100 });
    cold.v.garrison[cold.key] = 500;
    cold.v.fear = 80;
    cold.v.defiance = 70;
    cold.v.food = 20;
    for (const ev of ['barn_raising', 'scholars_visit', 'festival', 'volunteers']) expect(chanceOf(warm.w, warm.v.id, ev), ev).toBeGreaterThan(chanceOf(cold.w, cold.v.id, ev));
    for (const ev of ['garrison_clash', 'defiant_stand', 'tax_strike', 'grain_riot', 'assassination']) expect(chanceOf(cold.w, cold.v.id, ev), ev).toBeGreaterThan(chanceOf(warm.w, warm.v.id, ev));
    expect(chanceOf(warm.w, warm.v.id, 'garrison_clash')).toBeLessThan(0.01);
  });

  it('over many months a warm village mostly sees good events and a cold one bad ones', () => {
    const warm = setup();
    const cold = setup();
    bumpStanding(warm.w, warm.v, warm.key, { opinion: 100, trust: 100, respect: 100 });
    bumpStanding(cold.w, cold.v, cold.key, { opinion: -100, trust: -100, respect: -100 });
    cold.v.garrison[cold.key] = 500;
    cold.v.fear = 80;
    cold.v.defiance = 70;
    cold.v.food = 15;
    const tally = (s: ReturnType<typeof setup>) => {
      let good = 0;
      let bad = 0;
      for (let d = 0; d < 3000; d++) {
        s.w.day = d;
        const id = pickVillageEvent(s.w, s.v, s.p);
        if (!id) continue;
        if (s.w.config && (s.w.config as { villages: { events: Record<string, { tone: string }> } }).villages.events[id]!.tone === 'good') good++;
        else bad++;
      }
      return { good, bad };
    };
    const a = tally(warm);
    const b = tally(cold);
    expect(a.good).toBeGreaterThan(a.bad);
    expect(b.bad).toBeGreaterThan(b.good);
    expect(a.good + a.bad).toBeGreaterThan(0);
  });

  it('events change the village: assassination kills the leader, plague thins the people, barn raising builds', () => {
    const { w, n, p, v } = setup();
    n.player = null;
    const lead = leaderOf(w, v);
    applyVillageEvent(w, v, p, 'assassination');
    expect(lead.alive).toBe(false);
    runGrandDays(w, 30);
    expect(v.leader).not.toBe(lead.id);
    const pop = v.pop;
    applyVillageEvent(w, v, p, 'plague');
    expect(v.pop).toBeLessThan(pop);
    p.building = null;
    n.levels = { ...n.levels };
    applyVillageEvent(w, v, p, 'barn_raising');
    expect(p.building !== null || p.buildings.length > 0).toBe(true);
  });
});

import { branchWeight, pickBranch, villageEventsMonth, villageStats } from '../src/grand/villageEvents';

describe('dynamic event chains (grand villages)', () => {
  const weightOf = (s: ReturnType<typeof setup>, from: string, ev: string, path: string[] = [from]) => {
    const key = s.key;
    const stats = villageStats(s.w, s.v, s.p, key);
    const b = (s.w.config as unknown as { villages: { events: Record<string, { next: { pool: Parameters<typeof branchWeight>[2][] } }> } }).villages.events[from]!.next.pool.find((x) => x.event === ev)!;
    return branchWeight(s.w, s.v, b, stats, path);
  };

  it('a garrison-heavy village tips a riot toward being crushed, a rich warm one toward relief', () => {
    const hard = setup();
    hard.v.garrison[hard.key] = 500;
    hard.v.fear = 90;
    const warm = setup();
    bumpStanding(warm.w, warm.v, warm.key, { opinion: 100, trust: 100, respect: 100 });
    warm.v.wealth = warm.v.pop * 2;
    expect(weightOf(hard, 'grain_riot', 'riot_crushed')).toBeGreaterThan(weightOf(warm, 'grain_riot', 'riot_crushed'));
    expect(weightOf(warm, 'grain_riot', 'riot_relief')).toBeGreaterThan(weightOf(hard, 'grain_riot', 'riot_relief'));
  });

  it('earlier steps and the season move the odds', () => {
    const s = setup();
    expect(weightOf(s, 'tax_strike', 'strike_revolt', ['grain_riot', 'tax_strike'])).toBeGreaterThan(weightOf(s, 'tax_strike', 'strike_revolt', ['tax_strike']));
    s.w.day = 9 * 30 + 1; // winter
    const winter = weightOf(s, 'grain_riot', 'riot_spreads');
    s.w.day = 3 * 30 + 1;
    expect(winter).toBeGreaterThan(weightOf(s, 'grain_riot', 'riot_spreads'));
  });

  it('an event queues its next step, which arrives later and is a chain-only event; saves without chains work', () => {
    const s = setup();
    s.n.player = null;
    delete s.v.chains;
    applyVillageEvent(s.w, s.v, s.p, 'grain_riot');
    expect(s.v.chains).toHaveLength(1);
    s.w.day += 31;
    villageEventsMonth(s.w);
    expect(s.v.chains).toHaveLength(0);
    // The pool only ever returns an id from its own list, or ends.
    for (let d = 0; d < 50; d++) {
      s.w.day = d;
      const id = pickBranch(s.w, s.v, s.p, 'plague', ['plague']);
      if (id) expect(['plague_returns', 'quarantine_thanks']).toContain(id);
    }
  });
});
