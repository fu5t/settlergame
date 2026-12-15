// Trade: buy requests (the player's shopping list). You say what you want, how much, the most you will pay per
// unit and how many days you give. Either visiting traders bring it (they must carry it and be cheap enough), or a
// caravan goes to a far market and back. Goods land in the Market store. Only day hashes are used, never the
// world's random stream.
import type { BuyReq, Realm } from '@game/shared';
import { addStock, noteFlow } from './economy';
import { log } from './log';
import { buyCaravansOut, buyPrice, fleetOf, hasMarket, tradeable } from './market';
import { demandMult, dayOf, destOf, trand } from './tradedest';
import { addTradeRep, guardCostOf } from './tradehub';
import { roadRisk } from './traderisk';
import { embargoProblem } from './tradeterms';
import { traderPrices } from './tradeorders';
import type { World } from './world';

const rn = (world: World, r: string): string => (world.config.resources[r]?.name ?? r).toLowerCase();
const feeOn = (world: World, cost: number): number => {
  const b = world.config.caravan.trade.buy;
  return Math.max(b.feeMin, Math.round(cost * b.feePct));
};
const nextId = (realm: Realm): number => (realm.tradeSeq = (realm.tradeSeq ?? 0) + 1);

/** What a caravan would pay per unit at a far market today, with the commission, trip time and road risk. */
export function buyQuote(world: World, realm: Realm, resource: string, amount: number, destId: string, guard = false) {
  const cfg = world.config.caravan;
  const d = destOf(world, destId, realm);
  if (!d) return undefined;
  const b = cfg.trade.buy;
  const unit = buyPrice(world, resource) * d.priceMult * demandMult(world, d.id, resource) * (d.sells === resource ? b.sellsMult : b.otherMult);
  const goods = Math.round(unit * amount);
  const fee = feeOn(world, goods);
  const escort = guard ? guardCostOf(world, realm) : 0;
  const rr = roadRisk(world, realm, destId);
  const chance = cfg.lossChance * rr.mult * (guard ? cfg.trade.guardFactor : 1);
  return { unit, goods, fee, escort, total: goods + fee + escort, days: d.days, chance, label: chance < 0.05 ? 'Safe' : chance < 0.12 ? 'Some risk' : 'Dangerous', reasons: rr.reasons, sells: d.sells === resource, name: d.name };
}

export function postBuyRequest(world: World, realm: Realm, resource: string, amount: number, maxPrice: number, days: number, dest: string, guard: boolean): string | null {
  const b = world.config.caravan.trade.buy;
  if (!hasMarket(world, realm.id)) return 'You need a finished Market.';
  if (!tradeable(world.config).includes(resource)) return 'That cannot be bought through the Market.';
  amount = Math.floor(amount);
  days = Math.floor(days);
  if (!(amount >= b.minAmount && amount <= b.maxAmount)) return `Ask for ${b.minAmount} to ${b.maxAmount} goods.`;
  if (!(maxPrice > 0) || !Number.isFinite(maxPrice)) return 'Name the most you will pay for one.';
  if (!(days >= b.days[0] && days <= b.days[1])) return `Give it ${b.days[0]} to ${b.days[1]} days.`;
  const list = (realm.buys ??= []);
  if (list.filter((x) => x.status === 'searching' || x.status === 'found' || x.status === 'road').length >= b.max) return `You can have ${b.max} open requests.`;
  const day = dayOf(world);
  const req: BuyReq = { id: nextId(realm), resource, amount, maxPrice, due: day + days, mode: dest || 'traders', status: 'searching', got: 0, spent: 0, fee: 0 };
  if (dest) {
    const embargo = embargoProblem(world, realm, dest);
    if (embargo) return embargo;
    const q = buyQuote(world, realm, resource, amount, dest, guard);
    if (!q) return 'Pick where the caravan goes.';
    if (q.days > days) return `${q.name} is ${q.days} days away: give it at least ${q.days} days.`;
    if (q.unit > maxPrice) return `${q.name} wants about ${Math.ceil(q.unit)} coin each today, over your limit.`;
    if ((realm.caravans ?? []).length + buyCaravansOut(realm) >= fleetOf(world, realm)) return 'All your caravans are out on the road.';
    if ((realm.stock.coin ?? 0) < q.total) return `You need ${q.total} coin up front (goods ${q.goods}, commission ${q.fee}${q.escort ? `, escort ${q.escort}` : ''}).`;
    realm.stock.coin = (realm.stock.coin ?? 0) - q.total;
    noteFlow(realm, 'coin', 'Buy request', -q.total);
    Object.assign(req, { status: 'road', destName: q.name, spent: q.goods, fee: q.fee + q.escort, back: day + q.days, guard });
    log(world, realm.id, 'trade', `A caravan sets out for ${q.name} to buy ${amount} ${rn(world, resource)} (${q.total} coin paid up front). Home in about ${q.days} days.`);
  } else log(world, realm.id, 'trade', `Buy request posted: ${amount} ${rn(world, resource)} at ${maxPrice} coin each or less, within ${days} days. Visiting traders will be told.`);
  list.push(req);
  return null;
}

