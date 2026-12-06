// Run the grand campaign for some years and print what happened (balance checks).
// npx tsx packages/sim/harness/grand.ts [seed] [years]
import { createGrandWorld, defaultGrandConfig, devOf, runGrandDays } from '../src/index';

const seed = Number(process.argv[2] ?? 7);
const years = Number(process.argv[3] ?? 30);
const w = createGrandWorld(seed, defaultGrandConfig());
const t0 = performance.now();
const kinds: Record<string, number> = {};
for (let y = 0; y < years; y++) {
  runGrandDays(w, 360);
  const alive = w.nations.filter((n) => n.alive);
  const regs = w.armies.reduce((s, a) => s + a.regiments.length, 0);
  const wild = w.provinces.filter((p) => !p.sea && p.owner === null).length;
  const lairs = w.provinces.filter((p) => p.lair).length;
  if (y % 5 === 4 || y === years - 1) {
    const rich = alive.map((n) => ({ n, dev: w.provinces.reduce((s, p) => s + (p.owner === n.id ? devOf(p) : 0), 0) })).sort((a, b) => b.dev - a.dev);
    console.log(`year ${w.startYear + y + 1}: nations ${alive.length}, wars ${w.wars.length}, armies ${w.armies.length} (${regs} regiments), wild ${wild}, lairs ${lairs}, top: ${rich.slice(0, 3).map((x) => `${x.n.name} ${x.dev}`).join(', ')}; treasury avg ${Math.round(alive.reduce((s, n) => s + n.treasury, 0) / alive.length)}`);
  }
}
for (const e of w.log) kinds[e.kind] = (kinds[e.kind] ?? 0) + 1;
console.log('log kinds', kinds);
console.log('sample battles:');
for (const e of w.log.filter((e) => e.kind === 'battle').slice(-4)) console.log(' ', e.text);
console.log('sample peace:');
for (const e of w.log.filter((e) => e.kind === 'peace').slice(-4)) console.log(' ', e.text);
console.log("ms", Math.round(performance.now() - t0));
