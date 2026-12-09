// Feedback round 2: town hall levels, building upgrades, village research and magic.
import { describe, expect, it } from 'vitest';
import { addBuilding, applyCommand, hutOf, restoreWorld, serializeWorld, spawnVillager, villagersOf, growthMultiplier } from '../src/index';
import { isUnlocked } from '../src/unlocks';
import { growthEndOfDay } from '../src/growth';
import { calm, giveBuilding, newWorld } from './helpers';

function grown(pop = 26, hamlets = false) {
  const world = newWorld(7, 1, (c) => { calm(c); if (hamlets) c.hamlets.count = 3; });
  const realm = world.realms[0]!;
  const hut = hutOf(world, realm)!;
  while (villagersOf(world, realm.id).length < pop) spawnVillager(world, realm);
  Object.assign(realm.stock, { wood: 500, stone: 500, coin: 500, planks: 200, tools: 20, metal: 50 });
  return { world, realm, hut };
}
const growth = (world: ReturnType<typeof newWorld>, realm: { id: number; owner: string }, action: 'hall' | 'upgrade' | 'study' | 'cast', extra: { buildingId?: number; id?: string } = {}) =>
  applyCommand(world, { type: 'Growth', actor: realm.owner, realmId: realm.id, action, ...extra });

describe('town hall', () => {
  it('upgrading needs people and goods, then unlocks the School and Shrine', () => {
    const { world, realm } = grown(10);
    expect(growth(world, realm, 'hall').ok).toBe(false);
    expect(isUnlocked(world, realm, 'school')).toBe(false);
    while (villagersOf(world, realm.id).length < 26) spawnVillager(world, realm);
    const coin = realm.stock.coin!;
    expect(growth(world, realm, 'hall').ok).toBe(true);
    expect(realm.hall).toBe(2);
    expect(realm.stock.coin).toBe(coin - 20);
    expect(realm.unlocked).toContain('school');
    expect(realm.unlocked).toContain('shrine');
  });
});

describe('building upgrades', () => {
  it('a workplace upgrades only up to the hall level, and works faster', () => {
    const { world, realm, hut } = grown();
    const farm = addBuilding(world, realm.id, 'farm', hut.x + 3, hut.y, true);
    expect(growth(world, realm, 'upgrade', { buildingId: farm.id }).ok).toBe(false); // hall too small
    growth(world, realm, 'hall');
    const before = growthMultiplier(world, realm, 'food', farm);
    expect(growth(world, realm, 'upgrade', { buildingId: farm.id }).ok).toBe(true);
    expect(farm.level).toBe(2);
    expect(growthMultiplier(world, realm, 'food', farm)).toBeCloseTo(before * 1.4);
    expect(growth(world, realm, 'upgrade', { buildingId: farm.id }).ok).toBe(false); // needs a Town hall
  });
});

describe('village research', () => {
  it('study points from scholars finish a study and its bonus applies', () => {
    const { world, realm, hut } = grown();
    addBuilding(world, realm.id, 'farm', hut.x + 3, hut.y, true);
    addBuilding(world, realm.id, 'woodcutter', hut.x - 4, hut.y, true);
    addBuilding(world, realm.id, 'school', hut.x, hut.y + 4, true);
    expect(growth(world, realm, 'study', { id: 'rotation' }).ok).toBe(false); // needs a Village hall
    growth(world, realm, 'hall');
    expect(growth(world, realm, 'study', { id: 'masonry' }).ok).toBe(false); // needs Felling saws first
    expect(growth(world, realm, 'study', { id: 'rotation' }).ok).toBe(true);
    for (let d = 0; d < 20; d++) {
      realm.stock.lore = 1;
      growthEndOfDay(world, realm);
    }
    expect(realm.research.done).toContain('rotation');
    expect(realm.research.current).toBeNull();
    expect(growthMultiplier(world, realm, 'food', undefined)).toBeCloseTo(1.2);
  });
});

