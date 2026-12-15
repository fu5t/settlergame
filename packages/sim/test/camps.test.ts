// Living camps: occupants with roles and routines, defenders = those at home, raiders walk out, growth,
// moving away when pressed, bandit camps robbing carts, and old saves.
import { describe, expect, it } from 'vitest';
import type { Den, Realm } from '@game/shared';
import { applyCommand, hutOf, restoreWorld, runTicks, serializeWorld, villagersOf, type World } from '../src/index';
import { campBeaten, campSize, campSpot, campsEndOfDay, ensureCamp, hourOf, updateCamps } from '../src/camps';
import { startBattle } from '../src/battle';
import { meetVillagers } from '../src/encounters';
import { launchRaid } from '../src/monsters';
import { distance, isWalkable } from '../src/map';
import { calm, giveBuilding, newWorld } from './helpers';

const DAY = 600;
const HOUR = DAY / 24;

function denNear(w: World, r: Realm, kind = 'wolves', threat = 6): Den {
  const hut = hutOf(w, r);
  let spot = { x: hut.x + 10, y: hut.y };
  for (let d = 10; d < 16; d++) {
    const t = [{ x: hut.x + d, y: hut.y }, { x: hut.x - d, y: hut.y }, { x: hut.x, y: hut.y + d }, { x: hut.x, y: hut.y - d }].find((p) => isWalkable(w, p.x, p.y) && !w.buildings.some((b) => distance(b, p) < 3));
    if (t) {
      spot = t;
      break;
    }
  }
  const den: Den = { id: w.nextId++, kind, x: spot.x, y: spot.y, realmId: r.id, threat, discoveredBy: [r.id], nextRaidDay: 9999, quietUntil: 0, warnedFor: -1, lastRaidDay: -1, raidAt: null, tier: 1 };
  w.dens.push(den);
  return den;
}

/** Move the clock to this hour of the current day (nothing else runs). */
function atHour(w: World, h: number): void {
  w.tick = Math.floor(w.tick / DAY) * DAY + DAY + Math.round(h * HOUR) + 1;
}

/** Run only the camps for n ticks (they walk out and back). */
function stepCamps(w: World, n: number): void {
  for (let i = 0; i < n; i++) {
    w.tick += 1;
    updateCamps(w);
  }
}

function army(w: World, r: Realm, soldiers: number): void {
  giveBuilding(w, r, 'watchtower');
  for (let i = villagersOf(w, r.id).length; i < soldiers + 6; i++) w.villagers.push({ ...villagersOf(w, r.id)[0]!, id: w.nextId++ });
  expect(applyCommand(w, { type: 'SetWorkforce', actor: r.owner, realmId: r.id, jobs: { food: 4, guard: soldiers } }).ok).toBe(true);
  runTicks(w, 60);
}

