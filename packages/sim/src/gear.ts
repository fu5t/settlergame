// Gear items, quality tiers and the Smithy's orders.
// Every weapon, shield, armour and quality tool is a real item (type, tier, wear, maker) kept in the armoury
// or carried by a soldier or worker. The Smithy makes plain tools by default; a standing order makes a chosen
// item at a chosen tier into the armoury instead, and when the order is done (or the materials are short)
// the smiths go back to plain tools.
import type { Building, GearItem, Realm, SmithOrder, Stock, Villager } from '@game/shared';
import { log } from './log';
import { hasMarket } from './market';
import { random } from './rng';
import { buildingsOf, type World } from './world';
import { proficiency } from './workforce';
import { trainLevel } from './training';

export type Slot = 'weapon' | 'armour' | 'shield';
export const SLOTS: readonly Slot[] = ['weapon', 'armour', 'shield'];
export const STANDARD_TIER = 1;

export const tierDef = (world: World, tier: number) => world.config.troops.tiers[Math.max(0, Math.min(world.config.troops.tiers.length - 1, tier))]!;
export const tierName = (world: World, tier: number) => tierDef(world, tier).name;

export function newItem(world: World, type: string, tier = STANDARD_TIER, maker = ''): GearItem {
  const item: GearItem = { id: world.nextId++, type, tier, dur: 100 };
  if (maker) item.maker = maker;
  return item;
}

export function armouryItems(realm: Realm): GearItem[] {
  return (realm.items ??= []);
}

/** How many spare items of a type the armoury holds (any tier, or from minTier up). */
export function armouryCount(realm: Realm, type: string, minTier = 0): number {
  return armouryItems(realm).filter((i) => i.type === type && i.tier >= minTier).length;
}

/** Take the lowest-tier item of a type that is at least minTier (so good items are not wasted on plain designs). */
export function takeItem(realm: Realm, type: string, minTier: number): GearItem | undefined {
  const items = armouryItems(realm);
  let best = -1;
  items.forEach((it, idx) => {
    if (it.type === type && it.tier >= minTier && (best < 0 || it.tier < items[best]!.tier || (it.tier === items[best]!.tier && it.dur > items[best]!.dur))) best = idx;
  });
  return best < 0 ? undefined : items.splice(best, 1)[0];
}

export function itemOf(v: Villager, slot: Slot): GearItem | undefined {
  return v.items?.[slot];
}

/** Stat multiplier of one carried item: its tier, less a penalty when the soldier is too junior to use it well. */
export function wieldMult(world: World, v: Villager, item: GearItem | undefined): number {
  const t = tierDef(world, item?.tier ?? STANDARD_TIER);
  const missing = Math.max(0, t.minRank - (v.rank ?? 0) - Math.floor(trainLevel(world, v, 'skill') / 2));
  return t.stat * Math.max(0.5, 1 - world.config.troops.smithing.rankPenalty * missing) * condMult(world, item);
}

/** How well worn gear still works: 1 when new, less as it wears down (a missing item counts as new). */
export function condMult(world: World, item: GearItem | undefined): number {
  return item ? 1 - world.config.troops.wear.conditionPenalty * (1 - item.dur / 100) : 1;
}

/** Materials for one item of a tier (scaled by the tier's material factor; at least 1 of each). */
export function itemCost(world: World, type: string, tier: number): Stock {
  const out: Stock = {};
  const m = tierDef(world, tier).mat;
  for (const [r, n] of Object.entries(world.config.troops.gear[type]?.cost ?? {})) out[r] = Math.max(1, Math.ceil(n * m - 1e-9));
  return out;
}

