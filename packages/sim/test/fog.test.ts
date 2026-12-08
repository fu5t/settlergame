// Fog of war: what a village sees on its own map, and what a player knows of world-map provinces.
import { describe, expect, it } from 'vitest';
import { buildingVisibility, createGrandWorld, defaultGrandConfig, hutOf, knowledgeMap, provincesAround, realmIntel, restoreGrand, seesTile, serializeGrand, sightGrid, spawnPlayer } from '../src/index';
import { newWorld } from './helpers';

describe('village fog of war', () => {
  it('sees around its own town hall but not the far side of the map', () => {
    const w = newWorld(42, 2);
    const [a, b] = w.realms;
    const grid = sightGrid(w.config, w, a!.id, 0);
    const myHut = hutOf(w, a!);
    const theirHut = hutOf(w, b!);
    expect(seesTile(grid, w.width, myHut.x, myHut.y)).toBe(true);
    expect(Math.hypot(theirHut.x - myHut.x, theirHut.y - myHut.y)).toBeGreaterThan(w.config.fog.hut + 3);
    expect(seesTile(grid, w.width, theirHut.x, theirHut.y)).toBe(false);
    // Some fog somewhere, some sight somewhere.
    expect(grid.some((v) => v === 0)).toBe(true);
    expect(grid.some((v) => v === 1)).toBe(true);
  });

  it('allies share sight, and an envoy sees the middle of the village it lives in', () => {
    const w = newWorld(42, 2);
    const [a, b] = w.realms;
    const theirHut = hutOf(w, b!);
    a!.allies = [b!.id];
    expect(seesTile(sightGrid(w.config, w, a!.id, 0), w.width, theirHut.x, theirHut.y)).toBe(true);
    a!.allies = [];
    a!.envoys = { [b!.id]: 5 };
    expect(seesTile(sightGrid(w.config, w, a!.id, 3), w.width, theirHut.x, theirHut.y)).toBe(true);
    expect(seesTile(sightGrid(w.config, w, a!.id, 9), w.width, theirHut.x, theirHut.y)).toBe(false);
  });

  it('hides what other villages are building unless you know them well', () => {
    const w = newWorld(42, 2);
    const [a, b] = w.realms;
    const hall = w.buildings.find((x) => x.id === b!.hutId)!;
    const site = { ...hall, id: -1, type: 'house', built: false };
    const house = { ...site, built: true };
    const far = realmIntel(w.config, w, a!, b!, 0);
    expect(far).toBeLessThan(w.config.fog.knowSitesAt);
    expect(buildingVisibility(w.config, site, false, false, far)).toBe('hidden');
    expect(buildingVisibility(w.config, site, false, true, far)).toBe('seen');
    expect(buildingVisibility(w.config, house, false, false, 0.6)).toBe('known');
    expect(buildingVisibility(w.config, house, false, false, 0.3)).toBe('hidden');
    expect(buildingVisibility(w.config, hall, false, false, 0.1)).toBe('known');
    // An envoy sharpens what you know.
    w.config.intel.lossPerTile = 0.005;
    const near = realmIntel(w.config, w, a!, b!, 0);
    a!.envoys = { [b!.id]: 10 };
    expect(realmIntel(w.config, w, a!, b!, 0)).toBeGreaterThan(near);
  });
});

describe('world map knowledge', () => {
  it('knows its own realm exactly and far lands barely', () => {
    const w = createGrandWorld(7, defaultGrandConfig());
    const me = spawnPlayer(w, 'p1', 'Testford');
    const k = knowledgeMap(w, me);
    const home = me.village!.province;
    expect(k[home]).toBe(1);
    const mineAll = w.provinces.filter((p) => p.owner === me.nation);
    for (const p of mineAll) expect(k[p.id]).toBe(1);
    const min = Math.min(...k);
    expect(min).toBeLessThan(0.5);
    expect(min).toBeGreaterThanOrEqual(0.15);
  });

  it('an alliance makes the ally better known', () => {
    const w = createGrandWorld(7, defaultGrandConfig());
    const me = spawnPlayer(w, 'p1', 'Testford');
    const nation = w.nations[me.nation!]!;
    const other = w.provinces.find((p) => p.owner !== null && p.owner !== nation.id)!;
    const before = knowledgeMap(w, me)[other.id]!;
    nation.relations[String(other.owner)] = { opinion: 0, alliance: true, rival: false, marriage: false, truceUntil: 0, access: false };
    expect(knowledgeMap(w, me)[other.id]!).toBeGreaterThan(before);
  });

  it('finds a neighbour in most directions around the home province', () => {
    const w = createGrandWorld(7, defaultGrandConfig());
    const me = spawnPlayer(w, 'p1', 'Testford');
    const around = provincesAround(w, w.provinces[me.village!.province]!);
    const found = Object.values(around).filter(Boolean);
    expect(found.length).toBeGreaterThanOrEqual(2);
    for (const p of found) expect(w.provinces[me.village!.province]!.neighbors).toContain(p!.id);
  });

  it('old saves without the knowledge settings get them filled in', () => {
    const w = createGrandWorld(7, defaultGrandConfig());
    delete (w.config as { intel?: unknown }).intel;
    const back = restoreGrand(serializeGrand(w));
    expect((back.config as { intel: { base: number } }).intel.base).toBeGreaterThan(0);
  });
});
