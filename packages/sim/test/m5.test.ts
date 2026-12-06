// Roadmap M5: event log, building status, daily change, save migration.
import { describe, expect, it } from 'vitest';
import { addBuilding, applyCommand, findBuildSpot, restoreWorld, runTicks, serializeWorld } from '../src/index';
import { newWorld, runDays } from './helpers';

const DAY = 600;

describe('event log', () => {
  it('is identical for the same seed', () => {
    const a = newWorld(5, 2);
    const b = newWorld(5, 2);
    runDays(a, 12);
    runDays(b, 12);
    expect(a.log.length).toBeGreaterThan(5);
    expect(JSON.stringify(a.log)).toBe(JSON.stringify(b.log));
  });

  it('records placements, completions, births and starvation with reasons', () => {
    const world = newWorld(42);
    runDays(world, 30);
    const types = new Set(world.log.map((e) => e.type));
    for (const t of ['placed', 'built', 'birth']) expect(types).toContain(t);
    const hungry = newWorld(42);
    const r = hungry.realms[0]!;
    r.stock.food = 0;
    applyCommand(hungry, { type: 'SetPriorities', actor: r.owner, realmId: r.id, priorities: { food: 0, wood: 1, stone: 0, build: 0 } });
    runTicks(hungry, DAY * 3);
    const lines = hungry.log.map((e) => e.message);
    expect(lines.some((m) => m.startsWith('Not enough food!'))).toBe(true);
    expect(lines.some((m) => m.includes('starved to death'))).toBe(true);
  });

  it('warns when food runs low', () => {
    const world = newWorld(42);
    const r = world.realms[0]!;
    r.stock.food = 25; // 20 eat per day: after day 1 only 5 left
    applyCommand(world, { type: 'SetPriorities', actor: r.owner, realmId: r.id, priorities: { food: 0, wood: 1, stone: 0, build: 0 } });
    runTicks(world, DAY);
    expect(world.log.some((e) => e.type === 'shortage' && e.message.startsWith('Food is running low'))).toBe(true);
  });

  it('keeps only the newest lines', () => {
    const world = newWorld(42);
    world.config.log.maxEntries = 10;
    runDays(world, 20);
    expect(world.log.length).toBeLessThanOrEqual(10);
  });
});

describe('building status and idle reasons', () => {
  const setup = (priorities: { food: number; wood: number; stone: number; build: number }) => {
    const world = newWorld(42);
    const r = world.realms[0]!;
    for (const type of ['farm', 'woodcutter', 'quarry', 'house'] as const) {
      const spot = findBuildSpot(world, r, type)!;
      addBuilding(world, r.id, type, spot.x, spot.y, true);
    }
    applyCommand(world, { type: 'SetPriorities', actor: r.owner, realmId: r.id, priorities });
    runTicks(world, 61);
    const status = (type: string) => world.buildings.find((b) => b.type === type)!;
    return { world, r, status };
  };

  it('farm, woodcutter camp and quarry are "working" when staffed', () => {
    const { status } = setup({ food: 1, wood: 1, stone: 1, build: 0 });
    for (const t of ['farm', 'woodcutter', 'quarry']) {
      expect(status(t).status).toBe('working');
      expect(status(t).statusReason).toMatch(/of 3 workers/);
    }
  });

  it('each producer is "idle" with the reason when its priority is 0', () => {
    const { world, status } = setup({ food: 0, wood: 0, stone: 0, build: 1 });
    expect(status('farm').statusReason).toBe('No workers: the Food priority is 0.');
    expect(status('woodcutter').statusReason).toBe('No workers: the Wood priority is 0.');
    expect(status('quarry').statusReason).toBe('No workers: the Stone priority is 0.');
    for (const t of ['farm', 'woodcutter', 'quarry']) expect(status(t).status).toBe('idle');
    expect(world.log.some((e) => e.type === 'idle' && e.message.startsWith('Quarry idle.'))).toBe(true);
  });

  it('a producer is idle with "has all the people its priority allows" when outnumbered', () => {
    const { world, r, status } = setup({ food: 1, wood: 1, stone: 1, build: 0 });
    const spot = findBuildSpot(world, r, 'quarry')!;
    for (let i = 0; i < 3; i++) {
      const s = findBuildSpot(world, r, 'quarry') ?? spot;
      addBuilding(world, r.id, 'quarry', s.x, s.y, true);
    }
    applyCommand(world, { type: 'SetPriorities', actor: r.owner, realmId: r.id, priorities: { food: 10, wood: 10, stone: 1, build: 0 } });
    runTicks(world, 120);
    const quarries = world.buildings.filter((b) => b.type === 'quarry');
    expect(quarries.some((q) => q.status === 'idle' && q.statusReason.includes('raise Stone'))).toBe(true);
    void status;
  });

  it('hut and house are "ok"', () => {
    const { status } = setup({ food: 1, wood: 1, stone: 1, build: 0 });
    expect(status('hut').status).toBe('ok');
    expect(status('house').status).toBe('ok');
  });

  it('a site is "waiting" without builders and "construction" with them', () => {
    const world = newWorld(42);
    const r = world.realms[0]!;
    const spot = findBuildSpot(world, r, 'farm')!;
    applyCommand(world, { type: 'SetPriorities', actor: r.owner, realmId: r.id, priorities: { food: 1, wood: 1, stone: 0, build: 0 } });
    applyCommand(world, { type: 'PlaceBuilding', actor: r.owner, realmId: r.id, building: 'farm', x: spot.x, y: spot.y });
    runTicks(world, 61);
    const site = world.buildings.find((b) => b.type === 'farm')!;
    expect(site.status).toBe('waiting');
    expect(site.statusReason).toMatch(/Build priority is 0/);
    applyCommand(world, { type: 'SetPriorities', actor: r.owner, realmId: r.id, priorities: { food: 1, wood: 1, stone: 0, build: 1 } });
    runTicks(world, 60);
    expect(site.status).toBe('construction');
  });
});

describe('daily change', () => {
  it('records how much each stock changed over the last full day', () => {
    const world = newWorld(42);
    const r = world.realms[0]!;
    expect(r.lastDayChange).toBeNull();
    const start = { ...r.stock };
    runTicks(world, DAY);
    expect(r.lastDayChange!.food).toBeCloseTo(r.stock.food - start.food, 6);
    expect(r.lastDayChange!.wood).toBeCloseTo(r.stock.wood - start.wood, 6);
  });
});

describe('save migration', () => {
  it('loads a save from milestones 1-4 (format version 1)', () => {
    const world = newWorld(42);
    runDays(world, 3);
    const old = JSON.parse(serializeWorld(world));
    old.version = 1;
    delete old.log;
    delete old.config.log;
    for (const b of old.buildings) {
      delete b.status;
      delete b.statusReason;
    }
    for (const r of old.realms) {
      delete r.dayStartStock;
      delete r.lastDayChange;
    }
    const restored = restoreWorld(JSON.stringify(old));
    expect(restored.version).toBe(2);
    expect(restored.log).toEqual([]);
    runDays(restored, 2);
    expect(restored.realms[0]!.lastDayChange).not.toBeNull();
  });
});
