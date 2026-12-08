// Cave progression over long games: which dens the stand-in players clear for good, and when.
// Usage: npx tsx packages/sim/harness/caves.ts [days=200] [seeds=5] [profile=good]
import { addRealm, botTurn, createWorld, defaultConfig, runTicks, villagersOf, type BotProfile } from '../src/index';

const days = Number(process.argv[2] ?? 200);
const seeds = Number(process.argv[3] ?? 5);
const profile = (process.argv[4] ?? 'good') as BotProfile;
for (let seed = 1; seed <= seeds; seed++) {
  const world = createWorld(seed, defaultConfig());
  const realm = addRealm(world, { owner: 'bot', name: 'Bot' });
  const step = world.config.work.reassignEveryTicks;
  for (let t = 0; t < days * world.config.time.ticksPerDay; t += step) {
    botTurn(world, realm, profile);
    runTicks(world, step);
  }
  const dens = world.dens.map((d) => `T${d.tier ?? 1} ${d.kind}${d.cleared ? ` cleared d${d.cleared.day}` : ` depth ${d.depth ?? 0}`}`).join('; ');
  console.log(`seed ${seed}: pop ${villagersOf(world, realm.id).length}, deaths ${realm.deaths}, relics ${realm.relics ?? 0} | ${dens}`);
}
