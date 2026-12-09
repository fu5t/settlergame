// Gear wear, repairs, looting, traders and event gear.
import { describe, expect, it } from 'vitest';
import { applyCommand, spawnVillager, villagersOf } from '../src/index';
import { newItem } from '../src/gear';
import { applyEffects } from '../src/events';
import { buyTraderItem, lootFallen, repairGear, stealGear, stockTrader, toolWornOut, wearGear } from '../src/gearwear';
import { soldierEdge } from '../src/troops';
import { calm, giveBuilding, newWorld } from './helpers';

function setup() {
  const world = newWorld(12, 2, calm);
  const [realm, foe] = world.realms as [typeof world.realms[0], typeof world.realms[0]];
  while (villagersOf(world, realm.id).length < 6) spawnVillager(world, realm);
  giveBuilding(world, realm, 'smelter', 3, 0);
  giveBuilding(world, realm, 'smithy', -3, 3);
  giveBuilding(world, realm, 'market', 3, 3);
  Object.assign(realm.stock, { wood: 50, planks: 50, metal: 50, coin: 200 });
  const v = villagersOf(world, realm.id)[0]!;
  v.items = { weapon: newItem(world, 'sword', 2), armour: newItem(world, 'spear', 1) };
  return { world, realm, foe, v };
}

describe('gear wear and repair', () => {
  it('armour wears in fights, worn gear is weaker, repairs restore it for materials and coin', () => {
    const { world, realm, v } = setup();
    v.kit = { weapon: 'sword', armour: '', shield: '' };
    const fresh = soldierEdge(world, v);
    wearGear(world, v, 1);
    expect(v.items!.weapon!.dur).toBeLessThan(100);
    expect(v.items!.armour!.dur).toBeLessThan(v.items!.weapon!.dur);
    v.items!.weapon!.dur = 0;
    expect(soldierEdge(world, v)).toBeLessThan(fresh);
    const coin = realm.stock.coin!;
    const res = repairGear(world, realm, 'all');
    expect(typeof res === 'object' && res.n).toBeGreaterThan(0);
    expect(v.items!.weapon!.dur).toBe(100);
    expect(realm.stock.coin).toBeLessThan(coin);
    expect(applyCommand(world, { type: 'Troops', actor: realm.owner, realmId: realm.id, action: 'repair', gear: 'all' } as never)).toEqual({ ok: false, error: 'Nothing needs repair.' });
  });

  it('a worn-out quality tool goes back to the armoury, worn', () => {
    const { world, realm, v } = setup();
    v.toolItem = newItem(world, 'tools', 3);
    toolWornOut(world, realm, v);
    expect(v.toolItem).toBeUndefined();
    expect(realm.items!.some((i) => i.type === 'tools' && i.tier === 3 && i.dur <= world.config.troops.wear.toolWornDur)).toBe(true);
  });
});

describe('looting, traders and events', () => {
  it('fallen soldiers drop real items to the victor; raids carry off armoury stock', () => {
    const { world, realm, foe, v } = setup();
    world.config.troops.wear.loot.winnerShare = 1;
    lootFallen(world, realm, [v], foe);
    expect(v.items).toBeUndefined();
    expect(foe.items!.length).toBe(2);
    expect(foe.items!.every((i) => i.dur < 100)).toBe(true);
    realm.items = [newItem(world, 'sword', 3), newItem(world, 'spear', 1), newItem(world, 'axe', 1), newItem(world, 'bow', 1)];
    const before = foe.items!.length;
    expect(stealGear(world, realm, foe, 0.5)).toContain('2 items');
    expect(foe.items!.length).toBe(before + 2);
    expect(foe.items!.some((i) => i.type === 'sword' && i.tier === 3)).toBe(true);
  });

  it('the trader sells tiered gear for coin; events grant specific items', () => {
    const { world, realm } = setup();
    stockTrader(world, realm);
    const it = realm.traderGear![0]!;
    expect(buyTraderItem(world, realm, it.id)).toBeNull();
    expect(realm.items!.some((i) => i.id === it.id)).toBe(true);
    const n = realm.items!.length;
    applyEffects(world, realm, world.config.events.list.merchant!, { gear: [{ type: 'sword', tier: 2, qty: 2, dur: 40 }] });
    expect(realm.items!.length).toBe(n + 2);
    expect(realm.items!.at(-1)!.dur).toBe(40);
  });
});
