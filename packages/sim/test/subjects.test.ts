// Subjects (vassals), pressure, schemes and occupation on the world map.
import { describe, expect, it } from 'vitest';
import type { Nation } from '@game/shared';
import { defaultGrandConfig, type GrandConfig } from '../src/grand/config';
import { relationOf } from '../src/grand/nations';
import { evaluatePeaceDeal } from '../src/grand/peace';
import { declareWar, offerPeace, warProblem } from '../src/grand/war';
import { createGrandWorld, restoreGrand } from '../src/grand/world';
import { makeSubject, occupationMonth, subjectAction, subjectOf, subjectsMonth } from '../src/grand/subjects';
import { runScheme } from '../src/grand/intel';

function pair() {
  const w = createGrandWorld(7, defaultGrandConfig());
  const cfg = w.config as GrandConfig;
  cfg.subjects.maxSize = 10;
  const a = w.nations.find((n) => n.alive)!;
  const nb = w.provinces.find((p) => p.owner === a.id && p.neighbors.some((x) => w.provinces[x]!.owner !== null && w.provinces[x]!.owner !== a.id))!;
  const b = w.nations[nb.neighbors.map((x) => w.provinces[x]!.owner).find((o) => o !== null && o !== a.id)!]! as Nation;
  relationOf(a, b.id).alliance = relationOf(b, a.id).alliance = false;
  for (const c of w.characters) c.player = false;
  return { w, cfg, a, b };
}

describe('subjects', () => {
  it('subjugate is a peace term with a war score cost; signing makes a subject', () => {
    const { w, a, b } = pair();
    expect(declareWar(w, a, b).ok).toBe(true);
    const war = w.wars[0]!;
    war.score = 100;
    const v = evaluatePeaceDeal(w, war, 0, { provinces: [], gold: 0, clauses: ['subjugate'] });
    expect(v.problems).toEqual([]);
    expect(v.cost).toBeGreaterThan(0);
    expect(v.reasons.map((r) => r.text)).toContain('Make them your subject');
    expect(offerPeace(w, a, war.id, 'deal', { provinces: [], gold: 0, clauses: ['subjugate'] }).ok).toBe(true);
    expect(subjectOf(w, b.id)?.overlord).toBe(a.id);
    expect(relationOf(b, a.id).access && relationOf(a, b.id).access).toBe(true);
  });

  it('a subject pays tribute, cannot start its own wars, and joins its overlord\'s wars', () => {
    const { w, cfg, a, b } = pair();
    makeSubject(w, a, b);
    b.ledger = { Taxes: 20, 'Goods and trade': 10, Balance: 30 };
    a.ledger = { Balance: 0 };
    const ta = a.treasury;
    subjectsMonth(w);
    expect(a.treasury - ta).toBeCloseTo(30 * cfg.subjects.tribute, 5);
    expect(warProblem(w, a, b)).toMatch(/your subject/);
    const third = w.nations.find((n) => n.alive && n.id !== a.id && n.id !== b.id && !relationOf(a, n.id).alliance && relationOf(a, n.id).truceUntil <= w.day)!;
    expect(warProblem(w, b, third)).toMatch(/subject/);
    relationOf(third, a.id).alliance = relationOf(a, third.id).alliance = false;
    expect(declareWar(w, a, third).ok).toBe(true);
    expect(w.wars.at(-1)!.attackers).toContain(b.id);
  });

  it('overlord actions: tribute, levies, integrate to the end, release', () => {
    const { w, cfg, a, b } = pair();
    makeSubject(w, a, b);
    const s = subjectOf(w, b.id)!;
    expect(subjectAction(w, a, b.id, 'tribute_up').ok).toBe(true);
    expect(s.tribute).toBeCloseTo(cfg.subjects.tribute + cfg.subjects.tributeStep, 5);
    b.manpower = 1000;
    const men = a.manpower;
    expect(subjectAction(w, a, b.id, 'levy').ok).toBe(true);
    expect(a.manpower - men).toBe(400);
    expect(subjectAction(w, a, b.id, 'levy').ok).toBe(false);
    s.loyalty = 90;
    cfg.subjects.breakChance = 0;
    expect(subjectAction(w, a, b.id, 'integrate').ok).toBe(true);
    a.authority = 1e6;
    for (let i = 0; i < 600 && b.alive; i++) subjectsMonth(w);
    expect(b.alive).toBe(false);
    expect(w.provinces.some((p) => p.owner === b.id)).toBe(false);
    expect(subjectOf(w, b.id)).toBeUndefined();
  });

  it('release frees them; a disloyal strong subject breaks free', () => {
    const { w, cfg, a, b } = pair();
    makeSubject(w, a, b);
    expect(subjectAction(w, a, b.id, 'release').ok).toBe(true);
    expect(subjectOf(w, b.id)).toBeUndefined();
    makeSubject(w, a, b);
    cfg.subjects.breakSize = 0;
    cfg.subjects.breakChance = 1;
    cfg.subjects.loyaltyBase = -100;
    subjectOf(w, b.id)!.loyalty = 0;
    subjectsMonth(w);
    expect(subjectOf(w, b.id)).toBeUndefined();
    expect(relationOf(b, a.id).rival).toBe(true);
  });

  it('old saves without subjects load and fill in the new settings', () => {
    const { w } = pair();
    const raw = JSON.parse(JSON.stringify(w));
    delete raw.subjects;
    delete raw.config.subjects;
    delete raw.config.schemes;
    const back = restoreGrand(JSON.stringify(raw));
    expect((back.config as GrandConfig).subjects.tribute).toBe(defaultGrandConfig().subjects.tribute);
    subjectsMonth(back);
  });
});

