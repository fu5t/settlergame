// Schemes between villages (steal food, rumours, lure, tribute, feast) and caravan cards.
import { describe, expect, it } from 'vitest';
import type { Realm } from '@game/shared';
import { addBuilding, applyCommand, chooseEvent, eventsEndOfDay, resolveOverdue, hutOf, restoreWorld, serializeWorld, storageCap, spawnVillager, villagersOf, villageEventText, type World } from '../src/index';
import { caravansEndOfDay } from '../src/market';
import { regardOf, schemeAction, schemeProblem, schemesEndOfDay } from '../src/schemes';
import { calm, newWorld } from './helpers';

function two() {
  const world = newWorld(7, 2, calm);
  const [a, b] = world.realms as [Realm, Realm];
  for (const r of [a, b]) while (villagersOf(world, r.id).length < 12) spawnVillager(world, r);
  Object.assign(a.stock, { coin: 300, grain: 40 });
  Object.assign(b.stock, { coin: 300, grain: 300 });
  a.events = [];
  b.events = [];
  return { world, a, b };
}

/** Run the end-of-day card bookkeeping for some days (cards come due). */
function days(world: World, n: number) {
  for (let i = 0; i < n; i++) {
    world.tick += world.config.time.ticksPerDay;
    for (const r of world.realms) eventsEndOfDay(world, r);
  }
}

function card(realm: Realm, id: string) {
  return realm.events.find((e) => e.event === id);
}

describe('schemes between villages', () => {
  it('a theft that works brings a card, takes their grain, and tells them who did it', () => {
    const { world, a, b } = two();
    world.config.schemes.steal.minChance = 1;
    world.config.schemes.steal.maxChance = 1;
    expect(applyCommand(world, { type: 'Scheme', actor: a.owner, realmId: a.id, to: b.id, kind: 'steal' }).ok).toBe(true);
    expect(schemeProblem(world, a, b.id, 'steal')).toMatch(/busy/);
    days(world, world.config.schemes.travelDays);
    const c = card(a, 'sch_steal_ok')!;
    expect(c.ctx).toMatchObject({ realm: b.id });
    expect(c.ctx!.n).toBeGreaterThan(0);
    expect(villageEventText(world, a, world.config.events.list.sch_steal_ok!.text, c.ctx)).toContain(b.name);
    const before = [a.stock.grain!, b.stock.grain!];
    expect(chooseEvent(world, a, c.uid, 0)).toBeNull();
    expect(a.stock.grain).toBe(before[0]! + c.ctx!.n!);
    expect(b.stock.grain).toBe(before[1]! - c.ctx!.n!);
    days(world, 1);
    const robbed = card(b, 'sch_robbed')!;
    expect(robbed.ctx).toMatchObject({ realm: a.id });
    // They keep a night watch: thieves will find it harder, and they think less of you.
    expect(chooseEvent(world, b, robbed.uid, 0)).toBeNull();
    expect(b.flags.night_watch).toBeDefined();
    expect(regardOf(a, b.id)).toBeLessThan(0);
  });

  it('caught thieves: the victim asks a ransom and the thieves’ village pays or loses them', () => {
    const { world, a, b } = two();
    world.config.schemes.steal.minChance = 0;
    world.config.schemes.steal.maxChance = 0;
    expect(schemeAction(world, a, b.id, 'steal')).toBeNull();
    days(world, world.config.schemes.travelDays);
    const missing = card(a, 'sch_thieves_missing')!;
    expect(chooseEvent(world, a, missing.uid, 0)).toBeNull(); // wait for news
    days(world, 1);
    const caught = card(b, 'sch_caught_thieves')!;
    expect(chooseEvent(world, b, caught.uid, 0)).toBeNull(); // ask a ransom
    days(world, 1);
    const ransom = card(a, 'sch_ransom')!;
    const coin = [a.stock.coin!, b.stock.coin!];
    expect(chooseEvent(world, a, ransom.uid, 0)).toBeNull(); // pay
    expect(a.stock.coin).toBe(coin[0]! - 25);
    expect(b.stock.coin).toBe(coin[1]! + 25);
  });

  it('tribute needs more soldiers; a refusal lets the demander burn fields or declare war', () => {
    const { world, a, b } = two();
    expect(schemeProblem(world, a, b.id, 'tribute')).toMatch(/soldiers/);
    for (const v of villagersOf(world, a.id).slice(0, 4)) v.squadId = 999;
    expect(schemeAction(world, a, b.id, 'tribute')).toBeNull();
    days(world, 1);
    const demand = card(b, 'sch_tribute_demand')!;
    expect(chooseEvent(world, b, demand.uid, 0)).toBeNull(); // refuse
    days(world, 1);
    const refused = card(a, 'sch_tribute_refused')!;
    const grain = b.stock.grain!;
    expect(chooseEvent(world, a, refused.uid, 1)).toBeNull(); // burn their fields
    expect(b.stock.grain).toBeLessThan(grain);
    expect(regardOf(a, b.id)).toBeLessThan(-30);
  });

  it('a feast raises regard, a marriage brings one of theirs, and regard fades back', () => {
    const { world, a, b } = two();
    const popA = villagersOf(world, a.id).length;
    const popB = villagersOf(world, b.id).length;
    expect(schemeAction(world, a, b.id, 'feast')).toBeNull();
    expect(regardOf(a, b.id)).toBe(world.config.schemes.feast.regard);
    days(world, world.config.schemes.travelDays);
    const feast = card(a, 'sch_feast')!;
    expect(chooseEvent(world, a, feast.uid, 1)).toBeNull();
    expect(villagersOf(world, a.id).length).toBe(popA + 1);
    expect(villagersOf(world, b.id).length).toBe(popB - 1);
    const r = regardOf(a, b.id);
    schemesEndOfDay(world, a);
    expect(regardOf(a, b.id)).toBeLessThan(r);
    // Allies are not schemed against.
    a.allies = [b.id];
    expect(schemeProblem(world, a, b.id, 'steal')).toMatch(/ally/);
  });

  it('saves keep scheme cards and regard', () => {
    const { world, a, b } = two();
    schemeAction(world, a, b.id, 'feast');
    const back = restoreWorld(serializeWorld(world));
    expect(back.realms[0]!.scheduled.some((s) => s.ctx?.realm === b.id)).toBe(true);
    expect(regardOf(back.realms[0]!, b.id)).toBe(regardOf(a, b.id));
  });
});

