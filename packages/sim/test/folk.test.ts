// Villager traits and faction leaning.
import { describe, expect, it } from 'vitest';
import { defaultConfig } from '../src/config';
import { defaultGrandConfig } from '../src/grand/config';
import { estateSway, factionOf, factionShares, rollFolk } from '../src/grand/folk';
import { dehydrateProvince, hydrateProvince } from '../src/grand/hydrate';
import { villageSite } from '../src/grand/sites';
import { createGrandWorld } from '../src/grand/world';

const cfg = defaultConfig();

describe('folk', () => {
  it('rolls the same traits and lean for the same seed, and keeps them across visits', () => {
    const run = () => {
      const grand = createGrandWorld(7, defaultGrandConfig());
      const p = grand.provinces.filter((x) => !x.sea)[4]!;
      const pv = hydrateProvince(grand, cfg, p.id, 0)!;
      dehydrateProvince(grand, p.id, pv);
      return { grand, p };
    };
    const a = run();
    const b = run();
    const ra = villageSite(a.grand, a.p.id)!.roster!;
    expect(JSON.stringify(ra)).toBe(JSON.stringify(villageSite(b.grand, b.p.id)!.roster));
    for (const r of ra) {
      expect(r.traits.length).toBeGreaterThanOrEqual(1);
      expect(Object.keys(r.lean).sort()).toEqual(['crafthall', 'hearth', 'oldways', 'warband']);
    }
    const before = JSON.stringify(ra.map((r) => [r.traits, r.lean]));
    const again = hydrateProvince(a.grand, cfg, a.p.id, 0)!;
    dehydrateProvince(a.grand, a.p.id, again);
    expect(JSON.stringify(villageSite(a.grand, a.p.id)!.roster!.slice(0, ra.length).map((r) => [r.traits, r.lean]))).toBe(before);
  });

  it('never gives clashing traits, and shares and estate sway add up', () => {
    const grand = createGrandWorld(3, defaultGrandConfig());
    const site = grand.sites![0]!;
    site.roster = Array.from({ length: 40 }, (_, i) => ({ id: i, name: 'x', female: false, born: 0, people: i % 2 ? 'orcs' : 'dwarves', sub: '', looks: 0, skill: { security: i * 2 }, traits: [], lean: {} }));
    for (const r of site.roster) {
      rollFolk(grand, site, r);
      expect(r.traits.includes('brave') && r.traits.includes('craven')).toBe(false);
      expect(factionOf(grand, r) === null || r.lean[factionOf(grand, r)!]! >= 40).toBe(true);
    }
    const shares = factionShares(grand, site)!;
    expect(Object.values(shares).reduce((s, x) => s + x, 0)).toBeLessThanOrEqual(1.0001);
    expect(estateSway(grand, site).clans).toBeCloseTo(shares.warband!, 5);
  });
});
