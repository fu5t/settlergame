// Scouting and camp options: scout reports that go stale, ambush, lure, wait, paying off and trading.
import { describe, expect, it } from 'vitest';
import type { Den, Realm } from '@game/shared';
import { applyCommand, hutOf, runTicks, villagersOf, type World } from '../src/index';
import { campSpot, ensureCamp, updateCamps } from '../src/camps';
import { campOption, campOptions, scoutCamp, scoutReport, updatePlans } from '../src/campOptions';
import { startBattle } from '../src/battle';
import { distance, isWalkable } from '../src/map';
import { calm, giveBuilding, newWorld } from './helpers';

const DAY = 600;
const HOUR = DAY / 24;

function denNear(w: World, r: Realm, kind = 'wolves', threat = 12): Den {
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
  ensureCamp(w, den);
  return den;
}

function atHour(w: World, h: number): void {
  w.tick = Math.floor(w.tick / DAY) * DAY + DAY + Math.round(h * HOUR) + 1;
}

/** Run only the camps for n ticks (out-goers walk out and back). */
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

function setup(kind = 'wolves') {
  const w = newWorld(5, 1, calm);
  const r = w.realms[0]!;
  army(w, r, 6);
  const den = denNear(w, r, kind);
  w.config.monsters.camps.hearRange = 0;
  return { w, r, den };
}

describe('scouting and camp options', () => {
  it('a scout report records the camp and goes stale', () => {
    const { w, r, den } = setup();
    expect(scoutReport(w, den, r.id)).toBeNull();
    scoutCamp(w, r, den);
    const s = scoutReport(w, den, r.id)!;
    expect(s.report.size).toBe(den.camp!.occupants.length);
    expect(s.stale).toBe(false);
    w.tick += DAY * (w.config.monsters.camps.options.staleDays + 1);
    expect(scoutReport(w, den, r.id)!.stale).toBe(true);
    expect(campOptions(w, r, den).find((o) => o.id === 'ambush')!.problem).toMatch(/old/);
  });

  it('ambush options need a report; an ambush fights only the out-goers, hurt and shaken', () => {
    const { w, r, den } = setup();
    expect(campOption(w, r, den.id, 'ambush', '')).toMatch(/scouts/i);
    scoutCamp(w, r, den);
    atHour(w, 18);
    stepCamps(w, DAY / 8);
    const out = den.camp!.occupants.filter((o) => campSpot(w, den, o, w.tick).state === 'out').length;
    expect(out).toBeGreaterThan(0);
    expect(campOption(w, r, den.id, 'ambush', '')).toBeNull();
    expect(den.plan?.kind).toBe('ambush');
    w.battles = [];
    for (const s of r.squads) s.order = { kind: 'post', x: s.x, y: s.y, by: '', tick: 0 };
    const b = startBattle(w, r, r.squads, den.id)!;
    expect(b.foes.length).toBe(out);
    expect(b.foes[0]!.hp).toBeLessThan(b.foes[0]!.maxHp);
    expect(den.plan).toBeUndefined();
  });

  it('lure brings out only part of the home camp and costs bait', () => {
    const { w, r, den } = setup();
    scoutCamp(w, r, den);
    atHour(w, 12);
    r.stock.grain = 100;
    r.stock.bread = 100;
    const before = r.stock.grain! + r.stock.bread!;
    expect(campOption(w, r, den.id, 'lure', '')).toBeNull();
    expect(r.stock.grain! + r.stock.bread!).toBeLessThan(before);
    w.battles = [];
    for (const s of r.squads) s.order = { kind: 'post', x: s.x, y: s.y, by: '', tick: 0 };
    const b = startBattle(w, r, r.squads, den.id)!;
    expect(b.foes.length).toBeLessThan(den.camp!.occupants.length);
    expect(b.foes.length).toBeGreaterThan(0);
  });

  it('waiting sends the squads only once the out-goers have gone out', () => {
    const { w, r, den } = setup();
    scoutCamp(w, r, den);
    atHour(w, 12);
    expect(campOption(w, r, den.id, 'wait', '')).toBeNull();
    updatePlans(w);
    expect(den.plan?.kind).toBe('wait');
    expect(r.squads.some((s) => s.order.kind === 'attack')).toBe(false);
    // They are out only once they have walked off, past earshot of the den.
    atHour(w, 18);
    for (let i = 0; i < DAY / 4 && den.plan; i++) {
      stepCamps(w, 1);
      updatePlans(w);
    }
    expect(den.plan).toBeUndefined();
    const out = den.camp!.occupants.filter((o) => o.trip);
    expect(out.length).toBeGreaterThan(0);
    for (const o of out) expect(distance(campSpot(w, den, o, w.tick), den)).toBeGreaterThan(w.config.monsters.camps.hearRange);
    expect(r.squads.some((s) => s.order.kind === 'attack' && s.order.denId === den.id)).toBe(true);
  });

  it('a paid camp holds its raid back until the deal ends; attacking breaks the deal', () => {
    const { w, r, den } = setup();
    den.nextRaidDay = 1;
    r.stock.coin = 500;
    const coin = r.stock.coin;
    expect(campOption(w, r, den.id, 'bribe', '')).toBeNull();
    expect(r.stock.coin).toBeLessThan(coin);
    expect(den.nextRaidDay).toBeGreaterThanOrEqual(den.truce!.until);
    w.battles = [];
    for (const s of r.squads) s.order = { kind: 'post', x: s.x, y: s.y, by: '', tick: 0 };
    startBattle(w, r, r.squads, den.id);
    expect(den.truce).toBeUndefined();
  });

  it('trading gives goods and makes the camp stronger', () => {
    const { w, r, den } = setup();
    r.stock.coin = 100;
    const threat = den.threat;
    expect(campOption(w, r, den.id, 'trade', '')).toBeNull();
    expect(r.stock.hide ?? 0).toBeGreaterThan(0);
    expect(den.threat).toBeGreaterThan(threat);
    r.stock.coin = 0;
    expect(campOption(w, r, den.id, 'trade', '')).toMatch(/coin/);
  });

  it('the command works end to end and rejects junk', () => {
    const { w, r, den } = setup();
    expect(applyCommand(w, { type: 'CampOption', actor: r.owner, realmId: r.id, denId: den.id, option: 'scout' }).ok).toBe(true);
    expect(r.squads.some((s) => s.order.kind === 'scout')).toBe(true);
    expect(applyCommand(w, { type: 'CampOption', actor: r.owner, realmId: r.id, denId: den.id, option: 'nonsense' }).ok).toBe(false);
  });
});
