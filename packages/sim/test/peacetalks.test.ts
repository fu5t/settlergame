// Two-sided peace talks: both sides can give terms, the other side signs, refuses or counters.
import { describe, expect, it } from 'vitest';
import type { Nation, Realm } from '@game/shared';
import { applyCommand, runTicks } from '../src/index';
import { evaluateVillagePeace, mirrorVillageDeal, villageCounter } from '../src/villagepeace';
import { warScore, warWith } from '../src/villagewar';
import { defaultGrandConfig } from '../src/grand/config';
import { relationOf } from '../src/grand/nations';
import { counterDeal, evaluatePeaceDeal, mirrorDeal } from '../src/grand/peace';
import { declareWar, offerPeace } from '../src/grand/war';
import { createGrandWorld } from '../src/grand/world';
import { calm, newWorld } from './helpers';

function villageWar(computer = true) {
  const world = newWorld(21, 2, calm);
  const [r1, r2] = world.realms as [Realm, Realm];
  runTicks(world, 20);
  expect(applyCommand(world, { type: 'Alliance', actor: r1.owner, realmId: r1.id, to: r2.id, action: 'war' }).ok).toBe(true);
  if (computer) r2.computer = true;
  return { world, r1, r2 };
}

describe('village peace talks', () => {
  it('a losing village can pay coin to end the war', () => {
    const { world, r1, r2 } = villageWar();
    warWith(r2, r1.id)!.sacked = 3;
    warWith(r1, r2.id)!.wasSacked = 3;
    expect(warScore(world, r1, r2.id)).toBeLessThan(-20);
    r1.stock.coin = 500;
    const white = evaluateVillagePeace(world, r1, r2, { coin: 0, takeover: false });
    expect(white.accept).toBe(false);
    expect(white.want).toBeGreaterThan(0);
    const pay = evaluateVillagePeace(world, r1, r2, { coin: 0, takeover: false, give: { coin: 400, takeover: false } });
    expect(pay.accept).toBe(true);
    const r2Coin = r2.stock.coin ?? 0;
    expect(applyCommand(world, { type: 'PeaceDeal', actor: r1.owner, realmId: r1.id, to: r2.id, coin: 0, takeover: false, give: { coin: 400, takeover: false } }).ok).toBe(true);
    expect(warWith(r1, r2.id)).toBeUndefined();
    expect(r1.stock.coin).toBe(100);
    expect(r2.stock.coin).toBe(r2Coin + 400);
  });

  it('a computer village counters a greedy ask with terms it would sign, which you can accept', () => {
    const { world, r1, r2 } = villageWar();
    warWith(r1, r2.id)!.sacked = 1;
    warWith(r2, r1.id)!.wasSacked = 1;
    r2.stock.coin = 1000;
    const counter = villageCounter(world, r1, r2, { coin: 1000, takeover: false, humiliate: true });
    expect(counter).not.toBeNull();
    expect(evaluateVillagePeace(world, r1, r2, counter!).accept).toBe(true);
    expect(applyCommand(world, { type: 'PeaceDeal', actor: r1.owner, realmId: r1.id, to: r2.id, coin: 1000, takeover: false, humiliate: true }).ok).toBe(true);
    const mine = warWith(r1, r2.id)!;
    expect(mine.peaceOffer).toBe(true);
    expect(mine.peaceDeal).toEqual(mirrorVillageDeal(counter!));
    const before = r1.stock.coin ?? 0;
    expect(applyCommand(world, { type: 'Alliance', actor: r1.owner, realmId: r1.id, to: r2.id, action: 'acceptPeace' }).ok).toBe(true);
    expect(warWith(r1, r2.id)).toBeUndefined();
    expect(r1.stock.coin).toBe(before + (counter!.coin ?? 0));
  });

  it('a player can refuse an offer, or counter it with their own', () => {
    const { world, r1, r2 } = villageWar(false);
    r2.stock.coin = 50;
    r1.stock.coin = 50;
    warWith(r1, r2.id)!.sacked = 2;
    expect(applyCommand(world, { type: 'PeaceDeal', actor: r1.owner, realmId: r1.id, to: r2.id, coin: 10, takeover: false }).ok).toBe(true);
    expect(applyCommand(world, { type: 'Alliance', actor: r2.owner, realmId: r2.id, to: r1.id, action: 'refusePeace' }).ok).toBe(true);
    expect(warWith(r2, r1.id)!.peaceOffer).toBeUndefined();
    expect(warWith(r1, r2.id)).toBeDefined();
    // A counter replaces the offer waiting: r1 asks again, r2 answers with coin both ways.
    expect(applyCommand(world, { type: 'PeaceDeal', actor: r1.owner, realmId: r1.id, to: r2.id, coin: 10, takeover: false }).ok).toBe(true);
    expect(applyCommand(world, { type: 'PeaceDeal', actor: r2.owner, realmId: r2.id, to: r1.id, coin: 0, takeover: false, give: { coin: 5, takeover: false } }).ok).toBe(true);
    expect(warWith(r2, r1.id)!.peaceOffer).toBeUndefined();
    expect(warWith(r1, r2.id)!.peaceDeal).toEqual({ coin: 0, takeover: false, give: { coin: 5, takeover: false } });
    expect(applyCommand(world, { type: 'Alliance', actor: r1.owner, realmId: r1.id, to: r2.id, action: 'acceptPeace' }).ok).toBe(true);
    expect(r1.stock.coin).toBe(55);
    expect(r2.stock.coin).toBe(45);
  });
});

