// Headless harness: run the simulation for N game days with no server or
// client, and print stats. Usage (from the project folder):
//   npm run sim -- --days 30 --seed 42 --realms 1
// Options: --days N, --seed N, --realms N, --no-bot (nobody places buildings), --quiet,
//          --map (draw the final map as text: . grass, T forest, ^ rock, ~ water, H hut, f w q h buildings)
import { createHash } from 'node:crypto';
import { addRealm, botTurn, buildingsOf, createWorld, defaultConfig, housingOf, runTicks, serializeWorld, villagersOf } from '../src/index';

function arg(name: string, fallback: number): number {
  const i = process.argv.indexOf(`--${name}`);
  const value = i >= 0 ? Number(process.argv[i + 1]) : fallback;
  if (!Number.isFinite(value)) throw new Error(`--${name} needs a number`);
  return value;
}
const days = arg('days', 30);
const seed = arg('seed', 42);
const realmCount = arg('realms', 1);
const useBot = !process.argv.includes('--no-bot');
const quiet = process.argv.includes('--quiet');

const config = defaultConfig();
const world = createWorld(seed, config);
for (let i = 0; i < realmCount; i++) addRealm(world, { owner: `player${i + 1}`, name: `Realm ${i + 1}` });

const fmt = (n: number) => n.toFixed(1).padStart(7);
const report = (day: number) => {
  for (const realm of world.realms) {
    const b = buildingsOf(world, realm.id).filter((x) => x.built && x.type !== 'hut');
    const sites = buildingsOf(world, realm.id).filter((x) => !x.built).length;
    const counts = ['farm', 'woodcutter', 'quarry', 'house'].map((t) => `${t[0]}${b.filter((x) => x.type === t).length}`).join(' ');
    console.log(
      `day ${String(day).padStart(3)}  ${realm.name.padEnd(8)} pop ${String(villagersOf(world, realm.id).length).padStart(3)}/${String(housingOf(world, realm.id)).padEnd(3)}` +
        ` food${fmt(realm.stock.food)} wood${fmt(realm.stock.wood)} stone${fmt(realm.stock.stone)}  built ${counts}  sites ${sites}  births ${realm.births} deaths ${realm.deaths}`,
    );
  }
};

console.log(`Seed ${seed}, ${realmCount} realm(s), ${days} game days, bot ${useBot ? 'on' : 'off'}`);
if (!quiet) report(0);
const checksEvery = config.work.reassignEveryTicks;
for (let day = 1; day <= days; day++) {
  for (let t = 0; t < config.time.ticksPerDay; t += checksEvery) {
    if (useBot) for (const realm of world.realms) botTurn(world, realm);
    runTicks(world, checksEvery);
  }
  if (!quiet || day === days) report(day);
}
if (process.argv.includes('--map')) {
  const glyph = ['.', 'T', '^', '~'];
  const letter: Record<string, string> = { hut: 'H', farm: 'f', woodcutter: 'w', quarry: 'q', house: 'h' };
  for (let y = 0; y < world.height; y++) {
    let row = '';
    for (let x = 0; x < world.width; x++) {
      const b = world.buildings.find((o) => o.x === x && o.y === y);
      row += b ? letter[b.type] : glyph[world.terrain[y * world.width + x] ?? 3];
    }
    console.log(row);
  }
}
const hash = createHash('sha256').update(serializeWorld(world)).digest('hex').slice(0, 16);
console.log(`World fingerprint: ${hash}  (two runs with the same settings must match)`);
