// The picked combat rules in the real engine: a small village with one squad hunts a pack, again and again,
// with blow-by-blow on and off, so balance (wins, deaths, length) can be compared and the feel numbers
// (blows you see per soldier per second, misses/blocks/heavy blows/shoves, when the first man falls) checked.
//   npx tsx packages/sim/harness/brawlReal.ts [seeds=30]
import { applyCommand, runTicks, type World } from '../src/index';
import { startHunt } from '../src/battle';
import { calm, giveBuilding, newWorld } from '../test/helpers';

type Fight = { soldiers: number; kind: string; count: number; power: number };
const FIGHTS: Fight[] = [
  { soldiers: 5, kind: 'wolves', count: 4, power: 3.5 },
  { soldiers: 5, kind: 'wolves', count: 6, power: 4 },
  { soldiers: 4, kind: 'wolves', count: 5, power: 4.5 },
];

function run(seed: number, f: Fight, on: boolean) {
  const w: World = newWorld(seed, 1, (c) => {
    calm(c);
    c.squads.brawl.on = on;
  });
  const r = w.realms[0]!;
  giveBuilding(w, r, 'watchtower');
  applyCommand(w, { type: 'SetWorkforce', actor: r.owner, realmId: r.id, jobs: { food: 20 - f.soldiers - 2, build: 2, guard: f.soldiers } });
  runTicks(w, 60);
  const soldiers = () => w.villagers.filter((v) => v.realmId === r.id && v.squadId !== null);
  const start = soldiers().length;
  const b = startHunt(w, r, f.kind, f.count, f.power);
  if (!b) return null;
  for (const s of r.squads) applyCommand(w, { type: 'SquadOrder', actor: r.owner, realmId: r.id, squadId: s.id, order: { kind: 'engage', foeId: b.foes[0]!.id } });
  let t = 0, first = -1, blows = 0;
  const outs: Record<string, number> = {};
  const seen = new Set<string>();
  for (; t < 3000 && w.battles?.some((x) => x.id === b.id); t++) {
    runTicks(w, 1);
    const live = w.battles?.find((x) => x.id === b.id);
    for (const x of live?.blows ?? []) {
      const k = `${x.tick}:${x.u}:${x.to}:${x.by}`;
      if (seen.has(k)) continue;
      seen.add(k);
      blows++;
      outs[x.out] = (outs[x.out] ?? 0) + 1;
    }
    if (first < 0 && soldiers().length < start) first = t;
  }
  const won = !w.battles?.some((x) => x.id === b.id) && soldiers().some((v) => v.hp >= w.config.squads.fitHp);
  const hp = soldiers().reduce((q, v) => q + v.hp, 0) / Math.max(1, soldiers().length);
  return { won, dead: start - soldiers().length, t, first, hp, blows, outs, fighters: start + f.count };
}

const seeds = Number(process.argv[2] ?? 30);
for (const f of FIGHTS) {
  for (const on of [false, true]) {
    let won = 0, dead = 0, t = 0, hp = 0, n = 0, firstSum = 0, firstN = 0, blows = 0, fsec = 0;
    const outs: Record<string, number> = {};
    for (let s = 1; s <= seeds; s++) {
      const o = run(s * 13 + 5, f, on);
      if (!o) continue;
      n++; won += o.won ? 1 : 0; dead += o.dead; t += o.t; hp += o.hp; blows += o.blows; fsec += (o.fighters * o.t) / 10;
      if (o.first >= 0) { firstSum += o.first / o.t; firstN++; }
      for (const [k, v] of Object.entries(o.outs)) outs[k] = (outs[k] ?? 0) + v;
    }
    const total = Object.values(outs).reduce((q, x) => q + x, 0) || 1;
    console.log(`${f.soldiers} soldiers v ${f.count} ${f.kind} (${f.power}) ${on ? 'BLOW BY BLOW' : 'old drip   '}: win ${(won / n).toFixed(2)} dead ${(dead / n).toFixed(2)} secs ${(t / n / 10).toFixed(0)} hpLeft ${(hp / n).toFixed(2)} 1stDeath ${firstN ? (firstSum / firstN).toFixed(2) : '-'} (${firstN}/${n})` + (on ? ` blows/fighter/s ${(blows / fsec).toFixed(2)} ` + Object.entries(outs).map(([k, v]) => `${k} ${((v / total) * 100).toFixed(0)}%`).join(' ') : ''));
  }
}