function grandWar() {
  const w = createGrandWorld(7, defaultGrandConfig());
  const a = w.nations.find((n) => n.alive)!;
  const nb = w.provinces.find((p) => p.owner === a.id && p.neighbors.some((x) => w.provinces[x]!.owner !== null && w.provinces[x]!.owner !== a.id))!;
  const b = w.nations[nb.neighbors.map((x) => w.provinces[x]!.owner).find((o) => o !== null && o !== a.id)!]! as Nation;
  relationOf(a, b.id).alliance = relationOf(b, a.id).alliance = false;
  expect(declareWar(w, a, b).ok).toBe(true);
  const war = w.wars[0]!;
  const taken = w.provinces.find((p) => p.owner === b.id && p.id !== b.capital)!;
  taken.controller = a.id;
  const lost = w.provinces.find((p) => p.owner === a.id && p.id !== a.capital)!;
  lost.controller = b.id;
  return { w, a, b, war, taken, lost };
}

describe('world map peace talks', () => {
  it('a losing ruler can pay gold for peace', () => {
    const { w, a, b, war } = grandWar();
    war.score = -40;
    a.treasury = 1000;
    b.treasury = 0;
    expect(evaluatePeaceDeal(w, war, 0, { provinces: [], gold: 0 }).accept).toBe(false);
    const deal = { provinces: [], gold: 0, give: { provinces: [], gold: 900 } };
    expect(evaluatePeaceDeal(w, war, 0, deal).accept).toBe(true);
    expect(offerPeace(w, a, war.id, 'deal', deal).message).toMatch(/Peace/);
    expect(b.treasury).toBe(900);
    expect(w.wars.length).toBe(0);
  });

  it('land can be swapped: take one province and hand back one of yours', () => {
    const { w, a, b, war, taken, lost } = grandWar();
    war.score = 100;
    const deal = { provinces: [taken.id], gold: 0, give: { provinces: [lost.id], gold: 0 } };
    const v = evaluatePeaceDeal(w, war, 0, deal);
    expect(v.problems).toEqual([]);
    expect(offerPeace(w, a, war.id, 'deal', deal).message).toMatch(/Peace/);
    expect(taken.owner).toBe(a.id);
    expect(lost.owner).toBe(b.id);
  });

  it('a computer ruler counters a greedy ask; the counter can be accepted or refused', () => {
    const { w, a, b, war, taken } = grandWar();
    war.score = 12;
    b.treasury = 5000;
    a.treasury = 5000;
    const greedy = { provinces: [taken.id], gold: 3000 };
    expect(evaluatePeaceDeal(w, war, 0, greedy).accept).toBe(false);
    const counter = counterDeal(w, war, 0, greedy);
    expect(counter).not.toBeNull();
    expect(evaluatePeaceDeal(w, war, 0, counter!).accept).toBe(true);
    const r = offerPeace(w, a, war.id, 'deal', greedy);
    expect(r.message).toMatch(/counter/);
    expect(war.offer).toEqual({ from: b.id, deal: mirrorDeal(counter!) });
    expect(offerPeace(w, a, war.id, 'refuse').ok).toBe(true);
    expect(war.offer).toBeUndefined();
    offerPeace(w, a, war.id, 'deal', greedy);
    expect(offerPeace(w, a, war.id, 'accept').message).toMatch(/Peace/);
    expect(w.wars.length).toBe(0);
  });

  it('an offer to a player ruler waits for their answer', () => {
    const { w, a, b, war } = grandWar();
    const ruler = w.characters.find((c) => c.id === b.ruler)!;
    ruler.player = 'p2';
    war.score = 30;
    b.treasury = 100;
    expect(offerPeace(w, a, war.id, 'deal', { provinces: [], gold: 10 }).message).toMatch(/put your terms/);
    expect(war.offer?.from).toBe(a.id);
    expect(w.wars.length).toBe(1);
    expect(offerPeace(w, b, war.id, 'accept').message).toMatch(/Peace/);
    expect(b.treasury).toBe(90);
  });
});

