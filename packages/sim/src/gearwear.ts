// Gear wear, repairs, loot and the trader's cart.
// Soldiers' weapons, armour and shields wear as they take blows; quality tools wear out in use. A Smithy (or Rune forge)
// repairs them for materials and coin. Fallen soldiers drop their real items: a victor may take them, and sacks and raids
// carry off armoury stock. All rolls here are hashes of item ids and the tick, never the world's random stream.
import type { GearItem, Realm, Stock, Villager } from '@game/shared';
import { SLOTS, armouryItems, itemCost, itemValue, newItem, tierDef, tierName } from './gear';
import { log } from './log';
import { hasMarket } from './market';
import { buildingsOf, type World } from './world';

const nameOf = (world: World, it: GearItem) => `${tierName(world, it.tier).toLowerCase()} ${world.config.troops.gear[it.type]?.name.toLowerCase() ?? it.type}`;

/** A repeatable 0..1 roll for one item at this moment. */
function roll(world: World, it: GearItem, salt: number): number {
  return (((Math.imul(it.id + 17, 2654435761) + Math.imul(world.tick + 1, 40503) + Math.imul(salt + 3, 9973)) >>> 0) % 1000) / 1000;
}

/** A soldier lost `hp` health in a fight: armour and shield wear in full, the weapon in part. */
export function wearGear(world: World, v: Villager, hp: number): void {
  if (!v.items || hp <= 0) return;
  const w = world.config.troops.wear;
  for (const s of SLOTS) {
    const it = v.items[s];
    if (it) it.dur = Math.max(0, it.dur - (hp * w.perHp * (s === 'weapon' ? w.weaponShare : 1)) / tierDef(world, it.tier).durability);
  }
}

/** A worker's quality tool has given out: it goes back to the armoury, worn, to be repaired. */
export function toolWornOut(world: World, realm: Realm, v: Villager): void {
  const it = v.toolItem;
  delete v.toolItem;
  if (!it) return;
  it.dur = Math.min(it.dur, world.config.troops.wear.toolWornDur);
  armouryItems(realm).push(it);
}

/** What one repair costs: a share of the item's materials and coin, in proportion to its wear. */
export function repairQuote(world: World, it: GearItem): { cost: Stock; coin: number } {
  const w = world.config.troops.wear;
  const wear = (100 - it.dur) / 100;
  const cost: Stock = {};
  for (const [r, n] of Object.entries(itemCost(world, it.type, it.tier))) {
    const c = Math.ceil(n * wear * w.repairMat - 1e-9);
    if (c > 0) cost[r] = c;
  }
  return { cost, coin: Math.ceil(itemValue(world, { ...it, dur: 100 }) * wear * w.repairCoin - 1e-9) };
}

const canRepair = (world: World, realm: Realm) => buildingsOf(world, realm.id).some((b) => b.built && (b.type === 'smithy' || b.type === 'runeforge'));

/** Every item a village owns: the armoury, plus what soldiers carry. */
function allItems(world: World, realm: Realm, scope: 'armoury' | 'squads' | 'all'): GearItem[] {
  const out: GearItem[] = scope === 'squads' ? [] : [...armouryItems(realm)];
  if (scope !== 'armoury') {
    for (const v of world.villagers) if (v.realmId === realm.id && v.items) for (const s of SLOTS) if (v.items[s]) out.push(v.items[s]!);
  }
  return out;
}

/** Repair worn items (worst first) as far as stock and coin allow. Returns how many were mended and what it cost. */
export function repairGear(world: World, realm: Realm, scope: 'armoury' | 'squads' | 'all', below = 100): string | { n: number } {
  if (!canRepair(world, realm)) return 'Repairs need a Smithy.';
  const items = allItems(world, realm, scope).filter((i) => i.dur < below).sort((a, b) => a.dur - b.dur);
  let n = 0;
  const spent: Stock = {};
  for (const it of items) {
    const q = repairQuote(world, it);
    if (Object.entries(q.cost).some(([r, c]) => (realm.stock[r] ?? 0) < c) || (realm.stock.coin ?? 0) < q.coin) continue;
    for (const [r, c] of Object.entries(q.cost)) {
      realm.stock[r] = (realm.stock[r] ?? 0) - c;
      spent[r] = (spent[r] ?? 0) + c;
    }
    realm.stock.coin = (realm.stock.coin ?? 0) - q.coin;
    spent.coin = (spent.coin ?? 0) + q.coin;
    it.dur = 100;
    n++;
  }
  if (n) log(world, realm.id, 'work', `The smiths mended ${n} worn item${n === 1 ? '' : 's'} (${Object.entries(spent).filter(([, c]) => c > 0).map(([r, c]) => `${c} ${r}`).join(', ')}).`);
  return { n };
}

