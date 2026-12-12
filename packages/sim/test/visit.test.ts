// Tile villages for any province (looked into from the world map).
import { describe, expect, it } from 'vitest';
import { defaultConfig } from '../src/config';
import { defaultGrandConfig } from '../src/grand/config';
import { hydrateProvince, villagersFor, visitCfg } from '../src/grand/hydrate';
import { ensureVillages } from '../src/grand/village';
import { createGrandWorld } from '../src/grand/world';
import { tick } from '../src/tick';
import { buildingsOf, serializeWorld, villagersOf } from '../src/world';

const grand = createGrandWorld(7, defaultGrandConfig());
ensureVillages(grand);
const cfg = defaultConfig();
const land = grand.provinces.filter((p) => !p.sea);

describe('province tile villages', () => {
  it('builds a real village from the province numbers, the same every time', () => {
    const p = land[3]!;
    const a = hydrateProvince(grand, cfg, p.id, 0)!;
    const b = hydrateProvince(grand, cfg, p.id, 0)!;
    expect(serializeWorld(a.world)).toBe(serializeWorld(b.world));
    expect(a.world.width).toBe(visitCfg(grand).mapSize);
    expect(a.world.realms[0]!.name).toBe(grand.villages![p.id]!.name);
    expect(villagersOf(a.world, a.realmId).length).toBe(villagersFor(visitCfg(grand), grand.villages![p.id]!.pop));
    expect(buildingsOf(a.world, a.realmId).filter((x) => x.built).length).toBeGreaterThan(5);
    expect(a.world.villagers.every((v) => v.people === p.race)).toBe(true);
  });

  it('shows a bigger village for more people, and never touches the world map random stream', () => {
    const p = land[5]!;
    const v = grand.villages![p.id]!;
    const rng = grand.rng;
    const small = hydrateProvince(grand, cfg, p.id, 0)!;
    const pop = v.pop;
    v.pop = pop * 3;
    const big = hydrateProvince(grand, cfg, p.id, 0)!;
    v.pop = pop;
    expect(grand.rng).toBe(rng);
    expect(villagersOf(big.world, big.realmId).length).toBeGreaterThan(villagersOf(small.world, small.realmId).length);
    expect(buildingsOf(big.world, big.realmId).length).toBeGreaterThan(buildingsOf(small.world, small.realmId).length);
  });

  it('runs live with the normal rules, and refuses the sea', () => {
    const pv = hydrateProvince(grand, cfg, land[0]!.id, 0)!;
    for (let i = 0; i < cfg.time.ticksPerDay; i++) tick(pv.world);
    expect(villagersOf(pv.world, pv.realmId).length).toBeGreaterThan(0);
    expect(villagersOf(pv.world, pv.realmId).some((v) => v.state !== 'idle')).toBe(true);
    const sea = grand.provinces.find((p) => p.sea)!;
    expect(hydrateProvince(grand, cfg, sea.id, 0)).toBeNull();
  });
});
