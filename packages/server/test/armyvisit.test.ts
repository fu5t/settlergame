// A world-map army standing in a province you look inside is there as soldiers; it leaves when it marches on.
import { describe, expect, it } from 'vitest';
import { createGrandWorld, createWorld, defaultConfig, defaultGrandConfig, ensureVillages, sideLinks } from '@game/sim';
import { Visits } from '../src/visits';

describe('army in a visit', () => {
  it('shows as soldiers while it stands there, and is struck when it leaves', () => {
    const grand = createGrandWorld(7, defaultGrandConfig());
    ensureVillages(grand);
    const p = grand.provinces.find((x) => !x.sea && sideLinks(grand, x.id).w)!;
    grand.armies.push({ id: 9001, nation: 0, name: 'Test host', at: p.id, path: [], progress: 0, regiments: [{ id: 1, unit: Object.keys(grand.config.units)[0]!, men: 600, morale: 1, xp: 0 }], general: null, siege: null, battle: null, stance: 'hold', retreating: false });
    const visits = new Visits({ world: createWorld(1, defaultConfig()), grand });
    const r = visits.start('p1', p.id);
    expect(r.view?.mode).toBe('sim');
    const realmsBefore = r.view!.snapshot!.realms.length;
    const camp = r.view!.snapshot!.realms.find((x) => x.name === 'Test host')!;
    expect(camp).toBeTruthy();
    expect(r.view!.snapshot!.villagers.filter((v) => v.realmId === camp.id).length).toBe(10);
    for (let i = 0; i < 10; i++) visits.step();
    grand.armies[0]!.at = sideLinks(grand, p.id).w!.province;
    visits.step();
    expect(visits.stateFor('p1', 1)!.snapshot.realms.length).toBe(realmsBefore - 1);
    visits.stop('p1');
  });
});
