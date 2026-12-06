// Grand campaign: map and nations.
import { describe, expect, it } from 'vitest';
import { defaultGrandConfig } from '../src/grand/config';
import { neighboursOf } from '../src/grand/nations';
import { createGrandWorld, serializeGrand } from '../src/grand/world';

const world = createGrandWorld(7, defaultGrandConfig());

describe('grand map', () => {
  it('is the same for the same seed', () => {
    expect(serializeGrand(createGrandWorld(7, defaultGrandConfig()))).toBe(serializeGrand(world));
  });

  it('has a few hundred provinces and sea zones, every cell belongs to one', () => {
    const land = world.provinces.filter((p) => !p.sea);
    expect(land.length).toBeGreaterThan(150);
    expect(land.length).toBeLessThan(350);
    expect(world.provinces.some((p) => p.sea)).toBe(true);
    expect(world.map.prov.every((id) => id >= 0 && id < world.provinces.length)).toBe(true);
    for (const p of world.provinces) expect(world.map.prov[p.cy * world.map.w + p.cx]).toBe(p.id);
  });

  it('neighbours are symmetric', () => {
    for (const p of world.provinces) for (const n of p.neighbors) expect(world.provinces[n]!.neighbors).toContain(p.id);
  });

  it('every land province has a people, faith, good, development and name', () => {
    const cfg = defaultGrandConfig();
    for (const p of world.provinces.filter((q) => !q.sea)) {
      expect(cfg.peoples.kinds[p.race]?.subraces[p.sub], `${p.name} ${p.race}/${p.sub}`).toBeDefined();
      expect(cfg.religions[p.religion]).toBeDefined();
      expect(cfg.goods[p.good]).toBeDefined();
      expect(p.dev.tax + p.dev.prod + p.dev.man).toBeGreaterThanOrEqual(3);
      expect(p.name.length).toBeGreaterThan(2);
    }
    const races = new Set(world.provinces.filter((q) => !q.sea).map((p) => p.race));
    expect(races.size).toBe(5);
  });

  it('places of power exist and boost their school', () => {
    const sites = world.provinces.filter((p) => p.site);
    expect(sites.length).toBeGreaterThanOrEqual(6);
    for (const p of sites) expect(p.magic[defaultGrandConfig().wonders[p.site!]!.school]).toBeGreaterThanOrEqual(2);
  });
});

describe('grand nations', () => {
  it('about 34 nations hold most of the land; the rest is wild, some with lairs', () => {
    const land = world.provinces.filter((p) => !p.sea);
    expect(world.nations.length).toBeGreaterThanOrEqual(25);
    const owned = land.filter((p) => p.owner !== null).length;
    expect(owned / land.length).toBeGreaterThan(0.7);
    expect(land.some((p) => p.owner === null && p.lair)).toBe(true);
    expect(land.every((p) => p.owner === null || p.cores.includes(p.owner))).toBe(true);
  });

  it('every nation has a capital it owns, a living ruler, a council and estates', () => {
    for (const n of world.nations) {
      expect(world.provinces[n.capital]!.owner).toBe(n.id);
      const ruler = world.characters.find((c) => c.id === n.ruler)!;
      expect(ruler.rank).toBe('ruler');
      expect(ruler.nation).toBe(n.id);
      expect(n.council).toHaveLength(3);
      expect(n.estates.length).toBeGreaterThanOrEqual(2);
      for (const v of Object.values(n.policies)) expect(Math.abs(v)).toBeLessThanOrEqual(30);
    }
  });

  it('a nation is contiguous by land from its capital', () => {
    for (const n of world.nations) {
      const mine = new Set(world.provinces.filter((p) => p.owner === n.id).map((p) => p.id));
      const seen = new Set([n.capital]);
      const q = [n.capital];
      while (q.length) for (const x of world.provinces[q.shift()!]!.neighbors) if (mine.has(x) && !seen.has(x)) { seen.add(x); q.push(x); }
      expect(seen.size).toBe(mine.size);
    }
  });

  it('neighbouring nations have opinions of each other', () => {
    const n = world.nations.find((x) => neighboursOf(world, x.id).length > 0)!;
    const o = neighboursOf(world, n.id)[0]!;
    expect(n.relations[String(o)]).toBeDefined();
  });
});