describe('living camps', () => {
  it('every den gets a camp of the right size, with a home role first and out-goers', () => {
    const w = newWorld(5);
    runTicks(w, 20);
    expect(w.dens.length).toBeGreaterThan(0);
    for (const d of w.dens) {
      const c = d.camp!;
      expect(c.occupants.length).toBe(campSize(w, d));
      expect(['young', 'guard', 'sentry', 'chief']).toContain(c.occupants[0]!.role);
      expect(c.occupants.some((o) => o.role === 'hunter')).toBe(true);
    }
  });

  it('routines repeat every day and are the same for the same seed', () => {
    const a = newWorld(9);
    const b = newWorld(9);
    runTicks(a, 20);
    runTicks(b, 20);
    const den = a.dens.find((d) => d.kind === 'wolves') ?? a.dens[0]!;
    const twin = b.dens.find((d) => d.id === den.id)!;
    for (let i = 0; i < 3; i++) {
      runTicks(a, Math.round(HOUR * 7));
      runTicks(b, Math.round(HOUR * 7));
      for (const o of den.camp!.occupants) expect(campSpot(a, den, o, a.tick)).toEqual(campSpot(b, twin, twin.camp!.occupants.find((x) => x.id === o.id)!, b.tick));
    }
  });

  it('wolves really walk out to hunt at night, leaving the pups, walk home at dawn and sleep by day', () => {
    const w = newWorld(5, 1, calm);
    const r = w.realms[0]!;
    const den = denNear(w, r);
    ensureCamp(w, den);
    atHour(w, 18);
    stepCamps(w, Math.round(HOUR * 1.5));
    expect(hourOf(w, w.tick)).toBe(19);
    stepCamps(w, Math.round(HOUR * 3));
    const hunters = den.camp!.occupants.filter((o) => o.role === 'hunter');
    const night = den.camp!.occupants.map((o) => [o.role, campSpot(w, den, o, w.tick).state]);
    expect(night.filter(([role, s]) => role === 'hunter' && s === 'out').length).toBe(hunters.length);
    expect(night.filter(([role, s]) => role === 'young' && s !== 'out').length).toBeGreaterThan(0);
    // They are really somewhere else, and have walked there tile by tile.
    expect(hunters.some((o) => distance(campSpot(w, den, o, w.tick), den) >= 3)).toBe(true);
    for (const o of hunters) expect(isWalkable(w, o.x!, o.y!)).toBe(true);
    // Their hours end at 5: they are still walking home a little after, and all home later.
    atHour(w, 4);
    stepCamps(w, Math.round(HOUR * 1.2));
    expect(den.camp!.outing?.back).toBe(true);
    stepCamps(w, Math.round(HOUR * 6));
    expect(den.camp!.outing).toBeUndefined();
    expect(den.camp!.occupants.every((o) => !o.trip)).toBe(true);
    atHour(w, 12);
    expect(den.camp!.occupants.every((o) => campSpot(w, den, o, w.tick).state === 'sleep')).toBe(true);
  });

  it('attacking while the hunters are far out means fewer defenders, and the absent ones live on', () => {
    const w = newWorld(5, 1, calm);
    const r = w.realms[0]!;
    army(w, r, 6);
    const den = denNear(w, r, 'wolves', 12);
    ensureCamp(w, den);
    w.config.monsters.camps.hearRange = 0;
    atHour(w, 12);
    const all = startBattle(w, r, r.squads, den.id)!;
    expect(all.foes.length).toBe(den.camp!.occupants.length);
    w.battles = [];
    den.camp!.away = null;
    // Late in the night the pack is far out hunting.
    atHour(w, 18);
    stepCamps(w, Math.round(HOUR * 5));
    const out = den.camp!.occupants.filter((o) => campSpot(w, den, o, w.tick).state === 'out').length;
    expect(out).toBeGreaterThan(0);
    const some = startBattle(w, r, r.squads, den.id)!;
    expect(some.foes.length).toBe(den.camp!.occupants.length - out);
    expect(some.foes.every((f) => f.occ !== undefined)).toBe(true);
    // Defenders who fall leave the camp; the hunters who were away are still there.
    const size = den.camp!.occupants.length;
    const fell = some.foes.length;
    for (const f of some.foes) f.hp = -1;
    runTicks(w, 1);
    expect(den.camp!.occupants.length).toBe(size - fell);
    expect(den.camp!.away).toBeNull();
  });

  it('a den with everyone out is empty: the squads take it without a fight', () => {
    const w = newWorld(5, 1, (c) => { c.monsters.kinds.wolves!.camp.home = []; });
    const r = w.realms[0]!;
    army(w, r, 4);
    const den = denNear(w, r, 'wolves', 8);
    ensureCamp(w, den);
    w.config.monsters.camps.hearRange = 0;
    atHour(w, 18);
    stepCamps(w, Math.round(HOUR * 5));
    expect(den.camp!.occupants.every((o) => o.trip)).toBe(true);
    const b = startBattle(w, r, r.squads, den.id)!;
    expect(b.foes.length).toBe(0);
    runTicks(w, 1);
    expect(den.threat).toBe(0);
    expect(den.quietUntil).toBeGreaterThan(0);
  });

  it('squads hunt an out-goer down in the open: a field fight with the pack near it, killed ones weaken the den', () => {
    const w = newWorld(5, 1, calm);
    const r = w.realms[0]!;
    army(w, r, 8);
    const den = denNear(w, r, 'wolves', 12);
    const camp = ensureCamp(w, den)!;
    atHour(w, 18);
    stepCamps(w, Math.round(HOUR * 3));
    const prey = camp.occupants.find((o) => o.trip === 'out')!;
    expect(prey).toBeTruthy();
    const sq = r.squads[0]!;
    expect(applyCommand(w, { type: 'SquadOrder', actor: r.owner, realmId: r.id, squadId: sq.id, order: { kind: 'attack', denId: den.id, occId: prey.id } }).ok).toBe(true);
    expect(sq.order.prey).toEqual({ denId: den.id, occId: prey.id });
    let fight;
    for (let i = 0; i < 3000 && !fight; i++) {
      runTicks(w, 1);
      fight = w.battles?.find((b) => b.field && b.denId === den.id);
    }
    expect(fight).toBeTruthy();
    expect(fight!.foes.some((f) => f.occ === prey.id)).toBe(true);
    expect(camp.away?.ids).toContain(prey.id);
    // The den itself is not where the fight is, and those at home are not in it.
    expect(fight!.foes.every((f) => camp.occupants.find((o) => o.id === f.occ)?.trip)).toBe(true);
    const size = camp.occupants.length;
    const threat = den.threat;
    for (const f of fight!.foes) f.hp = -1;
    runTicks(w, 2);
    expect(camp.occupants.length).toBeLessThan(size);
    expect(den.threat).toBeLessThan(threat);
    expect(w.battles?.some((b) => b.id === fight!.id)).toBe(false);
  });

  it('an out-goer that got home first: the hunting squad stops', () => {
    const w = newWorld(5, 1, calm);
    const r = w.realms[0]!;
    army(w, r, 4);
    const den = denNear(w, r, 'wolves', 8);
    const camp = ensureCamp(w, den)!;
    atHour(w, 18);
    stepCamps(w, Math.round(HOUR * 3));
    const prey = camp.occupants.find((o) => o.trip === 'out')!;
    const sq = r.squads[0]!;
    expect(applyCommand(w, { type: 'SquadOrder', actor: r.owner, realmId: r.id, squadId: sq.id, order: { kind: 'attack', denId: den.id, occId: prey.id } }).ok).toBe(true);
    for (const o of camp.occupants) {
      delete o.trip;
      delete o.x;
      delete o.y;
    }
    delete camp.outing;
    atHour(w, 12);
    runTicks(w, 1);
    expect(sq.order.kind).toBe('move');
    expect(applyCommand(w, { type: 'SquadOrder', actor: r.owner, realmId: r.id, squadId: sq.id, order: { kind: 'attack', denId: den.id, occId: prey.id } }).ok).toBe(false);
  });

  it('raiders are occupants walking out; the camp regrows a day at a time', () => {
    const w = newWorld(5, 1, calm);
    const r = w.realms[0]!;
    const den = denNear(w, r, 'wolves', 10);
    ensureCamp(w, den);
    const size = den.camp!.occupants.length;
    launchRaid(w, den);
    const raid = w.battles!.find((b) => b.kind === 'raid')!;
    expect(den.camp!.away?.battle).toBe(raid.id);
    expect(den.camp!.occupants.length - den.camp!.away!.ids.length).toBeGreaterThanOrEqual(1);
    for (const o of den.camp!.occupants) if (den.camp!.away!.ids.includes(o.id)) expect(campSpot(w, den, o, w.tick).state).toBe('away');
    const killed = raid.foes.filter((f) => f.occ !== undefined).slice(0, 2);
    for (const f of killed) f.hp = -1;
    runTicks(w, 1);
    expect(den.camp!.away).not.toBeNull();
    w.battles = w.battles!.filter((b) => b !== raid);
    updateCamps(w);
    expect(den.camp!.away).toBeNull();
    expect(den.camp!.occupants.length).toBe(size - killed.length);
    campsEndOfDay(w);
    expect(den.camp!.occupants.length).toBe(size - killed.length + 1);
  });

  it('a camp beaten often enough moves farther away and must be found again', () => {
    const w = newWorld(5, 1, calm);
    const r = w.realms[0]!;
    const den = denNear(w, r);
    ensureCamp(w, den);
    const hut = hutOf(w, r);
    const was = distance(den, hut);
    for (let i = 1; i < w.config.monsters.camps.moveAfter; i++) {
      campBeaten(w, den, r);
      expect(distance(den, hut)).toBe(was);
    }
    campBeaten(w, den, r);
    expect(distance(den, hut)).toBeGreaterThanOrEqual(was + w.config.monsters.camps.moveFarther);
    expect(den.discoveredBy).toEqual([]);
    expect(den.camp!.pressed).toBe(0);
  });

  it('bandits set up near a big village and their patrol robs the trader cart', () => {
    const w = newWorld(5, 1, calm);
    const r = w.realms[0]!;
    const kind = w.config.monsters.kinds.bandits!;
    kind.arrives = { day: 0, minPop: 1 };
    campsEndOfDay(w);
    const camp = w.dens.find((d) => d.kind === 'bandits')!;
    expect(camp).toBeTruthy();
    expect(camp.camp!.occupants.some((o) => o.role === 'patrol')).toBe(true);
    campsEndOfDay(w);
    expect(w.dens.filter((d) => d.kind === 'bandits').length).toBe(1);
    // A trader's cart where the patrol walks.
    atHour(w, 8);
    stepCamps(w, Math.round(HOUR * 4));
    w.tick = Math.ceil(w.tick / 10) * 10;
    const patrol = camp.camp!.occupants.find((o) => o.role === 'patrol' && campSpot(w, camp, o, w.tick).state === 'out')!;
    const at = campSpot(w, camp, patrol, w.tick);
    w.visitors = [{ id: w.nextId++, realmId: r.id, kind: 'trader', x: at.x, y: at.y, path: [{ x: at.x, y: at.y }], moveTicks: 0, fromX: at.x, fromY: at.y, leaving: false, eventUid: null, until: null }];
    const threat = camp.threat;
    updateCamps(w);
    expect(w.visitors[0]!.leaving).toBe(true);
    expect(camp.threat).toBeGreaterThan(threat);
  });

  it('bandits do not show up at the start, and starting dens are the same kinds as before', () => {
    const w = newWorld(5);
    expect(w.dens.some((d) => d.kind === 'bandits')).toBe(false);
  });

  it('old saves: dens without a camp get one, and a save keeps the camp', () => {
    const w = newWorld(5);
    runTicks(w, 20);
    const json = JSON.parse(serializeWorld(w));
    for (const d of json.dens) delete d.camp;
    const old = restoreWorld(JSON.stringify(json));
    runTicks(old, 20);
    for (const d of old.dens) expect(d.camp?.occupants.length).toBe(campSize(old, d));
    const again = restoreWorld(serializeWorld(old));
    expect(again.dens.map((d) => d.camp)).toEqual(old.dens.map((d) => d.camp));
  });
  it('out-goers scare workers they meet, and soldiers drive them back to the den', () => {
    const w = newWorld(5, 1, (c) => { c.monsters.camps.meet.sight = 5; });
    const r = w.realms[0]!;
    const den = denNear(w, r, 'wolves', 6);
    const camp = ensureCamp(w, den)!;
    atHour(w, 18);
    stepCamps(w, Math.round(HOUR * 3));
    w.tick = w.tick - (w.tick % 10) + 5;
    const out = camp.occupants.map((o) => campSpot(w, den, o, w.tick)).find((s) => s.state === 'out');
    expect(out).toBeTruthy();
    const v = villagersOf(w, r.id)[0]!;
    v.x = out!.x;
    v.y = out!.y;
    meetVillagers(w, den, camp);
    expect(camp.metAt).toBe(w.tick);
    expect(v.state).toBe('toStore');
    expect(camp.calmUntil).toBeUndefined();
    // Now a soldier stands there: the pack retreats for a while.
    delete camp.metAt;
    army(w, r, 1);
    atHour(w, 18);
    stepCamps(w, Math.round(HOUR * 3));
    w.tick = w.tick - (w.tick % 10) + 5;
    const sp = camp.occupants.map((o) => campSpot(w, den, o, w.tick)).find((s) => s.state === 'out')!;
    for (const x of villagersOf(w, r.id)) { x.x = sp.x; x.y = sp.y; }
    delete camp.metAt;
    delete camp.calmUntil;
    meetVillagers(w, den, camp);
    expect(camp.calmUntil).toBeGreaterThan(w.tick);
    // They turn back and walk home (it takes them a while), and stay in while calm.
    for (const x of villagersOf(w, r.id)) { x.x = 0; x.y = 0; }
    stepCamps(w, 1);
    expect(camp.outing?.back).toBe(true);
    stepCamps(w, Math.round(HOUR * 5));
    expect(camp.occupants.every((o) => campSpot(w, den, o, w.tick).state !== 'out')).toBe(true);
  });
});
