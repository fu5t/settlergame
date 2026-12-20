// Live fights you steer: a den's defenders coming out, or a pack of animals your soldiers hunt.
// Where you stand matters. Every squad and monster faces a way: blows from the side hit harder and
// from behind harder still, so pin the enemy with one squad and hit it from the side with another.
// A squad that runs into the enemy charges and knocks it down. Formations trade attack for defence.
// Hurt squads lose heart and can break and run home; monsters break too. Right-click a monster to
// send a squad after that one.
import type { BattleHit, Den, DenBattle as Battle, Foe, Realm, Squad } from '@game/shared';
import { enterNextStage, expeditionFailed, expeditionStageWon, spawnStage, stageStrength, tierOf } from './caves';
import { addStock, dayNumber } from './economy';
import { hiddenFactor } from './forest';
import { log } from './log';
import { isWalkable } from './map';
import { denLabel, denStrength, dropsText } from './monsters';
import { applySurprise, shapeFight } from './campOptions';
import { campAway, campBeaten, campDefenders, campFallen, campSize, ensureCamp } from './camps';
import { routeFor } from './roads';
import { random, randomInt } from './rng';
import { chaseTo, fallInBattle, freeSquad, isFit, orderSquad, postOf, squadMembers, squadPower, woundSoldiers } from './squads';
import { engageCfg, frontUnit, nearUnit, pickTarget, unitsOf, type Unit } from './engage';
import { bodyOf, brawlCfg, brawlOn, cycleTicks, keepBlow, pruneBlows, rollBlow, separate, settle, shove, swing, type Body } from './brawl';
import { chargeSpent, dealtMult, isCharging, lineOfFire, stanceOf, takenMultFor } from './stances';
import { inRaid, raidEnds, raidFleeGoal, raidGoal, raidPool, raidTick } from './raids';
import { squadStat } from './training';
import { angleTo, formationOf, groundCharge, groundTaken, isRouting, moraleLoss, moraleOf, sideMult, sideOf, tactics, takenMult, turnToward, type Side } from './tactics';
import { hutOf, type World } from './world';
import { gainXp, squadReach } from './troops';

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

export function battleAt(world: World, denId: number): Battle | undefined {
  return (world.battles ?? []).find((b) => b.denId === denId && (b.kind ?? 'den') === 'den' && !b.field);
}

export function battleById(world: World, id: number): Battle | undefined {
  return (world.battles ?? []).find((b) => b.id === id);
}

/** A foe in any of this realm's fights. */
export function findFoe(world: World, realmId: number, foeId: number): { battle: Battle; foe: Foe } | null {
  for (const b of world.battles ?? []) {
    if (b.realmId !== realmId) continue;
    const foe = b.foes.find((f) => f.id === foeId);
    if (foe) return { battle: b, foe };
  }
  return null;
}

/** Walkable spots around a place, nearest first. */
function spotsAround(world: World, at: { x: number; y: number }, n: number): { x: number; y: number }[] {
  const spots: { x: number; y: number }[] = [];
  for (let r = 0; r <= 4 && spots.length < n; r++) {
    for (let dy = -r; dy <= r && spots.length < n; dy++) {
      for (let dx = -r; dx <= r && spots.length < n; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const t = { x: at.x + dx, y: at.y + dy };
        if (isWalkable(world, t.x, t.y) && !spots.some((s) => s.x === t.x && s.y === t.y)) spots.push(t);
      }
    }
  }
  return spots;
}

function newFoe(world: World, kind: string, t: { x: number; y: number }, power: number, facing: number): Foe {
  return { id: world.nextId++, kind, x: t.x, y: t.y, path: [], moveTicks: 0, hp: power, maxHp: power, power, target: null, facing, morale: 1 };
}

