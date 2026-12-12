// Monsters: dens near each realm, warnings, raids that walk in from the den,
// fights shown over time, and squads sent to clear dens.
// Every outcome is plain arithmetic on numbers from the config, settled the
// moment a fight starts: no dice, so the same world always plays out the same way.
import { allyHelp } from './alliance';
import type { Building, Den, Fight, Monster, Realm, Tile, Villager } from '@game/shared';
import { Terrain } from '@game/shared';
import { addStock, dayNumber, shouldWarn } from './economy';
import { log } from './log';
import { distance, isShore, terrainAt, tilesWithin } from './map';
import { routeFor } from './roads';
import { randomInt } from './rng';
import { freeSquad, isFit, isSoldier, orderSquad, postOf, redirect, soldierPower, squadMembers, squadPower, woundSoldiers } from './squads';
import { buildingName } from './status';
import { buildingsOf, getRealm, hutOf, villagersOf, type World } from './world';
import { removePeople } from './workforce';
import { growthDefence } from './growth';
import { tierOf } from './caves';
import { raidMeeters, startLiveRaid } from './raids';
import { tick as liveStep } from './tick';

const TERRAIN = { grass: Terrain.Grass, forest: Terrain.Forest, rock: Terrain.Rock, water: Terrain.Water } as const;

export function fitsTerrain(world: World, t: Tile, terrain: keyof typeof TERRAIN | 'shore'): boolean {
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
      const spots = ring.filter((t) => fitsTerrain(world, t, cfg.kinds[kind]!.terrain) && world.dens.every((d) => distance(d, t) >= 6));
      if (spots.length === 0) continue;
      const spot = spots[randomInt(world, 0, spots.length - 1)]!;
      world.dens.push({ id: world.nextId++, kind, x: spot.x, y: spot.y, realmId: realm.id, threat: 1, discoveredBy: [], nextRaidDay: day + cfg.firstRaidDay + i * cfg.staggerDays, quietUntil: 0, warnedFor: -1, lastRaidDay: -1, raidAt: null, tier: cfg.startTiers[i] ?? 1 });
      k++;
      break;
    }
  }
}

export function denName(world: World, den: Den): string {
  return world.config.monsters.kinds[den.kind]?.name ?? den.kind;
}

export function monstersName(world: World, den: Den): string {
  return world.config.monsters.kinds[den.kind]?.monsters ?? 'Monsters';
}

/** Rough direction ("north-east"), for log lines. */
export function directionFrom(from: Tile, to: Tile): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const ns = dy < -Math.abs(dx) / 2 ? 'north' : dy > Math.abs(dx) / 2 ? 'south' : '';
  const ew = dx > Math.abs(dy) / 2 ? 'east' : dx < -Math.abs(dy) / 2 ? 'west' : '';
  return ns && ew ? `${ns}-${ew}` : ns || ew || 'nearby';
}

/** "the east Wolf den": how log lines name a den. */
export function denLabel(world: World, den: Den): string {
  const realm = getRealm(world, den.realmId);
  const dir = realm ? directionFrom(hutOf(world, realm), den) : '';
  return `the ${dir && dir !== 'nearby' ? `${dir} ` : ''}${denName(world, den)}`;
}

/** Soldiers of a realm who can fight right now. */
export function guardsOnDuty(world: World, realm: Realm): Villager[] {
  return villagersOf(world, realm.id).filter((v) => isSoldier(world, v) && isFit(world, v) && v.sick === 0);
}

/** Defence of the whole realm (soldiers anywhere plus defensive buildings): a rough figure for the den panel and bots. */
export function defenceOf(world: World, realm: Realm): { total: number; guards: number; buildings: number; warned: boolean } {
  const soldiers = guardsOnDuty(world, realm);
  let buildings = 0;
  let warned = false;
  for (const b of buildingsOf(world, realm.id)) {
    if (!b.built) continue;
    const def = world.config.buildings[b.type]!;
    buildings += def.defence;
    if (def.earlyWarning) warned = true;
  }
  const power = soldiers.reduce((s, v) => s + soldierPower(world, v), 0);
  return { total: Math.round((power + buildings) * 10) / 10, guards: soldiers.length, buildings, warned };
}