describe('village magic', () => {
  it('spells need a Shrine and mana; a blessing speeds farms for a while', () => {
    const { world, realm, hut } = grown();
    growth(world, realm, 'hall');
    realm.stock.mana = 100;
    expect(growth(world, realm, 'cast', { id: 'bless' }).ok).toBe(false); // no Shrine
    addBuilding(world, realm.id, 'shrine', hut.x - 3, hut.y, true);
    expect(growth(world, realm, 'cast', { id: 'bless' }).ok).toBe(true);
    expect(realm.stock.mana).toBe(70);
    expect(growthMultiplier(world, realm, 'food', undefined)).toBeCloseTo(1.4);
    expect(growth(world, realm, 'cast', { id: 'bless' }).ok).toBe(false); // already in effect
    world.tick += 16 * world.config.time.ticksPerDay;
    expect(growthMultiplier(world, realm, 'food', undefined)).toBeCloseTo(1);
  });

  it('strong magic land makes more mana', () => {
    const { world, realm } = grown();
    realm.magic = { school: 'Verdant magic', power: 3 };
    expect(growthMultiplier(world, realm, 'mystic', undefined, 'mana')).toBeCloseTo(2.4);
    realm.magic = { school: 'none', power: 0 };
    expect(growthMultiplier(world, realm, 'mystic', undefined, 'mana')).toBeCloseTo(0.5);
  });

  it('hall, levels, research and spells survive a save', () => {
    const { world, realm, hut } = grown();
    growth(world, realm, 'hall');
    const farm = addBuilding(world, realm.id, 'farm', hut.x + 3, hut.y, true);
    growth(world, realm, 'upgrade', { buildingId: farm.id });
    addBuilding(world, realm.id, 'school', hut.x, hut.y + 4, true);
    expect(growth(world, realm, 'study', { id: 'rotation' }).ok).toBe(true);
    const back = restoreWorld(serializeWorld(world));
    expect(back.realms[0]!.hall).toBe(2);
    expect(back.realms[0]!.research.current).toBe('rotation');
    expect(back.realms[0]!.research.discovered).toEqual(expect.arrayContaining(['rotation', 'husbandry']));
    expect(back.buildings.find((b) => b.id === farm.id)!.level).toBe(2);
  });
});

import { applyGrandCommand, createGrandWorld, defaultGrandConfig, grandTick, spawnPlayer } from '../src/index';

describe('war band (lairs cleared by hand)', () => {
  function setup() {
    const w = createGrandWorld(7, defaultGrandConfig());
    const me = spawnPlayer(w, 'p1', 'Testford');
    const home = w.provinces[me.village!.province]!;
    const lair = w.provinces.filter((p) => p.lair && !p.sea).sort((a, b) => Math.hypot(a.cx - home.cx, a.cy - home.cy) - Math.hypot(b.cx - home.cx, b.cy - home.cy))[0]!;
    return { w, me, lair, home };
  }
  const cmd = (w: ReturnType<typeof createGrandWorld>, action: 'muster' | 'move' | 'home', to?: number) => applyGrandCommand(w, { type: 'Band', actor: 'p1', action, ...(to === undefined ? {} : { to }) });

  it('the old one-click option is gone', () => {
    const { w, lair } = setup();
    expect(applyGrandCommand(w, { type: 'ClearLair', actor: 'p1', province: lair.id }).ok).toBe(false);
  });

  it('needs soldiers to muster; a strong band marches to a lair and clears it', () => {
    const { w, me, lair } = setup();
    me.village!.men = 0;
    expect(cmd(w, 'muster').ok).toBe(false);
    me.village!.men = 20;
    expect(cmd(w, 'muster').ok).toBe(true);
    lair.lair!.threat = 2;
    expect(cmd(w, 'move', lair.id).ok).toBe(true);
    const gold = me.gold;
    for (let d = 0; d < 200 && lair.lair; d++) grandTick(w);
    expect(lair.lair).toBeNull();
    expect(me.gold).toBeGreaterThan(gold);
    expect(me.band!.at).toBe(lair.id);
    expect(cmd(w, 'home').ok).toBe(true);
    for (let d = 0; d < 200 && me.band; d++) grandTick(w);
    expect(me.band).toBeNull();
  });

  it('a weak band loses men and breaks for home', () => {
    const { w, me, lair } = setup();
    me.village!.men = 5;
    cmd(w, 'muster');
    lair.lair!.threat = 15;
    cmd(w, 'move', lair.id);
    for (let d = 0; d < 200 && me.band && !me.band.returning; d++) grandTick(w);
    expect(lair.lair).not.toBeNull();
    expect(!me.band || me.band.men < 5).toBe(true);
  });

  it('two players\' bands at one lair fight it together and split the loot', () => {
    const { w, me, lair } = setup();
    const you = spawnPlayer(w, 'p2', 'Otherford');
    for (const c of [me, you]) {
      c.village!.men = 12;
      c.band = { at: lair.id, path: [], progress: 0, men: 12, mustered: 12, casualties: 0, returning: false, fighting: false };
    }
    lair.lair!.threat = 4;
    const gold = [me.gold, you.gold];
    for (let d = 0; d < 200 && lair.lair; d++) grandTick(w);
    expect(lair.lair).toBeNull();
    expect(me.gold).toBeGreaterThan(gold[0]!);
    expect(you.gold).toBeGreaterThan(gold[1]!);
    expect(w.log.some((e) => e.text.includes('side by side'))).toBe(true);
  });
});

