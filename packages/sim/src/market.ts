// The market: trade with an abstract outside trader. One set of prices for the
// whole world (so realms affect each other), moved by trading and a seeded wobble.
import { alliesOf } from './alliance';
import { embargoProblem } from './tradeterms';
import type { Caravan, MarketState, Realm } from '@game/shared';
import { caravanBuyAmount, openEvent } from './events';
import { resourceIds, type EventEffects, type GameConfig } from './config';
import { addStock, noteFlow, seasonOf, storageCap } from './economy';
import { log } from './log';
import { demandMult, destOf, trand } from './tradedest';
import { roadRisk } from './traderisk';
import { addTradeRep, guardCostOf, maxFleetOf } from './tradehub';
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
    realm.tradedToday[resource] = (realm.tradedToday[resource] ?? 0) + qty; // volume, so buying back after a sale does not reset the daily limit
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

export function caravanOf(realm: Realm, id: number): Caravan | undefined {
  return (realm.caravans ?? []).find((c) => c.id === id);
}

/** Days out to the far market (the rest of the trip is the way back). */
function legOut(world: World, c?: Caravan): number {
  return Math.ceil((c?.trip ?? world.config.caravan.days) / 2);
}
const tripOf = (world: World, c: Caravan): number => c.trip ?? world.config.caravan.days;

export function sendCaravan(world: World, realm: Realm, resource: string, amount: number, destId?: string, guard = false): string | null {
  amount = Math.floor(amount);
  const trade = world.config.caravan.trade;
  const dest = destId === undefined ? undefined : destOf(world, destId, realm);
  if (destId !== undefined && !dest) return 'Pick where the caravan goes.';
  const problem = dest ? tradeCaravanProblem(world, realm, resource, amount, guard, dest.id) : caravanProblem(world, realm, resource, amount);
  if (problem) return problem;
  const cfg = world.config.caravan;
  const day = Math.floor(world.tick / world.config.time.ticksPerDay);
  const rolled = cfg.places[Math.floor(random(world) * cfg.places.length)] ?? 'a far market'; // always drawn, so the world's random stream stays the same
  const to = dest?.name ?? rolled;
  if (dest) {
    realm.marketStock![resource] = (realm.marketStock![resource] ?? 0) - amount;
    if (guard) {
      realm.stock.coin = (realm.stock.coin ?? 0) - guardCostOf(world, realm);
      noteFlow(realm, 'coin', 'Caravan escort', -guardCostOf(world, realm));
    }
  } else realm.stock[resource] = (realm.stock[resource] ?? 0) - amount;
  // Allies open their roads: better prices (+10% per ally, up to 2) and safer travel.
  const allies = alliesOf(world, realm);
  const via = allies.length ? allies[Math.floor(random(world) * allies.length)] : undefined;
  const base = dest ? caravanQuote(world, resource, amount, dest.id, guard, realm).coin : caravanValue(world, resource, amount);
  const coin = Math.round(base * (1 + 0.1 * Math.min(2, allies.length)));
  const others = tradeable(world.config).filter((r) => r !== resource);
  const rolledCheap = others[Math.floor(random(world) * others.length)] ?? resource;
  const cheap = dest && tradeable(world.config).includes(dest.sells) && dest.sells !== resource ? dest.sells : rolledCheap;
  const trip = dest?.days ?? cfg.days;
  const caravan: Caravan = { id: world.nextId++, resource, amount, to, back: day + trip, coin, start: day, arrive: day + Math.ceil(trip / 2), stage: 'going', risk: dest ? roadRisk(world, realm, dest.id).mult * (guard ? trade.guardFactor : 1) : 1, cheap, leg: day, ...(dest ? { dest: dest.id, trip, guarded: guard } : {}), ...(via ? { via: via.id } : {}) };
  realm.caravans = [...(realm.caravans ?? []), caravan];
  log(world, realm.id, 'trade', `A caravan of ${amount} ${world.config.resources[resource]?.name.toLowerCase() ?? resource} sets out for ${to}${guard ? ' with an escort' : ''}${via ? ` along the roads of your ally ${via.name}` : ''}. It reaches the market in ${legOut(world, caravan)} days (about ${coin} coin there) and is home in about ${trip}.`);
  return null;
}

// ---- The Market's own store and the Trade pop-up ----

