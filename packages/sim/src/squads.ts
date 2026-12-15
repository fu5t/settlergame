// Soldiers: villagers assigned to Security, grouped in squads that the player
import { relicMult } from './caves';
import { assaultHamlet } from './hamlets';
import { battleAt, battleById, findFoe, startBattle } from './battle';
import { FORMATIONS, formationOf, groundMove, isRouting, tactics } from './tactics';
import { peopleMight } from './peoples';
// orders directly (move, attack a den, guard a spot, scout, return to post).
// Squads walk across the map; fights play out over a short stretch of game time
// but their outcome is settled, by plain arithmetic, the moment they begin.
import type { Formation, Realm, Squad, SquadOrderKind, Tile, Villager } from '@game/shared';
import { addStock, dayNumber } from './economy';
import { log } from './log';
import { distance, isWalkable } from './map';
import { denLabel, denName, directionFrom, discoverDen, monstersName } from './monsters';
import { occAt, preyOut } from './roam';
import { openNear, routeFor } from './roads';
import { buildingsOf, hutOf, villagersOf, type World } from './world';
import { efficiency, proficiency, removePeople } from './workforce';
import { atWar, isEngaged, sackSpot } from './villagewar';
import { ensureTroops, gainXp, returnKit, soldierDefence, soldierEdge } from './troops';
import { squadStat, trainMult } from './training';
import { lootFallen, wearGear } from './gearwear';
import { nextWaypoint, queueWaypoint, stanceOnArrive, stanceOnOrder } from './stances';
import { scoutCamp } from './campOptions';

export function isSoldier(world: World, v: Villager): boolean {
  return !!v.role && !!world.config.jobs[v.role]?.soldier;
}

export function squadMembers(world: World, squad: Squad): Villager[] {
  return world.villagers.filter((v) => v.squadId === squad.id);
}

/** Fit to fight: not sick or badly wounded. */
export function isFit(world: World, v: Villager): boolean {
  // (The page sees sickness as true/false, the server as days left: both are "not sick" when falsy.)
  return !v.sick && v.hp >= world.config.squads.fitHp;
}

/** One soldier's fighting power: base, times health, proficiency bonus and retraining. */
export function soldierPower(world: World, v: Villager): number {
  if (!isFit(world, v)) return 0;
  const realm = world.realms.find((r) => r.id === v.realmId);
  const age = realm?.age ?? 0;
  const arms = 1 + (world.config.ages?.soldier[age] ?? 0);
  return world.config.monsters.guardPower * (1 + (world.config.workforce.proficiencyBonus * proficiency(world, v)) / 100) * efficiency(world, v) * peopleMight(world, v) * arms * soldierEdge(world, v) * relicMult(world, realm);
}

export function squadPower(world: World, squad: Squad): number {
  return Math.round(squadMembers(world, squad).reduce((s, v) => s + soldierPower(world, v), 0) * 10) / 10;
}

/** Where idle squads wait: a Barracks, else a Watchtower, else the hut. */
export function postOf(world: World, realm: Realm): Tile {
  const built = buildingsOf(world, realm.id).filter((b) => b.built);
  const post = built.find((b) => b.type === 'barracks') ?? built.find((b) => b.type === 'watchtower');
  const at = post ?? hutOf(world, realm);
  // Stand next to it, not on it.
  for (const [dx, dy] of [
    [1, 1],
    [1, 0],
    [0, 1],
    [-1, 1],
    [1, -1],
  ]) {
    if (isWalkable(world, at.x + dx!, at.y + dy!)) return { x: at.x + dx!, y: at.y + dy! };
  }
  return { x: at.x, y: at.y };
}