import { hamletDefence, orderSquad, runTicks } from '../src/index';
import { hamletsEndOfDay } from '../src/hamlets';

// Old made-up villages (switched off by default since 0.2; the code stays for old saves).
describe('neighbour villages', () => {
  const hc = (world: ReturnType<typeof newWorld>, realm: { id: number; owner: string }, hamletId: number, action: 'gift' | 'pact' | 'invite') =>
    applyCommand(world, { type: 'Hamlet', actor: realm.owner, realmId: realm.id, hamletId, action });

  it('every village starts with a few independent neighbours on land', () => {
    const { world, realm } = grown(20, true);
    expect(realm.hamlets.length).toBeGreaterThanOrEqual(2);
    for (const h of realm.hamlets) {
      expect(h.status).toBe('free');
      expect(world.terrain[h.y * world.width + h.x]).toBe(0);
    }
  });

  it('gifts win them over, then a pact pays and an invitation brings them in', () => {
    const { world, realm } = grown(40, true);
    const h = realm.hamlets[0]!;
    expect(hc(world, realm, h.id, 'pact').ok).toBe(false);
    expect(hc(world, realm, h.id, 'gift').ok).toBe(true);
    expect(hc(world, realm, h.id, 'gift').ok).toBe(false); // too soon
    h.opinion = 30;
    expect(hc(world, realm, h.id, 'pact').ok).toBe(true);
    const coin = realm.stock.coin!;
    hamletsEndOfDay(world, realm);
    expect(realm.stock.coin!).toBeGreaterThan(coin);
    h.opinion = 80;
    expect(hc(world, realm, h.id, 'invite').ok).toBe(false); // needs a Village hall
    applyCommand(world, { type: 'Growth', actor: realm.owner, realmId: realm.id, action: 'hall' });
    expect(hc(world, realm, h.id, 'invite').ok).toBe(true);
    expect(h.status).toBe('yours');
    const grain = realm.stock.grain!;
    hamletsEndOfDay(world, realm);
    expect(realm.stock.grain!).toBeGreaterThan(grain);
  });

  it('soldiers ordered to attack a village take it by force (and the others resent it)', () => {
    const { world, realm, hut } = grown(30, true);
    void hut;
    giveBuilding(world, realm, 'watchtower');
    const people = villagersOf(world, realm.id);
    const r = applyCommand(world, { type: 'SetWorkforce', actor: realm.owner, realmId: realm.id, jobs: { food: 18, build: 2, guard: 10 } });
    expect(r.ok).toBe(true);
    runTicks(world, 60);
    expect(realm.squads.length).toBeGreaterThan(0);
    const h = realm.hamlets[0]!;
    h.men = 1;
    expect(hamletDefence(world, h)).toBeLessThan(5);
    for (const sq of realm.squads) expect(orderSquad(world, realm, sq.id, { kind: 'attack', hamletId: h.id }, 'test')).toBeNull();
    for (let d = 0; d < 10 && h.status !== 'yours'; d++) runTicks(world, world.config.time.ticksPerDay);
    expect(h.status).toBe('yours');
    expect(realm.hamlets[1]!.opinion).toBeLessThan(0);
    void people;
  });
});

