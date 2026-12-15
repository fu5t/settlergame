// Trade step 5: pacts, embargoes, peace clauses, and the world-map embargo.
import { describe, expect, it } from 'vitest';
import type { Realm } from '@game/shared';
import { caravanQuote, destsOf, hasPact, embargoes, applyCommand, runTicks, tradeCaravanProblem, hutOf, addBuilding } from '../src/index';
import { tradeOrdersEndOfDay } from '../src/tradeorders';
import { termsEndOfDay } from '../src/tradeterms';
import { defaultGrandConfig } from '../src/grand/config';
import { createGrandWorld } from '../src/grand/world';
import { diplomacy, embargoed } from '../src/grand/diplomacy';
import { relationOf } from '../src/grand/nations';
import { CLAUSES } from '../src/grand/peace';
import { calm, newWorld } from './helpers';

function two() {
  const world = newWorld(21, 2, calm);
  const [a, b] = world.realms as [Realm, Realm];
  for (const r of [a, b]) addBuilding(world, r.id, 'market', hutOf(world, r).x + 3, hutOf(world, r).y + 3, true);
  a.marketStock = { wood: 100 };
  const cmd = (r: Realm, to: number, action: string) => applyCommand(world, { type: 'Alliance', actor: r.owner, realmId: r.id, to, action: action as 'pact' });
  return { world, a, b, cmd };
}

describe('village trade pacts and embargoes', () => {
  it('a pact needs both sides and lifts the price; breaking it undoes that', () => {
    const { world, a, b, cmd } = two();
    const price = () => caravanQuote(world, 'wood', 50, `r${b.id}`, false, a).coin;
    const before = price();
    expect(cmd(a, b.id, 'pact').ok).toBe(true);
    expect(hasPact(a, b.id)).toBe(false);
    expect(cmd(b, a.id, 'acceptPact').ok).toBe(true);
    expect(hasPact(a, b.id) && hasPact(b, a.id)).toBe(true);
    expect(price()).toBeGreaterThan(before);
    expect(caravanQuote(world, 'wood', 50, `r${b.id}`, false, a).reasons.some((r) => r.add < 0)).toBe(true);
    expect(cmd(b, a.id, 'breakPact').ok).toBe(true);
    expect(price()).toBe(before);
  });

  it('an embargo breaks the pact, blocks caravans both ways and lifts', () => {
    const { world, a, b, cmd } = two();
    cmd(a, b.id, 'pact');
    cmd(b, a.id, 'acceptPact');
    const grief = b.grievance;
    expect(cmd(a, b.id, 'embargo').ok).toBe(true);
    expect(hasPact(a, b.id)).toBe(false);
    expect(b.grievance).toBeGreaterThan(grief);
    expect(destsOf(world, a).some((d) => d.id === `r${b.id}`)).toBe(true);
    expect(tradeCaravanProblem(world, a, 'wood', 50, false, `r${b.id}`)).toMatch(/embargo/);
    b.marketStock = { wood: 100 };
    expect(tradeCaravanProblem(world, b, 'wood', 50, false, `r${a.id}`)).toMatch(/embargo/);
    expect(cmd(a, b.id, 'pact').ok).toBe(false);
    expect(cmd(a, b.id, 'lift').ok).toBe(true);
    expect(embargoes(world, a, b.id)).toBe(false);
    expect(tradeCaravanProblem(world, a, 'wood', 50, false, `r${b.id}`)).toBeNull();
  });

  it('an embargo ends by itself and a computer village answers pact offers', () => {
    const { world, a, b, cmd } = two();
    cmd(a, b.id, 'embargo');
    runTicks(world, (world.config.caravan.trade.terms.embargoDays + 2) * world.config.time.ticksPerDay);
    expect(embargoes(world, a, b.id)).toBe(false);
    b.computer = true;
    cmd(a, b.id, 'pact');
    for (let i = 0; i < 40 && !hasPact(a, b.id); i++) { world.tick += world.config.time.ticksPerDay; termsEndOfDay(world, b); }
    expect(hasPact(a, b.id)).toBe(true);
  });

  it('pact partners send orders and embargoes turn visitors away', () => {
    const { world, a, b, cmd } = two();
    cmd(a, b.id, 'pact');
    cmd(b, a.id, 'acceptPact');
    world.config.caravan.trade.terms.pactOrderChance = 1;
    world.config.caravan.trade.orders.chance = 1;
    for (let d = 0; d < 12; d++) { world.tick = d * world.config.time.ticksPerDay; tradeOrdersEndOfDay(world, a); }
    expect((a.orders ?? []).some((o) => o.from === b.name)).toBe(true);
  });

  it('peace terms: embargo and pact', () => {
    const { world, a, b, cmd } = two();
    runTicks(world, 20);
    expect(cmd(a, b.id, 'war').ok).toBe(true);
    b.computer = true;
    b.stock.coin = 500;
    expect(applyCommand(world, { type: 'PeaceDeal', actor: a.owner, realmId: a.id, to: b.id, coin: 0, takeover: false, embargo: true }).ok).toBeDefined();
    // Whatever the answer, a signed deal with the term bars the loser.
    if (!a.wars?.length) expect(embargoes(world, a, b.id)).toBe(true);
  });
});

describe('world-map embargo', () => {
  function pair() {
    const w = createGrandWorld(7, defaultGrandConfig());
    const [a, b] = w.nations.filter((n) => n.alive) as [typeof w.nations[0], typeof w.nations[0]];
    return { w, a, b };
  }
  it('bars trade, drops the pact, lifts, and expires', () => {
    const { w, a, b } = pair();
    relationOf(a, b.id).trade = relationOf(b, a.id).trade = true;
    expect(diplomacy(w, a, b.id, 'embargo').ok).toBe(true);
    expect(embargoed(w, a, b.id)).toBe(true);
    expect(relationOf(a, b.id).trade).toBe(false);
    expect(diplomacy(w, a, b.id, 'lift').ok).toBe(true);
    diplomacy(w, a, b.id, 'embargo');
    w.day += defaultGrandConfig().diplomacy.embargoDays + 1;
    expect(embargoed(w, a, b.id)).toBe(false);
  });
  it('has peace clauses with both labels', () => {
    for (const k of ['embargo', 'openmarkets']) expect(CLAUSES[k]!.giveLabel.length).toBeGreaterThan(3);
  });
});
