// Enemy intel: your own spy network in other villages and realms.
import { describe, expect, it } from 'vitest';
import { applyCommand, createGrandWorld, defaultGrandConfig, knowledgeMap, realmIntel, spawnPlayer } from '../src/index';
import { intelEndOfDay } from '../src/intel';
import { applyGrandCommand } from '../src/grand/commands';
import { spiesMonth } from '../src/grand/intel';
import { newWorld } from './helpers';

describe('village spies', () => {
  it('a spy grows your network and what you know; it fades day by day', () => {
    const w = newWorld(42, 2, (c) => (c.intel.network.spyChance = 1));
    const [a, b] = w.realms;
    a!.stock.coin = 100;
    const before = realmIntel(w.config, w, a!, b!, 0);
    expect(applyCommand(w, { type: 'Alliance', actor: a!.owner, realmId: a!.id, to: b!.id, action: 'spy' }).ok).toBe(true);
    expect(a!.spies?.[b!.id]).toBeCloseTo(w.config.intel.network.spyGain);
    expect(a!.stock.coin).toBe(100 - w.config.intel.network.spyCost.coin);
    expect(realmIntel(w.config, w, a!, b!, 0)).toBeGreaterThan(before);
    const net = a!.spies![b!.id]!;
    intelEndOfDay(w, a!);
    expect(a!.spies![b!.id]!).toBeLessThan(net);
  });

  it('a caught spy makes them like you less', () => {
    const w = newWorld(42, 2, (c) => (c.intel.network.spyChance = 0.1));
    const [a, b] = w.realms;
    b!.squads.push(...Array.from({ length: 20 }, () => ({ ...(b!.squads[0] ?? ({} as never)) })));
    a!.stock.coin = 1000;
    for (let i = 0; i < 20; i++) applyCommand(w, { type: 'Alliance', actor: a!.owner, realmId: a!.id, to: b!.id, action: 'spy' });
    expect(a!.regard?.[b!.id] ?? 0).toBeLessThan(0);
  });

  it('squads near their hall watch them', () => {
    const w = newWorld(42, 2);
    const [a, b] = w.realms;
    const hall = w.buildings.find((x) => x.id === b!.hutId)!;
    a!.squads.push({ id: 999, name: 'Scouts', x: hall.x + 2, y: hall.y + 2 } as never);
    intelEndOfDay(w, a!);
    expect(a!.spies?.[b!.id] ?? 0).toBeGreaterThan(0);
  });

  it('Spycraft adds to what you know of everyone', () => {
    const w = newWorld(42, 2);
    const [a, b] = w.realms;
    const before = realmIntel(w.config, w, a!, b!, 0);
    a!.research.done.push('spycraft');
    expect(realmIntel(w.config, w, a!, b!, 0)).toBeCloseTo(Math.min(1, before + 0.15), 5);
  });
});

describe('world-map spies', () => {
  it('paying for spies sharpens what you know of that realm, and the network fades', () => {
    const w = createGrandWorld(7, defaultGrandConfig());
    w.config.intel.network.caught = 0;
    const me = spawnPlayer(w, 'p1', 'Testford');
    const other = w.provinces.find((p) => p.owner !== null && p.owner !== me.nation && knowledgeMap(w, me)[p.id]! < 0.8)!;
    const before = knowledgeMap(w, me)[other.id]!;
    me.gold = 100;
    expect(applyGrandCommand(w, { type: 'Spy', actor: me.player!, target: other.owner! }).ok).toBe(true);
    expect(me.gold).toBe(100 - w.config.intel.network.gold);
    expect(knowledgeMap(w, me)[other.id]!).toBeGreaterThan(before);
    const net = me.spies![String(other.owner)]!;
    spiesMonth(w);
    expect(me.spies![String(other.owner)]!).toBeLessThan(net);
  });
});
