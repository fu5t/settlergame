// Living camps: every den has occupants you can see, each with a role and a daily routine. Pups and guards
// stay home, hunters or a patrol walk the camp's loop at their hours, everyone sleeps at theirs. The den's
// defenders are the occupants at home when you attack (out-goers close enough come back); raiders are
// occupants really walking out. Camps grow back over the days, move farther away when beaten often, and
// bandit camps turn up near bigger villages and rob trader carts on the roads.
//
// No draws from the world's random stream: names, routes and new camp spots come from a hash of the seed,
// and where an occupant stands is worked out from its role, the hour and the route (campSpot).
import type { DenBattle as Battle, Camp, CampRole, Den, Occupant, Realm, Tile } from '@game/shared';
import type { DenCampKind } from './configTypes';
import { truceActive } from './campOptions';
import { dayNumber } from './economy';
import { log } from './log';
import { distance, isWalkable, tilesWithin } from './map';
import { denLabel, denName, denStrength, directionFrom, fitsTerrain, monstersName } from './monsters';
import { routeFor } from './roads';
import { meetVillagers } from './encounters';
import { getRealm, hutOf, villagersOf, type World } from './world';

function hash(seed: number, a: number, b: number, salt: string): number {
  let h = 2166136261 ^ Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(a + 7, 0xc2b2ae35) ^ Math.imul(b + 13, 0x85ebca6b);
  for (let i = 0; i < salt.length; i++) h = Math.imul(h ^ salt.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export type CampState = 'home' | 'sleep' | 'out' | 'away';
export interface CampSpot {
  x: number;
  y: number;
  state: CampState;
}

export const isOutRole = (role: CampRole): boolean => role === 'hunter' || role === 'patrol';

export function campKind(world: World, den: Den): DenCampKind | undefined {
  return world.config.monsters.kinds[den.kind]?.camp;
}

/** True when hour h is within [from, to) (wrapping past midnight when from > to). */
export function inHours(h: number, from: number, to: number): boolean {
  return from <= to ? h >= from && h < to : h >= from || h < to;
}

export function hourOf(world: World, tick: number): number {
  const tpd = world.config.time.ticksPerDay;
  return Math.floor(((((tick % tpd) + tpd) % tpd) / tpd) * 24);
}

/** How many live at the den: the same headcount its fight used to have (grows with threat). */
export function campSize(world: World, den: Den): number {
  const b = world.config.squads.battle;
  return Math.max(2, Math.min(b.maxFoes, Math.round(denStrength(world, den) / b.foePower)));
}

/** Where an occupant is at this tick, and what it is doing. Pure: the same den and tick always give the same answer. */
export function campSpot(world: World, den: Den, occ: Occupant, tick: number): CampSpot {
  const camp = den.camp;
  const at = { x: den.x, y: den.y };
  if (!camp) return { ...at, state: 'home' };
  if (camp.away?.ids.includes(occ.id)) return { ...at, state: 'away' };
  const slot = Math.max(0, camp.occupants.indexOf(occ));
  const home = camp.spots.length ? camp.spots[slot % camp.spots.length]! : at;
  const kind = campKind(world, den);
  if (!kind) return { ...home, state: 'home' };
  const h = hourOf(world, tick);
  if (isOutRole(occ.role) && camp.route.length > 1 && !(camp.calmUntil && tick < camp.calmUntil) && inHours(h, kind.outFrom, kind.outTo)) {
    const tpd = world.config.time.ticksPerDay;
    const fromTick = Math.round((kind.outFrom / 24) * tpd);
    const since = (((tick - fromTick) % tpd) + tpd) % tpd;
    // They walk the loop together, each a step behind the one before.
    const rank = camp.occupants.filter((o) => o.role === occ.role).indexOf(occ);
    const step = Math.floor(since / world.config.monsters.camps.ticksPerTile) - rank;
    if (step < 0) return { ...home, state: 'home' };
    const t = camp.route[step % camp.route.length]!;
    return { x: t.x, y: t.y, state: 'out' };
  }
  return { ...home, state: inHours(h, kind.sleepFrom, kind.sleepTo) ? 'sleep' : 'home' };
}

/** Walkable spots around a place, nearest first. */
function spotsNear(world: World, at: Tile, n: number): Tile[] {
  const spots: Tile[] = [];
  for (let r = 0; r <= 4 && spots.length < n; r++) {
    for (let dy = -r; dy <= r && spots.length < n; dy++) {
      for (let dx = -r; dx <= r && spots.length < n; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (isWalkable(world, at.x + dx, at.y + dy)) spots.push({ x: at.x + dx, y: at.y + dy });
      }
    }
  }
  return spots;
}

/** The loop out-goers walk: out toward the village first, round three more points, and back. */
function makeRoute(world: World, den: Den, kind: DenCampKind): Tile[] {
  const realm = getRealm(world, den.realmId);
  const hut = realm ? hutOf(world, realm) : { x: den.x, y: den.y };
  const start = spotsNear(world, den, 1)[0];
  if (!start) return [];
  const toward = Math.atan2(hut.y - den.y, hut.x - den.x);
  const turn = hash(world.seed, den.id, 0, 'turn') < 0.5 ? 1 : -1;
  const points: Tile[] = [];
  for (let i = 0; i < 4; i++) {
    const a = toward + turn * i * (Math.PI / 2) + (hash(world.seed, den.id, i, 'wob') - 0.5) * 0.6;
    const p = { x: Math.round(den.x + Math.cos(a) * kind.radius), y: Math.round(den.y + Math.sin(a) * kind.radius) };
    const open = spotsNear(world, p, 1)[0];
    if (open && distance(open, den) >= 2) points.push(open);
  }
  const route: Tile[] = [start];
  let from = start;
  for (const p of [...points, start]) {
    const leg = routeFor(world, from, p);
    if (!leg || leg.length > kind.radius * 4) continue;
    route.push(...leg);
    from = leg[leg.length - 1] ?? from;
    if (route.length > kind.radius * 16) break;
  }
  if (from.x !== start.x || from.y !== start.y) {
    const back = routeFor(world, from, start);
    if (!back) return [start];
    route.push(...back);
  }
  return route;
}

/** The role a new occupant takes: the one furthest below its share (the first one is always a home role). */
function nextRole(kind: DenCampKind, camp: Camp, n: number): CampRole {
  if (!camp.occupants.length && kind.home[0]) return kind.home[0].role;
  const homeShare = kind.home.reduce((a, r) => a + r.share, 0);
  const roles: { role: CampRole; share: number }[] = [...kind.home, { role: kind.outRole, share: Math.max(0, 1 - homeShare) }];
  let best = roles[roles.length - 1]!;
  let need = -Infinity;
  for (const r of roles) {
    const d = r.share * n - camp.occupants.filter((o) => o.role === r.role).length;
    if (d > need + 1e-9) {
      need = d;
      best = r;
    }
  }
  return best.role;
}

function addOccupant(world: World, den: Den, camp: Camp, kind: DenCampKind, n: number): Occupant {
  const id = camp.nextId++;
  const names = kind.names.length ? kind.names : [monstersName(world, den)];
  const name = names[Math.floor(hash(world.seed, den.id, id, 'name') * names.length)]!;
  const occ: Occupant = { id, name, role: nextRole(kind, camp, n) };
  camp.occupants.push(occ);
  return occ;
}

/** Give a den its camp (new dens, and dens from older saves), filled to its size. */
export function ensureCamp(world: World, den: Den): Camp | null {
  if (den.camp) return den.camp;
  const kind = campKind(world, den);
  if (!kind) return null;
  const camp: Camp = { occupants: [], spots: [], route: [], nextId: 1, pressed: 0, away: null };
  den.camp = camp;
  layOut(world, den, kind, camp);
  const n = campSize(world, den);
  while (camp.occupants.length < n) addOccupant(world, den, camp, kind, n);
  return camp;
}

function layOut(world: World, den: Den, kind: DenCampKind, camp: Camp): void {
  camp.spots = spotsNear(world, den, world.config.squads.battle.maxFoes + 4);
  camp.route = makeRoute(world, den, kind);
}

/** The den's fighters when it is attacked: those at home where they stand, and out-goers close enough to come back. */
export function campDefenders(world: World, den: Den): { occ: Occupant; at: Tile }[] {
  const camp = den.camp;
  if (!camp || camp.away) return [];
  const range = world.config.monsters.camps.hearRange;
  const out: { occ: Occupant; at: Tile; d: number }[] = [];
  const home: Occupant[] = [];
  for (const o of camp.occupants) {
    const s = campSpot(world, den, o, world.tick);
    if (s.state === 'out') out.push({ occ: o, at: { x: s.x, y: s.y }, d: distance(s, den) });
    else home.push(o);
  }
  out.sort((a, b) => a.d - b.d || a.occ.id - b.occ.id);
  const spots = spotsNear(world, den, home.length);
  const res = home.map((occ, i) => ({ occ, at: spots[i] ?? { x: den.x, y: den.y } }));
  for (const o of out) if (o.d <= range || res.length === 0) res.push({ occ: o.occ, at: o.at });
  return res;
}

/** A den fight or raid began: these occupants are away in it until it ends. */
export function campAway(den: Den, battle: Battle): void {
  const ids = battle.foes.flatMap((f) => (f.occ !== undefined ? [f.occ] : []));
  if (den.camp && ids.length) den.camp.away = { battle: battle.id, ids };
}

/** Raiders leave the den: out-goers first, then the rest, always leaving one at home. */
export function campRaiders(world: World, den: Den, battle: Battle): void {
  const camp = den.camp;
  if (!camp || camp.away) return;
  const pool = [...camp.occupants].sort((a, b) => Number(isOutRole(b.role)) - Number(isOutRole(a.role)) || a.id - b.id).slice(0, Math.max(0, camp.occupants.length - 1));
  battle.foes.forEach((f, i) => {
    const o = pool[i];
    if (o) f.occ = o.id;
  });
  campAway(den, battle);
}

/** The camp was beaten in a fight at the den: pressed often enough, it moves farther away. */
export function campBeaten(world: World, den: Den, realm: Realm): void {
  const camp = den.camp;
  const cfg = world.config.monsters.camps;
  if (!camp || cfg.moveAfter <= 0) return;
  camp.pressed += 1;
  if (camp.pressed < cfg.moveAfter) return;
  const hut = hutOf(world, realm);
  const far = distance(den, hut) + cfg.moveFarther;
  const terrain = world.config.monsters.kinds[den.kind]?.terrain ?? 'grass';
  const spots = tilesWithin(world, hut.x, hut.y, far + 4).filter(
    (t) => distance(t, hut) >= far && fitsTerrain(world, t, terrain) && world.dens.every((d) => d === den || distance(d, t) >= 6) && !world.buildings.some((b) => distance(b, t) < 4),
  );
  if (!spots.length) return;
  const to = spots[Math.floor(hash(world.seed, den.id, dayNumber(world), 'move') * spots.length)]!;
  const was = denLabel(world, den);
  den.x = to.x;
  den.y = to.y;
  den.discoveredBy = [];
  den.raidAt = null;
  camp.pressed = 0;
  camp.away = null;
  layOut(world, den, world.config.monsters.kinds[den.kind]!.camp, camp);
  log(world, realm.id, 'raid', `The ${monstersName(world, den).toLowerCase()} of ${was} have had enough: they moved their camp farther off to the ${directionFrom(hut, den)}. It will have to be found again.`);
}

/** Occupants killed in a fight at the den or on a raid leave the camp for good. */
export function campFallen(den: Den, ids: number[]): void {
  const camp = den.camp;
  if (!camp || !ids.length) return;
  camp.occupants = camp.occupants.filter((o) => !ids.includes(o.id));
  if (camp.away) camp.away.ids = camp.away.ids.filter((id) => !ids.includes(id));
}

/** Each tick: occupants come home once their fight is over (survivors, and those who fled). Every few ticks: bandits out on the road rob trader carts. */
export function updateCamps(world: World): void {
  const rob = world.tick % 10 === 0;
  for (const den of world.dens) {
    const camp = den.camp;
    if (!camp) {
      if (rob && !den.cleared) ensureCamp(world, den);
      continue;
    }
    if (camp.away) {
      const b = (world.battles ?? []).find((x) => x.id === camp.away!.battle);
      if (!b || !b.foes.some((f) => f.occ !== undefined) || !camp.away.ids.length) camp.away = null;
    }
    const kind = campKind(world, den);
    if (rob && !den.cleared && kind && kind.robRange > 0 && !truceActive(world, den, den.realmId)) robCarts(world, den, camp, kind);
    if (kind && !den.cleared && !truceActive(world, den, den.realmId)) meetVillagers(world, den, camp);
  }
}

function robCarts(world: World, den: Den, camp: Camp, kind: DenCampKind): void {
  const carts = (world.visitors ?? []).filter((v) => v.kind === 'trader' && v.realmId === den.realmId && !v.leaving && v.until === null);
  if (!carts.length) return;
  for (const o of camp.occupants) {
    const s = campSpot(world, den, o, world.tick);
    if (s.state !== 'out') continue;
    const cart = carts.find((v) => distance(v, s) <= kind.robRange);
    if (!cart) continue;
    const realm = getRealm(world, den.realmId);
    cart.leaving = true;
    cart.path = routeFor(world, cart, { x: cart.fromX, y: cart.fromY }) ?? [];
    cart.moveTicks = 0;
    if (realm) delete realm.traderGear;
    den.threat = Math.min(world.config.monsters.maxThreat, den.threat + world.config.monsters.camps.robThreat);
    world.incidents.push({ kind: 'loot', realmId: den.realmId, x: cart.x, y: cart.y, tick: world.tick, text: 'Robbed!' });
    if (realm) log(world, realm.id, 'raid', `${monstersName(world, den)} from ${denLabel(world, den)} robbed the trader's cart on the road; it turned back. Clear the camp to keep the roads safe.`, { x: cart.x, y: cart.y });
    return;
  }
}

/** Daily: camps grow back toward their size (or thin out), and bandits set up near villages worth robbing. */
export function campsEndOfDay(world: World): void {
  const cfg = world.config.monsters;
  const day = dayNumber(world);
  for (const den of world.dens) {
    if (den.cleared) continue;
    const camp = ensureCamp(world, den);
    const kind = campKind(world, den);
    if (!camp || !kind || camp.away) continue;
    const n = campSize(world, den);
    if (camp.occupants.length > n) camp.occupants.splice(n);
    else if (camp.occupants.length < n && day % Math.max(1, cfg.camps.growDays) === 0) addOccupant(world, den, camp, kind, n);
  }
  for (const [k, kind] of Object.entries(cfg.kinds)) {
    if (!kind.arrives || day < kind.arrives.day) continue;
    for (const realm of world.realms) {
      if (world.dens.some((d) => d.realmId === realm.id && d.kind === k)) continue;
      if (villagersOf(world, realm.id).length < kind.arrives.minPop) continue;
      arrive(world, realm, k, day);
    }
  }
}

function arrive(world: World, realm: Realm, kind: string, day: number): void {
  const cfg = world.config.monsters;
  const hut = hutOf(world, realm);
  const otherHuts = world.realms.filter((r) => r.id !== realm.id).map((r) => hutOf(world, r));
  const spots = tilesWithin(world, hut.x, hut.y, cfg.maxDistance).filter(
    (t) =>
      distance(t, hut) >= cfg.minDistance &&
      fitsTerrain(world, t, cfg.kinds[kind]!.terrain) &&
      otherHuts.every((o) => distance(o, t) >= cfg.minDistance) &&
      world.dens.every((d) => distance(d, t) >= 6) &&
      !world.buildings.some((b) => distance(b, t) < 4),
  );
  if (!spots.length) return;
  const at = spots[Math.floor(hash(world.seed, realm.id, day, kind) * spots.length)]!;
  const den: Den = { id: world.nextId++, kind, x: at.x, y: at.y, realmId: realm.id, threat: 1, discoveredBy: [], nextRaidDay: day + cfg.raidEvery, quietUntil: 0, warnedFor: -1, lastRaidDay: -1, raidAt: null, tier: 1 };
  world.dens.push(den);
  ensureCamp(world, den);
  log(world, realm.id, 'raid', `Travellers speak of ${monstersName(world, den).toLowerCase()} setting up a ${denName(world, den).toLowerCase()} somewhere to the ${directionFrom(hut, den)}. They will rob carts on the roads and, in time, come for your stores.`);
}

/** For the den card: "2 pups and 1 guard at home, 4 hunters out hunting". */
export function campSummary(world: World, den: Den): string {
  const camp = den.camp;
  const kind = campKind(world, den);
  if (!camp || !kind) return '';
  const counts = { home: new Map<CampRole, number>(), out: 0, sleep: 0, away: 0 };
  for (const o of camp.occupants) {
    const s = campSpot(world, den, o, world.tick);
    if (s.state === 'out') counts.out++;
    else if (s.state === 'away') counts.away++;
    else {
      counts.home.set(o.role, (counts.home.get(o.role) ?? 0) + 1);
      if (s.state === 'sleep') counts.sleep++;
    }
  }
  const word: Record<CampRole, [string, string]> = { young: ['pup', 'pups'], guard: ['guard', 'guards'], sentry: ['sentry', 'sentries'], chief: ['chief', 'chiefs'], hunter: ['hunter', 'hunters'], patrol: ['on patrol', 'on patrol'] };
  const part = (n: number, r: CampRole) => (r === 'patrol' ? `${n} of the patrol` : `${n} ${word[r][n === 1 ? 0 : 1]}`);
  const home = [...counts.home].map(([r, n]) => part(n, r)).join(', ');
  const bits = [`${camp.occupants.length} live here`];
  if (home) bits.push(`${home} at the camp${counts.sleep ? ' (sleeping)' : ''}`);
  if (counts.out) bits.push(`${counts.out} ${kind.outText}`);
  if (counts.away) bits.push(`${counts.away} away fighting`);
  return bits.join('; ');
}