/** Keep squads in step with the Security headcount: new soldiers join a squad with room, empty squads disband. */
export function syncSquads(world: World, realm: Realm): void {
  const size = world.config.squads.size;
  ensureTroops(world, realm);
  const soldiers = villagersOf(world, realm.id).filter((v) => isSoldier(world, v));
  for (const v of villagersOf(world, realm.id)) {
    if (isSoldier(world, v)) continue;
    v.squadId = null;
    returnKit(realm, v);
  }
  const count = (sq: Squad) => soldiers.filter((v) => v.squadId === sq.id).length;
  for (const v of soldiers.filter((o) => o.squadId === null || !realm.squads.some((s) => s.id === o.squadId)).sort((a, b) => a.id - b.id)) {
    let squad = realm.squads.find((s) => count(s) < size);
    if (!squad) {
      const post = postOf(world, realm);
      const n = realm.squads.length === 0 ? 1 : Math.max(...realm.squads.map((s) => Number(s.name.replace(/\D/g, '')) || 0)) + 1;
      squad = { id: world.nextId++, name: `Squad ${n}`, order: { kind: 'post', x: post.x, y: post.y, by: '', tick: world.tick }, x: post.x, y: post.y, path: [], moveTicks: 0, state: 'holding', design: realm.troopDesigns![0]?.id };
      realm.squads.push(squad);
      log(world, realm.id, 'squad', `${squad.name} formed at the post. Select it in the Security tab or on the map to give orders.`, post);
    }
    v.squadId = squad.id;
    v.x = squad.x;
    v.y = squad.y;
  }
  const empty = realm.squads.filter((s) => count(s) === 0);
  for (const s of empty) log(world, realm.id, 'squad', `${s.name} disbanded (no soldiers left).`);
  realm.squads = realm.squads.filter((s) => count(s) > 0);
}

const hours = (world: World, tiles: number) => Math.max(1, Math.round((tiles * world.config.squads.ticksPerTile * 24) / world.config.time.ticksPerDay));