/** Caravans out on a buy request count against the fleet. */
export function buyCaravansOut(realm: Realm): number {
  return (realm.buys ?? []).filter((b) => b.status === 'road').length;
}
export function fleetOf(world: World, realm: Realm): number {
  return realm.fleet ?? world.config.caravan.trade.startFleet;
}
export function marketStockOf(realm: Realm, resource: string): number {
  return Math.floor(realm.marketStock?.[resource] ?? 0);
}

/** Why a Trade pop-up caravan cannot leave now (goods come from the Market store), or null. */
export function tradeCaravanProblem(world: World, realm: Realm, resource: string, amount: number, guard = false, destId?: string): string | null {
  const cfg = world.config.caravan;
  const embargo = destId ? embargoProblem(world, realm, destId) : null;
  if (embargo) return embargo;
  if (!hasMarket(world, realm.id)) return 'Caravans leave from a Market: build one first.';
  if (!tradeable(world.config).includes(resource)) return 'That cannot be sold far away.';
  if ((realm.caravans ?? []).length + buyCaravansOut(realm) >= fleetOf(world, realm)) return `All ${fleetOf(world, realm)} of your caravans are out on the road.`;
  if (!(amount >= cfg.minAmount && amount <= cfg.maxAmount)) return `A caravan carries ${cfg.minAmount} to ${cfg.maxAmount} goods.`;
  if (marketStockOf(realm, resource) < amount) return `The Market store holds only ${marketStockOf(realm, resource)}: move more in from the village.`;
  if (guard && (realm.stock.coin ?? 0) < guardCostOf(world, realm)) return `An escort costs ${guardCostOf(world, realm)} coin.`;
  return null;
}

/** What a caravan of these goods would earn at a destination, how long it takes, and how safe the road is. */
export function caravanQuote(world: World, resource: string, amount: number, destId: string, guard = false, realm?: Realm): { coin: number; days: number; chance: number; label: 'Safe' | 'Some risk' | 'Dangerous'; wanted: boolean; reasons: { text: string; add: number }[] } {
  const cfg = world.config.caravan;
  const d = destOf(world, destId, realm) ?? cfg.trade.destinations[0]!;
  const wanted = d.wants.includes(resource);
  const coin = Math.round(sellPrice(world, resource) * d.priceMult * demandMult(world, d.id, resource) * (wanted ? cfg.trade.wantBonus : 1) * amount);
  const rr = realm ? roadRisk(world, realm, destId) : { mult: d.risk, reasons: [] };
  const chance = cfg.lossChance * rr.mult * (guard ? cfg.trade.guardFactor : 1);
  return { coin, days: d.days, chance, label: chance < 0.05 ? 'Safe' : chance < 0.12 ? 'Some risk' : 'Dangerous', wanted, reasons: rr.reasons };
}

/** Move goods into (amount > 0) or out of (amount < 0) the Market store, or buy another caravan (resource 'fleet'). */
export function marketMove(world: World, realm: Realm, resource: string, amount: number): string | null {
  const cfg = world.config.caravan.trade;
  if (!hasMarket(world, realm.id)) return 'You need a finished Market.';
  if (resource === 'fleet') {
    const owned = fleetOf(world, realm);
    if (owned >= maxFleetOf(world, realm)) return `You cannot keep more than ${maxFleetOf(world, realm)} caravans.`;
    const cost = cfg.fleetCost + cfg.fleetCostStep * (owned - cfg.startFleet);
    if ((realm.stock.coin ?? 0) < cost) return `A new caravan costs ${cost} coin.`;
    realm.stock.coin = (realm.stock.coin ?? 0) - cost;
    noteFlow(realm, 'coin', 'New caravan', -cost);
    realm.fleet = owned + 1;
    log(world, realm.id, 'trade', `You bought another caravan for ${cost} coin. You now run ${owned + 1}.`);
    return null;
  }
  if (!tradeable(world.config).includes(resource)) return 'That cannot be stored at the Market.';
  if (!Number.isFinite(amount) || amount === 0) return 'Pick an amount.';
  amount = Math.max(-1e6, Math.min(1e6, amount)); // "All in"/"All out" send a huge number on purpose
  const store = (realm.marketStock ??= {});
  if (amount > 0) {
    const qty = Math.min(Math.floor(amount), Math.floor(realm.stock[resource] ?? 0), Math.floor(cfg.marketCap - (store[resource] ?? 0)));
    if (qty <= 0) return (realm.stock[resource] ?? 0) < 1 ? 'The village has none to move.' : 'The Market store is full of that.';
    realm.stock[resource] = (realm.stock[resource] ?? 0) - qty;
    store[resource] = (store[resource] ?? 0) + qty;
  } else {
    const qty = Math.min(Math.floor(-amount), Math.floor(store[resource] ?? 0));
    if (qty <= 0) return 'The Market store has none.';
    const put = addStock(world, realm, resource, qty);
    store[resource] = (store[resource] ?? 0) - put;
    if (put < qty) return put > 0 ? null : 'The village stores are full.';
  }
  return null;
}

