// M1 acceptance checks from the project brief.
import { describe, expect, it } from 'vitest';
import { applyCommand, serializeWorld, restoreWorld, villagersOf, runTicks } from '../src/index';
import { newWorld, runDays } from './helpers';

describe('M1 acceptance', () => {
  it('30 game days from the start state: population grows from 20 without collapsing', () => {
    const world = newWorld(42);
    const realm = world.realms[0]!;
    let lowest = Infinity;
    for (let day = 1; day <= 30; day++) {
      runDays(world, 1);
      lowest = Math.min(lowest, villagersOf(world, realm.id).length);
    }
    const final = villagersOf(world, realm.id).length;
    expect(final).toBeGreaterThan(20);
    expect(lowest).toBeGreaterThanOrEqual(18); // never collapses
    expect(realm.stock.food).toBeGreaterThan(0);
  });

  it('two runs with the same seed give byte-identical results', () => {
    const a = newWorld(1234, 3);
    const b = newWorld(1234, 3);
    runDays(a, 10);
    runDays(b, 10);
    expect(serializeWorld(a)).toBe(serializeWorld(b));
  });

  it('different seeds give different worlds', () => {
    expect(serializeWorld(newWorld(1))).not.toBe(serializeWorld(newWorld(2)));
  });

  it('saving and restoring mid-run changes nothing', () => {
    const straight = newWorld(77, 2);
    runDays(straight, 6);
    const halfway = newWorld(77, 2);
    runDays(halfway, 3);
    const restored = restoreWorld(serializeWorld(halfway));
    runDays(restored, 3);
    expect(serializeWorld(restored)).toBe(serializeWorld(straight));
  });

  it('starvation: after a one-day grace period, one villager is lost per game day', () => {
    const world = newWorld(42);
    const realm = world.realms[0]!;
    realm.stock.food = 0;
    // Nobody gathers food, so the realm stays at zero.
    expect(applyCommand(world, { type: 'SetPriorities', actor: realm.owner, realmId: realm.id, priorities: { food: 0, wood: 1, stone: 1, build: 0 } })).toEqual({ ok: true });
    const pops: number[] = [];
    for (let day = 1; day <= 6; day++) {
      runTicks(world, world.config.time.ticksPerDay);
      pops.push(villagersOf(world, realm.id).length);
    }
    // Day 1 is the grace day; from day 2 one villager dies each day.
    expect(pops).toEqual([20, 19, 18, 17, 16, 15]);
    expect(realm.deaths).toBe(5);
    expect(realm.stock.food).toBe(0);
  });
});
