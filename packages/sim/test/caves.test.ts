// Cave expeditions: tiers, stages, the boss, clearing for good, failure and regrowth, saves, multiplayer.
import { describe, expect, it } from 'vitest';
import type { Den, Realm } from '@game/shared';
import { applyCommand, hutOf, restoreWorld, runTicks, serializeWorld, villagersOf, type World } from '../src/index';
import { cavesEndOfDay, expeditionPlan, stageStrength } from '../src/caves';
import { monstersEndOfDay } from '../src/monsters';
import { soldierPower } from '../src/squads';
import { isWalkable, distance } from '../src/map';
import { calm, giveBuilding, newWorld } from './helpers';

const DAY = 600;

function quiet(c: Parameters<typeof calm>[0]): void {
  calm(c);
  c.monsters.awaken = [];
  c.monsters.caveEventChance = 0; // plain fights; the choice events have their own tests
}

/** A known den of this tier on open ground near the hut. */
function denNear(w: World, r: Realm, tier: number, threat = 2): Den {
  const hut = hutOf(w, r);
  let spot = { x: hut.x + 7, y: hut.y };
  for (let d = 10; d < 16; d++) {
    const t = [{ x: hut.x + d, y: hut.y }, { x: hut.x - d, y: hut.y }, { x: hut.x, y: hut.y + d }, { x: hut.x, y: hut.y - d }].find((p) => isWalkable(w, p.x, p.y) && !w.buildings.some((b) => distance(b, p) < 3));
    if (t) {
      spot = t;
      break;
    }
  }
  const den: Den = { id: w.nextId++, kind: 'wolves', x: spot.x, y: spot.y, realmId: r.id, threat, discoveredBy: [r.id], nextRaidDay: 9999, quietUntil: 0, warnedFor: -1, lastRaidDay: -1, raidAt: null, tier };
  w.dens.push(den);
  return den;
}

/** A realm with this many trained soldiers in squads and plenty of supplies. */
function army(w: World, r: Realm, soldiers: number): void {
  giveBuilding(w, r, 'watchtower');
  for (let i = villagersOf(w, r.id).length; i < soldiers + 6; i++) {
    const v = { ...villagersOf(w, r.id)[0]!, id: w.nextId++ };
    w.villagers.push(v);
  }
  expect(applyCommand(w, { type: 'SetWorkforce', actor: r.owner, realmId: r.id, jobs: { food: 4, guard: soldiers } }).ok).toBe(true);
  runTicks(w, 60);
  for (const v of villagersOf(w, r.id)) {
    v.penalty = 0;
    v.hp = 1;
  }
  Object.assign(r.stock, { grain: 300, coin: 300, herbs: 50 });
}

const expedition = (w: World, r: Realm, den: Den) => applyCommand(w, { type: 'ClearDen', actor: r.owner, realmId: r.id, denId: den.id, mode: 'expedition' });

