// Diplomacy, armies, battles and war in the grand campaign.
import { describe, expect, it } from 'vitest';
import { fightOut, type BattleSide } from '../src/grand/battle';
import { applyGrandCommand } from '../src/grand/commands';
import { defaultGrandConfig } from '../src/grand/config';
import { acceptance, diplomacy } from '../src/grand/diplomacy';
import { relationOf } from '../src/grand/nations';
import { spawnPlayer } from '../src/grand/player';
import { runGrandDays } from '../src/grand/tick';
import { declareWar, findPath, makePeace, recruit, warProblem } from '../src/grand/war';
import { createGrandWorld, serializeGrand } from '../src/grand/world';

const cfg = defaultGrandConfig();

function trial(a: string[], b: string[], n = 120): number {
  let seed = 3;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let wins = 0;
  for (let t = 0; t < n; t++) {
    const mk = (u: string[], s: number) => u.map((unit, i) => ({ id: s + i, unit, men: 1000, morale: 1, xp: 0 }));
    const A: BattleSide = { regs: mk(a, 0), mil: 2, defending: false, routed: new Set(), lost: 0 };
    const B: BattleSide = { regs: mk(b, 100), mil: 2, defending: false, routed: new Set(), lost: 0 };
    if (fightOut(cfg, [A, B], 'plains', rand, ['A', 'B']).winner === 0) wins++;
  }
  return wins / n;
}
const rep = (u: string, n: number) => Array<string>(n).fill(u);

describe('battles', () => {
  it('more men usually win', () => {
    expect(trial(rep('footmen', 10), rep('footmen', 7))).toBeGreaterThan(0.9);
  });
  it('horse on the flank beats a line without horse', () => {
    expect(trial([...rep('footmen', 6), ...rep('archers', 2), ...rep('knights', 2)], [...rep('footmen', 6), ...rep('archers', 4)])).toBeGreaterThan(0.8);
  });
  it('pikes blunt a cavalry charge', () => {
    const vsFoot = trial([...rep('footmen', 6), ...rep('archers', 2), ...rep('knights', 2)], [...rep('footmen', 6), ...rep('archers', 4)]);
    const vsPikes = trial([...rep('footmen', 6), ...rep('archers', 2), ...rep('knights', 2)], [...rep('pikes', 6), ...rep('archers', 4)]);
    expect(vsPikes).toBeLessThan(vsFoot - 0.3);
  });
  it('battles last several days and end in a rout, not a massacre', () => {
    let seed = 9;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const mk = (s: number) => [...rep('footmen', 6), ...rep('archers', 3), 'riders'].map((unit, i) => ({ id: s + i, unit, men: 1000, morale: 1, xp: 0 }));
    const A: BattleSide = { regs: mk(0), mil: 2, defending: false, routed: new Set(), lost: 0 };
    const B: BattleSide = { regs: mk(100), mil: 2, defending: true, routed: new Set(), lost: 0 };
    const r = fightOut(cfg, [A, B], 'plains', rand, ['A', 'B']);
    expect(r.rounds).toBeGreaterThanOrEqual(3);
    const loser = r.winner === 0 ? B : A;
    expect(loser.lost).toBeLessThan(10_000 * 0.8);
  });
});

describe('diplomacy and war', () => {
  it('alliances need a good opinion', () => {
    const w = createGrandWorld(21, cfg);
    const [a, b] = [w.nations[0]!, w.nations[1]!];
    relationOf(b, a.id).opinion = -50;
    expect(acceptance(w, a, b, 'ally').yes).toBe(false);
    relationOf(b, a.id).opinion = 120;
    expect(diplomacy(w, a, b.id, 'ally').ok).toBe(true);
    expect(relationOf(a, b.id).alliance && relationOf(b, a.id).alliance).toBe(true);
  });

  it('a war can be declared, fought and ended with a truce', () => {
    const w = createGrandWorld(21, cfg);
    const a = w.nations[0]!;
    const nb = w.provinces.find((p) => p.owner === a.id && p.neighbors.some((x) => w.provinces[x]!.owner !== null && w.provinces[x]!.owner !== a.id))!;
    const b = w.nations[nb.neighbors.map((x) => w.provinces[x]!.owner).find((o) => o !== null && o !== a.id)!]!;
    relationOf(a, b.id).alliance = relationOf(b, a.id).alliance = false;
    expect(warProblem(w, a, b)).toBe('');
    a.treasury = 500;
    a.manpower = 20000;
    for (let i = 0; i < 6; i++) expect(recruit(w, a, 'levy', a.capital).ok).toBe(true);
    expect(declareWar(w, a, b).ok).toBe(true);
    const war = w.wars[0]!;
    const army = w.armies.find((x) => x.nation === a.id)!;
    const goal = w.provinces[war.goal.province!]!;
    expect(findPath(w, a.id, army.at, goal.id).length).toBeGreaterThan(0);
    runGrandDays(w, 120);
    makePeace(w, war, null, 'white');
    expect(w.wars.some((x) => x.id === war.id)).toBe(false);
    expect(relationOf(a, b.id).truceUntil).toBeGreaterThan(w.day);
    expect(warProblem(w, a, b)).toMatch(/truce/);
    expect(w.provinces.every((p) => p.controller === null || p.controller === p.owner || w.wars.length > 0)).toBe(true);
  });

  it('only the ruler commands armies and diplomacy', () => {
    const w = createGrandWorld(21, cfg);
    spawnPlayer(w, 'p1', 'Testford');
    expect(applyGrandCommand(w, { type: 'Diplomacy', actor: 'p1', action: 'insult', target: 1 }).ok).toBe(false);
  });

  it('thirty years of history: wars start and end, borders move, the same every time', () => {
    const run = () => {
      const w = createGrandWorld(7, cfg);
      runGrandDays(w, 360 * 30);
      return w;
    };
    const w = run();
    const declared = w.log.filter((e) => /declares war/.test(e.text)).length;
    const peaces = w.log.filter((e) => e.kind === 'peace').length;
    const battles = w.log.filter((e) => e.kind === 'battle').length;
    expect(declared).toBeGreaterThan(4);
    expect(peaces).toBeGreaterThan(2);
    expect(battles).toBeGreaterThan(10);
    expect(w.wars.length).toBeLessThan(10);
    for (const a of w.armies) for (const r of a.regiments) expect(r.men).toBeGreaterThan(0);
    expect(serializeGrand(run())).toBe(serializeGrand(w));
  });
});
