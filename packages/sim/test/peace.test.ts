// Peace deals (world map): pick land and gold, see the cost and their answer, then sign.
import { describe, expect, it } from 'vitest';
import type { Nation } from '@game/shared';
import { defaultGrandConfig } from '../src/grand/config';
import { relationOf } from '../src/grand/nations';
import { demandable, evaluatePeaceDeal } from '../src/grand/peace';
import { declareWar, offerPeace } from '../src/grand/war';
import { createGrandWorld } from '../src/grand/world';

function warWorld() {
  const w = createGrandWorld(7, defaultGrandConfig());
  const a = w.nations.find((n) => n.alive)!;
  const nb = w.provinces.find((p) => p.owner === a.id && p.neighbors.some((x) => w.provinces[x]!.owner !== null && w.provinces[x]!.owner !== a.id))!;
  const b = w.nations[nb.neighbors.map((x) => w.provinces[x]!.owner).find((o) => o !== null && o !== a.id)!]! as Nation;
  relationOf(a, b.id).alliance = relationOf(b, a.id).alliance = false;
  expect(declareWar(w, a, b).ok).toBe(true);
  const war = w.wars[0]!;
  // a holds one non-capital province of b.
  const taken = w.provinces.find((p) => p.owner === b.id && p.id !== b.capital)!;
  taken.controller = a.id;
  return { w, a, b, war, taken };
}

describe('peace deals', () => {
  it('lists the land you hold, prices it in war score and says whether they sign', () => {
    const { w, war, taken } = warWorld();
    expect(demandable(w, war, 0).map((p) => p.id)).toContain(taken.id);
    war.score = 5;
    const poor = evaluatePeaceDeal(w, war, 0, { provinces: [taken.id], gold: 0 });
    expect(poor.cost).toBeGreaterThan(0);
    expect(poor.problems).toEqual([]);
    war.score = 100;
    const rich = evaluatePeaceDeal(w, war, 0, { provinces: [taken.id], gold: 0 });
    expect(rich.accept).toBe(poor.cost <= 100);
    expect(rich.reasons.length).toBeGreaterThan(1);
    // Land you do not hold cannot be asked for.
    const other = w.provinces.find((p) => p.owner !== null && !war.attackers.includes(p.owner) && !war.defenders.includes(p.owner))!;
    expect(evaluatePeaceDeal(w, war, 0, { provinces: [other.id], gold: 0 }).problems.length).toBeGreaterThan(0);
  });

  it('a signed deal hands over exactly the land and gold asked for', () => {
    const { w, a, b, war, taken } = warWorld();
    war.score = 100;
    b.treasury = 200;
    const goldBefore = a.treasury;
    const r = offerPeace(w, a, war.id, 'deal', { provinces: [taken.id], gold: 30 });
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/Peace/);
    expect(taken.owner).toBe(a.id);
    expect(a.treasury).toBe(goldBefore + 30);
    expect(w.wars.length).toBe(0);
  });

  it('they refuse a deal worth more than the war score, and a white peace when they are well ahead', () => {
    const { w, a, war, taken } = warWorld();
    war.score = 1;
    const r = offerPeace(w, a, war.id, 'deal', { provinces: [taken.id], gold: 0 });
    expect(r.message).toMatch(/refuse/);
    expect(w.wars.length).toBe(1);
    war.score = -50;
    expect(evaluatePeaceDeal(w, war, 0, { provinces: [], gold: 0 }).accept).toBe(false);
    war.score = -5;
    expect(evaluatePeaceDeal(w, war, 0, { provinces: [], gold: 0 }).accept).toBe(true);
  });
});