import { goalProgress, nextGoals } from '../src/index';
import { goalsEndOfDay } from '../src/goals';

describe('goals', () => {
  it('shows the first goals, rewards them when reached, then moves on', () => {
    const { world, realm, hut } = grown(20);
    expect(nextGoals(world, realm).map((g) => g.id)).toEqual(['wood', 'farms', 'fish']);
    const stone = realm.stock.stone!;
    addBuilding(world, realm.id, 'woodcutter', hut.x + 3, hut.y + 3, true);
    expect(goalProgress(world, realm, world.config.goals[0]!)).toEqual([1, 1]);
    goalsEndOfDay(world, realm);
    expect(realm.goals).toContain('wood');
    expect(realm.stock.stone).toBe(stone + 10);
    expect(nextGoals(world, realm)[0]!.id).toBe('farms');
    // Reached once only.
    goalsEndOfDay(world, realm);
    expect(realm.goals.filter((g) => g === 'wood').length).toBe(1);
  });
});

describe('town works', () => {
  it('need a village hall, cost goods per level, and raise output, defence and storage', async () => {
    const { growthDefence, growthStorage } = await import('../src/growth');
    const { world, realm } = grown();
    const work = (id: string) => applyCommand(world, { type: 'Growth', actor: realm.owner, realmId: realm.id, action: 'work', id });
    expect(work('roads').ok).toBe(false); // hut only
    growth(world, realm, 'hall');
    const out = growthMultiplier(world, realm, 'food', undefined);
    const def = growthDefence(world, realm);
    const stone = realm.stock.stone!;
    expect(work('roads').ok).toBe(true);
    expect(realm.stock.stone).toBe(stone - 80);
    expect(growthMultiplier(world, realm, 'food', undefined)).toBeGreaterThan(out);
    expect(work('walls').ok).toBe(true);
    expect(growthDefence(world, realm)).toBe(def + 6);
    expect(work('vaults').ok).toBe(false); // needs a town hall
    expect(realm.works).toEqual({ roads: 1, walls: 1 });
    const store = growthStorage(world, realm);
    expect(store).toBeGreaterThan(0);
    // Saved and loaded.
    const back = restoreWorld(serializeWorld(world));
    expect(back.realms[0]!.works).toEqual({ roads: 1, walls: 1 });
  });
});

describe('caravans', () => {
  it('need a market, carry goods away and bring coin back after some days', async () => {
    const { caravanValue, caravansEndOfDay } = await import('../src/market');
    const { world, realm, hut } = grown();
    const go = (amount: number) => applyCommand(world, { type: 'Caravan', actor: realm.owner, realmId: realm.id, resource: 'stone', amount });
    expect(go(100).ok).toBe(false); // no market
    addBuilding(world, realm.id, 'market', hut.x + 3, hut.y + 3, true);
    expect(go(10).ok).toBe(false); // too small
    const stone = realm.stock.stone!;
    const coin = realm.stock.coin!;
    const value = caravanValue(world, 'stone', 100);
    expect(go(100).ok).toBe(true);
    expect(realm.stock.stone).toBe(stone - 100);
    expect(realm.caravans).toHaveLength(1);
    caravansEndOfDay(world, realm);
    expect(realm.caravans).toHaveLength(1); // not back yet
    realm.events = [];
    // On the road out; at the far market a card asks what to do (selling is the safe choice).
    const day = world.config.time.ticksPerDay;
    for (let i = 0; i < 30 && realm.caravans![0]!.stage !== 'market'; i++) {
      world.tick += day;
      caravansEndOfDay(world, realm);
    }
    const card = realm.events.find((e) => e.event === 'car_market')!;
    expect(card).toBeTruthy();
    const offer = realm.caravans![0]!.offer!;
    expect(offer).toBeGreaterThan(value * 0.8);
    realm.caravans![0]!.risk = 0; // guarded: no bandits in this test
    expect(applyCommand(world, { type: 'ChooseEvent', actor: realm.owner, realmId: realm.id, uid: card.uid, option: 0 }).ok).toBe(true);
    for (let i = 0; i < 30 && realm.caravans!.length; i++) {
      world.tick += day;
      caravansEndOfDay(world, realm);
    }
    expect(realm.caravans).toHaveLength(0);
    expect(realm.stock.coin! - coin).toBe(offer);
  });
});

