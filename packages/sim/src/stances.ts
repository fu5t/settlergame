// Combat roles, stances and special moves (phase 6 of the combat rebuild).
// Roles come from gear: spears brace against charges, shields stop arrows from the front, axes, maces
// and swords break shield walls, archers need a clear line of fire, skirmishers strike and step back.
// A squad's stance says how it fights: hold (the plain default, no change), press (go after the enemy),
// skirmish (keep melee enemies at arm's length), fall back (leave the fight: enemies in reach get a free
// blow unless a friendly squad covers), rally (steady the soldiers). Special moves (volley, brace,
// charge) last a few seconds and then need a wait. All numbers live in config.squads.roles/stances/moves.
// No dice here: the same fight plays out the same way.
import type { Realm, Squad, SquadMoveKind, Stance, Villager } from '@game/shared';
import type { CombatRole, MoveDef, StanceDef } from './configTypes';
import { engageCfg, frontUnit, unitDist, unitsOf, type Unit } from './engage';
import { log } from './log';
import { distance, isWalkable } from './map';
import { routeFor } from './roads';
import { isFit, postOf, squadMembers, woundSoldiers } from './squads';
import { isRouting, moraleOf, tactics, type Side } from './tactics';
import { isRanged, kitOf } from './troops';
import type { World } from './world';

type P = { x: number; y: number };

export const STANCES: Stance[] = ['hold', 'press', 'skirmish', 'fallback', 'rally'];
export const MOVES: SquadMoveKind[] = ['volley', 'brace', 'charge'];

export const stanceOf = (s: Squad): Stance => s.stance ?? 'hold';
export const stanceDef = (world: World, s: Squad): StanceDef => world.config.squads.stances.defs[stanceOf(s)] ?? world.config.squads.stances.defs.hold;

/** What this soldier is good at, from the weapon he carries. */
export function roleOf(world: World, v: Villager): CombatRole {
  return world.config.squads.roles.weapons[kitOf(v).weapon] ?? 'fighter';
}

export const hasShield = (v: Villager): boolean => !!kitOf(v).shield;

/** A special move under way on this squad. */
export function acting(world: World, s: Squad, move: SquadMoveKind): boolean {
  return s.act?.move === move && s.act.until > world.tick;
}

/** Damage multiplier on a blow this unit strikes: the squad's stance, and a volley for archers. */
export function dealtMult(world: World, s: Squad, u: Unit): number {
  const volley = u.ranged && acting(world, s, 'volley') ? world.config.squads.moves.volley.mult : 1;
  return stanceDef(world, s).attack * volley;
}

/** Damage multiplier on a blow landing on `victim` of squad `s`: stance, bracing, and a shield against arrows from the front. */
export function takenMultFor(world: World, s: Squad, victim: Unit | undefined, side: Side, ranged: boolean): number {
  const brace = acting(world, s, 'brace') ? world.config.squads.moves.brace.mult : 1;
  const shield = ranged && side === 'front' && victim?.shield ? world.config.squads.roles.shieldArrows : 1;
  return stanceDef(world, s).taken * brace * shield;
}

/** How much of a charge's run-in lands on this squad: little into set spears or a braced squad facing it. */
export function chargeLands(world: World, s: Squad, victim: Unit | undefined, side: Side): number {
  if (side !== 'front' || s.state === 'marching') return 1;
  return victim?.role === 'spear' || acting(world, s, 'brace') ? world.config.squads.roles.braceCharge : 1;
}

/** Axes, maces and swords hit a shield wall harder. */
export function wallBreak(world: World, u: Unit, target: Squad): number {
  return u.role === 'breaker' && target.formation === 'shieldwall' ? world.config.squads.roles.breakWall : 1;
}

/** An archer whose own side stands in his line of fire shoots worse. */
export function lineOfFire(world: World, u: Unit, to: P, friends: Unit[]): number {
  if (u.role !== 'archer') return 1;
  const r = world.config.squads.roles;
  const dx = to.x - u.x;
  const dy = to.y - u.y;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1) return 1;
  for (const f of friends) {
    if (f === u || f.v.id === u.v.id) continue;
    const t = ((f.x - u.x) * dx + (f.y - u.y) * dy) / len2;
    if (t <= 0.15 || t >= 0.9) continue;
    const px = u.x + dx * t - f.x;
    const py = u.y + dy * t - f.y;
    if (px * px + py * py < r.lineWidth * r.lineWidth) return r.blockedShot;
  }
  return 1;
}

