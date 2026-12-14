// Live monster raids: the raiders walk out of their den as a real fight on the map. They go for
// the target picked at the warning, turn on any squad that comes near, and re-aim if their target
// is gone. Your squads at their post or on guard go out to meet raiders who come close or set foot in
// your land (a few tiles past your outermost buildings), however far that is from their post. Raiders
// who reach their target plunder for a while, then go home with the spoils; towers, walls and
// wards near the target soak up what reaches it, as in the old numbers-only raid. Raiders who are
// all cut down or put to flight have been driven off.
import type { Den, DenBattle as Battle, Foe, Realm, Squad, Tile } from '@game/shared';
import { allyHelp } from './alliance';
import { growthDefence } from './growth';
import { log } from './log';
import { distance, isWalkable } from './map';
import { denLabel, discoverDen, dropsText, flee, monstersName, plunder, raidTarget } from './monsters';
import { chaseTo, isFit, postOf, squadMembers, squadPower } from './squads';
import { angleTo, isRouting } from './tactics';
import { buildingsOf, villagersOf, type World } from './world';
import { gainXp } from './troops';

const rc = (world: World) => world.config.monsters.raid;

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
  while (spots.length < n) spots.push({ x: at.x, y: at.y });
  return spots;
}

/** The raiders come out of the den: a live fight that walks toward the village. */
export function startLiveRaid(world: World, realm: Realm, den: Den, target: { at: Tile; what: string }, strength: number, count: number): Battle {
  world.battles ??= [];
  const each = strength / count;
  const face = angleTo(den, target.at);
  const foes: Foe[] = spotsNear(world, den, count).map((t) => ({
    id: world.nextId++,
    kind: den.kind,
    x: t.x,
    y: t.y,
    path: [],
    moveTicks: 0,
    hp: each,
    maxHp: each,
    power: each,
    target: null,
    facing: face,
    morale: 1,
  }));
  const warned = buildingsOf(world, realm.id).some((b) => b.built && world.config.buildings[b.type]?.earlyWarning);
  const battle: Battle = {
    id: world.nextId++,
    realmId: realm.id,
    denId: den.id,
    kind: 'raid',
    label: `the ${monstersName(world, den).toLowerCase()} raid`,
    x: target.at.x,
    y: target.at.y,
    start: world.tick,
    total: count,
    lastContact: world.tick,
    foes,
    hits: [],
    raid: {
      tx: target.at.x,
      ty: target.at.y,
      what: target.what,
      strength,
      warned,
    },
  };
  world.battles.push(battle);
  if (!den.discoveredBy.includes(realm.id)) discoverDen(world, den, realm, 'The raiders came out of');
  return battle;
}

/** Is there still something to go for at the raid's target? */
function targetStands(world: World, realm: Realm, at: Tile): boolean {
  if (buildingsOf(world, realm.id).some((b) => b.x === at.x && b.y === at.y && b.type !== 'road')) return true;
  return villagersOf(world, realm.id).some((v) => v.job && v.job.buildingId === null && distance(v.job, at) <= 1.5);
}

/** Is this tile in the realm's own land: within `land` tiles of one of its buildings? */
export function inOwnLand(world: World, realmId: number, at: Tile): boolean {
  const land = rc(world).land;
  return buildingsOf(world, realmId).some((b) => b.type !== 'road' && distance(b, at) <= land);
}

/** Does this squad (at its post or on guard) cover a raid on this spot: the spot is in your land, or close to the squad? */
function covers(world: World, realm: Realm, s: Squad, at: Tile): boolean {
  return inOwnLand(world, realm.id, at) || distance(s, at) <= rc(world).respond + 4;
}

/**
 * Squads that meet the raid: those sent at it, and those at their post or on guard with a raider
 * near them or in your land, or (as the launch message promised) whose raid target they cover once
 * the raiders close in on it. Workers out in the open count too, not only buildings.
 */
function responders(world: World, realm: Realm, b: Battle, squads: Squad[]): Squad[] {
  const r = rc(world);
  const live = b.foes.filter((f) => !f.fleeing);
  const landed = live.some((f) => inOwnLand(world, realm.id, f));
  const target = { x: b.raid!.tx, y: b.raid!.ty };
  const closing = live.some((f) => distance(f, target) <= r.respond);
  return squads.filter((s) => {
    if (isRouting(world, s)) return false;
    if ((s.order.kind === 'attack' || s.order.kind === 'engage') && s.order.battleId === b.id) return true;
    if (s.order.kind !== 'post' && s.order.kind !== 'guard') return false;
    return landed || live.some((f) => distance(f, s) <= r.respond) || (closing && covers(world, realm, s, target));
  });
}

