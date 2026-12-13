// Sites: every place on the map as one record that remembers its people once visited.
import { describe, expect, it } from 'vitest';
import { botTurn } from '../src/bot';
import { defaultConfig } from '../src/config';
import { defaultGrandConfig } from '../src/grand/config';
import { dehydrateProvince, hydrateProvince } from '../src/grand/hydrate';
import { forgetOldSites, sitesDay, villageSite } from '../src/grand/sites';
import { runGrandDays } from '../src/grand/tick';
import { createGrandWorld, GRAND_VERSION, restoreGrand, serializeGrand } from '../src/grand/world';
import { tick } from '../src/tick';
import { buildingsOf, getRealm, villagersOf } from '../src/world';

const cfg = defaultConfig();

describe('sites', () => {
  it('makes one site per land village and one per lair, the same for the same seed', () => {
    const a = createGrandWorld(11, defaultGrandConfig());
    const b = createGrandWorld(11, defaultGrandConfig());
    expect(JSON.stringify(a.sites)).toBe(JSON.stringify(b.sites));
    const land = a.provinces.filter((p) => !p.sea);
    expect(a.sites!.filter((s) => s.kind === 'village').length).toBe(land.length);
    expect(a.sites!.filter((s) => s.kind === 'lair').length).toBe(land.filter((p) => p.lair && p.lair.threat > 0).length);
    for (const p of land) expect(villageSite(a, p.id)!.province).toBe(p.id);
  });

  it('a visited village is written back and rebuilt the same way', () => {
    const grand = createGrandWorld(7, defaultGrandConfig());
    const p = grand.provinces.filter((x) => !x.sea)[4]!;
    const first = hydrateProvince(grand, cfg, p.id, 0)!;
    // Live for a while: the builder and villagers change things.
    const realm = getRealm(first.world, first.realmId)!;
    for (let i = 0; i < cfg.time.ticksPerDay * 3; i++) {
      if (first.world.tick % cfg.work.reassignEveryTicks === 0) botTurn(first.world, realm);
      tick(first.world);
    }
    dehydrateProvince(grand, p.id, first);
    const site = villageSite(grand, p.id)!;
    expect(site.roster!.length).toBe(villagersOf(first.world, first.realmId).length);
    expect(new Set(site.roster!.map((r) => r.id)).size).toBe(site.roster!.length);
    const saved = JSON.stringify({ roster: site.roster, buildings: site.summary!.buildings });

    const second = hydrateProvince(grand, cfg, p.id, first.world.tick)!;
    const names = villagersOf(second.world, second.realmId).map((v) => `${v.personId}:${v.name}`);
    expect(names).toEqual(site.roster!.map((r) => `${r.id}:${r.name}`));
    const built = buildingsOf(second.world, second.realmId).map((b) => `${b.type}@${b.x},${b.y}`).sort();
    expect(built).toEqual(site.summary!.buildings.map((b) => `${b.type}@${b.x},${b.y}`).sort());
    // Writing the rebuilt village back changes nothing.
    dehydrateProvince(grand, p.id, second);
    expect(JSON.stringify({ roster: site.roster, buildings: site.summary!.buildings })).toBe(saved);
  });

  it('works out live, near and far, and turns a cleared lair into a ruin', () => {
    const grand = createGrandWorld(7, defaultGrandConfig());
    const p = grand.provinces.find((x) => !x.sea && x.neighbors.some((n) => !grand.provinces[n]!.sea))!;
    grand.villages![p.id]!.realmId = 1;
    sitesDay(grand);
    expect(villageSite(grand, p.id)!.detail).toBe('live');
    const nb = p.neighbors.find((n) => !grand.provinces[n]!.sea)!;
    expect(villageSite(grand, nb)!.detail).toBe('near');
    expect(grand.sites!.some((s) => s.detail === 'far')).toBe(true);
    const lairP = grand.provinces.find((x) => x.lair && x.lair.threat > 0);
    if (lairP) {
      lairP.lair = null;
      sitesDay(grand);
      expect(grand.sites!.find((s) => s.province === lairP.id && s.creature)!.kind).toBe('ruin');
    }
  });

  it('forgets the longest-unvisited places past the limit', () => {
    const grand = createGrandWorld(7, defaultGrandConfig());
    const land = grand.provinces.filter((x) => !x.sea).slice(0, 3);
    land.forEach((p, i) => {
      const pv = hydrateProvince(grand, cfg, p.id, 0)!;
      grand.day = i;
      dehydrateProvince(grand, p.id, pv);
    });
    forgetOldSites(grand, 2);
    expect(villageSite(grand, land[0]!.id)!.roster).toBeNull();
    expect(villageSite(grand, land[2]!.id)!.roster).not.toBeNull();
  });

  it('an old save without sites loads, gets them, and plays on the same as a fresh copy', () => {
    const grand = createGrandWorld(5, defaultGrandConfig());
    runGrandDays(grand, 40);
    const old = JSON.parse(serializeGrand(grand));
    delete old.sites;
    for (const v of old.villages) delete v.siteId;
    old.version = 1;
    const loaded = restoreGrand(JSON.stringify(old));
    expect(loaded.version).toBe(GRAND_VERSION);
    // Every village and every lair standing now (lairs cleared before the update leave no ruin).
    const kinds = (w: typeof grand) => w.sites!.filter((s) => s.kind === 'village' || s.kind === 'lair').length;
    expect(kinds(loaded)).toBe(kinds(grand));
    const fresh = restoreGrand(serializeGrand(grand));
    runGrandDays(loaded, 40);
    runGrandDays(fresh, 40);
    expect(loaded.rng).toBe(fresh.rng);
    expect(JSON.stringify(loaded.provinces)).toBe(JSON.stringify(fresh.provinces));
  });
});