/** Squads arrived at a den: its defenders come out (or the fight already going on carries on). */
export function startBattle(world: World, realm: Realm, team: Squad[], denId: number): Battle | null {
  const den = world.dens.find((d) => d.id === denId);
  if (!den) return null;
  world.battles ??= [];
  const existing = battleAt(world, denId);
  if (existing) return existing;
  if (den.expedition?.realmId === realm.id) return startExpeditionBattle(world, realm, team, den);
  const cfg = world.config.squads.battle;
  const strength = denStrength(world, den);
  const face = team[0] ? angleTo(den, team[0]) : 0;
  // A living camp fights with whoever is home, plus out-goers near enough to hear (camps.ts).
  const camp = ensureCamp(world, den);
  // Those out roaming far off, or away in another fight, are not here: hit the den while they are gone.
  let defenders: { occ: { id: number }; at: { x: number; y: number } }[] = camp ? campDefenders(world, den) : [];
  // A deal in force breaks; a plan (ambush, lure) picks who fights (campOptions.ts).
  const shaped = shapeFight(world, den, realm, defenders);
  defenders = shaped.defenders;
  const size = camp?.occupants.length ?? 0;
  const emptyCamp = !!camp && size > 0 && !defenders.length;
  const n = defenders.length ? defenders.length : emptyCamp ? 0 : Math.max(2, Math.min(cfg.maxFoes, Math.round(strength / cfg.foePower)));
  // Each occupant is worth its share of the full camp: those killed out in the open leave the den weaker until it grows back.
  const each = defenders.length ? strength / Math.max(campSize(world, den), size, 1) : strength / Math.max(n, 1);
  const spots = spotsAround(world, den, n);
  const foes = defenders.length ? defenders.map((d) => ({ ...newFoe(world, den.kind, d.at, each, face), occ: d.occ.id })) : spots.map((t) => newFoe(world, den.kind, t, each, face));
  const missing = defenders.length ? size - defenders.length : 0;
  const kindCamp = world.config.monsters.kinds[den.kind]?.camp;
  const battle: Battle = {
    id: world.nextId++,
    realmId: realm.id,
    denId,
    kind: 'den',
    x: den.x,
    y: den.y,
    start: world.tick,
    total: n,
    lastContact: world.tick,
    foes,
    hits: [],
  };
  world.battles.push(battle);
  if (shaped.surprise) applySurprise(world, battle);
  campAway(den, battle);
  const names = team.map((s) => s.name).join(' and ');
  if (emptyCamp) {
    log(world, realm.id, 'squad', `${names} reached ${denLabel(world, den)}: nobody is home, all ${size} are ${kindCamp?.outText ?? 'away'}. Your soldiers wreck the place.`, { x: den.x, y: den.y, denId });
    return battle;
  }
  const away = missing > 0 ? ` ${missing} more are ${kindCamp?.outText ?? 'away'} and miss the fight.` : '';
  log(world, realm.id, 'squad', `${names} reached ${denLabel(world, den)}: ${n} of them come out to fight (strength ${(each * n).toFixed(0)} against your ${Math.round(team.reduce((a, s) => a + squadPower(world, s), 0))}).${away} Hit them from the side or behind for more damage; run in from 3 tiles away to charge.${shaped.note}`, { x: den.x, y: den.y, denId });
  return battle;
}

/** An expedition reaches the cave: the fight starts at the first stage not yet taken. */
function startExpeditionBattle(world: World, realm: Realm, team: Squad[], den: Den): Battle {
  const stage = den.expedition?.stage ?? 0;
  const battle: Battle = { id: world.nextId++, realmId: realm.id, denId: den.id, kind: 'den', x: den.x, y: den.y, start: world.tick, total: 0, lastContact: world.tick, foes: [], hits: [], stage };
  const face = team[0] ? angleTo(den, team[0]) : 0;
  spawnStage(world, battle, den, (n) => spotsAround(world, den, n), face);
  world.battles!.push(battle);
  const tier = tierOf(world, den);
  log(world, realm.id, 'squad', `${team.map((s) => s.name).join(' and ')} go down into ${denLabel(world, den)}: stage ${stage + 1} of ${tier.stages}, ${battle.foes.length} ${world.config.monsters.kinds[den.kind]?.monsters.toLowerCase() ?? 'monsters'} (strength ${stageStrength(world, den, stage).toFixed(0)} against your ${Math.round(team.reduce((a, s) => a + squadPower(world, s), 0))}).`, { x: den.x, y: den.y, denId: den.id });
  return battle;
}