/** A charge comes from a run-up, or from the Charge move. */
export function isCharging(world: World, s: Squad): boolean {
  return (s.run ?? 0) >= tactics(world).chargeTiles || acting(world, s, 'charge');
}

/** A charge landed: the Charge move is spent. */
export function chargeSpent(s: Squad): void {
  if (s.act?.move === 'charge') delete s.act;
}

/** Fit soldiers with what a move needs. */
function canUse(world: World, def: MoveDef, members: Villager[]): boolean {
  return members.some((v) => {
    if (def.needs === 'melee') return !isRanged(world, v);
    if (def.needs === 'shield') return hasShield(v) || roleOf(world, v) === 'spear';
    return roleOf(world, v) === def.needs;
  });
}

const NEEDS: Record<string, string> = { melee: 'soldiers with hand weapons', shield: 'shields or spears', archer: 'archers', spear: 'spearmen', breaker: 'axes, maces or swords', skirmisher: 'skirmishers', fighter: 'soldiers' };

/** Use a special move. Returns a reason it cannot be used, or null. */
export function useMove(world: World, realm: Realm, squadId: number, move: SquadMoveKind): string | null {
  const s = realm.squads.find((x) => x.id === squadId);
  if (!s) return 'No such squad.';
  const def = world.config.squads.moves[move];
  if (!MOVES.includes(move) || !def) return 'Unknown move.';
  if (isRouting(world, s)) return `${s.name} is running away: rally them first.`;
  const fit = squadMembers(world, s).filter((v) => isFit(world, v));
  if (!fit.length) return `${s.name} has no fit soldiers.`;
  if (!canUse(world, def, fit)) return `${def.name} needs ${NEEDS[def.needs] ?? def.needs} in the squad.`;
  if (move === 'charge' && (world.config.squads.tactics.formations[s.formation ?? 'line']?.charge ?? 1) <= 0) return `A ${world.config.squads.tactics.formations[s.formation ?? 'line']!.name.toLowerCase()} cannot charge.`;
  const ready = s.moveReady?.[move] ?? 0;
  if (ready > world.tick) return `${def.name} is ready again in ${Math.ceil((ready - world.tick) / world.config.time.ticksPerSecond)} seconds.`;
  s.act = { move, until: world.tick + def.ticks };
  s.moveReady = { ...s.moveReady, [move]: world.tick + def.cooldown };
  if (move === 'brace') {
    s.path = [];
    s.state = 'holding';
  }
  log(world, realm.id, 'squad', `${s.name}: ${def.name}!`, s);
  return null;
}

/** Enemies near a squad: monsters in this realm's fights, and soldiers of villages it is at war with. */
function threats(world: World, realm: Realm, s: Squad, range: number): { at: P; ranged: boolean }[] {
  const out: { at: P; ranged: boolean }[] = [];
  const reach = world.config.squads.battle.reach;
  for (const b of world.battles ?? []) {
    if (b.realmId !== realm.id) continue;
    for (const f of b.foes) if (!f.fleeing && f.hp > 0 && distance(f, s) <= range) out.push({ at: f, ranged: (f.reach ?? reach) > reach + 0.5 });
  }
  for (const w of realm.wars ?? []) {
    const e = world.realms.find((r) => r.id === w.with);
    for (const es of e?.squads ?? []) if (distance(es, s) <= range && squadMembers(world, es).some((v) => isFit(world, v))) out.push({ at: es, ranged: false });
  }
  return out;
}

