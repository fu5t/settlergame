// Wars between villages, fought by moving squads on the village map.
import { describe, expect, it } from 'vitest';
import { applyCommand, runTicks, spawnVillager, villagersOf, type World } from '../src/index';
import { atWar, botWarTurn, fieldPower, warWith } from '../src/villagewar';
import { calm, giveBuilding, newWorld } from './helpers';
import type { Realm } from '@game/shared';

function raise(world: World, realm: Realm, soldiers: number) {
  while (villagersOf(world, realm.id).length < 20) spawnVillager(world, realm);
  giveBuilding(world, realm, 'watchtower', 4, 0);
  const r = applyCommand(world, { type: 'SetWorkforce', actor: realm.owner, realmId: realm.id, jobs: { food: 20 - soldiers, guard: soldiers } });
  expect(r.ok).toBe(true);
}

function twoVillages(a = 10, b = 5) {
  const world = newWorld(21, 2, calm);
  const [r1, r2] = world.realms as [Realm, Realm];
  raise(world, r1, a);
  raise(world, r2, b);
  runTicks(world, 60);
  Object.assign(r2.stock, { coin: 200, grain: 300, metal: 20 });
  const ally = (realm: Realm, to: Realm, action: string) => applyCommand(world, { type: 'Alliance', actor: realm.owner, realmId: realm.id, to: to.id, action } as never);
  const order = (realm: Realm, squadId: number, o: Record<string, unknown>) => applyCommand(world, { type: 'SquadOrder', actor: realm.owner, realmId: realm.id, squadId, order: o } as never);
  return { world, r1, r2, ally, order };
}

describe('village wars', () => {
  it('war is declared in the open, and allies must break their alliance first', () => {
    const { r1, r2, ally, order } = twoVillages();
    expect(order(r1, r1.squads[0]!.id, { kind: 'attack', targetRealm: r2.id }).ok).toBe(false); // not at war
    ally(r1, r2, 'propose');
    ally(r2, r1, 'accept');
    expect(ally(r1, r2, 'war').ok).toBe(false);
    ally(r1, r2, 'break');
    expect(ally(r1, r2, 'war').ok).toBe(true);
    expect(atWar(r1, r2) && atWar(r2, r1)).toBe(true);
    expect(ally(r1, r2, 'propose').ok).toBe(false);
  });

  it('squads marched on an enemy village fight its defenders live, and the stronger side wins', () => {
    const { world, r1, r2, ally, order } = twoVillages(10, 5);
    ally(r1, r2, 'war');
    for (const s of r1.squads) expect(order(r1, s.id, { kind: 'attack', targetRealm: r2.id }).ok).toBe(true);
    const before = fieldPower(world, r2);
    for (let i = 0; i < 12 && !(warWith(r1, r2.id)!.sacked > 0); i++) runTicks(world, world.config.time.ticksPerDay / 2);
    const w = warWith(r1, r2.id)!;
    expect(w.kills + warWith(r2, r1.id)!.kills).toBeGreaterThan(0); // blood was shed
    expect(fieldPower(world, r2)).toBeLessThan(before);
    expect(w.sacked).toBe(1);
    expect(warWith(r2, r1.id)!.wasSacked).toBe(1);
  });

  it('an undefended village is sacked: coin and goods change hands and the attackers go home', () => {
    const { world, r1, r2, ally, order } = twoVillages(5, 5);
    for (const v of villagersOf(world, r2.id)) if (v.squadId !== null) v.hp = 0.1; // all wounded
    ally(r1, r2, 'war');
    const coin1 = r1.stock.coin!;
    const coin2 = r2.stock.coin!;
    order(r1, r1.squads[0]!.id, { kind: 'attack', targetRealm: r2.id });
    for (let i = 0; i < 10 && warWith(r1, r2.id)!.sacked === 0; i++) runTicks(world, world.config.time.ticksPerDay / 2);
    expect(warWith(r1, r2.id)!.sacked).toBe(1);
    expect(r1.stock.coin!).toBeGreaterThan(coin1);
    expect(r2.stock.coin!).toBeLessThan(coin2);
    expect(r1.squads[0]!.order.kind).toBe('post');
  });

  it('peace is offered and accepted; a computer village accepts when it is losing', () => {
    const { world, r1, r2, ally } = twoVillages(10, 5);
    ally(r1, r2, 'war');
    expect(ally(r2, r1, 'acceptPeace').ok).toBe(false);
    expect(ally(r1, r2, 'peace').ok).toBe(true);
    warWith(r2, r1.id)!.losses = 4;
    botWarTurn(world, r2);
    expect(atWar(r1, r2)).toBe(false);
  });

  it('a stronger computer village at war marches on its enemy by itself', () => {
    const { world, r1, r2, ally } = twoVillages(5, 10);
    ally(r1, r2, 'war');
    botWarTurn(world, r2);
    expect(r2.squads.some((s) => s.order.kind === 'attack' && s.order.targetRealm === r1.id)).toBe(true);
  });
});