/** Give a squad an order. Returns an error or null. Logs what it will do and marks the target. */
export function orderSquad(world: World, realm: Realm, squadId: number, order: { kind: SquadOrderKind; x?: number; y?: number; denId?: number; occId?: number; hamletId?: number; targetRealm?: number; buildingId?: number; battleId?: number; foeId?: number; face?: number; queue?: boolean }, by: string): string | null {
  const squad = realm.squads.find((s) => s.id === squadId);
  if (!squad) return 'No such squad.';
  // Shift + right-click while it walks somewhere: one more stop after this one.
  if (order.queue === true && order.kind === 'move' && squad.order.kind === 'move' && squad.state === 'marching' && !isRouting(world, squad)) return queueWaypoint(world, squad, order);
  if (squad.state === 'fighting') return `${squad.name} is in a fight and cannot take new orders until it ends.`;
  if (isRouting(world, squad)) return `${squad.name} has lost heart and is running home. They rally in ${Math.ceil(((squad.routUntil ?? 0) - world.tick) / world.config.time.ticksPerSecond)} seconds.`;
  if (!['post', 'move', 'attack', 'guard', 'scout', 'engage'].includes(order.kind)) return 'Unknown order.';
  if (!squadMembers(world, squad).some((v) => isFit(world, v))) return `${squad.name} has no fit soldiers: they are all wounded or sick.`;
  let target: Tile;
  let what: string;
  let denId: number | undefined;
  let hamletId: number | undefined;
  let targetRealm: number | undefined;
  let buildingId: number | undefined;
  let battleId: number | undefined;
  let foeId: number | undefined;
  let prey: { denId: number; occId: number } | undefined;
  const face = typeof order.face === 'number' && Number.isFinite(order.face) ? order.face : undefined;
  if (order.kind === 'engage') {
    const hit = Number.isInteger(order.foeId) ? findFoe(world, realm.id, order.foeId!) : null;
    if (!hit) return 'That enemy is gone.';
    target = { x: hit.foe.x, y: hit.foe.y };
    battleId = hit.battle.id;
    foeId = hit.foe.id;
    what = `go for one of the ${world.config.monsters.kinds[hit.foe.kind]?.monsters.toLowerCase() ?? hit.foe.kind}`;
  } else if (order.kind === 'attack' && order.battleId !== undefined) {
    const b = battleById(world, order.battleId);
    if (!b || b.realmId !== realm.id) return 'That fight is over.';
    target = { x: b.x, y: b.y };
    battleId = b.id;
    what = `go after ${b.label ?? 'the enemy'}`;
  } else if (order.kind === 'attack' && order.targetRealm !== undefined) {
    const enemy = world.realms.find((r) => r.id === order.targetRealm);
    if (!enemy || enemy.id === realm.id) return 'No such village.';
    if (!atWar(realm, enemy)) return `You are not at war with ${enemy.name}. Declare war in the Diplomacy tab (D) first.`;
    targetRealm = enemy.id;
    const raid = order.buildingId !== undefined ? world.buildings.find((b) => b.id === order.buildingId) : undefined;
    if (order.buildingId !== undefined && (!raid || raid.realmId !== enemy.id || !raid.built || raid.type === 'road')) return 'There is nothing standing there to raid.';
    if (raid && raid.id !== enemy.hutId) {
      target = openNear(world, raid);
      buildingId = raid.id;
      what = `raid the ${world.config.buildings[raid.type]?.name.toLowerCase() ?? raid.type} of ${enemy.name}`;
    } else {
      target = sackSpot(world, enemy);
      what = `march on ${enemy.name}`;
    }
  } else if (order.kind === 'attack' && order.denId !== undefined && order.occId !== undefined) {
    // One of a den's creatures out roaming: hunt it down where it is (roam.ts follows it and starts the fight).
    const hit = Number.isInteger(order.denId) && Number.isInteger(order.occId) ? preyOut(world, order.denId, order.occId) : null;
    if (!hit) return 'It is not out in the open any more.';
    target = occAt(hit.den, hit.occ);
    prey = { denId: hit.den.id, occId: hit.occ.id };
    what = `hunt down ${hit.occ.name} of the ${monstersName(world, hit.den).toLowerCase()}`;
  } else if (order.kind === 'attack' && order.hamletId !== undefined) {
    const h = realm.hamlets.find((x) => x.id === order.hamletId);
    if (!h) return 'No such village.';
    if (h.status === 'yours') return `${h.name} is already yours.`;
    target = { x: h.x, y: h.y };
    hamletId = h.id;
    what = `take ${h.name} by force`;
  } else if (order.kind === 'attack') {
    const den = world.dens.find((d) => d.id === order.denId);
    if (!den || !den.discoveredBy.includes(realm.id)) return 'You do not know of that den.';
    if (den.cleared) return `The ${denName(world, den)} is cleared for good: it is now your ${den.cleared.site}.`;
    // An expedition goes down into the cave even while its surface is quiet.
    if (dayNumber(world) < den.quietUntil && den.expedition?.realmId !== realm.id) return `The ${denName(world, den)} is empty: it was cleared recently.`;
    target = { x: den.x, y: den.y };
    denId = den.id;
    what = `attack the ${denName(world, den)} to the ${directionFrom(hutOf(world, realm), den)}`;
  } else if (order.kind === 'post') {
    target = postOf(world, realm);
    what = 'return to post';
  } else {
    if (!Number.isInteger(order.x) || !Number.isInteger(order.y)) return 'Pick a place on the map.';
    target = { x: order.x!, y: order.y! };
    what = order.kind === 'move' ? 'move' : order.kind === 'guard' ? 'guard the area' : 'scout';
  }
  if (!isWalkable(world, target.x, target.y)) return 'Soldiers cannot go there (water).';
  const path = routeFor(world, squad, target);
  if (path === null) return 'Soldiers cannot reach that place.';
  squad.order = { kind: order.kind, x: target.x, y: target.y, by, tick: world.tick, ...(denId !== undefined ? { denId } : {}), ...(hamletId !== undefined ? { hamletId } : {}), ...(targetRealm !== undefined ? { targetRealm } : {}), ...(buildingId !== undefined ? { buildingId } : {}), ...(battleId !== undefined ? { battleId } : {}), ...(foeId !== undefined ? { foeId } : {}), ...(prey ? { prey } : {}), ...(face !== undefined ? { face } : {}) };
  if (order.kind === 'engage' || prey) path.pop();
  stanceOnOrder(squad);
  squad.path = path;
  squad.moveTicks = 0;
  squad.state = path.length ? 'marching' : 'holding';
  world.incidents.push({ kind: 'order', realmId: realm.id, x: target.x, y: target.y, tick: world.tick, text: squad.name });
  const h = path.length ? hours(world, path.length) : 0;
  const eta = path.length ? `, about ${h} ${h === 1 ? 'hour' : 'hours'} away` : '';
  if (order.kind !== 'engage' && !(order.kind === 'move' && findNearBattle(world, realm, target))) log(world, realm.id, 'squad', `${squad.name} ordered to ${what}${eta}${by ? ` (by ${by})` : ''}.`, denId !== undefined ? { x: target.x, y: target.y, denId } : target);
  if (squad.state === 'holding') arrive(world, realm, squad);
  return null;
}