/** What you decided on a caravan's card (at the far market, or on the road). */
export function caravanChoice(world: World, realm: Realm, id: number, choice: NonNullable<EventEffects['caravan']>): void {
  const c = caravanOf(realm, id);
  if (!c) return;
  const cfg = world.config.caravan;
  const day = Math.floor(world.tick / world.config.time.ticksPerDay);
  const homeward = () => {
    c.stage = 'home';
    c.leg = day;
    c.roadCard = false;
    c.back = day + Math.max(1, tripOf(world, c) - legOut(world, c));
  };
  switch (choice) {
    case 'sell':
      c.coin = c.offer ?? c.coin;
      homeward();
      break;
    case 'trade': {
      const offer = c.offer ?? c.coin;
      const amount = c.cheap ? caravanBuyAmount(world, offer, c.cheap) : 0;
      if (c.cheap && amount > 0) {
        c.wares = { resource: c.cheap, amount };
        c.coin = Math.round(offer * (1 - cfg.buySpend));
      } else c.coin = offer;
      homeward();
      break;
    }
    case 'turnBack':
      c.wares = { resource: c.resource, amount: c.amount };
      c.coin = 0;
      homeward();
      break;
    case 'wait':
      c.stage = 'going';
      c.arrive = day + cfg.waitDays;
      c.risk = (c.risk ?? 1) + cfg.waitRisk;
      c.waited = (c.waited ?? 0) + 1;
      c.roadCard = true;
      c.back = c.arrive + Math.max(1, tripOf(world, c) - legOut(world, c));
      break;
    case 'press':
      c.risk = (c.risk ?? 1) + 1;
      break;
    case 'toll':
      c.risk = (c.risk ?? 1) * 0.5;
      break;
    case 'shelter':
      c.risk = (c.risk ?? 1) * 0.8;
      if (c.stage === 'going' && c.arrive !== undefined) c.arrive += cfg.trade.road.stormDays;
      c.back += cfg.trade.road.stormDays;
      break;
    case 'guards':
      c.risk = 0;
      break;
    case 'detour':
      c.risk = (c.risk ?? 1) * 0.5;
      if (c.stage === 'going' && c.arrive !== undefined) c.arrive += cfg.detourDays;
      c.back += cfg.detourDays;
      break;
  }
}

