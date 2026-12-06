// The market: trade with an abstract outside trader. One set of prices for the
// whole world (so realms affect each other), moved by trading and a seeded wobble.
import type { MarketState, Realm } from '@game/shared';
import { resourceIds, type GameConfig } from './config';
import { addStock, storageCap } from './economy';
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
    realm.tradedToday[resource] = (realm.tradedToday[resource] ?? 0) + qty;
    world.market.prices[resource] = clampPrice(world, resource, world.market.prices[resource]! * (1 + cfg.market.priceImpactPerUnit * qty));
    log(world, realm.id, 'trade', `Bought ${qty} ${name.toLowerCase()} for ${cost.toFixed(1)} coin.`);
  } else {
    const qty = Math.min(-amount, left, Math.floor(realm.stock[resource] ?? 0));
    if (qty <= 0) return `You have no ${name.toLowerCase()} to sell.`;
    const gain = qty * sellPrice(world, resource);
    realm.stock[resource] = (realm.stock[resource] ?? 0) - qty;
    realm.stock.coin = (realm.stock.coin ?? 0) + gain;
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
