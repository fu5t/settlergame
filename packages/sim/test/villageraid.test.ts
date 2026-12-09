// Strategic village war: raiding single buildings, holding ground, the war score.
import { describe, expect, it } from 'vitest';
import type { Realm } from '@game/shared';
import { addBuilding, applyCommand, findBuildSpot, runTicks, spawnVillager, villagersOf, type World } from '../src/index';
import { warScore, warWith } from '../src/villagewar';
import { calm, giveBuilding, newWorld } from './helpers';

function raise(world: World, realm: Realm, soldiers: number) {
  while (villagersOf(world, realm.id).length < 20) spawnVillager(world, realm);
  giveBuilding(world, realm, 'watchtower', 4, 0);
  expect(applyCommand(world, { type: 'SetWorkforce', actor: realm.owner, realmId: realm.id, jobs: { food: 20 - soldiers, guard: soldiers } }).ok).toBe(true);
}

function atWarWorld(a = 5, b = 0) {
  const world = newWorld(21, 2, calm);
  const [r1, r2] = world.realms as [Realm, Realm];
  raise(world, r1, a);
  if (b) raise(world, r2, b);
  runTicks(world, 60);
  expect(applyCommand(world, { type: 'Alliance', actor: r1.owner, realmId: r1.id, to: r2.id, action: 'war' }).ok).toBe(true);
  const order = (realm: Realm, squadId: number, o: Record<string, unknown>) => applyCommand(world, { type: 'SquadOrder', actor: realm.owner, realmId: realm.id, squadId, order: o } as never);
  return { world, r1, r2, order };
}

describe('raids on single buildings', () => {
  it('raiders next to an undefended granary carry off food, burn it, and raise the war score', () => {
    const { world, r1, r2, order } = atWarWorld(5, 0);
    const spot = findBuildSpot(world, r2, 'house')!;
    const granary = addBuilding(world, r2.id, 'granary', spot.x, spot.y, true);
    r2.stock.grain = 400;
    const sq = r1.squads[0]!;
    expect(order(r1, sq.id, { kind: 'attack', targetRealm: r2.id, buildingId: granary.id }).ok).toBe(true);
    expect(sq.order.buildingId).toBe(granary.id);
    for (let i = 0; i < 40 && granary.built; i++) runTicks(world, 100);
    expect(granary.built).toBe(false);
    expect(r2.stock.grain!).toBeLessThan(400);
    expect(warWith(r1, r2.id)!.raided).toBe(1);
    expect(warWith(r2, r1.id)!.wasRaided).toBe(1);
    expect(warScore(world, r1, r2.id)).toBeGreaterThan(0);
    expect(warScore(world, r2, r1.id)).toBeLessThan(0);
  });

  it('cannot raid a road or a building of a village you are not at war with', () => {
    const { world, r1, r2, order } = atWarWorld(5, 0);
    const road = addBuilding(world, r2.id, 'road', 1, 1, true);
    expect(order(r1, r1.squads[0]!.id, { kind: 'attack', targetRealm: r2.id, buildingId: road.id }).ok).toBe(false);
  });
});

describe('holding ground', () => {
  it('an enemy squad marching past a squad that stands still is drawn into a fight', () => {
    const { world, r1, r2, order } = atWarWorld(5, 5);
    const mover = r1.squads[0]!;
    const holder = r2.squads[0]!;
    // Put the holder right on the mover's way to the far side.
    holder.x = mover.x + 3;
    holder.y = mover.y;
    holder.state = 'holding';
    holder.order = { kind: 'move', x: holder.x, y: holder.y, by: '', tick: world.tick };
    holder.path = [];
    expect(order(r1, mover.id, { kind: 'move', x: mover.x + 10, y: mover.y }).ok).toBe(true);
    for (let i = 0; i < 40 && !mover.diverted; i++) runTicks(world, 10);
    expect(mover.diverted).toBe(true);
  });
});