export function cancelBuyRequest(world: World, realm: Realm, id: number): string | null {
  const r = (realm.buys ?? []).find((x) => x.id === id);
  if (!r) return 'That request is gone.';
  if (r.status === 'road') return 'The caravan is already on the road.';
  if (r.status !== 'searching' && r.status !== 'found') {
    realm.buys = realm.buys!.filter((x) => x !== r);
    return null;
  }
  finish(world, realm, r, 'Cancelled by you.');
  return null;
}

function finish(world: World, realm: Realm, r: BuyReq, note: string): void {
  r.status = r.got >= r.amount ? 'delivered' : r.got > 0 ? 'partial' : 'failed';
  r.note = note;
  if (r.status === 'failed') addTradeRep(realm, -world.config.caravan.trade.buy.failRep);
}

function trim(world: World, realm: Realm): void {
  const keep = world.config.caravan.trade.buy.keep;
  const list = realm.buys ?? [];
  const done = list.filter((x) => x.status === 'delivered' || x.status === 'partial' || x.status === 'failed');
  for (const x of done.slice(0, Math.max(0, done.length - keep))) list.splice(list.indexOf(x), 1);
}

export function buyRequestsEndOfDay(world: World, realm: Realm): void {
  if (!realm.buys?.length) return;
  const day = dayOf(world);
  const b = world.config.caravan.trade.buy;
  const cap = world.config.caravan.trade.marketCap;
  const store = (realm.marketStock ??= {});
  for (const r of realm.buys) {
    if (r.status === 'road') {
      if (day < (r.back ?? day)) continue;
      const q = roadRisk(world, realm, r.mode).mult * world.config.caravan.lossChance * (r.guard ? world.config.caravan.trade.guardFactor : 1);
      const robbed = trand(world, `buyrob:${realm.id}:${r.id}`) < q;
      const qty = robbed ? Math.floor(r.amount * (1 - world.config.caravan.lossShare)) : r.amount;
      const here = Math.max(0, Math.min(qty, Math.floor(cap - (store[r.resource] ?? 0))));
      store[r.resource] = (store[r.resource] ?? 0) + here;
      if (qty > here) addStock(world, realm, r.resource, qty - here);
      r.got = qty;
      addTradeRep(realm, robbed ? -world.config.caravan.trade.hub.robbedRep : b.deliverRep);
      r.status = robbed ? 'partial' : 'delivered';
      r.note = robbed ? `Bandits took part of it on the way back from ${r.destName}.` : `Bought in ${r.destName}.`;
      log(world, realm.id, 'trade', robbed ? `Bandits hit your buying caravan from ${r.destName}: only ${qty} of ${r.amount} ${rn(world, r.resource)} came home.` : `Your caravan is home from ${r.destName} with ${qty} ${rn(world, r.resource)} (in the Market store).`);
      continue;
    }
    if (r.status !== 'searching' && r.status !== 'found') continue;
    for (const t of realm.traders ?? []) {
      const left = Math.floor(t.sells[r.resource] ?? 0);
      if (left <= 0 || r.got >= r.amount) continue;
      const price = traderPrices(world, realm, r.resource).sell;
      if (price > r.maxPrice) continue;
      const room = Math.floor(cap - (store[r.resource] ?? 0));
      const unitCost = price * (1 + b.feePct);
      const afford = Math.floor((realm.stock.coin ?? 0) / unitCost);
      const qty = Math.min(r.amount - r.got, left, room, afford);
      if (qty <= 0) continue;
      const cost = Math.round(price * qty);
      const fee = feeOn(world, cost);
      realm.stock.coin = (realm.stock.coin ?? 0) - cost - fee;
      noteFlow(realm, 'coin', 'Buy request', -(cost + fee));
      t.sells[r.resource] = left - qty;
      store[r.resource] = (store[r.resource] ?? 0) + qty;
      r.got += qty; r.spent += cost; r.fee += fee; r.status = 'found';
      log(world, realm.id, 'trade', `${t.name} brought ${qty} ${rn(world, r.resource)} for your request: ${cost} coin and ${fee} commission (in the Market store).`);
    }
    if (r.got >= r.amount) { finish(world, realm, r, 'Traders found it all.'); addTradeRep(realm, b.deliverRep); }
    else if (day > r.due) {
      finish(world, realm, r, r.got > 0 ? 'Time ran out: only part was found.' : 'No trader had it at your price in time.');
      log(world, realm.id, 'trade', `Your request for ${r.amount} ${rn(world, r.resource)} ended: ${r.note}`);
    }
  }
  trim(world, realm);
}