/** Market value of an item: materials at base price x tier value, less wear; dwarven-made quality tools carry a premium. */
export function itemValue(world: World, item: GearItem): number {
  const g = world.config.troops.gear[item.type];
  if (!g) return 0;
  const base = Object.entries(g.cost).reduce((a, [r, n]) => a + n * (world.config.resources[r]?.basePrice ?? 1), 0);
  const sm = world.config.troops.smithing;
  let value = base * tierDef(world, item.tier).value * (0.5 + 0.5 * (item.dur / 100));
  if (g.slot === 'tool' && item.maker === 'dwarves' && item.tier >= sm.dwarvenToolMinTier) value *= sm.dwarvenToolMult;
  return Math.max(1, Math.round(value));
}

const isDwarf = (v: Villager) => v.people === 'dwarves';

/** The smithy level that counts for quality: building level, +1 for a Rune forge. */
function smithyLevel(b: Building): number {
  return (b.level ?? 1) + (b.type === 'runeforge' ? 1 : 0);
}

/** The tier a smith actually produces: the ordered tier if their forge and skill allow it, else the best below. Dwarves may do better. */
export function craftTier(world: World, v: Villager, b: Building, wanted: number): number {
  const sm = world.config.troops.smithing;
  const skill = proficiency(world, v) + (isDwarf(v) ? sm.dwarfSkillBonus : 0);
  const level = smithyLevel(b);
  let t = Math.min(wanted, world.config.troops.tiers.length - 1);
  while (t > 0 && (level < tierDef(world, t).minSmithy || skill < tierDef(world, t).minSkill)) t--;
  if (t === wanted && isDwarf(v) && random(world) < sm.dwarfUpgradeChance) {
    const up = world.config.troops.tiers[t + 1];
    if (up?.craftable) t++;
  }
  return t;
}

function canPay(realm: Realm, cost: Stock): boolean {
  return Object.entries(cost).every(([r, n]) => (realm.stock[r] ?? 0) >= n);
}

/** Why an order cannot be placed (null = fine). */
export function orderProblem(world: World, realm: Realm, type: string, tier: number, qty: number): string | null {
  const g = world.config.troops.gear[type];
  if (!g) return 'Pick something to make.';
  if (!Number.isInteger(tier) || tier < 0 || tier >= world.config.troops.tiers.length) return 'Pick a quality tier.';
  if (!tierDef(world, tier).craftable) return `${tierName(world, tier)} gear cannot be forged: it is only found.`;
  const sm = world.config.troops.smithing;
  if (!Number.isInteger(qty) || qty < 1 || qty > sm.maxQty) return `Order between 1 and ${sm.maxQty}.`;
  if ((realm.smithOrders?.length ?? 0) >= sm.maxOrders) return `At most ${sm.maxOrders} orders at once.`;
  const mine = buildingsOf(world, realm.id).filter((b) => b.built && (b.type === 'smithy' || b.type === 'runeforge'));
  if (!mine.length) return 'Orders need a Smithy.';
  if (g.needs && !buildingsOf(world, realm.id).some((b) => b.built && b.type === g.needs)) return `${g.name} needs a ${world.config.buildings[g.needs]?.name ?? g.needs}.`;
  if (tierDef(world, tier).minSmithy > Math.max(...mine.map(smithyLevel))) return `${tierName(world, tier)} work needs a level ${tierDef(world, tier).minSmithy} forge. Upgrade the Smithy or build a Rune forge.`;
  return null;
}

export function addOrder(world: World, realm: Realm, type: string, tier: number, qty: number): string | null {
  const p = orderProblem(world, realm, type, tier, qty);
  if (p) return p;
  (realm.smithOrders ??= []).push({ id: world.nextId++, type, tier, qty, done: 0 });
  log(world, realm.id, 'work', `Smithy order: ${qty} x ${tierName(world, tier).toLowerCase()} ${world.config.troops.gear[type]!.name.toLowerCase()}. Plain tools resume when it is done.`);
  return null;
}

export function cancelOrder(world: World, realm: Realm, orderId: number): string | null {
  const before = realm.smithOrders?.length ?? 0;
  realm.smithOrders = (realm.smithOrders ?? []).filter((o) => o.id !== orderId);
  return realm.smithOrders.length === before ? 'No such order.' : null;
}