/** A pack of animals turns up near the village (an event's "track them"): your nearest free squad goes after it. */
export function startHunt(world: World, realm: Realm, kind: string, count: number, power: number): Battle | null {
  const hut = hutOf(world, realm);
  let spot: { x: number; y: number } | null = null;
  for (let tries = 0; tries < 80 && !spot; tries++) {
    const a = random(world) * Math.PI * 2;
    const d = 9 + random(world) * 6;
    const t = { x: Math.round(hut.x + Math.cos(a) * d), y: Math.round(hut.y + Math.sin(a) * d) };
    if (!isWalkable(world, t.x, t.y)) continue;
    if (world.buildings.some((b) => Math.abs(b.x - t.x) <= 2 && Math.abs(b.y - t.y) <= 2)) continue;
    if (!routeFor(world, hut, t)) continue;
    spot = t;
  }
  if (!spot) return null;
  world.battles ??= [];
  const spots = spotsAround(world, spot, count);
  const name = world.config.monsters.kinds[kind]?.monsters.toLowerCase() ?? kind;
  const battle: Battle = {
    id: world.nextId++,
    realmId: realm.id,
    denId: -1,
    kind: 'pack',
    label: `the pack of ${name}`,
    x: spot.x,
    y: spot.y,
    start: world.tick,
    total: spots.length,
    lastContact: world.tick,
    foes: spots.map((t) => newFoe(world, kind, t, power, angleTo(t, hut))),
    hits: [],
  };
  world.battles.push(battle);
  const sq = freeSquad(world, realm, spot);
  const sent = sq && !orderSquad(world, realm, sq.id, { kind: 'attack', battleId: battle.id }, '') ? sq : null;
  log(world, realm.id, 'squad', `Tracks in the snow: ${battle.label} is ${Math.round(dist(hut, spot))} tiles from the hall. ${sent ? `${sent.name} is on its way.` : 'Send a squad: select it and right-click the pack.'} Packs go for your sides and back: keep your squads together and facing them.`, spot);
  return battle;
}

/** Everyone near enough to count as in the fight. */
function inFight(world: World, b: Battle, s: Squad): boolean {
  if (b.kind === 'raid') return inRaid(world, b, s);
  const cfg = world.config.squads.battle;
  if (dist(s, b) <= cfg.aggro + 2) return true;
  return b.foes.some((f) => dist(f, s) <= cfg.aggro);
}

/** Where a monster goes for: pack animals circle to their prey's side and back, the rest come straight on. */
function approach(world: World, f: Foe, i: number, target: Squad, pack: boolean): { x: number; y: number } {
  if (!pack) return { x: Math.round(target.x), y: Math.round(target.y) };
  const offs = [Math.PI, 2.1, -2.1, 1.6, -1.6, 2.6, -2.6];
  const a = (target.facing ?? angleTo(target, f)) + offs[i % offs.length]!;
  const t = { x: Math.round(target.x + Math.cos(a)), y: Math.round(target.y + Math.sin(a)) };
  return isWalkable(world, t.x, t.y) ? t : { x: Math.round(target.x), y: Math.round(target.y) };
}

/** One tick of a monster walking toward a goal. It re-routes when the goal has moved a tile or more (a squad on the move), and every 12 ticks. */
export function stepFoe(world: World, f: Foe, goal: { x: number; y: number }, ticksPerTile: number, stopShort: boolean): void {
  const moved = !f.goal || Math.max(Math.abs(f.goal.x - goal.x), Math.abs(f.goal.y - goal.y)) >= 2;
  if (f.path.length === 0 || moved || world.tick % 12 === 0) {
    const fresh = f.path.length === 0;
    const path = routeFor(world, f, goal);
    f.path = path ? path.slice(0, Math.max(0, path.length - (stopShort ? 1 : 0))) : [];
    f.goal = { x: goal.x, y: goal.y };
    // Keep the step in progress when only the route changed, so a chasing monster is not held back by re-routing.
    if (fresh) f.moveTicks = 0;
  }
  if (!f.path.length) return;
  f.moveTicks += 1;
  if (f.moveTicks < ticksPerTile) return;
  const next = f.path.shift()!;
  f.facing = angleTo(f, next);
  f.x = next.x;
  f.y = next.y;
  f.moveTicks = 0;
}

/** Keep a blow for the screen: every blow that is worth calling out, and one swing in six of the steady trading of blows. */
function record(world: World, b: Battle, hit: Omit<BattleHit, 'tick'>, every: number): void {
  // Charges and breaks always show; side and back blows are called out every third swing, so the screen does not flood.
  const once = hit.tag === 'charge' || hit.tag === 'break';
  const period = once ? 1 : hit.tag === 'flank' || hit.tag === 'rear' ? every * 3 : every;
  if ((world.tick + hit.from * 7 + hit.to) % period !== 0) {
    if (!hit.tag || once || (world.tick + hit.from * 7 + hit.to) % every !== 0) return;
    // A plain swing on the off beats of the call-outs.
    const { tag: _tag, ...plain } = hit;
    void _tag;
    hit = plain;
  }
  b.hits ??= [];
  b.hits.push({ tick: world.tick, ...hit, amount: Math.round(hit.amount * (once ? 1 : every) * 100) / 100 });
}

