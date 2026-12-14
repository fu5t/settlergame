// War bands on the ground: a band standing in a province someone looks inside is there as real squads (phase 11).
import { describe, expect, it } from 'vitest';
import type { Character } from '@game/shared';
import { defaultConfig } from '../src/config';
import { defaultGrandConfig } from '../src/grand/config';
import { bandsDay } from '../src/grand/band';
import { arrivalSide, bandStandsIn, countBandLosses, pitchBandCamp, strikeBandCamp } from '../src/grand/bandsite';
import { sideLinks } from '../src/grand/borders';
import { hydrateProvince } from '../src/grand/hydrate';
import { ensureVillages } from '../src/grand/village';
import { createGrandWorld } from '../src/grand/world';
import { applyCommand } from '../src/commands';
import { tick } from '../src/tick';
import { getRealm, hutOf, villagersOf } from '../src/world';

const cfg = defaultConfig();

/** A fresh world map with one player whose band of `men` stands in a province it marched into from the east. */
function setup(men = 12) {
  const grand = createGrandWorld(7, defaultGrandConfig());
  ensureVillages(grand);
  const p = grand.provinces.find((x) => !x.sea && sideLinks(grand, x.id).e)!;
  const from = sideLinks(grand, p.id).e!.province;
  const c = grand.characters.find((x) => x.alive) as Character;
  c.player = 'p1';
  c.band = { at: p.id, path: [], progress: 0, men, mustered: men, casualties: 0, returning: false, fighting: false, from };
  const pv = hydrateProvince(grand, cfg, p.id, 0)!;
  return { grand, p, c, pv };
}

describe('war band on the ground', () => {
  it('pitches a camp of squads at the edge it came in from, owned by the player, leaving the village alone', () => {
    const { grand, p, c, pv } = setup();
    const rng = grand.rng;
    const before = villagersOf(pv.world, pv.realmId).length;
    expect(bandStandsIn(c, p.id)).toBe(true);
    expect(arrivalSide(grand, c, p.id)).toBe('e');
    const camp = pitchBandCamp(grand, pv.world, c, p.id);
    const realm = getRealm(pv.world, camp.realmId)!;
    expect(realm.owner).toBe('p1');
    expect(camp.men).toBe(12);
    expect(villagersOf(pv.world, camp.realmId).every((v) => v.role === 'guard' && v.squadId !== null)).toBe(true);
    expect(realm.squads.length).toBe(Math.ceil(12 / cfg.squads.size));
    expect(hutOf(pv.world, realm).x).toBeGreaterThan(pv.world.width * 0.75);
    expect(pv.world.dens.some((d) => d.realmId === camp.realmId)).toBe(false);
    expect(villagersOf(pv.world, pv.realmId).length).toBe(before);
    expect(grand.rng).toBe(rng);
  });

  it('takes squad orders, lives through days on the ground, and counts the fallen off the band (hired swords first)', () => {
    const { grand, p, c, pv } = setup();
    c.band!.mercs = 2;
    const camp = pitchBandCamp(grand, pv.world, c, p.id);
    const realm = getRealm(pv.world, camp.realmId)!;
    const hut = hutOf(pv.world, realm);
    const r = applyCommand(pv.world, { type: 'SquadOrder', actor: 'p1', realmId: camp.realmId, squadId: realm.squads[0]!.id, order: { kind: 'move', x: hut.x - 6, y: hut.y } });
    expect(r.ok).toBe(true);
    expect(applyCommand(pv.world, { type: 'SquadOrder', actor: 'p2', realmId: camp.realmId, squadId: realm.squads[0]!.id, order: { kind: 'move', x: hut.x - 6, y: hut.y } }).ok).toBe(false);
    for (let i = 0; i < cfg.time.ticksPerDay * 2; i++) tick(pv.world);
    expect(countBandLosses(grand, pv.world, c, camp)).toBe(0);
    expect(c.band!.men).toBe(12);
    // Three men fall.
    const dead = new Set(villagersOf(pv.world, camp.realmId).slice(0, 3).map((v) => v.id));
    pv.world.villagers = pv.world.villagers.filter((v) => !dead.has(v.id));
    expect(countBandLosses(grand, pv.world, c, camp)).toBe(3);
    expect(c.band!.men).toBe(9);
    expect(c.band!.mercs).toBe(0);
    expect(c.band!.casualties).toBe(1);
    expect(c.band!.returning).toBe(false);
  });

  it('a band cut below its breaking point runs for home', () => {
    const { grand, p, c, pv } = setup();
    c.village = { ...(c.village ?? ({} as NonNullable<Character['village']>)), province: sideLinks(grand, p.id).e!.province };
    const camp = pitchBandCamp(grand, pv.world, c, p.id);
    const keep = villagersOf(pv.world, camp.realmId)[0]!.id;
    pv.world.villagers = pv.world.villagers.filter((v) => v.realmId !== camp.realmId || v.id === keep);
    countBandLosses(grand, pv.world, c, camp);
    expect(c.band!.men).toBe(1);
    expect(c.band!.returning).toBe(true);
    expect(c.band!.path.length).toBeGreaterThan(0);
    expect(bandStandsIn(c, p.id)).toBe(false);
  });

  it('striking the camp leaves a working village behind', () => {
    const { grand, p, c, pv } = setup();
    const camp = pitchBandCamp(grand, pv.world, c, p.id);
    for (let i = 0; i < 50; i++) tick(pv.world);
    strikeBandCamp(pv.world, camp);
    expect(getRealm(pv.world, camp.realmId)).toBeUndefined();
    expect(pv.world.villagers.some((v) => v.realmId === camp.realmId)).toBe(false);
    expect(pv.world.buildings.some((b) => b.realmId === camp.realmId)).toBe(false);
    for (let i = 0; i < cfg.time.ticksPerDay; i++) tick(pv.world);
    expect(villagersOf(pv.world, pv.realmId).length).toBeGreaterThan(0);
  });

  it('on the ground, the band does not also fight the lair by the numbers', () => {
    const { grand, p, c } = setup();
    p.lair = { kind: Object.keys(grand.config.lairs)[0]!, threat: 50 } as typeof p.lair;
    c.band!.onSite = grand.day;
    bandsDay(grand);
    expect(c.band!.fighting).toBe(false);
    expect(c.band!.men).toBe(12);
    expect(p.lair!.threat).toBe(50);
    // A day after nobody watches any more, it fights the old way again.
    c.band!.onSite = grand.day - 2;
    bandsDay(grand);
    expect(c.band!.fighting).toBe(true);
  });
});