/**
 * A smith has finished a batch of plain tools. If an order is waiting and the materials are in store, make that item instead
 * (the batch's own metal and wood are given back) and return true. Short of materials, return false: the batch stays plain tools.
 */
export function smithBatchDone(world: World, realm: Realm, v: Villager, b: Building, inputs: Stock): boolean {
  const order: SmithOrder | undefined = realm.smithOrders?.[0];
  if (!order) return false;
  const g = world.config.troops.gear[order.type];
  const cost = itemCost(world, order.type, order.tier);
  if (!g || (g.needs && !buildingsOf(world, realm.id).some((x) => x.built && x.type === g.needs)) || !canPay(realm, cost)) {
    if (!realm.warnedOn[`order${order.id}`] || world.tick - realm.warnedOn[`order${order.id}`]! > world.config.time.ticksPerDay * 5) {
      realm.warnedOn[`order${order.id}`] = world.tick;
      log(world, realm.id, 'shortage', `The smiths lack materials for the ${g?.name.toLowerCase() ?? 'ordered item'} (${Object.entries(cost).map(([r, n]) => `${n} ${r}`).join(', ')}): back to plain tools until you stock up.`);
    }
    return false;
  }
  for (const [r, n] of Object.entries(cost)) realm.stock[r] = (realm.stock[r] ?? 0) - n;
  for (const [r, n] of Object.entries(inputs)) realm.stock[r] = (realm.stock[r] ?? 0) + n;
  const tier = craftTier(world, v, b, order.tier);
  armouryItems(realm).push(newItem(world, order.type, tier, v.people));
  order.done++;
  if (tier !== order.tier) {
    log(world, realm.id, 'work', `${v.name ?? 'A smith'} made a ${tierName(world, tier).toLowerCase()} ${g.name.toLowerCase()}${tier > order.tier ? ' (inspired!)' : ` (the forge or skill was short of ${tierName(world, order.tier).toLowerCase()})`}.`);
  }
  if (order.done >= order.qty) {
    realm.smithOrders = realm.smithOrders!.filter((o) => o !== order);
    log(world, realm.id, 'work', `Smithy order finished: ${order.qty} x ${tierName(world, order.tier).toLowerCase()} ${g.name.toLowerCase()} in the armoury.${realm.smithOrders.length ? '' : ' Plain tools again.'}`);
  }
  return true;
}

/** Sell one armoury item at a Market. */
export function sellItem(world: World, realm: Realm, itemId: number): string | null {
  if (!hasMarket(world, realm.id)) return 'Selling gear needs a Market.';
  const items = armouryItems(realm);
  const idx = items.findIndex((i) => i.id === itemId);
  if (idx < 0) return 'No such item.';
  const item = items[idx]!;
  const pay = Math.floor(itemValue(world, item) * world.config.troops.smithing.sellShare);
  items.splice(idx, 1);
  realm.stock.coin = (realm.stock.coin ?? 0) + pay;
  log(world, realm.id, 'trade', `Sold a ${tierName(world, item.tier).toLowerCase()} ${world.config.troops.gear[item.type]?.name.toLowerCase() ?? item.type} for ${pay} coin.`);
  return null;
}

/** Old saves kept spare gear as counts by type: make them standard items. */
export function migrateArmoury(world: World, realm: Realm): void {
  const items = (realm.items ??= []);
  if (realm.armoury) {
    for (const [type, n] of Object.entries(realm.armoury)) for (let i = 0; i < n; i++) items.push(newItem(world, type));
    delete realm.armoury;
  }
  realm.smithOrders ??= [];
}

/** Give soldiers who only have a kit (old saves, bots) matching standard items. */
export function syncItems(world: World, v: Villager): void {
  if (!v.kit) return;
  const items = (v.items ??= {});
  for (const s of SLOTS) {
    const type = v.kit[s];
    if (!type || type === 'club') delete items[s];
    else if (!items[s] || items[s]!.type !== type) items[s] = newItem(world, type);
  }
}