/** A live fight of this realm close to a spot (moving squads about inside a fight does not fill the log). */
function findNearBattle(world: World, realm: Realm, at: Tile): boolean {
  return (world.battles ?? []).some((b) => b.realmId === realm.id && (distance(b, at) <= 12 || b.foes.some((f) => distance(f, at) <= 8)));
}

/** Change how a squad stands. A shield wall turns to face the nearest enemy when it forms. */
export function setFormation(world: World, realm: Realm, squadId: number, formation: Formation): string | null {
  const squad = realm.squads.find((s) => s.id === squadId);
  if (!squad) return 'No such squad.';
  if (!FORMATIONS.includes(formation)) return 'Unknown formation.';
  if (isRouting(world, squad)) return `${squad.name} is running away: no formation until they rally.`;
  squad.formation = formation;
  if (formation === 'shieldwall') {
    const foes = (world.battles ?? []).filter((b) => b.realmId === realm.id).flatMap((b) => b.foes);
    const nearest = foes.sort((a, b) => distance(a, squad) - distance(b, squad))[0];
    if (nearest && distance(nearest, squad) <= 8) squad.facing = Math.atan2(nearest.y - squad.y, nearest.x - squad.x);
  }
  return null;
}

/** A free squad nearest to a spot (for "deal with it" buttons). */
export function freeSquad(world: World, realm: Realm, near: Tile): Squad | undefined {
  return realm.squads
    .filter((s) => s.state !== 'fighting' && !isRouting(world, s) && squadMembers(world, s).some((v) => isFit(world, v)) && s.order.kind !== 'attack')
    .sort((a, b) => distance(a, near) - distance(b, near) || a.id - b.id)[0];
}

function arrive(world: World, realm: Realm, squad: Squad): void {
  const o = squad.order;
  squad.state = 'holding';
  if (o.face !== undefined) squad.facing = o.face;
  if (squad.backstep !== undefined) {
    // A skirmisher's step back: no new arrival, just stand again.
    squad.facing = squad.backstep;
    delete squad.backstep;
    return;
  }
  if (nextWaypoint(world, squad)) return;
  stanceOnArrive(squad);
  if (o.kind === 'engage' || o.battleId !== undefined) return;
  if (o.kind === 'attack' && o.hamletId !== undefined) {
    const team = realm.squads.filter((s) => s.order.kind === 'attack' && s.order.hamletId === o.hamletId && s.state !== 'fighting');
    if (team.some((s) => s.state === 'marching')) {
      log(world, realm.id, 'squad', `${squad.name} reached the village and is waiting for the other squads.`, squad);
      return;
    }
    assaultHamlet(world, realm, team, o.hamletId);
    for (const s of team) sendToPost(world, realm, s);
    return;
  }
  if (o.kind === 'attack' && o.denId !== undefined) {
    const den = world.dens.find((d) => d.id === o.denId);
    if (!den || den.cleared || (dayNumber(world) < den.quietUntil && den.expedition?.realmId !== realm.id)) return sendToPost(world, realm, squad);
    // Squads sent at the same den attack together: wait for the others still on the way.
    const team = realm.squads.filter((s) => s.order.kind === 'attack' && s.order.denId === den.id && s.state !== 'fighting');
    // A fight already going on there: just join in.
    if (battleAt(world, den.id)) return;
    if (team.some((s) => s.state === 'marching')) {
      log(world, realm.id, 'squad', `${squad.name} reached ${denLabel(world, den)} and is waiting for the other squads.`, { x: den.x, y: den.y, denId: den.id });
      return;
    }
    startBattle(world, realm, team, den.id);
    return;
  }
  if (o.kind === 'scout') {
    const found = world.dens.filter((d) => d.discoveredBy.includes(realm.id) && distance(d, squad) <= world.config.squads.scoutRadius);
    for (const d of found) scoutCamp(world, realm, d);
    log(world, realm.id, 'squad', `${squad.name} finished scouting: ${found.length ? `dens nearby: ${found.map((d) => denName(world, d)).join(', ')}` : 'no dens nearby'}.`, squad);
  } else if (o.kind === 'move' || o.kind === 'guard') {
    log(world, realm.id, 'squad', `${squad.name} arrived${o.kind === 'guard' ? ' and is guarding the area' : ''}.`, squad);
  }
}