/** Defence at one spot: soldiers standing within defendRadius, plus defensive buildings within guardRadius. */
export function defenceAt(world: World, realm: Realm, at: Tile): { total: number; guards: number; buildings: number; warned: boolean; soldiers: Villager[] } {
  const cfg = world.config;
  const near = new Set(realm.squads.filter((s) => distance(s, at) <= cfg.squads.defendRadius).map((s) => s.id));
  const soldiers = guardsOnDuty(world, realm).filter((v) => v.squadId !== null && near.has(v.squadId));
  let buildings = 0;
  let warned = false;
  for (const b of buildingsOf(world, realm.id)) {
    if (!b.built) continue;
    const def = cfg.buildings[b.type]!;
    if (def.earlyWarning) warned = true;
    if (def.defence > 0 && distance(b, at) <= cfg.squads.guardRadius) buildings += def.defence;
  }
  const power = soldiers.reduce((s, v) => s + soldierPower(world, v), 0);
  buildings += growthDefence(world, realm);
  return { total: Math.round((power + buildings) * 10) / 10, guards: soldiers.length, buildings, warned, soldiers };
}

export function raidStrength(world: World, den: Den): number {
  const cfg = world.config.monsters;
  const realm = getRealm(world, den.realmId);
  const age = realm ? dayNumber(world) - realm.founded : 0;
  return (cfg.raidBase + den.threat + Math.max(0, age) * cfg.perVillageDay) * tierOf(world, den).raidMult;
}

export function denStrength(world: World, den: Den): number {
  return world.config.monsters.denBase + den.threat * world.config.monsters.denPerThreat;
}

/** Low / Medium / High / Severe, by the strength of the next raid. */
export function threatLevel(world: World, den: Den): string {
  const s = raidStrength(world, den);
  return world.config.monsters.threatLevels.find((l) => s < l.below)?.name ?? 'Severe';
}

/** Soldiers needed to clear the den (at base power). */
export function soldiersNeeded(world: World, den: Den): number {
  return Math.ceil(denStrength(world, den) / world.config.monsters.guardPower);
}

