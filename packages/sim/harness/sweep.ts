// Run every stand-in player over ten seeds for 120 days and print a summary table.
// Usage: npx tsx packages/sim/harness/sweep.ts [days]
import { addRealm, botTurn, createWorld, defaultConfig, runTicks, villagersOf, type BotProfile } from '../src/index';

const days = Number(process.argv[2] ?? 120);
const profiles: BotProfile[] = ['good', 'neglect', 'greedy'];
for (const profile of profiles) {
  const rows: string[] = [];
  for (let seed = 1; seed <= 10; seed++) {
    const world = createWorld(seed, defaultConfig());
    const realm = addRealm(world, { owner: 'p1', name: 'R' });
    let peak = 0;
    let strikeDays = 0;
    let maxUnrest = 0;
    for (let d = 0; d < days; d++) {
      for (let t = 0; t < 600; t += 60) {
        botTurn(world, realm, profile);
        runTicks(world, 60);
      }
      const people = villagersOf(world, realm.id);
      peak = Math.max(peak, people.length);
      if (people.some((v) => v.striking)) strikeDays++;
      maxUnrest = Math.max(maxUnrest, realm.unrest);
    }
    const kinds: Record<string, number> = {};
    for (const e of world.log) {
      if (e.type !== 'death' && e.type !== 'raid') continue;
      const k = /starved/.test(e.message) ? 'starved' : /sickness/.test(e.message) ? 'sick' : /killed/.test(e.message) ? 'raid' : '';
      if (k) kinds[k] = (kinds[k] ?? 0) + 1;
    }
    rows.push(`seed ${seed}: pop ${villagersOf(world, realm.id).length} (peak ${peak}) deaths ${realm.deaths} unrest ${Math.round(realm.unrest)} max ${Math.round(maxUnrest)} strikeDays ${strikeDays}`);
  }
  console.log(`--- ${profile}`);
  for (const r of rows) console.log(r);
}
