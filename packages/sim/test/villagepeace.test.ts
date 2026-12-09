// Village peace deals: coin for war score, taking over a computer village, truces.
import { describe, expect, it } from 'vitest';
import type { Realm } from '@game/shared';
import { applyCommand, runTicks, villagersOf } from '../src/index';
import { evaluateVillagePeace } from '../src/villagepeace';
import { warScore, warWith } from '../src/villagewar';
import { calm, newWorld } from './helpers';

function war(computer = true) {
  const world = newWorld(21, 2, calm);
  const [r1, r2] = world.realms as [Realm, Realm];
  runTicks(world, 20);
  expect(applyCommand(world, { type: 'Alliance', actor: r1.owner, realmId: r1.id, to: r2.id, action: 'war' }).ok).toBe(true);
  if (computer) r2.computer = true;
  const deal = (coin: number, takeover = false) => applyCommand(world, { type: 'PeaceDeal', actor: r1.owner, realmId: r1.id, to: r2.id, coin, takeover });
  return { world, r1, r2, deal };
}

describe('village peace deals', () => {
  it('a computer village pays coin it can afford when the war score covers it', () => {
    const { world, r1, r2, deal } = war();
    warWith(r1, r2.id)!.sacked = 2;
    warWith(r2, r1.id)!.wasSacked = 2;
    const score = warScore(world, r1, r2.id);
    expect(score).toBeGreaterThan(20);
    r2.stock.coin = 100;
    const before = r1.stock.coin ?? 0;
    expect(evaluateVillagePeace(world, r1, r2, { coin: 1000, takeover: false }).problems.length).toBeGreaterThan(0);
    expect(deal(40).ok).toBe(true);
    expect(warWith(r1, r2.id)).toBeUndefined();
    expect(r1.stock.coin).toBe(before + 40);
    expect(r2.stock.coin).toBe(60);
    // a truce stops a new war straight away
    expect(applyCommand(world, { type: 'Alliance', actor: r1.owner, realmId: r1.id, to: r2.id, action: 'war' }).ok).toBe(false);
  });

  it('asking for more than the war score is refused and the war goes on', () => {
    const { r1, r2, deal } = war();
    r2.stock.coin = 500;
    expect(deal(200).ok).toBe(true);
    expect(warWith(r1, r2.id)).toBeDefined();
  });

  it('a big enough win takes over a computer village: its people and buildings become yours', () => {
    const { world, r1, r2, deal } = war();
    expect(deal(0, true).ok).toBe(false); // score too low
    warWith(r1, r2.id)!.sacked = 4;
    warWith(r2, r1.id)!.wasSacked = 4;
    const mine = villagersOf(world, r1.id).length;
    const theirs = villagersOf(world, r2.id).length;
    const theirBuildings = world.buildings.filter((b) => b.realmId === r2.id).length;
    expect(theirs).toBeGreaterThan(0);
    expect(deal(0, true).ok).toBe(true);
    expect(r2.conqueredBy).toBe(r1.id);
    expect(villagersOf(world, r1.id).length).toBe(mine + theirs);
    expect(world.buildings.filter((b) => b.realmId === r2.id).length).toBe(0);
    expect(world.buildings.filter((b) => b.realmId === r1.id).length).toBeGreaterThanOrEqual(theirBuildings);
    runTicks(world, 50); // the world keeps running with the village gone
    expect(applyCommand(world, { type: 'Alliance', actor: r1.owner, realmId: r1.id, to: r2.id, action: 'war' }).ok).toBe(false);
  });

  it('a player village cannot be taken over, and gets coin terms to answer', () => {
    const { world, r1, r2, deal } = war(false);
    warWith(r1, r2.id)!.sacked = 4;
    expect(deal(0, true).ok).toBe(false);
    r2.stock.coin = 50;
    expect(deal(10).ok).toBe(true);
    const theirs = warWith(r2, r1.id)!;
    expect(theirs.peaceOffer).toBe(true);
    expect(theirs.peaceDeal).toEqual({ coin: 10, takeover: false });
    expect(applyCommand(world, { type: 'Alliance', actor: r2.owner, realmId: r2.id, to: r1.id, action: 'acceptPeace' }).ok).toBe(true);
    expect(warWith(r1, r2.id)).toBeUndefined();
    expect(r2.stock.coin).toBe(40);
  });
});
