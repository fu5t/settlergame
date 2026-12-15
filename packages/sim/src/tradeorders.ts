// Trade step 2: purchase orders (someone asks for goods by a day and pays above market), and traders of each
// people who visit your Market. Both draw only on day hashes, so the world's random stream is not touched.
import type { Realm, TradeOrder, VisitingTrader } from '@game/shared';
import { addStock, noteFlow } from './economy';
import { log } from './log';
import { buyPrice, hasMarket, sellPrice, tradeable } from './market';
import { dayOf, trand } from './tradedest';
import { addTradeRep, tradeRepOf, tradeTierOf } from './tradehub';
import { embargoTurnsAway, hasPact } from './tradeterms';
import type { World } from './world';

const seqOf = (realm: Realm): number => (realm.tradeSeq = (realm.tradeSeq ?? 0) + 1);
const rnOf = (world: World, r: string): string => (world.config.resources[r]?.name ?? r).toLowerCase();
const addRep = addTradeRep;

/** Reward factor from reputation (+repBonus per 10 rep, up to the cap). */
function repBonus(world: World, realm: Realm): number {
  const o = world.config.caravan.trade.orders;
  return Math.max(0, Math.min(o.repBonusMax, (tradeRepOf(realm) / 10) * o.repBonus)) + tradeTierOf(world, realm).orderBonus;
}
function repDiscount(world: World, realm: Realm): number {
  const v = world.config.caravan.trade.visiting;
  return Math.max(0, Math.min(v.repDiscountMax, (tradeRepOf(realm) / 10) * v.repDiscount)) + tradeTierOf(world, realm).traderDiscount;
}

/** What a trader sells a good for (per unit) and pays for it, today. */
export function traderPrices(world: World, realm: Realm, resource: string): { sell: number; buy: number } {
  const v = world.config.caravan.trade.visiting;
  const disc = repDiscount(world, realm);
  return { sell: buyPrice(world, resource) * v.sellMult * (1 - disc), buy: sellPrice(world, resource) * v.buyMult * (1 + disc) };
}

function lerp([a, b]: [number, number], t: number): number {
  return a + (b - a) * t;
}

export function tradeOrdersEndOfDay(world: World, realm: Realm): void {
  if (!hasMarket(world, realm.id)) return;
  const day = dayOf(world);
  const cfg = world.config.caravan.trade;
  const o = cfg.orders;
  // Lapse overdue orders.
  const open: TradeOrder[] = [];
  for (const ord of realm.orders ?? []) {
    if (day > ord.due) {
      addRep(realm, -o.lapseRep);
      log(world, realm.id, 'trade', `You missed the order from ${ord.from} for ${ord.amount} ${rnOf(world, ord.resource)}. Your name as a trader suffers.`);
    } else open.push(ord);
  }
  realm.orders = open;
  // Visitors leave.
  const stay: VisitingTrader[] = [];
  for (const t of realm.traders ?? []) {
    if (day >= t.leaves) log(world, realm.id, 'trade', `${t.name} packed up and left your Market.`);
    else stay.push(t);
  }
  realm.traders = stay;
  const key = (s: string) => `${s}:${realm.id}:${day}`;
  // New order.
  if (day % o.everyDays === 0 && open.length < o.max + tradeTierOf(world, realm).orders && trand(world, key('ord')) < o.chance && !embargoTurnsAway(world, realm, 'ord', cfg.terms.embargoOrderCut)) {
    const goods = o.goods.filter((g) => tradeable(world.config).includes(g));
    const resource = goods[Math.floor(trand(world, key('ordg')) * goods.length)]!;
    const free = (realm.hamlets ?? []).filter((h) => h.status !== 'yours');
    const pool = [...o.issuers, ...free.map((h) => h.name)];
    const partners = world.realms.filter((x) => x.id !== realm.id && hasPact(realm, x.id));
    // Pact partners get first call: with a pact, some orders come from them instead of the usual issuers.
    const partner = partners.length && trand(world, key('ordp')) < cfg.terms.pactOrderChance ? partners[Math.floor(trand(world, key('ordq')) * partners.length)] : undefined;
    const from = partner?.name ?? pool[Math.floor(trand(world, key('ordf')) * pool.length)]!;
    const amount = Math.round(lerp(o.amount, trand(world, key('orda'))) / 10) * 10;
    const mult = lerp(o.rewardMult, trand(world, key('ordr'))) * (1 + repBonus(world, realm) + (partner ? cfg.terms.pactOrderBonus : 0));
    const reward = Math.round(sellPrice(world, resource) * amount * mult);
    const dueIn = Math.round(lerp(o.days, trand(world, key('ordd'))));
    const ord: TradeOrder = { id: seqOf(realm), from, resource, amount, reward, due: day + dueIn, rep: o.rep };
    realm.orders.push(ord);
    log(world, realm.id, 'trade', `${from} order ${amount} ${rnOf(world, resource)} within ${dueIn} days and offer ${reward} coin. See the Orders tab in the Trade window.`);
  }
  // New visiting trader.
  const v = cfg.visiting;
  if (day % v.everyDays === 0 && stay.length < v.max + tradeTierOf(world, realm).traders && !embargoTurnsAway(world, realm, 'trd', cfg.terms.embargoTraderCut)) {
    const p = v.peoples[Math.floor(trand(world, key('trp')) * v.peoples.length)]!;
    if (!stay.some((t) => t.people === p.id)) {
      const sells: Record<string, number> = {};
      for (const g of p.sells) if (tradeable(world.config).includes(g)) sells[g] = v.stock;
      const buys: Record<string, number> = {};
      for (const g of p.buys) if (tradeable(world.config).includes(g)) buys[g] = v.wantStock;
      realm.traders.push({ id: seqOf(realm), people: p.id, name: p.name, arrived: day, leaves: day + v.stayDays, sells, buys });
      log(world, realm.id, 'trade', `${p.name} has come to your Market for ${v.stayDays} days (Traders tab in the Trade window).`);
    }
  }
}