describe('peace is always within reach (reported: offers did nothing)', () => {
  it('a fair offer to a computer village ends the war at once', () => {
    const { world, r1, r2 } = villageWar();
    expect(applyCommand(world, { type: 'PeaceDeal', actor: r1.owner, realmId: r1.id, to: r2.id, coin: 0, takeover: false }).ok).toBe(true);
    expect(warWith(r1, r2.id)).toBeUndefined();
    expect(warWith(r2, r1.id)).toBeUndefined();
  });

  it('a village sacked again and again can still buy peace by giving all it has', () => {
    for (const coin of [0, 50]) {
      const { world, r1, r2 } = villageWar();
      warWith(r2, r1.id)!.sacked = 3;
      warWith(r1, r2.id)!.wasSacked = 3;
      expect(warScore(world, r1, r2.id)).toBeLessThanOrEqual(-90);
      r1.stock.coin = coin;
      // Too little on its own: refused, but a counter they would sign exists.
      const small = { coin: 0, takeover: false, give: { coin: 0, takeover: false } };
      expect(evaluateVillagePeace(world, r1, r2, small).accept).toBe(false);
      const counter = villageCounter(world, r1, r2, small);
      expect(counter).not.toBeNull();
      expect(counter!.give).toMatchObject({ coin, reparations: true, humiliate: true });
      expect(evaluateVillagePeace(world, r1, r2, counter!).accept).toBe(true);
      // Sending the small offer leaves their counter waiting; accepting it ends the war.
      expect(applyCommand(world, { type: 'PeaceDeal', actor: r1.owner, realmId: r1.id, to: r2.id, coin: 0, takeover: false }).ok).toBe(true);
      expect(warWith(r1, r2.id)!.peaceOffer).toBe(true);
      expect(applyCommand(world, { type: 'Alliance', actor: r1.owner, realmId: r1.id, to: r2.id, action: 'acceptPeace' }).ok).toBe(true);
      expect(warWith(r1, r2.id)).toBeUndefined();
    }
  });

  it('a beaten realm with no gold is countered with land it has lost, and that deal ends the war', () => {
    const { w, a, b, war, lost } = grandWar();
    war.score = -60;
    a.treasury = 0;
    const counter = counterDeal(w, war, 0, { provinces: [], gold: 0 });
    expect(counter).not.toBeNull();
    expect(counter!.give?.provinces).toContain(lost.id);
    expect(offerPeace(w, a, war.id, 'deal', { provinces: [], gold: 0 }).ok).toBe(true);
    expect(war.offer?.from).toBe(b.id);
    expect(offerPeace(w, a, war.id, 'accept').message).toMatch(/Peace/);
    expect(w.wars.find((x) => x.id === war.id)).toBeUndefined();
  });
});
