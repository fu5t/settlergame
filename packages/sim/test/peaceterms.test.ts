// Peace terms beyond land and gold: return/free land, reparations, tolls, annul, humiliate (world map),
// and reparations/humiliation between villages.
import { describe, expect, it } from 'vitest';
import type { Nation, Realm } from '@game/shared';
import { defaultGrandConfig } from '../src/grand/config';
import { relationOf } from '../src/grand/nations';
import { cleanDeal, evaluatePeaceDeal, treatiesMonth } from '../src/grand/peace';
import { declareWar, offerPeace } from '../src/grand/war';
import { createGrandWorld } from '../src/grand/world';
import { applyCommand, runTicks } from '../src/index';
import { warWith } from '../src/villagewar';
import { calm, newWorld } from './helpers';

function warWorld() {
  const w = createGrandWorld(7, defaultGrandConfig());
  const a = w.nations.find((n) => n.alive)!;
  const nb = w.provinces.find((p) => p.owner === a.id && p.neighbors.some((x) => w.provinces[x]!.owner !== null && w.provinces[x]!.owner !== a.id))!;
  const b = w.nations[nb.neighbors.map((x) => w.provinces[x]!.owner).find((o) => o !== null && o !== a.id)!]! as Nation;
  relationOf(a, b.id).alliance = relationOf(b, a.id).alliance = false;
  expect(declareWar(w, a, b).ok).toBe(true);
  const war = w.wars[0]!;
  const held = w.provinces.filter((p) => p.owner === b.id && p.id !== b.capital).slice(0, 2);
  for (const p of held) p.controller = a.id;
  war.score = 100;
  return { w, a, b, war, held };
}

describe('peace terms (world map)', () => {
  it('prices each term and lists it in the preview; unknown terms are dropped', () => {
    const { w, war } = warWorld();
    const v = evaluatePeaceDeal(w, war, 0, { provinces: [], gold: 0, clauses: ['reparations', 'humiliate'] });
    const pc = defaultGrandConfig().peace;
    expect(v.cost).toBe(pc.reparationsScore + pc.humiliateScore);
    expect(v.reasons.map((r) => r.text)).toEqual(expect.arrayContaining(['War reparations', 'Humiliate']));
    expect(v.accept).toBe(true);
    expect(cleanDeal({ provinces: [1, 1], gold: 5.7, clauses: ['tolls', 'nonsense'] })).toMatchObject({ provinces: [1], gold: 5, clauses: ['tolls'] });
  });

  it('reparations and tolls pay a share of income every month until the truce ends', () => {
    const { w, a, b, war } = warWorld();
    expect(offerPeace(w, a, war.id, 'deal', { provinces: [], gold: 0, clauses: ['reparations', 'tolls'] }).ok).toBe(true);
    expect(w.treaties!.map((t) => t.kind).sort()).toEqual(['reparations', 'tolls']);
    expect(relationOf(a, b.id).trade).toBe(true);
    b.ledger = { Taxes: 20, 'Goods and trade': 10, Balance: 30 };
    a.ledger = { Balance: 0 };
    const [ta, tb] = [a.treasury, b.treasury];
    treatiesMonth(w);
    const cfg = defaultGrandConfig().peace;
    const paid = 30 * cfg.reparationsShare + 10 * cfg.tollsShare;
    expect(a.treasury - ta).toBeCloseTo(paid, 5);
    expect(tb - b.treasury).toBeCloseTo(paid, 5);
    expect(b.ledger['War reparations']).toBeLessThan(0);
    w.day = w.treaties![0]!.until + 1;
    treatiesMonth(w);
    expect(w.treaties).toEqual([]);
  });

  it('annul breaks the loser alliances (and needs some ties); humiliate shames them', () => {
    const { w, a, b, war } = warWorld();
    expect(evaluatePeaceDeal(w, war, 0, { provinces: [], gold: 0, clauses: ['annul'] }).problems.length).toBeGreaterThan(0);
    const c = w.nations.find((n) => n.alive && n.id !== a.id && n.id !== b.id)!;
    relationOf(b, c.id).alliance = relationOf(c, b.id).alliance = true;
    const [pa, pb, wb] = [a.prestige, b.prestige, b.weariness];
    expect(offerPeace(w, a, war.id, 'deal', { provinces: [], gold: 0, clauses: ['annul', 'humiliate'] }).message).toMatch(/Peace/);
    expect(relationOf(b, c.id).alliance).toBe(false);
    expect(relationOf(c, b.id).alliance).toBe(false);
    expect(a.prestige).toBeGreaterThan(pa);
    expect(b.prestige).toBeLessThan(pb);
    expect(b.weariness).toBeGreaterThan(wb);
  });

  it('sets held land free, returns land to an ally with a core, and never frees the capital', () => {
    const { w, a, b, war, held } = warWorld();
    const ally = w.nations.find((n) => n.alive && n.id !== a.id && n.id !== b.id)!;
    war.attackers.push(ally.id);
    held[1]!.cores.push(ally.id);
    const cap = w.provinces[b.capital]!;
    cap.controller = a.id;
    expect(evaluatePeaceDeal(w, war, 0, { provinces: [], gold: 0, liberate: [cap.id] }).problems.join(' ')).toMatch(/capital/);
    expect(evaluatePeaceDeal(w, war, 0, { provinces: [], gold: 0, returns: [held[0]!.id] }).problems.length).toBe(held[0]!.cores.includes(ally.id) ? 0 : 1);
    const r = offerPeace(w, a, war.id, 'deal', { provinces: [], gold: 0, liberate: [held[0]!.id], returns: [held[1]!.id] });
    expect(r.message).toMatch(/Peace/);
    expect(held[0]!.owner).toBeNull();
    expect(held[1]!.owner).toBe(ally.id);
  });

  it('a war-weary loser accepts a little more than the war score', () => {
    const { w, b, war } = warWorld();
    const pc = defaultGrandConfig().peace;
    war.score = pc.reparationsScore - 2;
    b.weariness = 0;
    expect(evaluatePeaceDeal(w, war, 0, { provinces: [], gold: 0, clauses: ['reparations'] }).accept).toBe(false);
    b.weariness = 10;
    expect(evaluatePeaceDeal(w, war, 0, { provinces: [], gold: 0, clauses: ['reparations'] }).accept).toBe(true);
  });
});

describe('peace terms (villages)', () => {
  it('reparations pay coin each day of the truce; humiliation angers the loser', () => {
    const world = newWorld(21, 2, calm);
    const [r1, r2] = world.realms as [Realm, Realm];
    runTicks(world, 20);
    expect(applyCommand(world, { type: 'Alliance', actor: r1.owner, realmId: r1.id, to: r2.id, action: 'war' }).ok).toBe(true);
    r2.computer = true;
    warWith(r1, r2.id)!.sacked = 3;
    warWith(r2, r1.id)!.wasSacked = 3;
    r2.stock.coin = 500;
    const grief = r2.grievance;
    expect(applyCommand(world, { type: 'PeaceDeal', actor: r1.owner, realmId: r1.id, to: r2.id, coin: 0, takeover: false, reparations: true, humiliate: true }).ok).toBe(true);
    expect(warWith(r1, r2.id)).toBeUndefined();
    expect(r2.reparations?.length).toBe(1);
    expect(r2.grievance).toBeGreaterThan(grief);
    const before = r1.stock.coin ?? 0;
    runTicks(world, world.config.time.ticksPerDay * 2);
    expect((r1.stock.coin ?? 0) - before).toBeGreaterThan(0);
  });
});