describe('pressure, schemes, occupation', () => {
  it('demand tribute: a much smaller realm pays; otherwise you get a claim', () => {
    const { w, cfg, a, b } = pair();
    a.authority = 500;
    cfg.pressure.size = 0;
    b.treasury = 100;
    relationOf(b, a.id).opinion = 0;
    expect(subjectAction(w, a, b.id, 'demand').message).toMatch(/pays 30 gold/);
    expect(subjectAction(w, a, b.id, 'demand').ok).toBe(false);
    delete a.flags[`demanded_${b.id}`];
    cfg.pressure.size = 100;
    expect(subjectAction(w, a, b.id, 'demand').message).toMatch(/refuses/);
  });

  it('schemes spend the spy network: forge a claim, sow discord', () => {
    const { w, cfg, a, b } = pair();
    cfg.schemes.caught = 0;
    const me = w.characters.find((c) => c.alive && c.nation === a.id)!;
    me.gold = 500;
    expect(runScheme(w, me, b.id, 'claim').ok).toBe(false);
    me.spies = { [b.id]: 1 };
    expect(runScheme(w, me, b.id, 'claim').ok).toBe(true);
    expect(w.provinces.some((p) => p.owner === b.id && p.claims.includes(a.id))).toBe(true);
    const unrest = w.provinces.filter((p) => p.owner === b.id).reduce((s, p) => s + p.unrest, 0);
    expect(runScheme(w, me, b.id, 'discord').ok).toBe(true);
    expect(w.provinces.filter((p) => p.owner === b.id).reduce((s, p) => s + p.unrest, 0)).toBeGreaterThan(unrest);
    expect(runScheme(w, me, b.id, 'stir').ok).toBe(false);
  });

  it('occupied provinces pay their occupier during a war', () => {
    const { w, a, b } = pair();
    expect(declareWar(w, a, b).ok).toBe(true);
    const p = w.provinces.find((q) => q.owner === b.id)!;
    p.controller = a.id;
    p.devastation = 0;
    a.ledger = { Balance: 0 };
    const t = a.treasury;
    occupationMonth(w);
    expect(a.treasury).toBeGreaterThan(t);
    expect(a.ledger.Occupation).toBeGreaterThan(0);
  });
});
