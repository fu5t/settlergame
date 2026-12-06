// Battle balance: many trial fights between set armies. npx tsx packages/sim/harness/battles.ts
import { defaultGrandConfig } from '../src/index';
import { fightOut } from '../src/grand/battle';
const cfg = defaultGrandConfig();
let seed = 1; const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const mk = (units: string[], start: number) => units.map((u, i) => ({ id: start + i, unit: u, men: 1000, morale: 1, xp: 0 }));
const trials = (a: string[], b: string[], label: string) => {
  let wins = 0, rounds = 0, la = 0, lb = 0;
  for (let t = 0; t < 200; t++) {
    const A = { regs: mk(a, 0), mil: 2, defending: false, routed: new Set<number>(), lost: 0 };
    const B = { regs: mk(b, 100), mil: 2, defending: false, routed: new Set<number>(), lost: 0 };
    const r = fightOut(cfg, [A, B], 'plains', rand, ['A', 'B']);
    if (r.winner === 0) wins++; rounds += r.rounds; la += A.lost; lb += B.lost;
  }
  console.log(label.padEnd(40), 'A wins', (wins / 2) + '%', 'days', (rounds / 200).toFixed(1), 'lossA', Math.round(la / 200), 'lossB', Math.round(lb / 200));
};
const rep = (u: string, n: number) => Array(n).fill(u);
trials(rep('footmen', 10), rep('footmen', 10), 'equal footmen 10v10');
trials([...rep('footmen', 6), ...rep('archers', 3), 'riders'], [...rep('footmen', 6), ...rep('archers', 3), 'riders'], 'equal mixed');
trials([...rep('footmen', 6), ...rep('archers', 2), ...rep('knights', 2)], [...rep('footmen', 6), ...rep('archers', 4)], 'knights flank vs no horse');
trials([...rep('footmen', 6), ...rep('archers', 2), ...rep('knights', 2)], [...rep('pikes', 6), ...rep('archers', 4)], 'knights vs pikes');
trials(rep('levy', 15), rep('footmen', 10), '15 levy v 10 footmen');
trials(rep('footmen', 10), rep('footmen', 7), '10 v 7 footmen');
trials([...rep('warband', 8)], [...rep('ironguard', 6)], 'orc warband 8 v ironguard 6');
trials([...rep('footmen', 6), ...rep('battlemages', 2)], [...rep('footmen', 6), ...rep('archers', 2)], 'mages vs archers');
