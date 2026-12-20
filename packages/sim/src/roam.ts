// Den creatures really leave their den. At their hours a camp's out-goers (hunters, a bandit patrol) walk out one
// after another, head for a spot, linger there (hunting, foraging), move on to the next, and when their hours end
// they walk home; only then are they back at the den. Where each one stands is kept on the occupant, so it can be
// seen, picked and hunted down by your squads out in the open (a field fight), and a den attacked while they are
// away has fewer defenders. Walls are solid to them (routeFor without the villager flag).
//
// No draws from the world's random stream: spots come from a hash of seed, den, leg and tick.
import type { Camp, Den, DenBattle as Battle, Foe, Occupant, Realm, Squad, Tile } from '@game/shared';
import type { DenCampKind } from './configTypes';
import { campAway, campSize, hourOf, inHours, isOutRole } from './camps';
import { log } from './log';
import { distance, isWalkable } from './map';
import { denLabel, denStrength, monstersName } from './monsters';
import { routeFor } from './roads';
import { isFit, squadMembers } from './squads';
import { isRouting } from './tactics';
import { hutOf, getRealm, type World } from './world';

function hash(seed: number, a: number, b: number, salt: number): number {
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(a + 1, 0x85ebca6b) ^ Math.imul(b + 7, 0xc2b2ae35) ^ Math.imul(salt + 3, 0x27d4eb2f)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** The spot by the den an occupant keeps to when at home. */
export function homeSpot(den: Den, occ: Occupant): Tile {
  const camp = den.camp;
  if (!camp?.spots.length) return { x: den.x, y: den.y };
  const slot = Math.max(0, camp.occupants.indexOf(occ));
  return camp.spots[slot % camp.spots.length]!;
}

/** Where an occupant stands now. */
export function occAt(den: Den, occ: Occupant): Tile {
  return occ.trip && occ.x !== undefined && occ.y !== undefined ? { x: occ.x, y: occ.y } : homeSpot(den, occ);
}

/** Out-goers of a camp not caught up in a fight. */
function goers(camp: Camp): Occupant[] {
  return camp.occupants.filter((o) => isOutRole(o.role) && !camp.away?.ids.includes(o.id));
}

/** A spot to head for on this leg: the first toward the village, then round the den; reachable, not too close. */
function pickGoal(world: World, den: Den, kind: DenCampKind, leg: number): Tile | null {
  const realm = getRealm(world, den.realmId);
  const hut = realm ? hutOf(world, realm) : { x: den.x, y: den.y };
  const toward = Math.atan2(hut.y - den.y, hut.x - den.x);
  const turn = hash(world.seed, den.id, 0, 11) < 0.5 ? 1 : -1;
  for (let tries = 0; tries < 6; tries++) {
    const a = toward + turn * leg * (Math.PI / 2) + (hash(world.seed, den.id, leg, world.tick + tries) - 0.5) * 1.2;
    const r = kind.radius * (0.55 + 0.45 * hash(world.seed, den.id, leg + 100, world.tick + tries));
    const p = { x: Math.round(den.x + Math.cos(a) * r), y: Math.round(den.y + Math.sin(a) * r) };
    if (p.x < 1 || p.y < 1 || p.x >= world.width - 1 || p.y >= world.height - 1 || !isWalkable(world, p.x, p.y)) continue;
    if (distance(p, den) < 2) continue;
    const path = routeFor(world, den, p);
    if (!path || path.length > kind.radius * 4) continue;
    const end = path[path.length - 1] ?? p;
    return { x: end.x, y: end.y };
  }
  return null;
}

/** One tick of walking toward a goal. Returns true once there. An unreachable goal leaves an empty path (and is not retried until the goal changes). */
function walk(world: World, occ: Occupant, goal: Tile, ticksPerTile: number): boolean {
  if (occ.x === goal.x && occ.y === goal.y) {
    occ.path = [];
    return true;
  }
  if (!occ.goal || occ.goal.x !== goal.x || occ.goal.y !== goal.y) {
    occ.path = routeFor(world, { x: occ.x!, y: occ.y! }, goal) ?? [];
    occ.goal = { x: goal.x, y: goal.y };
    occ.moveTicks = 0;
  }
  if (!occ.path?.length) return false;
  occ.moveTicks = (occ.moveTicks ?? 0) + 1;
  if (occ.moveTicks < ticksPerTile) return false;
  const next = occ.path.shift()!;
  occ.facing = Math.atan2(next.y - occ.y!, next.x - occ.x!);
  occ.x = next.x;
  occ.y = next.y;
  occ.moveTicks = 0;
  return occ.x === goal.x && occ.y === goal.y;
}

/** Spread the pack out a little round the spot they head for. */
function nearGoal(world: World, goal: Tile, rank: number): Tile {
  if (rank === 0) return goal;
  const a = rank * 2.4;
  const p = { x: Math.round(goal.x + Math.cos(a) * 1.4), y: Math.round(goal.y + Math.sin(a) * 1.4) };
  return isWalkable(world, p.x, p.y) ? p : goal;
}

function home(occ: Occupant): void {
  delete occ.trip;
  delete occ.x;
  delete occ.y;
  delete occ.path;
  delete occ.moveTicks;
  delete occ.goal;
  delete occ.facing;
}

/** Each tick, per camp: out-goers leave at their hours, roam from spot to spot, and walk home when the hours end (or soldiers drove them off). */
export function updateRoam(world: World, den: Den, camp: Camp, kind: DenCampKind): void {
  const cfg = world.config.monsters.camps;
  const tpt = Math.max(1, cfg.ticksPerTile);
  const outHours = inHours(hourOf(world, world.tick), kind.outFrom, kind.outTo);
  const calm = camp.calmUntil !== undefined && world.tick < camp.calmUntil;
  const pack = goers(camp);
  // Survivors of a fight in the open walk home from where it was.
  for (const o of camp.occupants) if (!isOutRole(o.role) && o.trip) home(o);
  if (!camp.outing) {
    for (const o of pack) if (o.trip === 'out') o.trip = 'back';
    if (outHours && !calm && pack.length && !pack.some((o) => o.trip)) {
      const goal = pickGoal(world, den, kind, 0);
      if (goal) camp.outing = { leg: 0, goal, start: world.tick, legAt: world.tick };
    }
  }
  const trip = camp.outing;
  if (trip && !trip.back && (!outHours || calm)) {
    trip.back = true;
    for (const o of pack) if (o.trip) o.trip = 'back';
  }
  pack.forEach((o, rank) => {
    if (!o.trip) {
      if (!trip || trip.back || world.tick < trip.start + rank * cfg.roam.stagger) return;
      const at = homeSpot(den, o);
      o.trip = 'out';
      o.x = at.x;
      o.y = at.y;
      o.path = [];
      o.moveTicks = 0;
    }
    if (o.trip === 'back') {
      const to = homeSpot(den, o);
      const there = walk(world, o, to, tpt);
      // Home, or no way home (walls went up round it): back at the den.
      if (there || !o.path?.length) home(o);
      return;
    }
    walk(world, o, nearGoal(world, trip!.goal, rank), tpt);
  });
  if (!trip) return;
  if (trip.back) {
    if (!pack.some((o) => o.trip)) delete camp.outing;
    return;
  }
  const out = pack.filter((o) => o.trip === 'out');
  const arrived = out.length === pack.length && out.every((o) => !o.path?.length && distance(occAt(den, o), trip.goal) <= 2.5);
  if (arrived) trip.wait ??= world.tick + cfg.roam.linger;
  const stuck = world.tick - trip.legAt > cfg.roam.legTicks;
  if ((trip.wait !== undefined && world.tick >= trip.wait) || stuck) {
    const goal = pickGoal(world, den, kind, trip.leg + 1);
    trip.leg += 1;
    trip.legAt = world.tick;
    delete trip.wait;
    if (goal) trip.goal = goal;
  }
}

/** After a fight: survivors who were out walk home from where it was; the rest are simply back at the den. */
export function backFromFight(den: Den, camp: Camp, ids: number[], at: Tile | undefined): void {
  for (const o of camp.occupants) {
    if (!ids.includes(o.id)) continue;
    if (at && isOutRole(o.role)) {
      o.trip = 'back';
      o.x = at.x;
      o.y = at.y;
      o.path = [];
      o.moveTicks = 0;
      delete o.goal;
    } else home(o);
  }
  void den;
}

/** The out-goer a hunt order is after, if it is still out in the open. */
export function preyOut(world: World, denId: number, occId: number): { den: Den; occ: Occupant } | null {
  const den = world.dens.find((d) => d.id === denId);
  const occ = den?.camp?.occupants.find((o) => o.id === occId);
  if (!den || !occ || den.cleared || !occ.trip || den.camp?.away?.ids.includes(occ.id)) return null;
  return { den, occ };
}

function newFoe(world: World, kind: string, t: Tile, power: number, facing: number, occ: number): Foe {
  return { id: world.nextId++, kind, x: t.x, y: t.y, path: [], moveTicks: 0, hp: power, maxHp: power, power, target: null, facing, morale: 1, occ };
}

/** Your squads caught up with out-goers in the open: they and the pack near them fight where they stand. */
export function startFieldFight(world: World, realm: Realm, den: Den, occ: Occupant, team: Squad[]): Battle {
  const cfg = world.config.monsters.camps.field;
  const camp = den.camp!;
  const at = occAt(den, occ);
  const group = goers(camp).filter((o) => o.trip && distance(occAt(den, o), at) <= cfg.packRange);
  if (!group.includes(occ)) group.unshift(occ);
  // Each one is worth its share of the full camp: killing some out here weakens the den until it grows back.
  const each = denStrength(world, den) / Math.max(1, campSize(world, den));
  const lead = team[0];
  const face = lead ? Math.atan2(lead.y - at.y, lead.x - at.x) : 0;
  const plural = monstersName(world, den).toLowerCase();
  const name = group.length === 1 ? plural.replace(/ves$/, 'f').replace(/s$/, '') : plural;
  const battle: Battle = {
    id: world.nextId++,
    realmId: realm.id,
    denId: den.id,
    kind: 'den',
    field: true,
    x: at.x,
    y: at.y,
    start: world.tick,
    total: group.length,
    lastContact: world.tick,
    foes: group.map((o) => newFoe(world, den.kind, occAt(den, o), each, face, o.id)),
    hits: [],
    label: `${group.length} ${name} out in the open`,
  };
  world.battles ??= [];
  world.battles.push(battle);
  campAway(den, battle);
  camp.away!.at = { x: at.x, y: at.y };
  for (const s of team) {
    s.order = { kind: 'attack', x: at.x, y: at.y, battleId: battle.id, by: s.order.by, tick: world.tick };
    s.path = [];
    s.state = 'holding';
  }
  log(world, realm.id, 'squad', `${team.map((s) => s.name).join(' and ')} caught ${group.length} ${name} from ${denLabel(world, den)} out in the open: fight! (strength ${(each * group.length).toFixed(0)}; the rest of the camp is not here.)`, { x: at.x, y: at.y, denId: den.id });
  return battle;
}

/** Each tick: squads hunting an out-goer follow it, and fight once they catch up. It got home first: they stop. */
export function updateHunts(world: World): void {
  const range = world.config.monsters.camps.field.catchRange;
  const guardRange = world.config.monsters.camps.field.guardRange;
  for (const realm of world.realms) {
    // Squads on guard fight out-goers that wander within reach, without waiting for an order.
    if (world.tick % 4 === 0) {
      for (const s of realm.squads) {
        if (s.order.kind !== 'guard' || s.state === 'fighting' || isRouting(world, s)) continue;
        if (!squadMembers(world, s).some((v) => isFit(world, v))) continue;
        let found: { den: Den; occ: Occupant } | null = null;
        for (const den of world.dens) {
          if (den.cleared || !den.camp) continue;
          for (const occ of den.camp.occupants) {
            if (!occ.trip || den.camp.away?.ids.includes(occ.id)) continue;
            if (distance(s, occAt(den, occ)) <= guardRange) { found = { den, occ }; break; }
          }
          if (found) break;
        }
        if (found) {
          const at = occAt(found.den, found.occ);
          const team = realm.squads.filter((q) => q.order.kind === 'guard' && q.state !== 'fighting' && distance(q, at) <= guardRange);
          startFieldFight(world, realm, found.den, found.occ, team.length ? team : [s]);
        }
      }
    }
    for (const s of realm.squads) {
      const prey = s.order.kind === 'attack' ? s.order.prey : undefined;
      if (!prey || s.state === 'fighting' || isRouting(world, s)) continue;
      const hit = preyOut(world, prey.denId, prey.occId);
      if (!hit) {
        const den = world.dens.find((d) => d.id === prey.denId);
        const fight = (world.battles ?? []).find((b) => b.field && b.denId === prey.denId && b.realmId === realm.id && b.foes.some((f) => f.occ === prey.occId));
        // Already in a fight with the others: join it.
        if (fight) {
          s.order = { kind: 'attack', x: fight.x, y: fight.y, battleId: fight.id, by: s.order.by, tick: world.tick };
          continue;
        }
        s.order = { kind: 'move', x: s.x, y: s.y, by: s.order.by, tick: world.tick };
        s.path = [];
        s.state = 'holding';
        if (den) log(world, realm.id, 'squad', `${s.name} lost the trail: the ${monstersName(world, den).toLowerCase()} got back to ${denLabel(world, den)} (or are gone). Attack the den itself, or wait for them to come out again.`, s);
        continue;
      }
      const at = occAt(hit.den, hit.occ);
      if (!squadMembers(world, s).some((v) => isFit(world, v))) continue;
      if (distance(s, at) <= range) {
        const team = realm.squads.filter((q) => q.order.kind === 'attack' && q.order.prey?.denId === prey.denId && q.state !== 'fighting' && distance(q, at) <= range + 3);
        startFieldFight(world, realm, hit.den, hit.occ, team.length ? team : [s]);
        continue;
      }
      // Follow it: re-route when it has moved on (or every few ticks).
      const moved = Math.max(Math.abs(s.order.x - at.x), Math.abs(s.order.y - at.y)) >= 1;
      if (moved || s.path.length === 0 || world.tick % 10 === 0) {
        const path = routeFor(world, s, at);
        if (path) {
          s.order.x = at.x;
          s.order.y = at.y;
          s.path = path.slice(0, Math.max(0, path.length - 1));
          s.state = s.path.length ? 'marching' : 'holding';
        }
      }
    }
  }
}