/** Change how a squad fights. Returns a reason it cannot, or null. */
export function setStance(world: World, realm: Realm, squadId: number, stance: Stance, by: string): string | null {
  const s = realm.squads.find((x) => x.id === squadId);
  if (!s) return 'No such squad.';
  if (!STANCES.includes(stance)) return 'Unknown stance.';
  const cfg = world.config.squads.stances;
  if (isRouting(world, s)) {
    if (stance !== 'rally') return `${s.name} is running away: only Rally can stop them.`;
    if (threats(world, realm, s, cfg.rallyClear).length) return `${s.name} cannot rally with the enemy this close. Cover them with another squad, or wait until they are clear.`;
    delete s.routUntil;
    s.morale = Math.max(moraleOf(s), tactics(world).routAt + 0.1);
  }
  if (stance === 'fallback' && stanceOf(s) !== 'fallback') return fallBack(world, realm, s, by);
  s.stance = stance;
  if (stance === 'rally') {
    s.path = [];
    s.state = 'holding';
    log(world, realm.id, 'squad', `${s.name} stops to rally.`, s);
  }
  return null;
}

/** Leave the fight for the post. Enemies in reach get a free blow, unless another squad stands close to cover. */
function fallBack(world: World, realm: Realm, s: Squad, by: string): string | null {
  const cfg = world.config.squads.stances;
  const units = unitsOf(world, s, squadMembers(world, s));
  if (!units.length) return `${s.name} has no fit soldiers.`;
  const covered = realm.squads.some((o) => o.id !== s.id && stanceOf(o) !== 'fallback' && !isRouting(world, o) && distance(o, s) <= cfg.coverRadius && squadMembers(world, o).some((v) => isFit(world, v)));
  let blows = 0;
  if (!covered) {
    const b = world.config.squads.battle;
    const woundRate = b.woundShare / (world.config.monsters.guardPower * b.evenFightTicks);
    const step = engageCfg(world).step;
    const strikers: { at: P; power: number; reach: number }[] = [];
    for (const battle of world.battles ?? []) {
      if (battle.realmId !== realm.id) continue;
      for (const f of battle.foes) if (!f.fleeing && f.hp > 0 && (f.stunUntil ?? -1) <= world.tick) strikers.push({ at: f, power: f.power, reach: (f.reach ?? b.reach) + step });
    }
    for (const w of realm.wars ?? []) {
      const e = world.realms.find((r) => r.id === w.with);
      for (const es of e?.squads ?? []) {
        if (isRouting(world, es) || distance(es, s) > 8) continue;
        for (const u of unitsOf(world, es, squadMembers(world, es))) if (!u.ranged) strikers.push({ at: u, power: u.power, reach: u.reach });
      }
    }
    for (const k of strikers) {
      if (!units.some((u) => unitDist(u, k.at) <= k.reach)) continue;
      const victim = frontUnit(k.at, units, k.reach);
      if (!victim || !world.villagers.includes(victim.v) || !isFit(world, victim.v)) continue;
      woundSoldiers(world, realm, [victim.v], k.power * woundRate * cfg.freeBlowTicks, true);
      blows += 1;
    }
  }
  const post = postOf(world, realm);
  s.stance = 'fallback';
  delete s.act;
  s.order = { kind: 'post', x: post.x, y: post.y, by: by || 'retreat', tick: world.tick };
  s.path = routeFor(world, s, post) ?? [];
  s.moveTicks = 0;
  s.state = s.path.length ? 'marching' : 'holding';
  if (!s.path.length) s.stance = 'hold';
  log(world, realm.id, 'squad', blows ? `${s.name} falls back, taking ${blows} ${blows === 1 ? 'blow' : 'blows'} as they turn away. Another squad close by would have covered them.` : `${s.name} falls back${covered ? ' under cover' : ''}.`, s);
  return null;
}

/** A new order ends falling back and rallying (pressing and skirmishing stay). */
export function stanceOnOrder(s: Squad): void {
  delete s.backstep;
  if (s.stance === 'fallback' || s.stance === 'rally') s.stance = 'hold';
  if (s.act?.move === 'brace') delete s.act;
}

/** Arrived somewhere: a fall-back is over. */
export function stanceOnArrive(s: Squad): void {
  if (s.stance === 'fallback') s.stance = 'hold';
}