/** The Repair command: mend what can be mended; say so if nothing could be. */
export function repairCommand(world: World, realm: Realm, scope: string): string | null {
  const sc = scope === 'armoury' || scope === 'squads' ? scope : 'all';
  const res = repairGear(world, realm, sc);
  if (typeof res === 'string') return res;
  if (res.n === 0) return allItems(world, realm, sc).some((i) => i.dur < 100) ? 'Not enough materials or coin to mend anything.' : 'Nothing needs repair.';
  return null;
}

/** Each day, villages that have not turned it off mend badly worn gear. */
export function autoRepairDay(world: World, realm: Realm): void {
  if (realm.autoRepair === false || !canRepair(world, realm)) return;
  repairGear(world, realm, 'all', world.config.troops.wear.autoBelow);
}

/** Soldiers are about to be removed as fallen: their items are lost, taken by the victor (`killer`), or recovered by their own village. */
export function lootFallen(world: World, realm: Realm, dead: Villager[], killer?: Realm): void {
  const l = world.config.troops.wear.loot;
  let taken = 0;
  let recovered = 0;
  let lost = 0;
  for (const v of dead) {
    for (const s of SLOTS) {
      const it = v.items?.[s];
      if (!it) continue;
      const to = killer ?? realm;
      if (roll(world, it, killer ? 1 : 2) < (killer ? l.winnerShare : l.recoverShare)) {
        it.dur = Math.max(0, it.dur - l.lootWear);
        armouryItems(to).push(it);
        if (killer) taken++;
        else recovered++;
      } else lost++;
    }
    delete v.items;
  }
  if (killer && taken) log(world, killer.id, 'squad', `Your soldiers took ${taken} item${taken === 1 ? '' : 's'} of gear from the fallen of ${realm.name}.`);
  if (killer && taken + lost) log(world, realm.id, 'death', `The enemy stripped your fallen: ${taken} item${taken === 1 ? '' : 's'} of gear taken${lost ? `, ${lost} broken beyond use` : ''}.`);
  if (!killer && recovered + lost) log(world, realm.id, 'death', `${recovered} item${recovered === 1 ? '' : 's'} of the fallen's gear carried home${lost ? `, ${lost} left behind` : ''}.`);
}

/** Raiders carry off a share of the armoury: the most valuable items first. Returns how many (and what) for the log. */
export function stealGear(world: World, from: Realm, to: Realm, share: number): string {
  const pile = armouryItems(from);
  const n = Math.min(pile.length, Math.round(pile.length * share));
  if (n <= 0) return '';
  const sorted = [...pile].sort((a, b) => itemValue(world, b) - itemValue(world, a)).slice(0, n);
  for (const it of sorted) {
    pile.splice(pile.indexOf(it), 1);
    armouryItems(to).push(it);
  }
  return `${n} item${n === 1 ? '' : 's'} of gear`;
}

/** The trader's cart arrives with a few pieces of gear for sale (a hash of the day picks them: no random draws). */
export function stockTrader(world: World, realm: Realm): void {
  const t = world.config.troops.wear.trade;
  const types = Object.keys(world.config.troops.gear).filter((k) => k !== 'club');
  if (!types.length) return;
  const items: GearItem[] = [];
  for (let i = 0; i < t.stock; i++) {
    const h = (Math.imul(world.tick + 1, 2654435761) + Math.imul(realm.id + 5, 40503) + Math.imul(i + 1, 9973)) >>> 0;
    const tier = Math.min(t.maxTier, 1 + (h % 7 < 2 ? 1 : 0) + (h % 23 < 3 ? 1 : 0));
    const it = newItem(world, types[(h >>> 4) % types.length]!, tier);
    it.dur = 60 + (h >>> 9) % 41;
    items.push(it);
  }
  realm.traderGear = items;
}

export const traderPrice = (world: World, it: GearItem) => Math.max(1, Math.round(itemValue(world, it) * world.config.troops.wear.trade.buyMult));

/** Buy one piece off the trader's cart. */
export function buyTraderItem(world: World, realm: Realm, itemId: number): string | null {
  if (!hasMarket(world, realm.id)) return 'Buying gear needs a Market.';
  const list = realm.traderGear ?? [];
  const idx = list.findIndex((i) => i.id === itemId);
  if (idx < 0) return 'The trader no longer has that.';
  const it = list[idx]!;
  const price = traderPrice(world, it);
  if ((realm.stock.coin ?? 0) < price) return `It costs ${price} coin.`;
  realm.stock.coin = (realm.stock.coin ?? 0) - price;
  list.splice(idx, 1);
  armouryItems(realm).push(it);
  log(world, realm.id, 'trade', `Bought a ${nameOf(world, it)} from the trader for ${price} coin.`);
  return null;
}

/** Is daily auto-repair on for this village (it is unless switched off)? */
export const autoRepairOn = (realm: Realm) => realm.autoRepair !== false;
