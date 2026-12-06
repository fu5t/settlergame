// Measure the time of one sim tick on a 64x64 map with about 200 villagers.
//   npm run perf
import { addRealm, botTurn, createWorld, defaultConfig, runTicks, spawnVillager } from '../src/index';

const config = defaultConfig();
config.storage.base.food = 1e9; // so nobody starves and the count stays at 200
config.unrest.desertAt = 101; // 200 people in 60 beds would otherwise leave
const world = createWorld(42, config);
for (let i = 0; i < 3; i++) addRealm(world, { owner: `p${i}`, name: `R${i}` });
// Fill up to ~200 villagers (and give them food so nobody starves during the test).
let r = 0;
while (world.villagers.length < 200) spawnVillager(world, world.realms[r++ % 3]!);
for (const realm of world.realms) realm.stock.grain = 100000;
for (let t = 0; t < 600 * 5; t += 60) {
  for (const realm of world.realms) botTurn(world, realm);
  runTicks(world, 60);
}
const ticks = 3000;
const start = performance.now();
for (let t = 0; t < ticks; t += 60) {
  for (const realm of world.realms) botTurn(world, realm);
  runTicks(world, 60);
}
const ms = (performance.now() - start) / ticks;
console.log(`${world.villagers.length} villagers: ${ms.toFixed(3)} ms per tick (budget at 16x speed: ${(1000 / 160).toFixed(1)} ms)`);
