// Sending things to a neighbouring village: a caravan of food and goods wins goodwill and fills the larder.
// (Envoys are the Leadership gift, spies the Spy order and troops your war band: all reachable from the edge of the village map.)
import type { GrandResult, GrandWorld } from '@game/shared';
import { hopsFromOwn, bumpStanding, ownerOf } from './control';
import { clamp, vcfg } from './village';
import { glog } from './world';

export function dispatchProblem(world: GrandWorld, actor: number, province: number): string | null {
  const owner = ownerOf(world, actor);
  const p = world.provinces[province];
  const v = world.villages?.[province];
  if (!owner || !p || p.sea || !v) return 'There is no village there.';
  const cfg = vcfg(world);
  if (hopsFromOwn(world, owner.key, province, actor) > cfg.diplomacy.reach) return 'That village is too far from your lands.';
  const wait = cfg.dispatch.cooldown - (world.day - (v.last[`cv${owner.key}`] ?? -999));
  if (wait > 0) return `A caravan went there recently (wait ${Math.ceil(wait)} days).`;
  if (owner.purse() < cfg.dispatch.caravanCost) return `A caravan costs ${cfg.dispatch.caravanCost} gold.`;
  return null;
}

export function dispatchCommand(world: GrandWorld, actor: number, province: number): GrandResult {
  const bad = dispatchProblem(world, actor, province);
  if (bad) return { ok: false, error: bad };
  const owner = ownerOf(world, actor)!;
  const v = world.villages![province]!;
  const cfg = vcfg(world).dispatch;
  owner.pay(cfg.caravanCost);
  v.last[`cv${owner.key}`] = world.day;
  v.food = clamp(v.food + cfg.caravanFood, 0, 100);
  v.wealth += cfg.caravanCost * cfg.caravanWealth;
  bumpStanding(world, v, owner.key, { opinion: cfg.caravanCost * cfg.caravanOpinion, trust: cfg.caravanCost * cfg.caravanTrust });
  if (owner.nation !== null) glog(world, owner.nation, 'village', `A caravan reaches ${v.name}.`, province);
  return { ok: true, message: `Your caravan reaches ${v.name}: they are fed and grateful.` };
}