/** End of day: caravans travel, reach their market (a card asks what to do), and come home. */
export function caravansEndOfDay(world: World, realm: Realm): void {
  if (!realm.caravans?.length) return;
  const cfg = world.config.caravan;
  const day = Math.floor(world.tick / world.config.time.ticksPerDay);
  const still: Caravan[] = [];
  const goods = (c: Caravan) => `${c.amount} ${world.config.resources[c.resource]?.name.toLowerCase() ?? c.resource}`;
  for (const c of realm.caravans) {
    const stage = c.stage ?? 'home';
    if (stage === 'market') {
      // Waiting for your word at the far market (the card decides itself in time). A lost card sells.
      if (c.id === undefined || !realm.events.some((e) => e.ctx?.caravan === c.id)) caravanChoice(world, realm, c.id ?? -1, 'sell');
      still.push(c);
      continue;
    }
    if (stage === 'going') {
      if (day >= (c.arrive ?? 0)) {
        c.stage = 'market';
        c.offer = Math.max(1, Math.round(c.coin * (cfg.offerLow + random(world) * (cfg.offerHigh - cfg.offerLow))));
        if (c.id !== undefined) openEvent(world, realm, 'car_market', { caravan: c.id });
        log(world, realm.id, 'trade', `Your caravan of ${goods(c)} reached ${c.to}. They offer ${c.offer} coin: decide what to do.`);
      } else roadCard(world, realm, c, day);
      still.push(c);
      continue;
    }
    if (c.back > day) {
      roadCard(world, realm, c, day);
      if (c.back - day === 2 && c.id !== undefined) log(world, realm.id, 'trade', `Your caravan from ${c.to} is two days from home.`);
      still.push(c);
      continue;
    }
    const ally = c.via === undefined ? undefined : world.realms.find((r) => r.id === c.via);
    const robbed = random(world) < cfg.lossChance * (ally ? 0.5 : 1) * (c.risk ?? 1);
    const keep = robbed ? 1 - cfg.lossShare : 1;
    const coin = Math.round(c.coin * keep);
    realm.stock.coin = (realm.stock.coin ?? 0) + coin;
    const wares = c.wares ? Math.floor(c.wares.amount * keep) : 0;
    let full = false;
    if (c.wares && wares > 0) {
      if (c.dest) {
        // Trade pop-up caravans unload at the Market store; whatever does not fit goes to the village stores.
        const store = (realm.marketStock ??= {});
        const room = Math.max(0, Math.floor(world.config.caravan.trade.marketCap - (store[c.wares.resource] ?? 0)));
        const here = Math.min(wares, room);
        store[c.wares.resource] = (store[c.wares.resource] ?? 0) + here;
        if (wares > here) full = addStock(world, realm, c.wares.resource, wares - here) < wares - here;
      } else full = addStock(world, realm, c.wares.resource, wares) < wares;
    }
    if (ally && coin > 0) {
      const toll = Math.max(1, Math.round(coin * 0.05));
      ally.stock.coin = (ally.stock.coin ?? 0) + toll;
      log(world, ally.id, 'trade', `A caravan from your ally ${realm.name} passed along your roads: ${toll} coin of toll.`);
    }
    const what = [coin > 0 ? `${coin} coin` : '', c.wares && wares > 0 ? `${wares} ${world.config.resources[c.wares.resource]?.name.toLowerCase() ?? c.wares.resource}` : ''].filter(Boolean).join(' and ') || 'nothing';
    if (c.dest) {
      const h = world.config.caravan.trade.hub;
      addTradeRep(realm, robbed ? -h.robbedRep : h.homeRep);
    }
    log(world, realm.id, 'trade', (robbed ? `Bandits fell on the caravan back from ${c.to}! It limps home with only ${what}.` : `The caravan is back from ${c.to} with ${what}.`) + (full ? ' Your stores were full, so some of the goods had to be left by the road.' : ''));
  }
  realm.caravans = still;
}

/** Sometimes a rider comes back with news from the road: once a leg, the day after it starts. */
function roadCard(world: World, realm: Realm, c: Caravan, day: number): void {
  if (c.id === undefined || c.roadCard || c.risk === 0 || day < (c.leg ?? c.start ?? day) + 1) return;
  c.roadCard = true;
  if (random(world) >= world.config.caravan.roadEventChance) return;
  openEvent(world, realm, pickRoadEvent(world, realm, c, day), { caravan: c.id });
}

/** Which road card: weighted by the route's dangers, chosen by hash (never the world's random stream). Escorted caravans meet no bandits or beasts. */
function pickRoadEvent(world: World, realm: Realm, c: Caravan, day: number): string {
  if (!c.dest) return 'car_road';
  const cfg = world.config.caravan.trade.road;
  const rr = c.dest ? roadRisk(world, realm, c.dest) : undefined;
  const neighbour = !!c.dest && /^r\d+$/.test(c.dest);
  const s = seasonOf(world, day).index;
  const opts: [string, number][] = [
    ['car_storm', 0.4 + (cfg.season[s] ?? 0) * 3],
    ...(neighbour ? [['car_toll', cfg.tollChance * 3] as [string, number]] : []),
    ...(c.guarded ? [] : [['car_road', 1 + (rr?.war ? 2 : 0)] as [string, number], ...(rr && rr.dens > 0 ? [['car_beasts', 1.5 * rr.dens] as [string, number]] : [])]),
  ];
  const total = opts.reduce((a, o) => a + o[1], 0);
  let r = trand(world, `roadcard:${realm.id}:${c.id}:${c.leg ?? 0}`) * total;
  for (const [id, w] of opts) if ((r -= w) < 0) return id;
  return opts[0]![0];
}