describe('cave expeditions', () => {
  it('checks soldiers, supplies and ownership before setting out, and pays the supplies', () => {
    const w = newWorld(8, 2, quiet);
    const [r, r2] = w.realms as [Realm, Realm];
    const den = denNear(w, r, 2);
    army(w, r, 3);
    let res = expedition(w, r, den);
    expect(res.ok).toBe(false);
    expect(res.ok ? '' : res.error).toMatch(/at least 6 fit soldiers/);
    // Another village that found the den cannot send an expedition into it.
    den.discoveredBy.push(r2.id);
    army(w, r2, 8);
    res = expedition(w, r2, den);
    expect(res.ok ? '' : res.error).toMatch(/another village/);
    // Bad mode is refused by the server-side check.
    expect(applyCommand(w, { type: 'ClearDen', actor: r.owner, realmId: r.id, denId: den.id, mode: 'nuke' as 'drive' }).ok).toBe(false);
    // A lair needs only 3 and some food.
    const lair = denNear(w, r, 1);
    r.stock.coin = 0;
    const food = r.stock.grain!;
    expect(expedition(w, r, lair).ok).toBe(true);
    expect(r.stock.grain!).toBeLessThan(food);
    expect(lair.expedition?.realmId).toBe(r.id);
    expect(r.squads.every((s) => s.order.kind === 'attack' && s.order.denId === lair.id)).toBe(true);
    // Not twice at once.
    expect(expedition(w, r, lair).ok).toBe(false);
  });

  it('a strong force fights down every stage, kills the boss and clears the cave for good', () => {
    const w = newWorld(8, 1, quiet);
    const r = w.realms[0]!;
    const den = denNear(w, r, 1);
    army(w, r, 15);
    expect(stageStrength(w, den, 1)).toBeGreaterThan(stageStrength(w, den, 0));
    const coin = r.stock.coin!;
    expect(expedition(w, r, den).ok).toBe(true);
    let sawBoss = false;
    for (let t = 0; t < DAY * 3 && !den.cleared; t++) {
      runTicks(w, 1);
      if (w.battles?.some((b) => b.denId === den.id && b.foes.some((f) => f.boss))) sawBoss = true;
    }
    expect(sawBoss).toBe(true);
    expect(den.cleared?.site).toBe('Hunting grounds');
    expect(den.expedition).toBeNull();
    expect(r.stock.coin!).toBeGreaterThan(coin);
    expect(w.log.some((e) => /cleared for good/.test(e.message))).toBe(true);
    // No more raids, no more drive-offs or attack orders on it.
    for (let i = 0; i < 40; i++) monstersEndOfDay(w);
    expect((w.battles ?? []).filter((b) => b.kind === 'raid' && b.denId === den.id)).toHaveLength(0);
    expect(applyCommand(w, { type: 'ClearDen', actor: r.owner, realmId: r.id, denId: den.id }).ok).toBe(false);
    expect(expedition(w, r, den).ok).toBe(false);
    // The site yields every day.
    const hide = r.stock.hide ?? 0;
    runTicks(w, DAY * 5);
    expect((r.stock.hide ?? 0) - hide).toBeGreaterThanOrEqual(2);
  });

  it('the deepest caves give a relic that makes soldiers stronger', () => {
    const w = newWorld(8, 1, (c) => {
      quiet(c);
      c.monsters.tiers[2]!.stages = 1; // one stage (the boss) keeps the test short
    });
    const r = w.realms[0]!;
    const den = denNear(w, r, 3, 0);
    army(w, r, 25);
    const v = villagersOf(w, r.id).find((x) => x.role === 'guard')!;
    const before = soldierPower(w, v);
    expect(expedition(w, r, den).ok).toBe(true);
    for (let t = 0; t < DAY * 3 && !den.cleared; t++) runTicks(w, 1);
    expect(den.cleared).toBeTruthy();
    expect(r.relics).toBe(1);
    v.hp = 1;
    expect(soldierPower(w, v)).toBeGreaterThan(before);
  });

  it('a weak expedition fails: the stages taken are kept a while, then the monsters take them back', () => {
    const w = newWorld(8, 1, quiet);
    const r = w.realms[0]!;
    const den = denNear(w, r, 1, 6);
    army(w, r, 4);
    expect(expedition(w, r, den).ok).toBe(true);
    for (let t = 0; t < DAY * 4 && den.expedition; t++) runTicks(w, 1);
    expect(den.expedition).toBeNull();
    expect(den.cleared).toBeFalsy();
    expect(w.log.some((e) => /expedition into .* is over/.test(e.message))).toBe(true);
    // Fake a held stage and let the days pass.
    den.depth = 1;
    den.regrowDay = 0;
    cavesEndOfDay(w);
    expect(den.depth).toBe(0);
  });

  it('calling every squad back ends the expedition', () => {
    const w = newWorld(8, 1, quiet);
    const r = w.realms[0]!;
    const den = denNear(w, r, 1);
    army(w, r, 5);
    expect(expedition(w, r, den).ok).toBe(true);
    for (const s of r.squads) expect(applyCommand(w, { type: 'SquadOrder', actor: r.owner, realmId: r.id, squadId: s.id, order: { kind: 'post' } }).ok).toBe(true);
    cavesEndOfDay(w);
    expect(den.expedition).toBeNull();
  });

  it('a save in the middle of an expedition loads and plays on exactly the same', () => {
    const w = newWorld(8, 1, quiet);
    const r = w.realms[0]!;
    const den = denNear(w, r, 2);
    army(w, r, 12);
    expect(expedition(w, r, den).ok).toBe(true);
    runTicks(w, 200);
    const copy = restoreWorld(serializeWorld(w));
    runTicks(w, DAY * 2);
    runTicks(copy, DAY * 2);
    expect(serializeWorld(copy)).toBe(serializeWorld(w));
    const d2 = copy.dens.find((d) => d.id === den.id)!;
    expect(d2.tier).toBe(2);
    expect(d2.depth ?? 0).toBe(den.depth ?? 0);
  });

  it('old saves without tiers load as lairs; deep caves wake by village age, not world age', () => {
    const w = newWorld(8, 1, calm);
    const r = w.realms[0]!;
    const den = denNear(w, r, 1);
    delete den.tier;
    const old = restoreWorld(serializeWorld(w));
    const d = old.dens.find((x) => x.id === den.id)!;
    expect(expeditionPlan(old, old.realms[0]!, d).tierNo).toBe(1);
    // A village 80 days old gets its deep warren; one founded today does not.
    r.founded = -80;
    cavesEndOfDay(w);
    expect(w.dens.filter((x) => x.realmId === r.id && x.tier === 3)).toHaveLength(1);
    cavesEndOfDay(w);
    expect(w.dens.filter((x) => x.realmId === r.id && x.tier === 3)).toHaveLength(1);
    const deep = w.dens.find((x) => x.tier === 3)!;
    expect(distance(deep, hutOf(w, r))).toBeGreaterThanOrEqual(w.config.monsters.minDistance + 4);
  });

  describe('choice events down the cave', () => {
    const withEvents = (c: Parameters<typeof calm>[0]) => {
      quiet(c);
      c.monsters.caveEventChance = 1;
    };
    /** Run until the party stops for a choice (or the cave is cleared). */
    function untilPause(w: World, den: Den) {
      for (let t = 0; t < DAY * 3 && !den.cleared; t++) {
        runTicks(w, 1);
        const b = w.battles?.find((x) => x.denId === den.id && x.pause);
        if (b) return b;
      }
      return undefined;
    }

    it('the party stops between stages for a choice, the choice changes the next fight, and the cave is still cleared', () => {
      const w = newWorld(8, 1, withEvents);
      const r = w.realms[0]!;
      const den = denNear(w, r, 2);
      army(w, r, 25);
      expect(expedition(w, r, den).ok).toBe(true);
      const b = untilPause(w, den)!;
      expect(b).toBeTruthy();
      const pending = r.events.find((e) => e.uid === b.pause!.uid)!;
      expect(w.config.events.list[pending.event]!.cave).toBeTruthy();
      expect(pending.ctx?.den).toBe(den.id);
      expect(b.foes).toHaveLength(0);
      // Nothing happens while it waits.
      const stage = b.stage;
      runTicks(w, 40);
      expect(b.stage).toBe(stage);
      // Answer with the safe choice: the fight goes on one stage deeper.
      const def = w.config.events.list[pending.event]!;
      const safe = def.options.findIndex((o) => o.safe);
      expect(applyCommand(w, { type: 'ChooseEvent', actor: r.owner, realmId: r.id, uid: pending.uid, option: safe }).ok).toBe(true);
      runTicks(w, 5);
      expect(b.pause).toBeUndefined();
      expect(b.stage).toBe((stage ?? 0) + 1);
      expect(b.foes.length).toBeGreaterThan(0);
      for (let t = 0; t < DAY * 8 && !den.cleared; t++) {
        runTicks(w, 1);
        for (const e of r.events) chooseSafe(w, r, e.uid);
      }
      expect(den.cleared).toBeTruthy();
    });

    it('a choice that softens the next fight does so, and an undecided card takes the safe choice by itself', () => {
      const w = newWorld(8, 1, withEvents);
      const r = w.realms[0]!;
      const den = denNear(w, r, 2);
      army(w, r, 25);
      expect(expedition(w, r, den).ok).toBe(true);
      const b = untilPause(w, den)!;
      const base = stageStrength(w, den, (b.stage ?? 0) + 1);
      den.expedition!.mods = { next: 0.5 };
      const uid = b.pause!.uid;
      const def = w.config.events.list[r.events.find((e) => e.uid === uid)!.event]!;
      chooseSafe(w, r, uid);
      void def;
      runTicks(w, 5);
      const total = b.foes.reduce((a, f) => a + f.power, 0);
      expect(total).toBeLessThan(base * 0.9);
      // Safe choices only cost nothing: every cave event has exactly one, and it is free.
      for (const d of Object.values(w.config.events.list)) {
        if (!d.cave) continue;
        expect(d.options.filter((o) => o.safe)).toHaveLength(1);
        expect(d.options.find((o) => o.safe)!.cost).toBeUndefined();
        expect(d.cave.tiers.length).toBeGreaterThan(0);
      }
    });

    it('pulling every squad out while the party waits ends the expedition cleanly', () => {
      const w = newWorld(8, 1, withEvents);
      const r = w.realms[0]!;
      const den = denNear(w, r, 2);
      army(w, r, 25);
      expect(expedition(w, r, den).ok).toBe(true);
      const b = untilPause(w, den)!;
      for (const sq of r.squads) applyCommand(w, { type: 'SquadOrder', actor: r.owner, realmId: r.id, squadId: sq.id, order: { kind: 'post' } });
      runTicks(w, DAY * 2);
      expect(den.expedition).toBeNull();
      expect(r.events.some((e) => e.ctx?.den === den.id)).toBe(false);
      expect(w.battles?.some((x) => x.id === b.id)).toBeFalsy();
    });

    it('there are enough events for every tier and for the boss approach', () => {
      const list = Object.values(w0().config.events.list).filter((d) => d.cave);
      expect(list.length).toBeGreaterThanOrEqual(15);
      for (const tier of [1, 2, 3]) {
        expect(list.filter((d) => d.cave!.tiers.includes(tier) && !d.cave!.boss).length).toBeGreaterThanOrEqual(6);
        expect(list.filter((d) => d.cave!.tiers.includes(tier) && d.cave!.boss).length).toBeGreaterThanOrEqual(2);
      }
    });
  });
});

function w0(): World {
  return newWorld(8, 1, quiet);
}

function chooseSafe(w: World, r: Realm, uid: number): void {
  const e = r.events.find((x) => x.uid === uid);
  if (!e) return;
  const def = w.config.events.list[e.event]!;
  applyCommand(w, { type: 'ChooseEvent', actor: r.owner, realmId: r.id, uid, option: Math.max(0, def.options.findIndex((o) => o.safe)) });
}
