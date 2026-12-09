// Peace deals: pick the provinces you hold and the gold you want, see what it costs in war score
// and whether they would sign, at any point in the war. Pure: the UI previews with the same numbers.
import type { GrandWorld, PeaceDeal, Province, War } from '@game/shared';
import { cfgOf, devOf } from './world';

export interface DealVerdict {
  /** War score the deal costs, and the war score the asking side has. */
  cost: number;
  score: number;
  accept: boolean;
  /** Why they would sign or refuse, with the points each reason is worth. */
  reasons: { text: string; value: number }[];
  /** Things that make the deal impossible (not theirs to give, and so on). */
  problems: string[];
}

/** War score a set of provinces costs: bigger and richer land costs more, at least 8 each. */
export function landCost(provinces: Province[], loserDev: number): number {
  return provinces.reduce((s, p) => s + Math.max(8, (devOf(p) / Math.max(1, loserDev)) * 150), 0);
}

/** Provinces of the other side's leader that `side` holds and could ask for. */
export function demandable(world: GrandWorld, war: War, side: 0 | 1): Province[] {
  const loser = side === 0 ? war.defenders[0]! : war.attackers[0]!;
  const ours = side === 0 ? war.attackers : war.defenders;
  return world.provinces.filter((p) => p.owner === loser && p.controller !== null && ours.includes(p.controller));
}

/** What `side` (0 attackers, 1 defenders) asking for `deal` would cost, and whether the other side would sign. */
export function evaluatePeaceDeal(world: GrandWorld, war: War, side: 0 | 1, deal: PeaceDeal): DealVerdict {
  const cfg = cfgOf(world);
  const score = side === 0 ? war.score : -war.score;
  const loserId = side === 0 ? war.defenders[0]! : war.attackers[0]!;
  const loser = world.nations[loserId]!;
  const problems: string[] = [];
  const held = new Set(demandable(world, war, side).map((p) => p.id));
  const provinces = [...new Set(deal.provinces)].map((id) => world.provinces[id]).filter((p): p is Province => !!p);
  for (const p of provinces) if (!held.has(p.id)) problems.push(`${p.name} is not theirs, or your side does not hold it.`);
  const theirs = world.provinces.filter((p) => p.owner === loserId);
  const allOfIt = theirs.length > 0 && theirs.every((p) => provinces.includes(p));
  if (provinces.some((p) => p.id === loser.capital) && !allOfIt && score < cfg.war.capitalScore) problems.push(`Their capital needs a war score of ${cfg.war.capitalScore}.`);
  if (allOfIt && score < cfg.war.annexScore) problems.push(`Taking all of ${loser.name} needs a war score of ${cfg.war.annexScore}.`);
  const gold = Math.max(0, Math.floor(deal.gold || 0));
  if (gold > Math.max(0, Math.floor(loser.treasury))) problems.push(`${loser.name} has only ${Math.max(0, Math.floor(loser.treasury))} gold.`);
  const loserDev = theirs.reduce((s, p) => s + devOf(p), 0);
  const land = provinces.length ? Math.round(landCost(provinces, loserDev)) : 0;
  const coin = Math.round(gold / Math.max(0.1, cfg.war.peaceGoldPerScore));
  const cost = land + coin;
  const reasons: { text: string; value: number }[] = [{ text: score >= 0 ? 'Your war score' : 'They are winning', value: score }];
  if (land) reasons.push({ text: `Land: ${provinces.map((p) => p.name).join(', ')}`, value: -land });
  if (coin) reasons.push({ text: `${gold} gold`, value: -coin });
  let accept: boolean;
  if (!cost) {
    accept = score >= -cfg.war.peaceWhiteMax;
    if (!accept) reasons.push({ text: `They take a white peace only if they lead by ${cfg.war.peaceWhiteMax} or less`, value: score + cfg.war.peaceWhiteMax });
  } else {
    accept = score > 0 && cost <= score;
    reasons.push({ text: accept ? 'They would sign' : 'Asks for more than your war score', value: score - cost });
  }
  return { cost, score, accept: accept && !problems.length, reasons, problems };
}
