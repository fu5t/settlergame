// Build the tile village of some provinces and time it (and a day of it running).
// npx tsx packages/sim/harness/visit.ts [seed] [provinces]
import { createGrandWorld, defaultConfig, defaultGrandConfig, ensureVillages, hydrateProvince, tick, buildingsOf, villagersOf } from '../src/index';

const seed = Number(process.argv[2] ?? 7);
const count = Number(process.argv[3] ?? 6);
const g = createGrandWorld(seed, defaultGrandConfig());
ensureVillages(g);
const cfg = defaultConfig();
const land = g.provinces.filter((p) => !p.sea);
for (let i = 0; i < count; i++) {
  const p = land[Math.floor((i * land.length) / count)]!;
  const t0 = performance.now();
  const pv = hydrateProvince(g, cfg, p.id, 0)!;
  const built = performance.now() - t0;
  const t1 = performance.now();
  for (let k = 0; k < cfg.time.ticksPerDay; k++) tick(pv.world);
  const day = performance.now() - t1;
  const v = g.villages![p.id]!;
  const bs = buildingsOf(pv.world, pv.realmId);
  const kinds: Record<string, number> = {};
  for (const b of bs) kinds[b.type] = (kinds[b.type] ?? 0) + 1;
  console.log(`${p.name} (${p.terrain}) pop ${v.pop} wealth ${Math.round(v.wealth)}: ${villagersOf(pv.world, pv.realmId).length} villagers, ${bs.length} buildings; build ${built.toFixed(0)} ms, one day ${day.toFixed(0)} ms (${(day / cfg.time.ticksPerDay).toFixed(2)} ms/tick)`);
  console.log('  ', JSON.stringify(kinds));
}
