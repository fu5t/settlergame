// Monsters: dens near each realm, raids, defence and clearing dens.
// Combat is a plain comparison of numbers from the config: no dice, so the same
// world always plays out the same way.
import type { Building, Den, Realm, Tile, Villager } from '@game/shared';
import { Terrain } from '@game/shared';
import { addStock, dayNumber, shouldWarn } from './economy';
import { log } from './log';
import { distance, isShore, terrainAt, tilesWithin } from './map';
import { findPath } from './path';
import { randomInt } from './rng';
import { buildingName } from './status';
import { buildingsOf, getRealm, hutOf, villagersOf, type World } from './world';

const TERRAIN = { grass: Terrain.Grass, forest: Terrain.Forest, rock: Terrain.Rock, water: Terrain.Water } as const;

function fits(world: World, t: Tile, terrain: keyof typeof TERRAIN | 'shore'): boolean {
  return terrain === 'shore' ? isShore(world, t.x, t.y) : terrainAt(world, t.x, t.y) === TERRAIN[terrain];
}

/** Place a realm's dens on the right kinds of terrain around it (seeded). */
export function createDens(world: World, realm: Realm): void {
  const cfg = world.config.monsters;
  const hut = hutOf(world, realm);
  const day = dayNumber(world);
  const otherHuts = world.realms.filter((r) => r.id !== realm.id).map((r) => hutOf(world, r));
  const ring = tilesWithin(world, hut.x, hut.y, cfg.maxDistance).filter(
    (t) => distance(t, hut) >= cfg.minDistance && otherHuts.every((o) => distance(o, t) >= cfg.minDistance) && !world.buildings.some((b) => distance(b, t) < 3),
  );
  const kinds = Object.keys(cfg.kinds);
  let k = randomInt(world, 0, kinds.length - 1);
  for (let i = 0; i < cfg.densPerRealm; i++) {
    // Try each kind in turn until one has a free spot of its terrain.
    for (let tries = 0; tries < kinds.length; tries++, k++) {
      const kind = kinds[k % kinds.length]!;
      const spots = ring.filter((t) => fits(world, t, cfg.kinds[kind]!.terrain) && world.dens.every((d) => distance(d, t) >= 6));
      if (spots.length === 0) continue;
      const spot = spots[randomInt(world, 0, spots.length - 1)]!;
      world.dens.push({ id: world.nextId++, kind, x: spot.x, y: spot.y, realmId: realm.id, threat: 1, discoveredBy: [], nextRaidDay: day + cfg.firstRaidDay + i * cfg.staggerDays, quietUntil: 0 });
      k++;
      break;
    }
  }
}

export function denName(world: World, den: Den): string {
  return world.config.monsters.kinds[den.kind]?.name ?? den.kind;
}

/** Rough direction from the hut, for log lines ("to the north-east"). */
function direction(from: Tile, to: Tile): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const ns = dy < -Math.abs(dx) / 2 ? 'north' : dy > Math.abs(dx) / 2 ? 'south' : '';
  const ew = dx > Math.abs(dy) / 2 ? 'east' : dx < -Math.abs(dy) / 2 ? 'west' : '';
  return ns && ew ? `${ns}-${ew}` : ns || ew || 'nearby';
}

export function guardsOnDuty(world: World, realm: Realm): Villager[] {
  return villagersOf(world, realm.id).filter((v) => v.job?.kind === 'guard' && v.sick === 0 && !v.striking);
}

/** Defence against a raid: guards on duty plus defensive buildings. */
export function defenceOf(world: World, realm: Realm): { total: number; guards: number; buildings: number; warned: boolean } {
  const guards = guardsOnDuty(world, realm).length;
  let buildings = 0;
  let warned = false;
  for (const b of buildingsOf(world, realm.id)) {
    if (!b.built) continue;
    const def = world.config.buildings[b.type]!;
    buildings += def.defence;
    if (def.earlyWarning) warned = true;
  }
  return { total: guards * world.config.monsters.guardPower + buildings, guards, buildings, warned };
}

export function raidStrength(world: World, den: Den): number {
  const cfg = world.config.monsters;
  const realm = getRealm(world, den.realmId);
  const age = realm ? dayNumber(world) - realm.founded : 0;
  return cfg.raidBase + den.threat + Math.max(0, age) * cfg.perVillageDay;
}

export function denStrength(world: World, den: Den): number {
  return world.config.monsters.denBase + den.threat * world.config.monsters.denPerThreat;
}