export function orderAct(world: World, realm: Realm, orderId: number, action: 'fill' | 'refuse'): string | null {
  if (!hasMarket(world, realm.id)) return 'You need a finished Market.';
  const ord = (realm.orders ?? []).find((x) => x.id === orderId);
  if (!ord) return 'That order is gone.';
  if (action === 'refuse') {
    realm.orders = realm.orders!.filter((x) => x !== ord);
    return null;
  }
  if (action !== 'fill') return 'Unknown choice.';
  const have = Math.floor(realm.marketStock?.[ord.resource] ?? 0);
  if (have < ord.amount) return `The Market store holds only ${have} ${rnOf(world, ord.resource)}: move more in from the village.`;
  realm.marketStock![ord.resource] = have - ord.amount;
  realm.stock.coin = (realm.stock.coin ?? 0) + ord.reward;
  noteFlow(realm, 'coin', 'Purchase order', ord.reward);
  addRep(realm, ord.rep);
  realm.orders = realm.orders!.filter((x) => x !== ord);
  log(world, realm.id, 'trade', `You filled the order from ${ord.from}: ${ord.amount} ${rnOf(world, ord.resource)} for ${ord.reward} coin.`);
  return null;
}

export function traderDeal(world: World, realm: Realm, traderId: number, resource: string, amount: number): string | null {
  if (!hasMarket(world, realm.id)) return 'You need a finished Market.';
  const t = (realm.traders ?? []).find((x) => x.id === traderId);
  if (!t) return 'That trader has gone.';
  if (!Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 10000) return 'Pick an amount.';
  const cap = world.config.caravan.trade.marketCap;
  const store = (realm.marketStock ??= {});
  const price = traderPrices(world, realm, resource);
  if (amount > 0) {
    const left = Math.floor(t.sells[resource] ?? 0);
    if (left <= 0) return `${t.name} has no ${rnOf(world, resource)} to sell.`;
    const room = Math.floor(cap - (store[resource] ?? 0));
    const afford = Math.floor((realm.stock.coin ?? 0) / price.sell);
    const qty = Math.min(Math.floor(amount), left, room, afford);
    if (qty <= 0) return room <= 0 ? 'The Market store is full of that.' : `You cannot afford that (about ${Math.ceil(price.sell)} coin each).`;
    const cost = Math.round(price.sell * qty);
    realm.stock.coin = (realm.stock.coin ?? 0) - cost;
    noteFlow(realm, 'coin', 'Visiting trader', -cost);
    t.sells[resource] = left - qty;
    store[resource] = (store[resource] ?? 0) + qty;
    log(world, realm.id, 'trade', `You bought ${qty} ${rnOf(world, resource)} from ${t.name} for ${cost} coin (in the Market store).`);
  } else {
    const wants = Math.floor(t.buys[resource] ?? 0);
    if (wants <= 0) return `${t.name} does not want ${rnOf(world, resource)}.`;
    const qty = Math.min(Math.floor(-amount), wants, Math.floor(store[resource] ?? 0));
    if (qty <= 0) return 'The Market store has none.';
    const pay = Math.round(price.buy * qty);
    store[resource] = (store[resource] ?? 0) - qty;
    t.buys[resource] = wants - qty;
    addStock(world, realm, 'coin', pay);
    noteFlow(realm, 'coin', 'Visiting trader', pay);
    log(world, realm.id, 'trade', `You sold ${qty} ${rnOf(world, resource)} to ${t.name} for ${pay} coin.`);
  }
  return null;
}