/** A squad hurt in a fight loses heart; at the bottom it breaks and runs home. */
export function shakeSquad(world: World, realm: Realm, s: Squad, share: number, side: Side, died: number): boolean {
  const t = tactics(world);
  s.morale = Math.max(0, moraleOf(s) - (moraleLoss(world, share, side) + died * t.moraleDeath) / squadStat(s, 'morale'));
  if (s.morale > t.routAt || isRouting(world, s)) return false;
  s.routUntil = world.tick + t.routTicks;
  log(world, realm.id, 'squad', `${s.name} has lost heart and is running home! They will rally in a while. Fresh squads, a shield wall and not getting hit from behind keep spirits up.`, s);
  goHome(world, realm, s);
  return true;
}

/** Every tick: monsters move and strike, squads strike back, the fallen fall, and the fight ends when one side is gone. */
export function updateBattles(world: World): void {
  if (!world.battles?.length) return;
  const cfg = world.config.squads.battle;
  const t = tactics(world);
  const guard = world.config.monsters.guardPower;
  // An even fight (power = strength) takes evenFightTicks: each point of power removes 1/evenFightTicks of a point of monster health per tick.
  const hitRate = 1 / cfg.evenFightTicks;
  // ...and over that time a squad loses woundShare of its health: health per tick per point of monster power.
  const woundRate = cfg.woundShare / (guard * cfg.evenFightTicks);
  const brawl = brawlOn(world);
  for (const b of world.battles) {
    pruneBlows(world, b);
    const realm = world.realms.find((r) => r.id === b.realmId);
    if (!realm) continue;
    const pack = b.kind === 'pack';
    const den = pack ? undefined : world.dens.find((d) => d.id === b.denId);
    const squads = realm.squads.filter((s) => squadMembers(world, s).some((v) => isFit(world, v)));
    const near = squads.filter((s) => inFight(world, b, s));
    if (near.length) b.lastContact = world.tick;
    // An expedition waiting on a choice between two stages: nobody fights until it is decided.
    if (b.pause && den) {
      if (!b.pause.done) {
        if (realm.squads.some((s) => sentHere(s, b))) b.lastContact = world.tick;
        else {
          realm.events = realm.events.filter((e) => e.uid !== b.pause!.uid);
          delete b.pause;
          expeditionFailed(world, realm, den, 'the squads pulled out');
        }
        continue;
      }
      delete b.pause;
      const face = near[0] ? angleTo(den, near[0]) : 0;
      enterNextStage(world, realm, b, den, (n) => spotsAround(world, den, n), face);
      continue;
    }
    // Squads sent after one monster: follow it.
    for (const s of realm.squads) {
      if (s.order.kind !== 'engage' || s.order.battleId !== b.id || isRouting(world, s)) continue;
      const foe = b.foes.find((f) => f.id === s.order.foeId);
      if (!foe) {
        s.order = { kind: 'move', x: s.x, y: s.y, by: s.order.by, tick: world.tick, battleId: b.id };
        s.path = [];
        s.state = 'holding';
        continue;
      }
      const reach = squadReach(world, squadMembers(world, s).filter((v) => isFit(world, v)), cfg.reach);
      if (dist(s, foe) <= reach) {
        if (s.state === 'marching') {
          s.path = [];
          s.state = 'holding';
        }
      } else if (s.path.length === 0 || world.tick % 8 === 0) {
        const path = routeFor(world, s, { x: foe.x, y: foe.y });
        if (path) {
          s.path = path.slice(0, Math.max(0, path.length - 1));
          s.state = s.path.length ? 'marching' : 'holding';
          if (s.path.length && s.moveTicks > 0 && world.tick % 8 === 0) s.moveTicks = Math.min(s.moveTicks, 1);
        }
      }
    }
    // Squads sent to attack go for the nearest enemy that is not already in reach (squads ordered to move hold where you put them).
    if (world.tick % 10 === 0) {
      for (const s of near) {
        // A pressing squad goes after them by itself, whatever its order.
        const press = stanceOf(s) === 'press';
        if ((!press && (!sentHere(s, b) || s.order.kind !== 'attack')) || s.state !== 'holding' || isRouting(world, s)) continue;
        const reach = squadReach(world, squadMembers(world, s).filter((v) => isFit(world, v)), cfg.reach);
        if (b.foes.some((f) => !f.fleeing && dist(f, s) <= reach)) continue;
        const foe = b.foes.filter((f) => !f.fleeing).sort((p, q) => dist(p, s) - dist(q, s) || p.id - q.id)[0];
        if (!foe || dist(foe, s) > Math.max(cfg.aggro + 6, press ? world.config.squads.stances.pressRange : 0)) continue;
        chaseTo(world, s, foe);
      }
    }
    const raid = b.kind === 'raid';
    if (raid) raidTick(world, realm, b, squads, cfg.reach);
    // Monsters: pick a squad (and stay on it), close in, strike. Broken ones run.
    const fallen = new Set<number>();
    b.foes.forEach((f, i) => {
      const speed = Math.max(1, Math.round(cfg.foeTicksPerTile * (pack ? 0.6 : 1)));
      // Broken raiders and den defenders run back to their den; a broken pack scatters away from the soldiers.
      if (f.fleeing && (raid || den)) {
        stepFoe(world, f, raidFleeGoal(world, b, f), speed, false);
        return;
      }
      if (f.fleeing) {
        const from = [...near].sort((p, q) => dist(p, f) - dist(q, f))[0];
        const a = from ? angleTo(from, f) : angleTo(b, f);
        stepFoe(world, f, { x: Math.round(f.x + Math.cos(a) * 6), y: Math.round(f.y + Math.sin(a) * 6) }, speed, false);
        return;
      }
      // Squads in thick woods are noticed only when much closer, until they start fighting.
      const seen = (s: Squad) => (s.state === 'fighting' ? 1 : hiddenFactor(world, s));
      // Den monsters guard their den (and let go past the leash); a hunted pack fights anyone who comes after it; raiders turn on squads that come near.
      const pool = pack ? near : raid ? raidPool(world, f, near) : dist(f, b) > cfg.leash ? [] : near.filter((s) => dist(s, b) <= cfg.leash && (dist(s, b) <= cfg.aggro * seen(s) || dist(s, f) <= cfg.aggro * seen(s)));
      let target = pool.find((s) => s.id === f.target);
      if (!target) target = [...pool].sort((p, q) => dist(p, f) - dist(q, f) || p.id - q.id)[0];
      f.target = target ? target.id : null;
      const reach = f.reach ?? cfg.reach;
      const stunned = (f.stunUntil ?? -1) > world.tick;
      if (!target && raid) {
        const goal = raidGoal(world, realm, b, f);
        if (goal) stepFoe(world, f, goal, speed, false);
        return;
      }
      if (!target) {
        f.hp = Math.min(f.maxHp, f.hp + f.maxHp / 1200); // they lick their wounds
        if (dist(f, b) > 2) stepFoe(world, f, { x: b.x, y: b.y }, speed, false);
        return;
      }
      if (stunned) return;
      if (dist(f, target) > reach) {
        stepFoe(world, f, approach(world, f, i, target, pack), speed, !pack);
        return;
      }
      const side = sideOf(target, target.facing, f);
      // Pack animals in front of the squad slip round to its side or back (all but the one holding its attention).
      if (pack && side === 'front' && i > 0 && target.state !== 'marching') {
        const to = approach(world, f, i, target, true);
        if ((to.x !== f.x || to.y !== f.y) && dist(to, target) <= reach) {
          stepFoe(world, f, to, speed, false);
          return;
        }
      }
      f.path = [];
      f.facing = angleTo(f, target);
      // Blow by blow: the monster raises its blow and it lands a moment later (nothing this tick otherwise).
      if (brawl && swing(world, bodyOf(world, f, f.id), true, f.id) !== 'strike') return;
      // Strike: the blow lands on one soldier (the freshest in reach steps up; a boss picks off the most hurt),
      // harder from the side and back, softer into a shield wall. Blow by blow: the nearest takes it, unless
      // he is badly hurt and a mate steps in.
      const units = unitsOf(world, target, squadMembers(world, target));
      if (!units.length) return;
      const ranged = reach > cfg.reach + 0.5;
      const bc = brawlCfg(world);
      const picked = f.boss ? { unit: [...units].sort((p, q) => p.v.hp - q.v.hp || p.v.id - q.v.id)[0]!, covered: false } : brawl ? nearUnit(f, units, reach + engageCfg(world).step, bc.cover, bc.coverReach)! : { unit: frontUnit(f, units, reach + engageCfg(world).step)!, covered: false };
      const victimUnit = picked.unit;
      const roll = brawl ? rollBlow(world, f.id, victimUnit.v.id, victimUnit.shield, side === 'front') : { mult: 1, out: 'hit' as const };
      const onArchers = !ranged && victimUnit.ranged ? t.meleeOnArchers : 1;
      const loss = f.power * woundRate * sideMult(world, side) * takenMult(world, target, side, ranged) * onArchers * takenMultFor(world, target, victimUnit, side, ranged) * (brawl ? cycleTicks(world) * roll.mult : 1);
      const victim = victimUnit.v;
      if (brawl) {
        const vst = bodyOf(world, victim, victim.id);
        const staggered = loss > 0 && !ranged && shove(world, vst, f, victimUnit, loss, f.maxHp / guard);
        const out = picked.covered && roll.out === 'hit' ? 'cover' : staggered && roll.out === 'hit' ? 'stagger' : roll.out;
        keepBlow(world, b, { by: 'foe', u: f.id, to: victim.id, out, dmg: loss });
        if (loss <= 0) return;
      }
      let died = woundSoldiers(world, realm, [victim], f.boss ? loss * world.config.monsters.bossFocus : loss, true);
      if (brawl && died) b.blows![b.blows!.length - 1]!.out = 'kill';
      // Whoever the boss knocks out of the fight does not get up again.
      if (f.boss && !died && !isFit(world, victim)) {
        fallInBattle(world, realm, [victim]);
        died = 1;
        log(world, realm.id, 'squad', `${victim.name} of ${target.name} was cut down by ${world.config.monsters.kinds[f.kind]?.boss ?? 'the boss'}.`, target);
      }
      record(world, b, { by: 'foe', from: f.id, to: target.id, amount: loss, ...(side !== 'front' ? { tag: side } : ranged ? { tag: 'shot' } : {}) }, brawl ? 1 : 6);
      if (shakeSquad(world, realm, target, loss / units.length, side, died)) record(world, b, { by: 'squad', from: target.id, to: target.id, amount: 0, tag: 'break' }, 1);
    });
    // Each soldier strikes from where he stands: the monster his squad was sent after if he can reach it,
    // else the nearest in his reach. Archers reach further (but not through their own side); a squad that ran in charges.
    const unitsBy = new Map<number, Unit[]>(near.map((s) => [s.id, unitsOf(world, s, squadMembers(world, s))]));
    const friends = [...unitsBy.values()].flat();
    if (brawl) {
      // Bodies take up room: soldiers (of every squad here) and monsters are pushed apart, never on top of each other.
      const bodies: Body[] = friends.map((u) => ({ x: u.x, y: u.y, st: bodyOf(world, u.v, u.v.id), mass: 1 }));
      for (const f of b.foes) {
        if (f.hp <= 0) continue;
        const st = bodyOf(world, f, f.id);
        bodies.push({ x: f.x + st.ox, y: f.y + st.oy, st, mass: Math.max(0.5, f.maxHp / guard) });
      }
      separate(world, bodies);
      friends.forEach((u, i) => {
        u.x = bodies[i]!.x;
        u.y = bodies[i]!.y;
      });
    }
    for (const s of near) {
      if (isRouting(world, s) || stanceOf(s) === 'fallback') continue;
      const units = unitsBy.get(s.id) ?? [];
      if (!units.length) continue;
      const form = formationOf(world, s);
      const live = b.foes.filter((f) => f.hp > 0);
      const focusId = s.order.kind === 'engage' ? s.order.foeId : undefined;
      const charging = isCharging(world, s) && form.charge > 0;
      const dealt = new Map<number, { amount: number; tag: BattleHit['tag'] }>();
      let charged: Foe | undefined;
      let turned = false;
      for (const u of units) {
        const foe = pickTarget(u, live, focusId);
        if (brawl) {
          const st = bodyOf(world, u.v, u.v.id);
          settle(world, st);
          // Blow by blow: he strikes when his raised blow comes down (a charge lands at once).
          if (swing(world, st, !!foe, u.v.id) !== 'strike' && !(foe && charging && !u.ranged)) continue;
        }
        if (!foe) continue;
        if (!turned) {
          turned = true;
          if (form.turns && s.state !== 'marching') s.facing = turnToward(world, s.facing, angleTo(s, foe));
        }
        const side = sideOf(foe, foe.facing, u);
        const down = (foe.stunUntil ?? -1) > world.tick || foe.fleeing ? 1.25 : 1;
        let dmg = u.power * hitRate * form.attack * sideMult(world, side) * down * groundTaken(world, foe, u.ranged) * dealtMult(world, s, u) * lineOfFire(world, u, foe, friends);
        let tag: BattleHit['tag'] = side !== 'front' ? side : u.ranged ? 'shot' : undefined;
        const roll = brawl ? rollBlow(world, u.v.id, foe.id, false, side === 'front') : { mult: 1, out: 'hit' as const };
        if (brawl) dmg *= cycleTicks(world) * roll.mult;
        // Ran into them: a charge lands many blows at once and knocks the monster down.
        if (!u.ranged && charging) {
          dmg += u.power * hitRate * t.chargeTicks * squadStat(s, 'initiative') * form.charge * groundCharge(world, u, foe) * sideMult(world, side);
          foe.stunUntil = world.tick + t.stunTicks;
          tag = 'charge';
          charged ??= foe;
        }
        foe.hp -= dmg;
        if (brawl) {
          const fst = bodyOf(world, foe, foe.id);
          const staggered = dmg > 0 && !u.ranged && shove(world, fst, u, foe, dmg / foe.maxHp, (guard / Math.max(0.5, foe.maxHp)) * (tag === 'charge' ? 3 : 1));
          const out = tag === 'charge' ? 'charge' : foe.hp <= 0 ? 'kill' : staggered && roll.out === 'hit' ? 'stagger' : roll.out;
          keepBlow(world, b, { by: 'squad', u: u.v.id, to: foe.id, out, dmg: dmg / foe.maxHp });
          if (dmg <= 0) continue;
        }
        if (!foe.fleeing) foe.morale = Math.max(0, moraleOf(foe) - (dmg / foe.maxHp) * t.foeMoraleHit * sideMult(world, side));
        const prev = dealt.get(foe.id);
        dealt.set(foe.id, { amount: (prev?.amount ?? 0) + dmg, tag: prev?.tag === 'charge' ? 'charge' : (tag ?? prev?.tag) });
        gainXp(world, [u.v], world.config.troops.xpPerFightTick);
        if (foe.hp <= 0) fallen.add(foe.id);
      }
      if (!dealt.size) continue;
      s.run = 0;
      if (charged) chargeSpent(s);
      if (charged) {
        const side = sideOf(charged, charged.facing, s);
        log(world, realm.id, 'squad', `${s.name} charges into the ${world.config.monsters.kinds[charged.kind]?.monsters.toLowerCase() ?? charged.kind}${side !== 'front' ? ` from the ${side === 'rear' ? 'back' : 'side'}` : ''}!`, s);
      }
      for (const [id, d] of dealt) record(world, b, { by: 'squad', from: s.id, to: id, amount: d.amount, ...(d.tag ? { tag: d.tag } : {}) }, brawl ? 1 : 6);
    }
    // The fallen dishearten the rest; the broken run.
    for (const f of b.foes) {
      if (f.hp <= 0 || f.fleeing || f.boss) continue;
      if (fallen.size) f.morale = Math.max(0, moraleOf(f) - fallen.size * t.foeMoraleDeath);
      if (moraleOf(f) <= t.foeBreakAt) {
        f.fleeing = true;
        f.fleeUntil = world.tick + t.fleeTicks;
        f.target = null;
        f.path = [];
        record(world, b, { by: 'foe', from: f.id, to: f.id, amount: 0, tag: 'break' }, 1);
      }
    }
    // Squads sent here with nobody left standing fall back.
    for (const s of realm.squads) {
      if (!sentHere(s, b) || squadMembers(world, s).some((v) => isFit(world, v))) continue;
      log(world, realm.id, 'squad', `${s.name} has nobody left fit to fight and falls back.`, s);
      goHome(world, realm, s);
    }
    const ran = b.foes.filter((f) => f.fleeing && (f.fleeUntil ?? 0) <= world.tick).length;
    if (den) campFallen(den, b.foes.flatMap((f) => (f.hp <= 0 && f.occ !== undefined ? [f.occ] : [])));
    b.foes = b.foes.filter((f) => f.hp > 0 && !(f.fleeing && (f.fleeUntil ?? 0) <= world.tick));
    b.hits = (b.hits ?? []).filter((h) => world.tick - h.tick <= t.hitShowTicks);
    if (raid) {
      if (raidEnds(world, realm, b, ran)) b.foes = [];
      continue;
    }
    if (b.foes.length === 0 && den && b.stage !== undefined && den.expedition?.realmId === realm.id) {
      const face = near[0] ? angleTo(den, near[0]) : 0;
      if (expeditionStageWon(world, realm, b, den, (n) => spotsAround(world, den, n), face)) continue;
      win(world, realm, b, undefined, ran);
    } else if (b.foes.length === 0) win(world, realm, b, den, ran);
    else if (world.tick - b.lastContact > cfg.giveUpTicks) giveUp(world, realm, b, den);
  }
  world.battles = world.battles.filter((x) => x.foes.length > 0 || x.pause);
}