/** Damage a building: it stops working until builders repair it. Never the hut. */
export function damageBuilding(world: World, b: Building, cause: string): void {
  if (b.type === 'hut' || !b.built) return;
  const def = world.config.buildings[b.type]!;
  b.built = false;
  b.damaged = cause;
  b.workNeeded = Math.max(1, Math.round(def.buildDays * world.config.time.ticksPerDay));
  b.workDone = Math.round(b.workNeeded * (1 - world.config.monsters.repairShare));
  // Repairs come before new building sites.
  b.placedAt = -1;
  b.status = 'waiting';
  b.statusReason = `Damaged by ${cause}: waiting for builders to repair it.`;
}

function addDrops(world: World, realm: Realm, den: Den, points: number): string {
  const drops = world.config.monsters.kinds[den.kind]?.drops ?? {};
  const got: string[] = [];
  for (const [r, per] of Object.entries(drops)) {
    const n = Math.floor(points * per);
    if (n <= 0) continue;
    addStock(world, realm, r, n);
    got.push(`${n} ${world.config.resources[r]?.name.toLowerCase() ?? r}`);
  }
  return got.length ? ` Took ${got.join(' and ')}.` : '';
}

/** Send villagers near the trouble running home (they go back to work afterwards). */
function flee(world: World, realm: Realm, at: Tile): void {
  const r = world.config.monsters.fleeRadius;
  const home = hutOf(world, realm);
  for (const v of villagersOf(world, realm.id)) {
    if (distance(v, at) > r || v.state === 'resting' || v.state === 'toRest') continue;
    v.job = null;
    v.progress = 0;
    v.batchPaid = false;
    v.moveTicks = 0;
    v.path = findPath(world, v, home) ?? [];
    v.state = 'toStore';
  }
}

function discover(world: World, den: Den, realm: Realm, how: string): void {
  if (den.discoveredBy.includes(realm.id)) return;
  den.discoveredBy.push(realm.id);
  const hut = hutOf(world, realm);
  log(world, realm.id, 'den', `${how} a ${denName(world, den)} to the ${direction(hut, den)} (threat ${den.threat.toFixed(0)}). Its ${world.config.monsters.kinds[den.kind]?.monsters.toLowerCase()} will raid you; guards can clear it.`, { x: den.x, y: den.y });
}

/** Villagers who wander close to a den find it. Checked a few times a day. */
export function discoverDens(world: World): void {
  const r = world.config.monsters.discoverRadius;
  for (const den of world.dens) {
    for (const realm of world.realms) {
      if (den.discoveredBy.includes(realm.id)) continue;
      if (world.villagers.some((v) => v.realmId === realm.id && Math.abs(v.x - den.x) <= r && Math.abs(v.y - den.y) <= r && distance(v, den) <= r)) {
        discover(world, den, realm, 'Villagers found');
      }
    }
  }
}

/** Daily: dens grow bolder; due dens raid. */
export function monstersEndOfDay(world: World): void {
  const cfg = world.config.monsters;
  const day = dayNumber(world);
  world.incidents = world.incidents.filter((i) => world.tick - i.tick < world.config.time.ticksPerDay);
  for (const den of world.dens) {
    if (day < den.quietUntil) continue;
    den.threat = Math.min(cfg.maxThreat, den.threat + cfg.threatPerDay);
    if (day >= den.nextRaidDay) {
      raid(world, den);
      den.nextRaidDay = day + cfg.raidEvery + randomInt(world, 0, cfg.raidJitter);
    }
  }
}

