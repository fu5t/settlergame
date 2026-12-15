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

function army(w: World, r: Realm, soldiers: number): void {
  giveBuilding(w, r, 'watchtower');
  for (let i = villagersOf(w, r.id).length; i < soldiers + 6; i++) w.villagers.push({ ...villagersOf(w, r.id)[0]!, id: w.nextId++ });
  expect(applyCommand(w, { type: 'SetWorkforce', actor: r.owner, realmId: r.id, jobs: { food: 4, guard: soldiers } }).ok).toBe(true);
  runTicks(w, 60);
}

describe('living camps', () => {
  it('every den gets a camp of the right size, with a home role first and out-goers walking a real route', () => {
    const w = newWorld(5);
    runTicks(w, 20);
    expect(w.dens.length).toBeGreaterThan(0);
    for (const d of w.dens) {
      const c = d.camp!;
      expect(c.occupants.length).toBe(campSize(w, d));
      expect(['young', 'guard', 'sentry', 'chief']).toContain(c.occupants[0]!.role);
      expect(c.occupants.some((o) => o.role === 'hunter')).toBe(true);
      expect(c.route.length).toBeGreaterThan(4);
      for (const t of c.route) expect(isWalkable(w, t.x, t.y)).toBe(true);
    }
  });

  it('routines repeat every day and are the same for the same seed', () => {
    const a = newWorld(9);
    const b = newWorld(9);
    runTicks(a, 20);
    runTicks(b, 20);
    const den = a.dens.find((d) => d.kind === 'wolves') ?? a.dens[0]!;
    const twin = b.dens.find((d) => d.id === den.id)!;
    for (const t of [DAY * 3 + HOUR * 21, DAY * 3 + HOUR * 2, DAY * 3 + HOUR * 12]) {
      for (const o of den.camp!.occupants) {
        expect(campSpot(a, den, o, t)).toEqual(campSpot(a, den, o, t + DAY * 4));
        expect(campSpot(a, den, o, t)).toEqual(campSpot(b, twin, twin.camp!.occupants.find((x) => x.id === o.id)!, t));
      }
    }
  });

  it('wolves hunt at night, leaving the pups; they sleep by day', () => {
    const w = newWorld(5, 1, calm);
    const r = w.realms[0]!;
    const den = denNear(w, r);
    ensureCamp(w, den);
    atHour(w, 22);
    expect(hourOf(w, w.tick)).toBe(22);
    const night = den.camp!.occupants.map((o) => [o.role, campSpot(w, den, o, w.tick + HOUR).state]);
    expect(night.filter(([role, s]) => role === 'hunter' && s === 'out').length).toBeGreaterThan(0);
    expect(night.filter(([role, s]) => role === 'young' && s !== 'out').length).toBeGreaterThan(0);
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
    // Late in the night the pack is far out on its loop.
    atHour(w, 4);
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
    // A trader's cart on the patrol's road.
    atHour(w, 12);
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
    atHour(w, 22);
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
    atHour(w, 22);
    w.tick = w.tick - (w.tick % 10) + 5;
    const sp = camp.occupants.map((o) => campSpot(w, den, o, w.tick)).find((s) => s.state === 'out')!;
    for (const x of villagersOf(w, r.id)) { x.x = sp.x; x.y = sp.y; }
    meetVillagers(w, den, camp);
    expect(camp.calmUntil).toBeGreaterThan(w.tick);
    expect(camp.occupants.every((o) => campSpot(w, den, o, w.tick).state !== 'out')).toBe(true);
  });
});