function sentHere(s: Squad, b: Battle): boolean {
  const o = s.order;
  if (o.battleId === b.id && (o.kind === 'attack' || o.kind === 'engage')) return true;
  return o.kind === 'attack' && (b.kind ?? 'den') === 'den' && !b.field && o.denId === b.denId;
}

function win(world: World, realm: Realm, b: Battle, den: ReturnType<typeof world.dens.find>, ran: number): void {
  const fled = ran ? ` (${ran} of them ran for it)` : '';
  if (b.kind === 'pack') {
    const hides = Math.max(1, b.total - ran) * 2;
    addStock(world, realm, 'hide', hides);
    addStock(world, realm, 'bone', Math.max(1, b.total - ran));
    for (const d of world.dens) if (d.realmId === realm.id) d.threat = Math.max(0, d.threat - 1);
    realm.grievance -= 2;
    log(world, realm.id, 'squad', `Your soldiers broke ${b.label}${fled}! The fields are safe again. They bring back ${hides} hides and some bone.`, { x: b.x, y: b.y });
    world.incidents.push({ kind: 'loot', realmId: realm.id, x: b.x, y: b.y, tick: world.tick, text: `+${hides} hide` });
  } else if (den && b.field) {
    const killed = Math.max(0, b.total - ran);
    const each = denStrength(world, den) / Math.max(1, campSize(world, den));
    den.threat = Math.max(0, den.threat - killed * world.config.monsters.camps.field.threatPerKill);
    const got = dropsText(world, realm, den, each * killed);
    realm.grievance -= 1;
    const name = (world.config.monsters.kinds[den.kind]?.monsters ?? 'monsters').toLowerCase();
    log(world, realm.id, 'squad', `Your soldiers beat ${b.label ?? `the ${name}`}${fled}: ${killed} fell. ${denLabel(world, den)} is weaker until it grows back.${got.text}`, { x: b.x, y: b.y, denId: den.id });
    if (got.text) world.incidents.push({ kind: 'loot', realmId: realm.id, x: b.x, y: b.y, tick: world.tick, text: got.short });
  } else if (den) {
    const cfgM = world.config.monsters;
    const strength = denStrength(world, den);
    const got = dropsText(world, realm, den, strength * 1.5);
    den.threat = 0;
    den.quietUntil = dayNumber(world) + cfgM.quietDays;
    den.nextRaidDay = Math.max(den.nextRaidDay, den.quietUntil + randomInt(world, 0, cfgM.raidJitter));
    den.warnedFor = -1;
    den.raidAt = null;
    realm.grievance -= 3;
    const label = denLabel(world, den);
    log(world, realm.id, 'squad', `You cleared ${label}${fled}! No raids from it for ${cfgM.quietDays} days.${got.text}`, { x: den.x, y: den.y, denId: den.id });
    if (got.text) world.incidents.push({ kind: 'loot', realmId: realm.id, x: den.x, y: den.y, tick: world.tick, text: got.short });
    // Beaten often enough, the camp moves farther away (camps.ts).
    if (b.stage === undefined) campBeaten(world, den, realm);
  }
  for (const s of realm.squads) {
    if (!sentHere(s, b) && !(s.order.kind === 'move' && s.order.battleId === b.id)) continue;
    gainXp(world, squadMembers(world, s).filter((v) => isFit(world, v)), world.config.troops.xpForWin);
    goHome(world, realm, s);
  }
}