describe('caravan cards', () => {
  function caravanWorld() {
    const world = newWorld(9, 1, calm);
    const realm = world.realms[0]!;
    const hut = hutOf(world, realm);
    addBuilding(world, realm.id, 'market', hut.x + 3, hut.y + 3, true);
    realm.stock.stone = 200;
    realm.stock.coin = 100;
    realm.events = [];
    expect(applyCommand(world, { type: 'Caravan', actor: realm.owner, realmId: realm.id, resource: 'stone', amount: 100 }).ok).toBe(true);
    const step = () => {
      world.tick += world.config.time.ticksPerDay;
      caravansEndOfDay(world, realm);
    };
    const toMarket = () => {
      for (let i = 0; i < 40 && realm.caravans![0]!.stage !== 'market'; i++) step();
      return realm.events.find((e) => e.event === 'car_market')!;
    };
    const home = () => {
      for (let i = 0; i < 40 && realm.caravans!.length; i++) {
        step();
        resolveOverdue(world);
      }
    };
    return { world, realm, step, toMarket, home };
  }

  it('selling and buying the cheap good brings both coin and goods home', () => {
    const { world, realm, toMarket, home } = caravanWorld();
    const c = realm.caravans![0]!;
    const m = toMarket();
    expect(villageEventText(world, realm, '{goods} at {place}', m.ctx)).toBe(`100 stone at ${c.to}`);
    c.risk = 0;
    const cheap = c.cheap!;
    const had = realm.stock[cheap] ?? 0;
    const coin = realm.stock.coin!;
    expect(chooseEvent(world, realm, m.uid, 1)).toBeNull();
    home();
    expect(realm.stock[cheap]! - had).toBeGreaterThan(0);
    expect(realm.stock.coin!).toBeGreaterThan(coin);
  });

  it('waiting gives a new offer later; turning back brings the goods home', () => {
    const { world, realm, toMarket, home } = caravanWorld();
    const m = toMarket();
    expect(chooseEvent(world, realm, m.uid, 2)).toBeNull(); // wait
    expect(realm.caravans![0]!.stage).toBe('going');
    const m2 = toMarket();
    expect(m2.uid).not.toBe(m.uid);
    realm.caravans![0]!.risk = 0;
    realm.stock.stone = 0;
    expect(chooseEvent(world, realm, m2.uid, 3)).toBeNull(); // bring them home
    home();
    expect(realm.stock.stone).toBe(Math.min(100, storageCap(world, realm.id, 'stone')));
  });

  it('a road card can hire guards; unanswered cards take the safe choice; old caravans still come home', () => {
    const { world, realm, step, home } = caravanWorld();
    world.config.caravan.roadEventChance = 1;
    step();
    step();
    const road = realm.events.find((e) => e.event === 'car_road')!;
    expect(road).toBeTruthy();
    expect(chooseEvent(world, realm, road.uid, 1)).toBeNull();
    expect(realm.caravans![0]!.risk).toBe(0);
    home(); // the market card is never answered here: it sells by itself in time
    expect(realm.caravans).toHaveLength(0);
    // A caravan from an older save (no stage) just comes home with its coin.
    const day = Math.floor(world.tick / world.config.time.ticksPerDay);
    realm.caravans = [{ resource: 'wood', amount: 50, to: 'the capital', back: day, coin: 40 }];
    world.config.caravan.lossChance = 0;
    const coin = realm.stock.coin!;
    caravansEndOfDay(world, realm);
    expect(realm.stock.coin).toBe(coin + 40);
  });
});
