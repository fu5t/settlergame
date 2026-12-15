// Trade step 4: trade reputation. A score (-50..100) earned by filled orders and safe caravans, lost by lapsed
// orders and robbed caravans. The score places you in a tier; each tier gives perks (see config caravan.trade.hub).
import type { Realm } from '@game/shared';
import type { HubTier } from './configTypes';
import type { World } from './world';

export const tradeRepOf = (realm: Realm): number => realm.tradeRep ?? 0;

export function addTradeRep(realm: Realm, n: number): void {
  realm.tradeRep = Math.max(-50, Math.min(100, tradeRepOf(realm) + n));
}

/** The tier your reputation puts you in (the highest whose min you have reached). */
export function tradeTierOf(world: World, realm: Realm): HubTier {
  const tiers = world.config.caravan.trade.hub.tiers;
  let best = tiers[0]!;
  for (const t of tiers) if (tradeRepOf(realm) >= t.min) best = t;
  return best;
}

/** The next tier up, if any. */
export function nextTradeTier(world: World, realm: Realm): HubTier | undefined {
  const tiers = world.config.caravan.trade.hub.tiers;
  return tiers.find((t) => t.min > tradeRepOf(realm));
}

/** Coin an escort costs you (tier discount). */
export function guardCostOf(world: World, realm: Realm): number {
  const t = world.config.caravan.trade;
  return Math.round(t.guardCost * (1 - tradeTierOf(world, realm).guardDiscount));
}

/** Most caravans you can keep (base plus tier slots). */
export function maxFleetOf(world: World, realm: Realm): number {
  return world.config.caravan.trade.maxFleet + tradeTierOf(world, realm).fleet;
}