function sendToPost(world: World, realm: Realm, squad: Squad): void {
  const post = postOf(world, realm);
  squad.order = { kind: 'post', x: post.x, y: post.y, by: '', tick: world.tick };
  squad.path = routeFor(world, squad, post) ?? [];
  squad.moveTicks = 0;
  squad.state = squad.path.length ? 'marching' : 'holding';
}

/** Send a squad somewhere without changing its standing order (intercepting a raid). */
/** Walk a squad toward a spot or an enemy: stopShort leaves it one tile short, to fight whoever stands there. Shared by monster fights and village clashes. */
export function chaseTo(world: World, squad: Squad, to: Tile, stopShort = true): boolean {
  const path = routeFor(world, squad, { x: Math.round(to.x), y: Math.round(to.y) });
  if (!path) return false;
  delete squad.backstep;
  squad.path = stopShort ? path.slice(0, Math.max(0, path.length - 1)) : path;
  squad.moveTicks = 0;
  squad.state = squad.path.length ? 'marching' : 'holding';
  return true;
}

export function redirect(world: World, squad: Squad, to: Tile): void {
  if (squad.state === 'fighting') return;
  const path = routeFor(world, squad, to);
  if (!path) return;
  delete squad.backstep;
  squad.path = path;
  squad.moveTicks = 0;
  squad.state = path.length ? 'marching' : 'holding';
}

/** Spread health loss over a squad's fit members; those at 0 die. Returns how many died. */
export function woundSoldiers(world: World, realm: Realm, members: Villager[], totalLoss: number, exact = false, killer?: Realm): number {
  const fit = members.filter((v) => isFit(world, v));
  if (fit.length === 0) return 0;
  const each = totalLoss / fit.length;
  const dead = fit.filter((v) => {
    // Armour and shields turn some of it aside. Live fights take tiny bites every tick, so they are not rounded.
    const hit = (each * (1 - soldierDefence(world, v))) / trainMult(world, v, 'health');
    v.hp = exact ? v.hp - hit : Math.round((v.hp - hit) * 100) / 100;
    wearGear(world, v, each);
    return v.hp <= 0;
  });
  // A whole fight settled at once: the survivors learn from it.
  if (!exact) gainXp(world, fit.filter((v) => v.hp > 0), world.config.troops.xpForWin * 0.6);
  if (dead.length) fallInBattle(world, realm, dead, killer);
  return dead.length;
}

/** Soldiers killed in a fight: gone from the village, mourned. */
export function fallInBattle(world: World, realm: Realm, dead: Villager[], killer?: Realm): void {
  lootFallen(world, realm, dead, killer);
  removePeople(world, realm, dead);
  realm.deaths += dead.length;
  realm.grievance += world.config.unrest.perDeath * dead.length;
}

