// Your war band in a province you look inside: real squads you order, struck when it marches on (phase 11).
import { describe, expect, it } from 'vitest';
import type { Character } from '@game/shared';
import { createGrandWorld, createWorld, defaultConfig, defaultGrandConfig, ensureVillages, sideLinks } from '@game/sim';
import { Visits } from '../src/visits';

describe('war band in a visit', () => {
  it('appears as squads when you look, takes orders, and leaves with the band', () => {
    const grand = createGrandWorld(7, defaultGrandConfig());
    ensureVillages(grand);
    const p = grand.provinces.find((x) => !x.sea && sideLinks(grand, x.id).w)!;
    const c = grand.characters.find((x) => x.alive) as Character;
    c.player = 'p1';
    c.band = { at: p.id, path: [], progress: 0, men: 8, mustered: 8, casualties: 0, returning: false, fighting: false, from: sideLinks(grand, p.id).w!.province };
    const visits = new Visits({ world: createWorld(1, defaultConfig()), grand });
    const r = visits.start('p1', p.id);
    expect(r.view?.mode).toBe('sim');
    const band = r.view!.band!;
    expect(band).toBeGreaterThan(0);
    const camp = r.view!.snapshot!.realms.find((x) => x.id === band)!;
    expect(camp.squads.length).toBe(2);
    expect(r.view!.snapshot!.villagers.filter((v) => v.realmId === band).length).toBe(8);
    expect(c.band.onSite).toBe(grand.day);
    // Someone else's orders and other kinds of command are refused; a squad order works.
    expect(visits.command('p2', { type: 'SquadOrder', realmId: band, squadId: camp.squads[0]!.id, order: { kind: 'move', x: 20, y: 20 } }).ok).toBe(false);
    expect(visits.command('p1', { type: 'Trade', realmId: band, resource: 'wood', amount: 1 } as never).ok).toBe(false);
    expect(visits.command('p1', { type: 'SquadOrder', realmId: band, squadId: camp.squads[0]!.id, order: { kind: 'move', x: 20, y: 20 } }).ok).toBe(true);
    for (let i = 0; i < 30; i++) visits.step();
    expect(visits.stateFor('p1', 1)!.band).toBe(band);
    // The band marches on: the camp is struck.
    c.band.path = [sideLinks(grand, p.id).w!.province];
    visits.step();
    expect(visits.stateFor('p1', 1)!.band).toBeUndefined();
    expect(visits.stateFor('p1', 1)!.snapshot.realms.some((x) => x.id === band)).toBe(false);
    visits.stop('p1');
    expect(visits.openCount).toBe(0);
  });
});