/** Damage a building: it stops working until builders repair it. Never the hut. */
export function damageBuilding(world: World, b: Building, cause: string): void {
  if (b.type === 'hut' || b.type === 'road' || !b.built) return;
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

/** Give a den's drops for `points` of strength. Returns a log sentence and a short floating label. */
export function dropsText(world: World, realm: Realm, den: Den, points: number): { text: string; short: string } {
  const drops = world.config.monsters.kinds[den.kind]?.drops ?? {};
  const got: string[] = [];
  for (const [r, per] of Object.entries(drops)) {
    const n = Math.floor(points * per);
    if (n <= 0) continue;
    addStock(world, realm, r, n);
    got.push(`${n} ${world.config.resources[r]?.name.toLowerCase() ?? r}`);
  }
  return got.length ? { text: ` Took ${got.join(' and ')}.`, short: `+${got.join(', +')}` } : { text: '', short: '' };
}

/** Send villagers near the trouble running home (they go back to work afterwards). Soldiers stand. */
export function flee(world: World, realm: Realm, at: Tile): void {
  const r = world.config.monsters.fleeRadius;
  const home = hutOf(world, realm);
  for (const v of villagersOf(world, realm.id)) {
    if (isSoldier(world, v) || distance(v, at) > r || v.state === 'resting' || v.state === 'toRest') continue;
    v.job = null;
    v.progress = 0;
    v.batchPaid = false;
    v.moveTicks = 0;
    v.path = routeFor(world, v, home) ?? [];
    v.state = 'toStore';
  }
}

/** A realm learns where a den is. */
export function discoverDen(world: World, den: Den, realm: Realm, how: string): void {
  if (den.discoveredBy.includes(realm.id)) return;
  den.discoveredBy.push(realm.id);
  const hut = hutOf(world, realm);
  const mine = den.realmId === realm.id;
  log(world, realm.id, 'den', `${how} a ${denName(world, den)} to the ${directionFrom(hut, den)} (threat ${threatLevel(world, den)}).${mine ? ` Its ${monstersName(world, den).toLowerCase()} will raid you; a squad can clear it.` : ''}`, { x: den.x, y: den.y, denId: den.id });
  if (mine && shouldWarn(world, realm, 'den-hint', 1e9)) {
    log(world, realm.id, 'den', 'Tip: a den only hurts you through its raids. You get a warning about 3 days before each raid. Put soldiers near what it will hit, or send a squad to clear the den.', { x: den.x, y: den.y, denId: den.id });
  }
}

/** Villagers who wander close to a den find it. Checked a few times a day. */
export function discoverDens(world: World): void {
  const r = world.config.monsters.discoverRadius;
  for (const den of world.dens) {
    for (const realm of world.realms) {
      if (den.discoveredBy.includes(realm.id)) continue;
      if (world.villagers.some((v) => v.realmId === realm.id && Math.abs(v.x - den.x) <= r && Math.abs(v.y - den.y) <= r && distance(v, den) <= r)) {
        discoverDen(world, den, realm, 'Villagers found');
      }
    }
  }
}

/** What a raid goes for: gatherers working out in the open, else the outermost building, else the hut. */
export function raidTarget(world: World, den: Den, realm: Realm): { at: Tile; what: string; building: Building | null } {
  const hut = hutOf(world, realm);
  const exposed = villagersOf(world, realm.id)
    .filter((v) => v.job && v.job.buildingId === null && !isSoldier(world, v) && world.config.jobs[v.job.kind]?.gather && distance(v.job, hut) > 3)
    .sort((a, b) => distance(a.job!, den) - distance(b.job!, den) || a.id - b.id);
  const outer = buildingsOf(world, realm.id)
    .filter((b) => b.type !== 'hut' && b.type !== 'road')
    .sort((a, b) => distance(a, den) - distance(b, den) || a.id - b.id)[0];
  const g = exposed[0];
  if (g && (!outer || distance(g.job!, den) < distance(outer, den))) {
    return { at: { x: g.job!.x, y: g.job!.y }, what: `your ${world.config.jobs[g.job!.kind]!.name} workers out in the open`, building: null };
  }
  if (outer) return { at: { x: outer.x, y: outer.y }, what: `the ${buildingName(world, outer.type)}`, building: outer };
  return { at: { x: hut.x, y: hut.y }, what: 'the town hall', building: null };
}

/** Daily: dens grow bolder, warn ahead of raids, and due dens send their monsters out. */
export function monstersEndOfDay(world: World): void {
  const cfg = world.config.monsters;
  const day = dayNumber(world);
  world.incidents = world.incidents.filter((i) => world.tick - i.tick < world.config.time.ticksPerDay * (i.kind === 'warning' ? cfg.warnDays + 1 : 1));
  for (const den of world.dens) {
    if (day < den.quietUntil) continue;
    den.threat = Math.min(cfg.maxThreat, den.threat + cfg.threatPerDay);
    // The raid comes at the end of day nextRaidDay: warn warnDays before.
    if (den.warnedFor !== den.nextRaidDay && den.nextRaidDay - day <= cfg.warnDays && den.nextRaidDay > day) warn(world, den);
    if (day >= den.nextRaidDay) {
      if (den.warnedFor !== den.nextRaidDay) warn(world, den);
      launchRaid(world, den);
      den.lastRaidDay = day;
      den.nextRaidDay = day + cfg.raidEvery + randomInt(world, 0, cfg.raidJitter);
    }
  }
}

/** "Wolves gathering near the east den, raid likely in ~3 days", with a marker. */
function warn(world: World, den: Den): void {
  const realm = getRealm(world, den.realmId);
  den.warnedFor = den.nextRaidDay;
  if (!realm) return;
  const days = Math.max(1, den.nextRaidDay - dayNumber(world));
  const known = den.discoveredBy.includes(realm.id);
  const hut = hutOf(world, realm);
  // An unknown den is not given away: the marker sits between the village and it.
  const at = known ? { x: den.x, y: den.y } : { x: Math.round((hut.x + den.x) / 2), y: Math.round((hut.y + den.y) / 2) };
  const target = raidTarget(world, den, realm);
  // The raid's target is chosen now, so the warning is honest and soldiers can wait there.
  den.raidAt = { x: target.at.x, y: target.at.y, what: target.what };
  world.incidents.push({ kind: 'warning', realmId: realm.id, x: at.x, y: at.y, tick: world.tick, text: `Raid in ~${days}d`, denId: den.id });
  const what = monstersName(world, den);
  const where = known ? `near ${denLabel(world, den)}` : `to the ${directionFrom(hut, den)} (den not found yet)`;
  log(world, realm.id, 'raid', `Warning: ${what} gathering ${where}, raid likely in ~${days} day${days === 1 ? '' : 's'} (threat ${threatLevel(world, den)}). They will probably go for ${target.what}. Put a squad on Guard there or clear the den.`, known ? { x: den.x, y: den.y, denId: den.id } : at);
}

/** Monsters leave the den and walk toward their target. */
export function launchRaid(world: World, den: Den): void {
  const realm = getRealm(world, den.realmId);
  if (!realm) return;
  const cfg = world.config;
  const strength = raidStrength(world, den);
  const target = den.raidAt ? { at: { x: den.raidAt.x, y: den.raidAt.y }, what: den.raidAt.what } : raidTarget(world, den, realm);
  den.raidAt = null;
  world.incidents = world.incidents.filter((i) => !(i.kind === 'warning' && i.denId === den.id));
  const count = Math.max(1, Math.min(8, Math.round(strength / cfg.monsters.strengthPerMonster)));
  if (cfg.monsters.raid.live) {
    startLiveRaid(world, realm, den, target, strength, count);
    const meet = raidMeeters(world, realm, target.at);
    const eta = Math.max(1, Math.round((distance(den, target.at) * cfg.squads.battle.foeTicksPerTile * 24) / cfg.time.ticksPerDay));
    log(world, realm.id, 'raid', `${count} ${monstersName(world, den).toLowerCase()} are coming out of ${denLabel(world, den)}, heading for ${target.what} (about ${eta} ${eta === 1 ? 'hour' : 'hours'}).${meet.length ? ` ${meet.map((s) => s.name).join(' and ')} will go out to meet them.` : ' No squad is near enough to meet them: right-click the raiders with a squad selected.'}`, { x: den.x, y: den.y, denId: den.id });
    return;
  }
  const raidId = world.nextId++;
  const path = routeFor(world, den, target.at) ?? [];
  for (let i = 0; i < count; i++) {
    const m: Monster = { id: world.nextId++, kind: den.kind, denId: den.id, realmId: realm.id, x: den.x, y: den.y, path: path.map((t) => ({ ...t })), moveTicks: -i * 2, state: 'marching', raidId };
    world.monsters.push(m);
  }
  if (!den.discoveredBy.includes(realm.id)) discoverDen(world, den, realm, 'The raiders came out of');
  const eta = Math.max(1, Math.round((path.length * cfg.monsters.monsterTicksPerTile * 24) / cfg.time.ticksPerDay));
  // Squads on guard near the target go to meet the raid.
  const guards = realm.squads.filter((s) => s.order.kind === 'guard' && distance({ x: s.order.x, y: s.order.y }, target.at) <= cfg.squads.guardRadius);
  for (const s of guards) redirect(world, s, target.at);
  log(world, realm.id, 'raid', `${count} ${monstersName(world, den).toLowerCase()} are coming out of ${denLabel(world, den)}, heading for ${target.what} (about ${eta} ${eta === 1 ? 'hour' : 'hours'}).${guards.length ? ` ${guards.map((s) => s.name).join(' and ')} on guard ${guards.length === 1 ? 'is' : 'are'} moving to meet them.` : ''}`, { x: den.x, y: den.y, denId: den.id });
  if (path.length === 0) startRaidFight(world, realm, den, raidId, target.at);
}

/** The raid reaches its target: the outcome is settled now and shown over fightTicks. */
function startRaidFight(world: World, realm: Realm, den: Den, raidId: number, at: Tile): void {
  const strength = raidStrength(world, den);
  const d = defenceAt(world, realm, at);
  const help = allyHelp(world, realm);
  if (help.from.length) {
    d.total = Math.round((d.total + help.total) * 10) / 10;
    log(world, realm.id, 'raid', `Riders from ${help.from.join(' and ')} come to help (defence +${help.total}).`, { x: at.x, y: at.y });
  }
  flee(world, realm, at);
  const win = d.total >= strength;
  const fight: Fight = {
    id: world.nextId++,
    kind: 'raid',
    realmId: realm.id,
    x: at.x,
    y: at.y,
    start: world.tick,
    end: world.tick + world.config.monsters.fightTicks,
    attacker: [1, win ? 0 : Math.max(0.2, 1 - d.total / Math.max(1, strength))],
    defender: [1, win ? Math.max(0.25, 1 - (strength / Math.max(1, d.total)) * 0.5) : d.guards ? 0.15 : 0],
    squadId: null,
    squadIds: realm.squads.filter((s) => squadMembers(world, s).some((v) => d.soldiers.includes(v))).map((s) => s.id),
    denId: den.id,
    result: '',
    raid: { raidId, strength, defence: d.total, guards: d.guards, buildings: d.buildings, warned: d.warned, tx: at.x, ty: at.y },
    win,
  };
  world.fights.push(fight);
  world.incidents.push({ kind: 'raid', realmId: realm.id, x: at.x, y: at.y, tick: world.tick });
  for (const m of world.monsters) if (m.raidId === raidId) m.state = 'fighting';
  for (const s of realm.squads) if (fight.squadIds.includes(s.id)) s.state = 'fighting';
}

function endRaidFight(world: World, realm: Realm, fight: Fight): void {
  const r = fight.raid!;
  const den = world.dens.find((x) => x.id === fight.denId);
  const target: Tile = { x: r.tx, y: r.ty };
  const kindName = den ? monstersName(world, den) : 'Monsters';
  const from = den ? ` from ${denLabel(world, den)}` : '';
  const defenders = guardsOnDuty(world, realm).filter((v) => v.squadId !== null && fight.squadIds.includes(v.squadId));
  const vs = `strength ${r.strength.toFixed(0)} against defence ${r.defence.toFixed(0)} (${r.guards} soldier${r.guards === 1 ? '' : 's'} there${r.buildings ? `, towers +${r.buildings}` : ''})`;
  const raiders = world.monsters.filter((m) => m.raidId === r.raidId);
  let text: string;
  if (fight.win) {
    if (den) den.threat = Math.max(0, den.threat * 0.8);
    const fell = woundSoldiers(world, realm, defenders, world.config.squads.winHpLoss * Math.min(1, r.strength / Math.max(1, r.defence)) * defenders.length);
    const got = den ? dropsText(world, realm, den, r.strength) : { text: '', short: '' };
    if (got.short) world.incidents.push({ kind: 'loot', realmId: realm.id, x: target.x, y: target.y, tick: world.tick, text: got.short });
    world.monsters = world.monsters.filter((m) => m.raidId !== r.raidId);
    text = `${kindName}${from} were driven off: ${vs}.${fell ? ` ${fell} soldier${fell === 1 ? '' : 's'} fell.` : ''}${got.text}`;
  } else {
    const margin = r.strength - r.defence;
    woundSoldiers(world, realm, defenders, world.config.squads.loseHpLoss * Math.min(2, r.strength / Math.max(1, r.defence)) * defenders.length);
    const got = den && r.defence > 0 ? dropsText(world, realm, den, r.defence / 2) : { text: '', short: '' };
    const losses = plunder(world, realm, target, margin, r.warned);
    const advice = r.guards === 0 ? 'No soldiers were there: put a squad on Guard near your outer buildings, or clear the den.' : 'Send a bigger squad, or clear the den to stop the raids.';
    text = `${kindName}${from} raided! ${vs[0]!.toUpperCase()}${vs.slice(1)}: ${losses}.${got.text} ${advice}`;
    // Survivors go home to the den.
    for (const m of raiders) {
      m.state = 'returning';
      m.path = den ? (routeFor(world, m, den) ?? []) : [];
      m.moveTicks = 0;
    }
  }
  fight.result = text;
  log(world, realm.id, 'raid', text, den ? { x: target.x, y: target.y, denId: den.id } : target);
  // Squads that fought go back to what they were doing.
  for (const s of realm.squads) {
    if (!fight.squadIds.includes(s.id) || world.fights.some((f) => f !== fight && f.squadIds.includes(s.id))) continue;
    s.state = 'holding';
    const back = s.order.kind === 'post' ? postOf(world, realm) : { x: s.order.x, y: s.order.y };
    redirect(world, s, back);
  }
}

/** What a raid that got through costs: stores, the buildings nearest the attack and the people caught there. Returns the summary. */
export function plunder(world: World, realm: Realm, target: Tile, margin: number, warned: boolean): string {
  const cfg = world.config.monsters;
  const warnFactor = warned ? cfg.warnedLossFactor : 1;
  // Stolen and spoiled stores
  const share = Math.min(cfg.maxSteal, margin * cfg.stealPerPoint) * warnFactor;
  for (const res of Object.keys(realm.stock)) {
    const cls = world.config.resources[res]?.storage;
    if (cls === 'food' || cls === 'goods') realm.stock[res] = (realm.stock[res] ?? 0) * (1 - share);
  }
  // Damaged buildings nearest the attack
  const nDamage = Math.min(cfg.maxDamage, Math.floor(margin / cfg.damagePerPoints));
  const damaged = buildingsOf(world, realm.id)
    .filter((b) => b.built && b.type !== 'hut' && b.type !== 'road')
    .sort((a, b) => distance(a, target) - distance(b, target) || a.id - b.id)
    .slice(0, nDamage);
  for (const b of damaged) damageBuilding(world, b, 'a monster raid');
  // Deaths: those caught nearest the attack.
  const people = villagersOf(world, realm.id);
  const nDeaths = Math.min(cfg.maxDeaths, Math.floor(people.length * cfg.maxDeathShare), Math.floor((margin / cfg.deathPerPoints) * warnFactor));
  const victims = people.sort((a, b) => distance(a, target) - distance(b, target) || a.id - b.id).slice(0, Math.max(0, nDeaths));
  const who = removePeople(world, realm, victims);
  realm.deaths += victims.length;
  realm.grievance += world.config.unrest.perDeath * victims.length + 3;
  return [`${Math.round(share * 100)}% of stores lost`, damaged.length ? `${damaged.map((b) => buildingName(world, b.type)).join(' and ')} damaged` : '', victims.length ? `${victims.length} killed (${who})` : 'nobody killed'].filter(Boolean).join(', ');
}

/** Every tick: raiders walk; raid fights that are over are settled. */
export function updateMonsters(world: World): void {
  const ticks = world.config.monsters.monsterTicksPerTile;
  for (const m of world.monsters) {
    if (m.state === 'fighting') continue;
    m.moveTicks += 1;
    if (m.moveTicks < ticks) continue;
    m.moveTicks = 0;
    const next = m.path.shift();
    if (next) {
      m.x = next.x;
      m.y = next.y;
    }
    if (m.path.length > 0) continue;
    if (m.state === 'returning') {
      m.state = 'fighting';
      m.raidId = -1; // marks it for removal below
      continue;
    }
    // The first raider to arrive starts the fight.
    if (!world.fights.some((f) => f.raid?.raidId === m.raidId)) {
      const realm = getRealm(world, m.realmId);
      const den = world.dens.find((d) => d.id === m.denId);
      if (realm && den) startRaidFight(world, realm, den, m.raidId, { x: m.x, y: m.y });
    }
    m.state = 'fighting';
  }
  world.monsters = world.monsters.filter((m) => m.raidId !== -1);
  const done = world.fights.filter((f) => f.kind === 'raid' && f.end <= world.tick);
  if (done.length === 0) return;
  for (const fight of done) {
    const realm = getRealm(world, fight.realmId);
    if (realm) endRaidFight(world, realm, fight);
  }
  world.fights = world.fights.filter((f) => f.kind !== 'raid' || f.end > world.tick);
}

/** Instant raid, kept for tests and tools: launch and play it out at once (liveStep runs one whole game tick). */
export function raid(world: World, den: Den): void {
  if (world.config.monsters.raid.live) {
    launchRaid(world, den);
    for (let i = 0; i < 4000 && (world.battles ?? []).some((b) => b.kind === 'raid' && b.denId === den.id); i++) liveStep(world);
    return;
  }
  launchRaid(world, den);
  const raidId = world.monsters[world.monsters.length - 1]?.raidId;
  for (let i = 0; i < 2000 && world.monsters.some((m) => m.raidId === raidId && m.state !== 'returning'); i++) {
    updateMonsters(world);
    world.tick += 1;
  }
}

/** "Deal with it": send the nearest free squads (enough to win, if you have them) to attack the den. Returns an error or null. */
export function dealWithDen(world: World, realm: Realm, denId: number, by: string): string | null {
  const den = world.dens.find((d) => d.id === denId);
  if (!den || !den.discoveredBy.includes(realm.id)) return 'You do not know of that den.';
  if (den.cleared) return `The ${denName(world, den)} is cleared for good: it is now your ${den.cleared.site}.`;
  if (dayNumber(world) < den.quietUntil) return `The ${denName(world, den)} is empty: it was cleared recently.`;
  const already = realm.squads.filter((s) => s.order.kind === 'attack' && s.order.denId === den.id);
  const need = denStrength(world, den);
  let power = already.reduce((a, s) => a + squadPower(world, s), 0);
  if (already.length && power >= need) return `${already.map((s) => s.name).join(' and ')} ${already.length > 1 ? 'are' : 'is'} already on the way to the ${denName(world, den)}.`;
  const sent: string[] = [];
  for (let squad = freeSquad(world, realm, den); squad && power < need; squad = freeSquad(world, realm, den)) {
    const error = orderSquad(world, realm, squad.id, { kind: 'attack', denId: den.id }, by);
    if (error) return sent.length ? null : error;
    sent.push(squad.name);
    power += squadPower(world, squad);
  }
  if (sent.length === 0) return 'No free soldiers: assign people to Security in the People tab (it needs a Watchtower or Barracks first).';
  if (power < need) log(world, realm.id, 'squad', `Careful: all free squads together have power ${power.toFixed(0)}, but ${denLabel(world, den)} has strength ${need.toFixed(0)}. They will probably lose. You can still call them back (Return to post).`, { x: den.x, y: den.y, denId: den.id });
  return null;
}
