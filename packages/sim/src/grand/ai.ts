// Computer rulers: every few days each one looks at its realm and acts like a
// sensible ruler with a personality (builder, conqueror, diplomat, scholar, raider).
import type { Character, GrandWorld, Nation } from '@game/shared';
import { buildCost, buildProblem, decisionProblem, develop, developCost, grantPrivilege, startBuilding, takeDecision } from './actions';
import { aiWar } from './war';
import { cfgOf, charOf, devOf, grandRandom } from './world';

function focusFor(world: GrandWorld, nation: Nation): string {
  const cfg = cfgOf(world);
  const pers = cfg.personalities[nation.ai]!;
  if (pers.war > 1.3) return 'warfare';
  // Lean on the magic of the land if it is strong, otherwise engineering or statecraft.
  const aff: Record<string, number> = {};
  for (const p of world.provinces) if (p.owner === nation.id) for (const [s, v] of Object.entries(p.magic)) aff[s] = (aff[s] ?? 0) + v;
  const best = Object.entries(aff).sort((a, b) => b[1] - a[1])[0];
  const arc = nation.policies.arcana ?? 0;
  if (best && best[1] >= 4 && arc > -20) return best[0];
  return pers.learn > 1.3 || nation.ai === 'diplomat' ? 'statecraft' : 'tech';
}

export function aiThink(world: GrandWorld, nation: Nation): void {
  const cfg = cfgOf(world);
  const ruler = charOf(world, nation.ruler) as Character | undefined;
  if (!ruler || ruler.player) return;
  const pers = cfg.personalities[nation.ai] ?? cfg.personalities.builder!;
  nation.focus ??= focusFor(world, nation);
  if (grandRandom(world) < 0.02) nation.focus = focusFor(world, nation);
  // Calm angry, powerful estates with a privilege.
  for (const est of nation.estates) {
    if (est.loyalty < 35 && est.influence < 65) {
      const pr = Object.entries(cfg.privileges).find(([id, d]) => d.estate === est.id && !est.privileges.includes(id));
      if (pr) grantPrivilege(world, ruler, pr[0]);
    }
  }
  // Keep a reserve for war; spend the rest on buildings and development.
  const reserve = 60 + 40 * pers.war;
  if (nation.treasury > reserve) {
    const mine = world.provinces.filter((p) => p.owner === nation.id && !p.building);
    let best: { p: number; type: string; score: number } | null = null;
    for (const p of mine) {
      for (const type of Object.keys(cfg.buildings)) {
        if (buildProblem(world, nation, p, type)) continue;
        const cost = buildCost(world, nation, type);
        if (cost > nation.treasury - reserve) continue;
        const m = cfg.buildings[type]!.mods;
        const value = (m.localTax ?? 0) * p.dev.tax * 3 + (m.localProd ?? 0) * p.dev.prod * 4 + (m.localMan ?? 0) * p.dev.man * 2 * pers.war + (m.learnPoints ?? 0) * 4 * pers.learn + (m.learnSchool ?? 0) * 3 * pers.learn + (m.fort ?? 0) * (p.id === nation.capital ? 3 : 1) * pers.war + (m.localUnrest ? -m.localUnrest * Math.max(0, p.unrest) : 0);
        const score = (value / cost) * pers.build * (0.8 + grandRandom(world) * 0.4);
        if (!best || score > best.score) best = { p: p.id, type, score };
      }
    }
    if (best && best.score > 0.02) startBuilding(world, ruler, best.p, best.type);
    else if (nation.treasury > reserve * 2) {
      const target = mine.sort((a, b) => devOf(b) - devOf(a))[0];
      if (target && developCost(world, target) < nation.treasury - reserve) {
        const kinds = ['tax', 'prod', 'man'] as const;
        develop(world, ruler, target.id, pers.war > 1.3 ? 'man' : kinds[Math.floor(grandRandom(world) * 3)]!);
      }
    }
  }
  // Occasionally take a decision that suits the personality and the estates.
  if (grandRandom(world) < 0.15) {
    const options = Object.keys(cfg.decisions).filter((id) => cfg.decisions[id]!.by === 'ruler' && !decisionProblem(world, ruler, id));
    if (options.length) {
      const score = (id: string) => {
        const d = cfg.decisions[id]!;
        let s = grandRandom(world);
        if (d.shift.martial) s += (d.shift.martial / 10) * (pers.war - 1);
        if (d.shift.tradition) s += (d.shift.tradition / 10) * (pers.learn - 1);
        if (d.effects.stability && nation.stability < 1) s += 0.6;
        for (const [eid, ch] of Object.entries(d.effects.estate ?? {})) {
          const est = nation.estates.find((e) => e.id === eid);
          if (est && est.loyalty < 40) s += (ch.loyalty ?? 0) / 20;
        }
        return s;
      };
      const pick = options.sort((a, b) => score(b) - score(a))[0]!;
      takeDecision(world, ruler, pick);
    }
  }
  aiWar(world, nation);
}