describe('school spells', () => {
  it('can only be cast on land of their school', () => {
    const { world, realm, hut } = grown();
    growth(world, realm, 'hall');
    addBuilding(world, realm.id, 'shrine', hut.x + 3, hut.y - 3, true);
    realm.stock.mana = 100;
    realm.magic = { school: 'Rune magic', power: 2 };
    expect(growth(world, realm, 'cast', { id: 'veil' }).ok).toBe(false);
    expect(growth(world, realm, 'cast', { id: 'deeprunes' }).ok).toBe(true);
    realm.magic = { school: 'Divine magic', power: 2 };
    const g = realm.grievance;
    expect(growth(world, realm, 'cast', { id: 'grace' }).ok).toBe(true);
    expect(realm.grievance).toBe(g - 12);
  });
});

describe('special buildings per people', () => {
  it('only the right people can build their special building', () => {
    const { world, realm, hut } = grown();
    growth(world, realm, 'hall');
    addBuilding(world, realm.id, 'smelter', hut.x + 4, hut.y + 4, true);
    realm.founders = 'humans';
    expect(isUnlocked(world, realm, 'guildhall')).toBe(true);
    expect(isUnlocked(world, realm, 'runeforge')).toBe(false);
    realm.founders = 'dwarves';
    expect(isUnlocked(world, realm, 'runeforge')).toBe(true);
    expect(isUnlocked(world, realm, 'guildhall')).toBe(false);
    for (const t of ['guildhall', 'runeforge', 'moongrove', 'warpit', 'pantry']) expect(world.config.buildings[t]!.people?.length).toBe(1);
  });
});

describe('events per people', () => {
  it('only reach villages of that people, each with one free safe option', async () => {
    const { canTrigger } = await import('../src/events');
    const { world, realm } = grown(14);
    world.tick = 40 * world.config.time.ticksPerDay;
    realm.founders = 'elves';
    expect(canTrigger(world, realm, 'long_council')).toBe(true);
    expect(canTrigger(world, realm, 'drum_challenge')).toBe(false);
    realm.founders = 'orcs';
    expect(canTrigger(world, realm, 'drum_challenge')).toBe(true);
    expect(canTrigger(world, realm, 'long_council')).toBe(false);
    expect(canTrigger(world, realm, 'lantern_lecture')).toBe(false);
    realm.faith = 'reason';
    expect(canTrigger(world, realm, 'lantern_lecture')).toBe(true);
    expect(canTrigger(world, realm, 'graveyard_whispers')).toBe(false);
    expect(canTrigger(world, realm, 'powder_drill')).toBe(false);
    realm.age = 2;
    expect(canTrigger(world, realm, 'powder_drill')).toBe(true);
    expect(canTrigger(world, realm, 'iron_road')).toBe(false);
    for (const [id, def] of Object.entries(world.config.events.list)) {
      const safe = def.options.filter((o) => o.safe);
      expect(safe.length, id).toBe(1);
      expect(safe[0]!.cost, id).toBeUndefined();
    }
  });
});

