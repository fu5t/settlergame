// Headless harness: run the simulation for N game days with no server or
// client, and print stats. Usage (from the project folder):
//   npm run sim -- --days 120 --seed 42 --bot good
// Options: --days N, --seed N, --realms N, --bot good|naive|none, --every N (print every N days),
//          --quiet (last day only), --log (print the event log), --map (draw the final map as text)
import { createHash } from 'node:crypto';
import { addRealm, BOT_PROFILES, botTurn, buildingsOf, createWorld, defaultConfig, housingOf, runTicks, seasonOf, serializeWorld, storedNourishment, villagersOf, type BotProfile } from '../src/index';

function arg(name: string, fallback: number): number {
  const i = process.argv.indexOf(`--${name}`);
  const value = i >= 0 ? Number(process.argv[i + 1]) : fallback;
  if (!Number.isFinite(value)) throw new Error(`--${name} needs a number`);
  return value;
}
function sarg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? (process.argv[i + 1] ?? fallback) : fallback;
}
const days = arg('days', 30);
const seed = arg('seed', 42);
const realmCount = arg('realms', 1);
const every = arg('every', 1);
const bot = sarg('bot', 'good');
if (bot !== 'none' && !BOT_PROFILES.includes(bot as BotProfile)) throw new Error(`--bot must be one of ${BOT_PROFILES.join(', ')} or none`);
const quiet = process.argv.includes('--quiet');

const config = defaultConfig();
const world = createWorld(seed, config);
for (let i = 0; i < realmCount; i++) addRealm(world, { owner: `player${i + 1}`, name: `Realm ${i + 1}` });

const n = (x: number | undefined) => String(Math.round(x ?? 0)).padStart(4);
const report = (day: number) => {
  const s = seasonOf(world);
  for (const realm of world.realms) {
    const pop = villagersOf(world, realm.id).length;
    const built = buildingsOf(world, realm.id).filter((x) => x.built && x.type !== 'hut');
    const counts: Record<string, number> = {};
    for (const b of built) counts[b.type] = (counts[b.type] ?? 0) + 1;
    const st = realm.stock;
    console.log(
      `day ${String(day).padStart(3)} ${s.name.slice(0, 3)} ${realm.name.padEnd(7)} pop ${String(pop).padStart(3)}/${String(housingOf(world, realm.id)).padEnd(3)} ` +
        `food ${n(storedNourishment(world, realm))} (gr${n(st.grain)} be${n(st.berries)} fi${n(st.fish)} fl${n(st.flour)} br${n(st.bread)}) ` +
        `wood${n(st.wood)} pl${n(st.planks)} st${n(st.stone)} ore${n(st.ore)} met${n(st.metal)} tools${n(st.tools)} coin${n(st.coin)}  ` +
        `b ${realm.births} d ${realm.deaths} unrest ${n(realm.unrest)} sick ${villagersOf(world, realm.id).filter((v) => v.sick > 0).length} strike ${villagersOf(world, realm.id).filter((v) => v.striking).length} guards ${villagersOf(world, realm.id).filter((v) => v.job?.kind === 'guard').length}  ${Object.entries(counts).map(([k, v]) => `${k}:${v}`).join(' ')}`,
    );
  }
};

console.log(`Seed ${seed}, ${realmCount} realm(s), ${days} game days, stand-in player: ${bot}`);
if (!quiet) report(0);
const checksEvery = config.work.reassignEveryTicks;
for (let day = 1; day <= days; day++) {
  for (let t = 0; t < config.time.ticksPerDay; t += checksEvery) {
    if (bot !== 'none') for (const realm of world.realms) botTurn(world, realm, bot as BotProfile);
    runTicks(world, checksEvery);
  }
  if ((!quiet && day % every === 0) || day === days) report(day);
}
if (process.argv.includes('--log')) for (const e of world.log) console.log(`  [day ${Math.floor(e.tick / config.time.ticksPerDay) + 1}] ${e.message}`);
if (process.argv.includes('--map')) {
  const glyph = ['.', 'T', '^', '~'];
  for (let y = 0; y < world.height; y++) {
    let row = '';
    for (let x = 0; x < world.width; x++) {
      const b = world.buildings.find((o) => o.x === x && o.y === y);
      row += b ? b.type[0]!.toUpperCase() : glyph[world.terrain[y * world.width + x] ?? 3];
    }
    console.log(row);
  }
}
const hash = createHash('sha256').update(serializeWorld(world)).digest('hex').slice(0, 16);
console.log(`World fingerprint: ${hash}  (two runs with the same settings must match)`);
