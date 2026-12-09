// Robustness: garbage commands never throw or corrupt the world, save/load never changes the game,
// and the market's daily limit counts every trade. Bigger runs: npx tsx packages/sim/harness/stress.ts
import { describe, expect, it } from 'vitest';
import { applyCommand, applyGrandCommand, createGrandWorld, defaultGrandConfig, restoreWorld, runGrandDays, serializeWorld, spawnPlayer } from '../src/index';
import { trade } from '../src/market';
import { commandShapeProblem } from '../src/commandShape';
import { badNumbers, fuzzCommand, fuzzGrandCommand, grandProblems, Rand, worldProblems } from '../harness/stresslib';
import { giveBuilding, newWorld, runDays } from './helpers';
import type { Command } from '@game/shared';

describe('robustness', () => {
  it('rejects commands with the wrong shape before any rule reads them', () => {
    const base = { actor: 'player1', realmId: 1 };
    const bad: unknown[] = [
      { ...base, type: 'Give', to: 2, resource: '__proto__', amount: 5 },
      { ...base, type: 'Trade', resource: 'constructor', amount: 5 },
      { ...base, type: 'Trade', resource: 'grain', amount: '5' },
      { ...base, type: 'Trade', resource: 'grain', amount: 1e300 },
      { ...base, type: 'PlaceBuilding', building: 'farm', x: 1.5, y: 2 },
      { ...base, type: 'SetWorkforce', jobs: { farming: -3 } },
      { ...base, type: 'SetWorkforce', jobs: { toString: 2 } },
      { ...base, type: 'SquadOrder', squadId: 1, order: null },
      { ...base, type: 'Growth', action: 'study', id: 'hasOwnProperty' },
      { ...base, type: 'Nope' },
      null,
    ];
    for (const c of bad) expect(commandShapeProblem(c as Command), JSON.stringify(c)).not.toBeNull();
    expect(commandShapeProblem({ ...base, type: 'Trade', resource: 'grain', amount: -5 })).toBeNull();
  });

  it('survives a stream of random and garbage commands from several players', () => {
    const w = newWorld(3, 3);
    const rand = new Rand(99);
    for (let day = 0; day < 12; day++) {
      runDays(w, 1);
      for (let i = 0; i < 60; i++) expect(() => applyCommand(w, fuzzCommand(w, rand))).not.toThrow();
    }
    expect(badNumbers(w, 'world')).toEqual([]);
    expect(worldProblems(w)).toEqual([]);
    expect(() => restoreWorld(serializeWorld(w))).not.toThrow();
  });

  it('world-map commands with garbage never throw', () => {
    const g = createGrandWorld(4, defaultGrandConfig());
    for (let i = 0; i < 3; i++) spawnPlayer(g, `p${i}`, `V${i}`);
    const rand = new Rand(5);
    for (let m = 0; m < 6; m++) {
      runGrandDays(g, 30);
      for (let i = 0; i < 60; i++) expect(() => applyGrandCommand(g, fuzzGrandCommand(g, rand))).not.toThrow();
    }
    expect(badNumbers(g, 'grand')).toEqual([]);
    expect(grandProblems(g)).toEqual([]);
  });

  it('saving and loading every day plays out exactly like never saving', () => {
    const a = newWorld(11, 2);
    let b = restoreWorld(serializeWorld(newWorld(11, 2)));
    for (let d = 0; d < 8; d++) {
      runDays(a, 1);
      runDays(b, 1);
      b = restoreWorld(serializeWorld(b));
    }
    expect(serializeWorld(b)).toBe(serializeWorld(a));
  });

  it('selling does not reset the daily trade limit', () => {
    const w = newWorld(1, 1);
    const realm = w.realms[0]!;
    giveBuilding(w, realm, 'market', 3, 1);
    realm.stock.coin = 10000;
    realm.stock.grain = 100;
    const limit = w.config.market.dailyLimitPerResource;
    expect(trade(w, realm, 'grain', -limit / 2)).toBeNull();
    expect(trade(w, realm, 'grain', limit / 2)).toBeNull();
    expect(trade(w, realm, 'grain', 5)).toMatch(/limit/);
  });
});