/** Every tick: squads walk, turn and rally; soldiers stand with their squad. */
export function updateSquads(world: World): void {
  const moved = new Set<number>();
  for (const realm of world.realms) {
    for (const squad of realm.squads) {
      if (squad.state !== 'marching') continue;
      // In a fight: stand and fight, unless ordered to move away or back to the post.
      if (isEngaged(world, squad) && squad.order.kind !== 'move' && !(squad.order.kind === 'post' && squad.order.by) && squad.backstep === undefined) continue;
      // Moving breaks a brace.
      if (squad.act?.move === 'brace') delete squad.act;
      squad.moveTicks += 1;
      const slow = (isRouting(world, squad) ? 1 : formationOf(world, squad).speed) * (squad.path[0] ? groundMove(world, squad.path[0]) : 1);
      if (squad.moveTicks < (world.config.squads.ticksPerTile * slow) / squadStat(squad, 'speed')) continue;
      const next = squad.path.shift();
      squad.moveTicks = 0;
      if (next) {
        // Skirmishers stepping back keep their face to the enemy.
        if (squad.backstep !== undefined) squad.facing = squad.backstep;
        else if (next.x !== squad.x || next.y !== squad.y) squad.facing = Math.atan2(next.y - squad.y, next.x - squad.x);
        squad.run = (squad.run ?? 0) + 1;
        moved.add(squad.id);
        squad.x = next.x;
        squad.y = next.y;
        // Soldiers see further than villagers: they find dens as they pass.
        for (const den of world.dens) if (!den.discoveredBy.includes(realm.id) && distance(den, squad) <= world.config.squads.scoutRadius) discoverDen(world, den, realm, `${squad.name} found`);
      }
      if (squad.path.length === 0) arrive(world, realm, squad);
    }
  }
  // Spirit comes back away from the fighting; a broken squad rallies when its time is up. Standing still ends a run-up.
  const t = tactics(world);
  for (const realm of world.realms) {
    for (const squad of realm.squads) {
      if (squad.state !== 'marching' && !moved.has(squad.id)) squad.run = 0;
      if (squad.routUntil !== undefined && squad.routUntil <= world.tick) {
        delete squad.routUntil;
        squad.morale = Math.max(squad.morale ?? 0, 0.5);
        log(world, realm.id, 'squad', `${squad.name} has rallied and takes orders again.`, squad);
      }
      if ((squad.morale ?? 1) < 1 && !isRouting(world, squad) && !(world.battles ?? []).some((b) => b.foes.some((f) => distance(f, squad) <= world.config.squads.battle.aggro))) {
        squad.morale = Math.min(1, (squad.morale ?? 1) + t.rallyPerTick * squadStat(squad, 'morale'));
      }
    }
  }
  // Fit soldiers stand with their squad; wounded ones rest at the post.
  for (const realm of world.realms) {
    if (realm.squads.length === 0) continue;
    const post = postOf(world, realm);
    const at = new Map(realm.squads.map((s) => [s.id, s]));
    for (const v of world.villagers) {
      if (v.realmId !== realm.id || v.squadId === null) continue;
      const s = at.get(v.squadId);
      const to = s && isFit(world, v) ? s : post;
      v.x = to.x;
      v.y = to.y;
      v.path = [];
      v.state = 'idle';
    }
  }
}

/** Daily: wounded soldiers heal (faster with a staffed Healer). */
export function squadsEndOfDay(world: World, realm: Realm): void {
  const cfg = world.config.squads;
  const healer = buildingsOf(world, realm.id).some((b) => b.built && world.config.buildings[b.type]!.treats > 0) && villagersOf(world, realm.id).some((v) => v.role === 'healing');
  for (const v of villagersOf(world, realm.id)) if (v.hp < 1) v.hp = Math.min(1, Math.round((v.hp + (healer ? cfg.healerHealPerDay : cfg.healPerDay)) * 100) / 100);
}

/** Give drops to the realm (used by fights). */
export function giveDrops(world: World, realm: Realm, drops: Record<string, number>): void {
  for (const [r, n] of Object.entries(drops)) addStock(world, realm, r, n);
}