/** Any squad near enough to a raider to count as in the fight. */
export function inRaid(world: World, b: Battle, s: Squad): boolean {
  if (s.order.battleId === b.id) return true;
  const r = rc(world);
  return b.foes.some((f) => !f.fleeing && distance(f, s) <= r.respond);
}

/** Before the monsters move: squads go out to meet the raid, and raiders re-aim if their target is gone. */
export function raidTick(world: World, realm: Realm, b: Battle, squads: Squad[], reach: number): void {
  const r = rc(world);
  const raid = b.raid!;
  // Squads at their post or on guard go for the nearest raider (every few ticks, so they do not dither).
  if (world.tick % 8 === 0) {
    const going = responders(world, realm, b, squads);
    raid.answering = going.map((s) => s.id);
    for (const s of going) {
      if (s.order.kind === 'engage' || s.order.kind === 'move') continue;
      const foe = b.foes.filter((f) => !f.fleeing).sort((p, q) => distance(p, s) - distance(q, s) || p.id - q.id)[0];
      if (!foe) continue;
      raid.met ??= [];
      if (!raid.met.includes(s.id)) raid.met.push(s.id);
      if (distance(foe, s) <= reach) continue;
      chaseTo(world, s, foe);
    }
  }
  // Raiders re-aim when there is nothing left at their target (before they get there).
  if (raid.at === undefined && (world.tick - b.start) % r.retargetTicks === 0 && world.tick > b.start && !targetStands(world, realm, { x: raid.tx, y: raid.ty })) {
    const den = world.dens.find((d) => d.id === b.denId);
    if (den) {
      const t = raidTarget(world, den, realm);
      if (t.at.x !== raid.tx || t.at.y !== raid.ty) {
        raid.tx = t.at.x;
        raid.ty = t.at.y;
        raid.what = t.what;
        b.x = t.at.x;
        b.y = t.at.y;
        for (const f of b.foes) f.path = [];
      }
    }
  }
}

/** Squads within this many tiles of a raider are the ones it can turn on. */
export function raidPool(world: World, f: Foe, near: Squad[]): Squad[] {
  const sight = rc(world).sight;
  return near.filter((s) => !isRouting(world, s) && distance(s, f) <= (s.id === f.target ? sight * 2 : sight));
}

/** A raider with nobody to fight walks on to the target; there it plunders. Returns where it is going. */
export function raidGoal(world: World, realm: Realm, b: Battle, f: Foe): Tile | null {
  const raid = b.raid!;
  const at = { x: raid.tx, y: raid.ty };
  if (distance(f, at) <= 2.5 || (f.path.length === 0 && f.goal && f.goal.x === at.x && f.goal.y === at.y)) {
    if (raid.at === undefined) {
      raid.at = world.tick;
      flee(world, realm, at);
      world.incidents.push({
        kind: 'raid',
        realmId: realm.id,
        x: at.x,
        y: at.y,
        tick: world.tick,
      });
      log(world, realm.id, 'raid', `The raiders have reached ${raid.what}! Get your soldiers there before they carry everything off.`, at);
    }
    return null;
  }
  return at;
}

/** A fleeing raider runs for its den. */
export function raidFleeGoal(world: World, b: Battle, f: Foe): Tile {
  const den = world.dens.find((d) => d.id === b.denId);
  return den ? { x: den.x, y: den.y } : { x: Math.round(f.x), y: Math.round(f.y) };
}

