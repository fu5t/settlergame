// QA playtest: the 'good' stand-in player over several seeds for a year, with a
// report of pacing (when things first happen), quiet stretches with nothing new,
// what the player can spend on, and stock that piles up unused.
// Usage: npx tsx packages/sim/harness/qa.ts [days] [seeds]
import { addRealm, botTurn, createWorld, defaultConfig, runTicks, villagersOf } from '../src/index';

const days = Number(process.argv[2] ?? 240);
const seeds = Number(process.argv[3] ?? 6);
const firsts: Record<string, number[]> = {};
const quiet: number[] = [];
const finals: string[] = [];
for (let seed = 1; seed <= seeds; seed++) {
  const world = createWorld(seed, defaultConfig());
  world.config.log.maxEntries = 100000;
  const realm = addRealm(world, { owner: 'p1', name: 'R' });
  const first = (k: string, d: number) => {
    firsts[k] ??= [];
    if (!(firsts[k] as number[] & { seen?: Set<number> }).seen) (firsts[k] as number[] & { seen?: Set<number> }).seen = new Set();
    const seen = (firsts[k] as number[] & { seen: Set<number> }).seen;
    if (!seen.has(seed)) {
      seen.add(seed);
      firsts[k].push(d);
    }
  };
  let lastNew = 0;
  let longestQuiet = 0;
  let seenLog = 0;
  for (let d = 0; d < days; d++) {
    for (let t = 0; t < 600; t += 60) {
      botTurn(world, realm, 'good');
      runTicks(world, 60);
    }
    // Something new for the player today? (unlock, event, raid, den, hall, study, neighbour news)
    const today = world.log.slice(seenLog);
    seenLog = world.log.length;
    const news = today.filter((e) => e.realmId === realm.id && ['unlock', 'event', 'raid', 'den', 'knowledge', 'squad', 'trade'].includes(e.type));
    for (const e of news) {
      if (e.type === 'unlock') first(`unlock: ${e.message.slice(0, 40)}`, d);
      else first(e.type, d);
    }
    if (news.length) {
      longestQuiet = Math.max(longestQuiet, d - lastNew);
      lastNew = d;
    }
    if (realm.hall >= 2) first('hall 2', d);
    if (realm.hall >= 3) first('hall 3', d);
    if (realm.research.done.length) first('first study done', d);
    if (realm.hamlets.some((h) => h.status === 'pact')) first('first trade pact', d);
    if (realm.hamlets.some((h) => h.status === 'yours')) first('first hamlet joined', d);
    if (world.buildings.some((b) => b.realmId === realm.id && b.level >= 2)) first('first building upgrade', d);
  }
  quiet.push(longestQuiet);
  const st = realm.stock;
  const piles = Object.entries(st)
    .filter(([, n]) => n > 150)
    .map(([r, n]) => `${r} ${Math.round(n)}`)
    .join(', ');
  finals.push(`seed ${seed}: pop ${villagersOf(world, realm.id).length}, hall ${realm.hall}, studies ${realm.research.done.length}, hamlets ${realm.hamlets.map((h) => h.status[0]).join('')}, deaths ${realm.deaths}, coin ${Math.round(st.coin ?? 0)}, piles: ${piles || 'none'}, longest quiet ${longestQuiet} days`);
}
console.log(`=== QA: good player, ${seeds} seeds, ${days} days`);
for (const f of finals) console.log(f);
console.log('--- First time (day, median over seeds that reached it):');
const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
for (const [k, v] of Object.entries(firsts).sort((a, b) => med(a[1])! - med(b[1])!)) console.log(`  day ${String(med(v)).padStart(3)}  (${v.length}/${seeds})  ${k}`);
console.log(`Longest stretch with nothing new: median ${med(quiet)} days`);