describe('alliances between villages', () => {
  it('offer, accept, riders help, study is faster, break', async () => {
    const { allyHelp, allyStudy } = await import('../src/alliance');
    const world = newWorld(7, 2, calm);
    const [a, b] = world.realms as [typeof world.realms[0], typeof world.realms[0]];
    const ally = (r: typeof a, to: number, action: 'propose' | 'accept' | 'decline' | 'break') => applyCommand(world, { type: 'Alliance', actor: r.owner, realmId: r.id, to, action });
    expect(ally(a, b.id, 'accept').ok).toBe(false);
    expect(ally(a, b.id, 'propose').ok).toBe(true);
    expect(b.allyOffers).toEqual([a.id]);
    expect(ally(b, a.id, 'accept').ok).toBe(true);
    expect(a.allies).toEqual([b.id]);
    expect(b.allies).toEqual([a.id]);
    expect(allyStudy(world, a)).toBeCloseTo(1.1);
    // b's soldiers ride to help a.
    expect(allyHelp(world, a).total).toBe(0);
    const soldierRole = Object.keys(world.config.jobs).find((j) => world.config.jobs[j]!.soldier)!;
    for (const v of villagersOf(world, b.id).slice(0, 4)) v.role = soldierRole as never;
    const help = allyHelp(world, a);
    expect(help.total).toBeGreaterThan(0);
    expect(help.total).toBeLessThanOrEqual(world.config.alliance!.helpCap);
    expect(help.from).toEqual([b.name]);
    expect(ally(a, b.id, 'break').ok).toBe(true);
    expect(a.allies).toEqual([]);
    expect(b.allies).toEqual([]);
    expect(allyStudy(world, a)).toBe(1);
  });
});

describe('ages reach the village', () => {
  it('later ages make soldiers stronger, workshops faster and magic weaker', async () => {
    const { soldierPower } = await import('../src/squads');
    const { growthMultiplier } = await import('../src/growth');
    const { world, realm } = grown(10);
    const v = villagersOf(world, realm.id)[0]!;
    v.role = 'guard' as never;
    const p0 = soldierPower(world, v);
    const w0 = growthMultiplier(world, realm, 'smithing', undefined);
    const m0 = growthMultiplier(world, realm, 'mystic', undefined, 'mana');
    const f0 = growthMultiplier(world, realm, 'food', undefined);
    realm.age = 4;
    expect(soldierPower(world, v)).toBeCloseTo(p0 * 1.3);
    expect(growthMultiplier(world, realm, 'smithing', undefined)).toBeGreaterThan(w0);
    expect(growthMultiplier(world, realm, 'mystic', undefined, 'mana')).toBeLessThan(m0);
    expect(growthMultiplier(world, realm, 'food', undefined)).toBe(f0);
  });
});

describe('caravans through allies', () => {
  it('pay more and give the ally a toll', async () => {
    const { sendCaravan, caravansEndOfDay, caravanValue } = await import('../src/market');
    const world = newWorld(7, 2, calm);
    const [a, b] = world.realms as [typeof world.realms[0], typeof world.realms[0]];
    const hut = hutOf(world, a)!;
    addBuilding(world, a.id, 'market', hut.x + 3, hut.y + 3, true);
    a.stock.wood = 300;
    a.allies = [b.id];
    b.allies = [a.id];
    expect(sendCaravan(world, a, 'wood', 100)).toBeNull();
    const c = a.caravans![0]!;
    expect(c.via).toBe(b.id);
    expect(c.coin).toBe(Math.round(caravanValue(world, 'wood', 100) * 1.1));
    const bCoin = b.stock.coin ?? 0;
    c.stage = 'home'; // sold at the far market (the card is tested in schemes.test.ts)
    world.tick += (world.config.caravan.days + 1) * world.config.time.ticksPerDay;
    caravansEndOfDay(world, a);
    expect(b.stock.coin).toBeGreaterThan(bCoin);
  });
});