/** Every tick, after squads walk: rallying, skirmishers stepping back, pressing squads going after the enemy, braces broken by moving. */
export function updateStances(world: World): void {
  const cfg = world.config.squads.stances;
  for (const realm of world.realms) {
    for (const s of realm.squads) {
      if (s.act && s.act.until <= world.tick) delete s.act;
      const st = stanceOf(s);
      if (st === 'hold' || isRouting(world, s)) continue;
      if (st === 'rally') {
        s.morale = Math.min(1, moraleOf(s) + cfg.rallyPerTick);
        if (s.morale >= 1) {
          s.stance = 'hold';
          log(world, realm.id, 'squad', `${s.name} has rallied and holds again.`, s);
        }
        continue;
      }
      if (st === 'fallback' || world.tick % 5 !== (s.id % 5)) continue;
      if (st === 'skirmish') skirmishStep(world, realm, s);
      else if (st === 'press' && s.state === 'holding') pressOn(world, realm, s);
    }
  }
}

/** Skirmishers step back from melee enemies that come close, keeping their face to them. */
function skirmishStep(world: World, realm: Realm, s: Squad): void {
  if (s.state === 'marching') return;
  const near = threats(world, realm, s, world.config.squads.stances.keepAway).filter((t) => !t.ranged);
  if (!near.length) return;
  const cx = near.reduce((a, t) => a + t.at.x, 0) / near.length;
  const cy = near.reduce((a, t) => a + t.at.y, 0) / near.length;
  const a = Math.atan2(s.y - cy, s.x - cx);
  const facing = Math.atan2(cy - s.y, cx - s.x);
  for (const d of [2, 1]) {
    for (const turn of [0, 0.6, -0.6]) {
      const x = Math.round(s.x + Math.cos(a + turn) * d);
      const y = Math.round(s.y + Math.sin(a + turn) * d);
      if ((x === s.x && y === s.y) || !isWalkable(world, x, y)) continue;
      const path = routeFor(world, s, { x, y });
      if (!path || !path.length || path.length > 3) continue;
      s.path = path;
      s.moveTicks = 0;
      s.state = 'marching';
      s.backstep = facing;
      return;
    }
  }
}

/** A pressing squad goes after the nearest enemy in range by itself. */
function pressOn(world: World, realm: Realm, s: Squad): void {
  const reach = world.config.squads.battle.reach;
  const near = threats(world, realm, s, world.config.squads.stances.pressRange).sort((p, q) => distance(p.at, s) - distance(q.at, s));
  const t = near[0];
  if (!t || distance(t.at, s) <= reach + 0.5) return;
  const path = routeFor(world, s, { x: Math.round(t.at.x), y: Math.round(t.at.y) });
  if (!path || path.length < 2) return;
  path.pop();
  s.path = path;
  s.moveTicks = 0;
  s.state = 'marching';
}

/** Shift + right-click: one more spot to walk to after the current one. Returns null when queued. */
export function queueWaypoint(world: World, s: Squad, to: { x?: number; y?: number; face?: number }): string | null {
  if (!Number.isInteger(to.x) || !Number.isInteger(to.y)) return 'Pick a place on the map.';
  if (!isWalkable(world, to.x!, to.y!)) return 'Soldiers cannot go there (water).';
  const q = (s.order.queue ??= []);
  if (q.length >= 8) return 'That squad already has 8 stops queued.';
  q.push({ x: to.x!, y: to.y!, ...(typeof to.face === 'number' && Number.isFinite(to.face) ? { face: to.face } : {}) });
  return null;
}

/** Reached a stop of a move order: walk on to the next queued one. Returns true if it walks on. */
export function nextWaypoint(world: World, s: Squad): boolean {
  const q = s.order.queue;
  while (s.order.kind === 'move' && q?.length) {
    const next = q.shift()!;
    const path = routeFor(world, s, next);
    if (!path) continue;
    s.order.x = next.x;
    s.order.y = next.y;
    if (next.face !== undefined) s.order.face = next.face;
    else delete s.order.face;
    if (!q.length) delete s.order.queue;
    if (!path.length) continue;
    s.path = path;
    s.moveTicks = 0;
    s.state = 'marching';
    return true;
  }
  if (q && !q.length) delete s.order.queue;
  return false;
}