/** After the blows: the raid ends when the raiders are all gone, have plundered long enough, or ran out of time. Returns true when over. */
export function raidEnds(world: World, realm: Realm, b: Battle, ran: number): boolean {
  const r = rc(world);
  const raid = b.raid!;
  const den = world.dens.find((d) => d.id === b.denId);
  const kindName = den ? monstersName(world, den) : 'Monsters';
  const from = den ? ` from ${denLabel(world, den)}` : '';
  const target = { x: raid.tx, y: raid.ty };
  const fought = realm.squads.filter((s) => s.order.battleId === b.id || raid.met?.includes(s.id) || (b.hits ?? []).some((h) => h.by === 'squad' && h.from === s.id));
  if (b.foes.length === 0) {
    if (den) den.threat = Math.max(0, den.threat * 0.8);
    const got = den ? dropsText(world, realm, den, raid.strength) : { text: '', short: '' };
    if (got.short)
      world.incidents.push({
        kind: 'loot',
        realmId: realm.id,
        x: target.x,
        y: target.y,
        tick: world.tick,
        text: got.short,
      });
    const who = fought.map((s) => s.name);
    log(
      world,
      realm.id,
      'raid',
      `${kindName}${from} were driven off${ran ? ` (${ran} of them ran for it)` : ''}${who.length ? ` by ${who.join(' and ')}` : ' by your towers'} (raid strength ${raid.strength.toFixed(0)}).${got.text}`,
      den ? { x: target.x, y: target.y, denId: den.id } : target,
    );
    for (const s of fought)
      gainXp(
        world,
        squadMembers(world, s).filter((v) => isFit(world, v)),
        world.config.troops.xpForWin,
      );
    sendBack(world, realm, b);
    return true;
  }
  const plundered = raid.at !== undefined && world.tick - raid.at >= r.plunderTicks;
  if (!plundered && world.tick - b.start < r.maxTicks) return false;
  if (raid.at !== undefined) {
    // What still stands of the raid, less towers near the target, walls, wards and riders from allies, is what gets through.
    const left = b.foes.filter((f) => !f.fleeing).reduce((sum, f) => sum + Math.max(0, f.hp), 0);
    const help = allyHelp(world, realm);
    if (help.from.length) log(world, realm.id, 'raid', `Riders from ${help.from.join(' and ')} come to help (defence +${help.total}).`, target);
    let towers = 0;
    for (const bd of buildingsOf(world, realm.id)) {
      const def = world.config.buildings[bd.type];
      if (bd.built && def && def.defence > 0 && distance(bd, target) <= world.config.squads.guardRadius) towers += def.defence;
    }
    const held = towers + growthDefence(world, realm) + help.total;
    const margin = left - held;
    if (margin <= 0) {
      log(
        world,
        realm.id,
        'raid',
        `${kindName}${from} reached ${raid.what}, but your towers, walls and wards held them off (raid strength left ${left.toFixed(0)} against defence ${held.toFixed(0)}). Nothing was lost.`,
        den ? { x: target.x, y: target.y, denId: den.id } : target,
      );
      b.foes = [];
      sendBack(world, realm, b);
      return true;
    }
    const losses = plunder(world, realm, target, margin, raid.warned);
    const advice =
      fought.length === 0
        ? 'Nobody met them: raise soldiers in the Security tab and keep a squad at its post or on Guard (they go out to any raid in your land), or clear the den.'
        : 'Send a bigger squad, or clear the den to stop the raids.';
    log(
      world,
      realm.id,
      'raid',
      `${kindName}${from} raided! ${b.foes.length} of ${b.total} reached ${raid.what} (strength left ${left.toFixed(0)}${held ? ` against towers, walls and wards ${held.toFixed(0)}` : ''}): ${losses}. ${advice}`,
      den ? { x: target.x, y: target.y, denId: den.id } : target,
    );
  } else {
    log(world, realm.id, 'raid', `${kindName}${from} gave up before reaching ${raid.what} and went home.`, target);
  }
  b.foes = [];
  sendBack(world, realm, b);
  return true;
}

/** Squads that went out to meet the raid return to their post or guard spot. */
function sendBack(world: World, realm: Realm, b: Battle): void {
  for (const s of realm.squads) {
    const sent = s.order.battleId === b.id;
    if (!sent && s.order.kind !== 'post' && s.order.kind !== 'guard') continue;
    if (sent) {
      const post = postOf(world, realm);
      s.order = {
        kind: 'post',
        x: post.x,
        y: post.y,
        by: '',
        tick: world.tick,
      };
    }
    const home = s.order.kind === 'post' ? postOf(world, realm) : { x: s.order.x, y: s.order.y };
    if (distance(s, home) <= 1.5) continue;
    chaseTo(world, s, home, false);
  }
}

/** Squads that will go out to meet a raid on this spot, for the launch message. */
export function raidMeeters(world: World, realm: Realm, at: Tile): Squad[] {
  return realm.squads.filter((s) => (s.order.kind === 'post' || s.order.kind === 'guard') && squadPower(world, s) > 0 && covers(world, realm, s, at));
}