function giveUp(world: World, realm: Realm, b: Battle, den: ReturnType<typeof world.dens.find>): void {
  if (b.kind === 'pack') {
    for (const d of world.dens) if (d.realmId === realm.id) d.threat = Math.min(world.config.monsters.maxThreat, d.threat + 1);
    const label = b.label ?? 'the pack';
    log(world, realm.id, 'squad', `${label[0]!.toUpperCase()}${label.slice(1)} slipped away into the woods. The dens grow bolder.`, { x: b.x, y: b.y });
  } else if (den && b.stage !== undefined && den.expedition?.realmId === realm.id) {
    expeditionFailed(world, realm, den, `the soldiers pulled back with ${b.foes.length} monsters still standing at stage ${b.stage + 1}`);
  } else if (den && b.field) {
    log(world, realm.id, 'squad', `Your soldiers broke off: the ${b.foes.length} ${(world.config.monsters.kinds[den.kind]?.monsters ?? 'monsters').toLowerCase()} still standing slip back toward ${denLabel(world, den)}.`, { x: b.x, y: b.y, denId: den.id });
  } else if (den) {
    den.threat = Math.min(world.config.monsters.maxThreat, den.threat + 1);
    log(world, realm.id, 'squad', `Your soldiers left ${denLabel(world, den)}: the ${b.foes.length} monsters still standing went back in and are angrier than before.`, { x: den.x, y: den.y, denId: den.id });
  }
  b.foes = [];
}

function goHome(world: World, realm: Realm, s: Squad): void {
  delete s.backstep;
  const post = postOf(world, realm);
  s.order = { kind: 'post', x: post.x, y: post.y, by: '', tick: world.tick };
  s.path = routeFor(world, s, post) ?? [];
  s.moveTicks = 0;
  s.state = s.path.length ? 'marching' : 'holding';
}
