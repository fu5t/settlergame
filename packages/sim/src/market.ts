// The market: trade with an abstract outside trader. One set of prices for the
// whole world (so realms affect each other), moved by trading and a seeded wobble.
import { alliesOf } from './alliance';
import type { MarketState, Realm } from '@game/shared';
import { resourceIds, type GameConfig } from './config';
import { addStock, noteFlow, storageCap } from './economy';
import { log } from './log';
import { random } from './rng';
import { buildingsOf, type World } from './world';

export function tradeable(config: GameConfig): string[] {
  return resourceIds(config).filter((r) => config.resources[r]!.basePrice > 0);
}

export function initialMarket(config: GameConfig): MarketState {
  const prices: Record<string, number> = {};
  const history: Record<string, number[]> = {};
  for (const r of tradeable(config)) {
    prices[r] = config.resources[r]!.basePrice;
    history[r] = [prices[r]!];
  }
  return { prices, history };
}

export function buyPrice(world: World, resource: string): number {
  return (world.market.prices[resource] ?? 0) * (1 + world.config.market.spread / 2);
}

export function sellPrice(world: World, resource: string): number {
  return (world.market.prices[resource] ?? 0) * (1 - world.config.market.spread / 2);
}

function clampPrice(world: World, resource: string, price: number): number {
  const base = world.config.resources[resource]!.basePrice;
  return Math.min(base * world.config.market.maxFactor, Math.max(base * world.config.market.minFactor, price));
}

export function hasMarket(world: World, realmId: number): boolean {
  return buildingsOf(world, realmId).some((b) => b.built && b.type === 'market');
}

/** Buy (amount > 0) or sell (amount < 0). Returns an error message or null. */
export function trade(world: World, realm: Realm, resource: string, amount: number): string | null {
  const cfg = world.config;
  if (!tradeable(cfg).includes(resource)) return 'That cannot be traded.';
  if (!Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 1000) return 'Pick an amount to trade.';
  if (!hasMarket(world, realm.id)) return 'You need a finished Market to trade.';
  const done = Math.abs(realm.tradedToday[resource] ?? 0);
  const left = cfg.market.dailyLimitPerResource - done;
  if (left <= 0) return `Traders have no more ${cfg.resources[resource]!.name.toLowerCase()} business today (limit ${cfg.market.dailyLimitPerResource} a day).`;
  const name = cfg.resources[resource]!.name;
  if (amount > 0) {
    const room = storageCap(world, realm.id, resource) - (realm.stock[resource] ?? 0);
    const qty = Math.min(amount, left, Math.floor(room));
    if (qty <= 0) return `No room to store more ${name.toLowerCase()}.`;
    const price = buyPrice(world, resource);
    const cost = qty * price;
    if ((realm.stock.coin ?? 0) < cost) return `Not enough coin: ${qty} ${name.toLowerCase()} costs ${cost.toFixed(1)}.`;
    realm.stock.coin = (realm.stock.coin ?? 0) - cost;
    addStock(world, realm, resource, qty);
    noteFlow(realm, resource, 'Bought at market', qty);
    noteFlow(realm, 'coin', `Spent buying ${name.toLowerCase()}`, -cost);
    realm.tradedToday[resource] = (realm.tradedToday[resource] ?? 0) + qty;
    world.market.prices[resource] = clampPrice(world, resource, world.market.prices[resource]! * (1 + cfg.market.priceImpactPerUnit * qty));
    log(world, realm.id, 'trade', `Bought ${qty} ${name.toLowerCase()} for ${cost.toFixed(1)} coin.`);
  } else {
    const qty = Math.min(-amount, left, Math.floor(realm.stock[resource] ?? 0));
    if (qty <= 0) return `You have no ${name.toLowerCase()} to sell.`;
    const gain = qty * sellPrice(world, resource);
    realm.stock[resource] = (realm.stock[resource] ?? 0) - qty;
    realm.stock.coin = (realm.stock.coin ?? 0) + gain;
    noteFlow(realm, resource, 'Sold at market', -qty);
    noteFlow(realm, 'coin', `Sold ${name.toLowerCase()}`, gain);
    realm.tradedToday[resource] = (realm.tradedToday[resource] ?? 0) - qty;
    world.market.prices[resource] = clampPrice(world, resource, world.market.prices[resource]! * (1 - cfg.market.priceImpactPerUnit * qty));
    log(world, realm.id, 'trade', `Sold ${qty} ${name.toLowerCase()} for ${gain.toFixed(1)} coin.`);
  }
  return null;
}

