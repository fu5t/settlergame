// Auto-fill workplaces and the per-cause resource ledger behind the top-bar breakdown.
import { describe, expect, it } from 'vitest';
import { applyCommand, spawnVillager, villagersOf } from '../src/index';
import { AUTO_FILL, freeWorkplaces } from '../src/workforce';
import { calm, giveBuilding, newWorld, runDays } from './helpers';

describe('auto-fill empty workplaces', () => {
  it('puts newcomers and idle people into free workplaces, then farming', () => {
    const w = newWorld(7, 1, calm);
    const r = w.realms[0]!;
    giveBuilding(w, r, 'sawmill');
    const res = applyCommand(w, { type: 'SetWorkforce', actor: r.owner, realmId: r.id, jobs: {}, autoAssign: AUTO_FILL });
    expect(res.ok).toBe(true);
    expect(villagersOf(w, r.id).filter((v) => v.role === null)).toHaveLength(0);
    expect(r.workforce.autoAssign).toBe(AUTO_FILL);
    const before = villagersOf(w, r.id).length;
    spawnVillager(w, r);
    expect(villagersOf(w, r.id).length).toBe(before + 1);
    expect(villagersOf(w, r.id).filter((v) => v.role === null)).toHaveLength(0);
    expect(Object.values(freeWorkplaces(w, r)).every((n) => n > 0)).toBe(true);
  });
  it('rejects unknown groups still', () => {
    const w = newWorld(7, 1, calm);
    const r = w.realms[0]!;
    const res = applyCommand(w, { type: 'SetWorkforce', actor: r.owner, realmId: r.id, jobs: {}, autoAssign: 'nope' });
    expect(res.ok).toBe(false);
  });
});

describe('resource flow ledger', () => {
  it('records what was made and eaten over a day', () => {
    const w = newWorld(3, 1, calm);
    runDays(w, 3);
    const r = w.realms[0]!;
    const flow = r.lastDayFlow ?? {};
    const all = Object.values(flow).flatMap((m) => Object.keys(m));
    expect(all.some((k) => k.startsWith('Made by'))).toBe(true);
    expect(all.some((k) => k === 'Eaten by villagers')).toBe(true);
  });
});

describe('new village default', () => {
  it('new villagers start in the idle pool', () => {
    const w = newWorld(3, 2, calm);
    for (const r of w.realms) expect(r.workforce.autoAssign).toBeNull();
  });
});