export function raid(world: World, den: Den): void {
  const realm = getRealm(world, den.realmId);
  if (!realm) return;
  const cfg = world.config.monsters;
  const kind = cfg.kinds[den.kind]!;
  const strength = raidStrength(world, den);
  const defence = defenceOf(world, realm);
  // They come for the nearest buildings.
  const targets = buildingsOf(world, realm.id)
    .filter((b) => b.type !== 'hut')
    .sort((a, b) => distance(a, den) - distance(b, den) || a.id - b.id);
  const target: Tile = targets[0] ?? hutOf(world, realm);
  world.incidents.push({ kind: 'raid', realmId: realm.id, x: target.x, y: target.y, tick: world.tick });
  if (!den.discoveredBy.includes(realm.id)) discover(world, den, realm, 'Tracks after the raid lead to');
  flee(world, realm, target);
  const where = targets[0] ? ` near the ${buildingName(world, targets[0].type)}` : '';
  const vs = `strength ${strength.toFixed(0)} against your defence ${defence.total.toFixed(0)} (${defence.guards} guards${defence.buildings ? `, towers +${defence.buildings}` : ''})`;
  if (defence.total >= strength) {
    den.threat = Math.max(0, den.threat * 0.8);
    const drops = addDrops(world, realm, den, strength);
    log(world, realm.id, 'raid', `${kind.monsters} from the ${denName(world, den)} attacked${where} and were driven off: ${vs}.${drops}`, target);
    return;
  }
  const margin = strength - defence.total;
  const warnFactor = defence.warned ? cfg.warnedLossFactor : 1;
  // Stolen and spoiled stores
  const share = Math.min(cfg.maxSteal, margin * cfg.stealPerPoint) * warnFactor;
  for (const r of Object.keys(realm.stock)) {
    const cls = world.config.resources[r]?.storage;
    if (cls === 'food' || cls === 'goods') realm.stock[r] = (realm.stock[r] ?? 0) * (1 - share);
  }
  // Damaged buildings
  const nDamage = Math.min(cfg.maxDamage, Math.floor(margin / cfg.damagePerPoints));
  const damaged = targets.filter((b) => b.built).slice(0, nDamage);
  for (const b of damaged) damageBuilding(world, b, 'a monster raid');
  // Deaths: those caught nearest the attack.
  const people = villagersOf(world, realm.id);
  const nDeaths = Math.min(cfg.maxDeaths, Math.floor(people.length * cfg.maxDeathShare), Math.floor((margin / cfg.deathPerPoints) * warnFactor));
  const victims = people.sort((a, b) => distance(a, target) - distance(b, target) || a.id - b.id).slice(0, Math.max(0, nDeaths));
  const ids = new Set(victims.map((v) => v.id));
  world.villagers = world.villagers.filter((v) => !ids.has(v.id));
  realm.deaths += victims.length;
  realm.grievance += world.config.unrest.perDeath * victims.length + 3;
  const drops = defence.total > 0 ? addDrops(world, realm, den, defence.total / 2) : '';
  const losses = [`${Math.round(share * 100)}% of stores lost`, damaged.length ? `${damaged.map((b) => buildingName(world, b.type)).join(' and ')} damaged` : '', victims.length ? `${victims.length} killed` : 'nobody killed'].filter(Boolean).join(', ');
  const advice = defence.warned ? 'More guards would help; clearing the den stops the raids.' : 'More guards or a Watchtower would help; clearing the den stops the raids.';
  log(world, realm.id, 'raid', `${kind.monsters} from the ${denName(world, den)} raided${where}! ${vs[0]!.toUpperCase()}${vs.slice(1)}: ${losses}.${drops} ${advice}`, target);
}

/** Send the guards on duty to clear a den. Returns an error, or null (the outcome is logged). */
export function clearDen(world: World, realm: Realm, denId: number): string | null {
  const cfg = world.config.monsters;
  const den = world.dens.find((d) => d.id === denId);
  if (!den || !den.discoveredBy.includes(realm.id)) return 'You do not know of that den.';
  const day = dayNumber(world);
  if (day < den.quietUntil) return 'That den was cleared recently and is empty.';
  const guards = guardsOnDuty(world, realm);
  if (guards.length === 0) return 'You have no guards on duty. Raise the Guard priority first.';
  if (!shouldWarn(world, realm, `clear-${den.id}`, 1)) return 'Your guards already went out today.';
  const power = guards.length * cfg.guardPower;
  const strength = denStrength(world, den);
  if (power >= strength) {
    const drops = addDrops(world, realm, den, strength * 1.5);
    den.threat = 0;
    den.quietUntil = day + cfg.quietDays;
    den.nextRaidDay = Math.max(den.nextRaidDay, den.quietUntil + randomInt(world, 0, cfg.raidJitter));
    realm.grievance -= 3;
    log(world, realm.id, 'den', `Your ${guards.length} guards (power ${power}) cleared the ${denName(world, den)} (strength ${strength.toFixed(0)}). No raids from it for ${cfg.quietDays} days.${drops}`, den);
    return null;
  }
  const hurt = Math.min(guards.length, Math.floor((strength - power) / cfg.hurtPerPoints) + 1);
  for (const g of guards.slice(0, hurt)) g.sick = Math.max(g.sick, 3);
  den.threat = Math.min(cfg.maxThreat, den.threat + 1);
  log(world, realm.id, 'den', `Your ${guards.length} guards (power ${power}) attacked the ${denName(world, den)} but it was too strong (${strength.toFixed(0)}). ${hurt} came back hurt. Send more guards.`, den);
  return null;
}