/** Daily: prices drift back toward base with a small seeded wobble; trade limits reset. */
export function marketEndOfDay(world: World): void {
  const m = world.config.market;
  for (const r of tradeable(world.config)) {
    const base = world.config.resources[r]!.basePrice;
    const p = world.market.prices[r] ?? base;
    const wobble = (random(world) * 2 - 1) * m.dailyDrift;
    const next = clampPrice(world, r, (p + (base - p) * m.meanReversion) * (1 + wobble));
    world.market.prices[r] = next;
    const h = (world.market.history[r] ??= []);
    h.push(next);
    if (h.length > m.historyDays) h.splice(0, h.length - m.historyDays);
  }
  for (const realm of world.realms) realm.tradedToday = {};
}

// ---- Caravans ----

export function caravanProblem(world: World, realm: Realm, resource: string, amount: number): string | null {
  const cfg = world.config.caravan;
  if (!hasMarket(world, realm.id)) return 'Caravans leave from a Market: build one first.';
  if (!tradeable(world.config).includes(resource)) return 'That cannot be sold far away.';
  if ((realm.caravans ?? []).length >= cfg.maxOut) return `${cfg.maxOut} caravans are already on the road.`;
  if (!(amount >= cfg.minAmount && amount <= cfg.maxAmount)) return `A caravan carries ${cfg.minAmount} to ${cfg.maxAmount} goods.`;
  if ((realm.stock[resource] ?? 0) < amount) return `You have only ${Math.floor(realm.stock[resource] ?? 0)}.`;
  return null;
}

/** What a caravan of these goods should bring home, at today's prices. */
export function caravanValue(world: World, resource: string, amount: number): number {
  return Math.round(sellPrice(world, resource) * world.config.caravan.priceMult * amount);
}

export function sendCaravan(world: World, realm: Realm, resource: string, amount: number): string | null {
  amount = Math.floor(amount);
  const problem = caravanProblem(world, realm, resource, amount);
  if (problem) return problem;
  const cfg = world.config.caravan;
  const day = Math.floor(world.tick / world.config.time.ticksPerDay);
  const to = cfg.places[Math.floor(random(world) * cfg.places.length)] ?? 'a far market';
  realm.stock[resource] = (realm.stock[resource] ?? 0) - amount;
  // Allies open their roads: better prices (+10% per ally, up to 2) and safer travel.
  const allies = alliesOf(world, realm);
  const via = allies.length ? allies[Math.floor(random(world) * allies.length)] : undefined;
  const coin = Math.round(caravanValue(world, resource, amount) * (1 + 0.1 * Math.min(2, allies.length)));
  realm.caravans = [...(realm.caravans ?? []), { resource, amount, to, back: day + cfg.days, coin, ...(via ? { via: via.id } : {}) }];
  log(world, realm.id, 'trade', `A caravan of ${amount} ${world.config.resources[resource]?.name.toLowerCase() ?? resource} sets out for ${to}${via ? ` along the roads of your ally ${via.name}` : ''}. It should bring back about ${coin} coin in ${cfg.days} days.`);
  return null;
}

/** End of day: caravans that are due come home (most of them). */
export function caravansEndOfDay(world: World, realm: Realm): void {
  if (!realm.caravans?.length) return;
  const cfg = world.config.caravan;
  const day = Math.floor(world.tick / world.config.time.ticksPerDay);
  const still = [];
  for (const c of realm.caravans) {
    if (c.back > day) {
      still.push(c);
      continue;
    }
    const ally = c.via === undefined ? undefined : world.realms.find((r) => r.id === c.via);
    const robbed = random(world) < cfg.lossChance * (ally ? 0.5 : 1);
    const coin = robbed ? Math.round(c.coin * (1 - cfg.lossShare)) : c.coin;
    realm.stock.coin = (realm.stock.coin ?? 0) + coin;
    if (ally) {
      const toll = Math.max(1, Math.round(coin * 0.05));
      ally.stock.coin = (ally.stock.coin ?? 0) + toll;
      log(world, ally.id, 'trade', `A caravan from your ally ${realm.name} passed along your roads: ${toll} coin of toll.`);
    }
    log(world, realm.id, 'trade', robbed ? `Bandits fell on the caravan back from ${c.to}! It limps home with only ${coin} coin.` : `The caravan is back from ${c.to} with ${coin} coin.`);
  }
  realm.caravans = still;
}
