// Workforce diagnostics: one stand-in player for 120 days, printing headcounts, food and output per person.
//   npx tsx packages/sim/harness/wf.ts <profile> <seed>
import { createWorld, addRealm, tick, botTurn, defaultConfig, villagersOf, dayNumber, currentCounts, type BotProfile } from '../src/index';
const prof = (process.argv[2] ?? 'good') as BotProfile;
const seed = Number(process.argv[3] ?? 1);
const world = createWorld(seed, defaultConfig());
const realm = addRealm(world, { owner: 'p', name: 'R' });
let personDays = 0;
for (let d = 0; d < 120; d++) {
  personDays += villagersOf(world, realm.id).length;
  for (let t = 0; t < 600; t++) { if (t % 60 === 0) botTurn(world, realm, prof); tick(world); }
  if (d % 10 === 9) {
    const pop = villagersOf(world, realm.id);
    const cold = Object.entries(realm.stock).filter(([k]) => ['grain','fish','bread','flour','wood','berries'].includes(k)).map(([k,v])=>`${k}:${Math.round(v)}`).join(' ');
    console.log(dayNumber(world), 'pop', pop.length, 'produced', Math.round(realm.produced), 'perPersonDay', (realm.produced / personDays).toFixed(2), JSON.stringify(currentCounts(world, realm)), cold, 'avgEff', (pop.reduce((s,v)=>s+(1 - (v.penalty>0? v.penalty*Math.max(0,1-(dayNumber(world)-v.penaltyFrom)/v.penaltyDays):0)),0)/pop.length).toFixed(2));
  }
}
