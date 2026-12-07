// Live den fights: the den's defenders come out as monsters you can see. Squads fight whatever is
// within reach; monsters go for the nearest squad near their den. Move squads during the fight:
// pull back the wounded, bring fresh ones in, gang up on one monster at a time.
import type { DenBattle as Battle, Realm, Squad } from '@game/shared';
import { dayNumber } from './economy';
import { log } from './log';
import { isWalkable } from './map';
import { denLabel, denStrength, dropsText } from './monsters';
import { findPath } from './path';
import { randomInt } from './rng';
import { isFit, postOf, squadMembers, squadPower, woundSoldiers } from './squads';
import type { World } from './world';
import { gainXp, squadReach } from './troops';

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

export function battleAt(world: World, denId: number): Battle | undefined {
  return (world.battles ?? []).find((b) => b.denId === denId);
}

/** Squads arrived at a den: its defenders come out (or the fight already going on carries on). */
export function startBattle(world: World, realm: Realm, team: Squad[], denId: number): Battle | null {
  const den = world.dens.find((d) => d.id === denId);
  if (!den) return null;
  world.battles ??= [];
  const existing = battleAt(world, denId);
  if (existing) return existing;
  const cfg = world.config.squads.battle;
  const strength = denStrength(world, den);
  const n = Math.max(2, Math.min(cfg.maxFoes, Math.round(strength / cfg.foePower)));
  const each = strength / n;
  const spots: { x: number; y: number }[] = [];
  for (let r = 0; r <= 3 && spots.length < n; r++) {
    for (let dy = -r; dy <= r && spots.length < n; dy++) {
      for (let dx = -r; dx <= r && spots.length < n; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const t = { x: den.x + dx, y: den.y + dy };
        if (isWalkable(world, t.x, t.y) && !spots.some((s) => s.x === t.x && s.y === t.y)) spots.push(t);
      }
    }
  }
  const battle: Battle = {
    id: world.nextId++,
    realmId: realm.id,
    denId,
    x: den.x,
    y: den.y,
    start: world.tick,
    total: n,
    lastContact: world.tick,
    foes: spots.map((t) => ({ id: world.nextId++, kind: den.kind, x: t.x, y: t.y, path: [], moveTicks: 0, hp: each, maxHp: each, power: each, target: null })),
  };
  world.battles.push(battle);
  const names = team.map((s) => s.name).join(' and ');
  log(world, realm.id, 'squad', `${names} reached ${denLabel(world, den)}: ${n} of them come out to fight (strength ${strength.toFixed(0)} against your ${Math.round(team.reduce((a, s) => a + squadPower(world, s), 0))}). Select a squad and right-click to move it: pull back the wounded, bring in fresh soldiers.`, { x: den.x, y: den.y, denId });
  return battle;
}

/** Every tick: monsters move and strike, squads strike back, the fallen fall, and the fight ends when one side is gone. */
export function updateBattles(world: World): void {
  if (!world.battles?.length) return;
  const cfg = world.config.squads.battle;
  const guard = world.config.monsters.guardPower;
  // An even fight (power = strength) takes evenFightTicks: each point of power removes 1/evenFightTicks of a point of monster health per tick.
  const hitRate = 1 / cfg.evenFightTicks;
  // ...and over that time a squad loses woundShare of its health: health per tick per point of monster power.
  const woundRate = cfg.woundShare / (guard * cfg.evenFightTicks);
  for (const b of world.battles) {
    const realm = world.realms.find((r) => r.id === b.realmId);
    if (!realm) continue;
    const den = world.dens.find((d) => d.id === b.denId);
    const squads = realm.squads.filter((s) => squadMembers(world, s).some((v) => isFit(world, v)));
    const near = squads.filter((s) => dist(s, b) <= cfg.aggro + 2);
    if (near.length) b.lastContact = world.tick;
    // Monsters: go for the nearest squad close to the den, else go home.
    for (const f of b.foes) {
      const target = near.filter((s) => dist(s, b) <= cfg.aggro).sort((p, q) => dist(p, f) - dist(q, f) || p.id - q.id)[0];
      f.target = target ? target.id : null;
      const goal = target ?? b;
      if (dist(f, goal) > cfg.reach) {
        if (f.path.length === 0 || world.tick % 20 === 0) {
          const path = findPath(world, f, { x: Math.round(goal.x), y: Math.round(goal.y) });
          f.path = path ? path.slice(0, Math.max(0, path.length - (target ? 1 : 0))) : [];
          f.moveTicks = 0;
        }
        if (f.path.length) {
          f.moveTicks += 1;
          if (f.moveTicks >= cfg.foeTicksPerTile) {
            const next = f.path.shift()!;
            f.x = next.x;
            f.y = next.y;
            f.moveTicks = 0;
          }
        }
      } else if (target) {
        f.path = [];
        // Strike: the squad's fit soldiers lose health.
        const members = squadMembers(world, target).filter((v) => isFit(world, v));
        if (members.length) woundSoldiers(world, realm, members, f.power * woundRate, true);
      }
      if (!target) f.hp = Math.min(f.maxHp, f.hp + f.maxHp / 1200); // they lick their wounds
    }
    // Squads hit the nearest monster within reach (soldiers stand still while fighting unless ordered away).
    // Archers reach further, so they strike before the monsters close in.
    for (const s of near) {
      const fit = squadMembers(world, s).filter((v) => isFit(world, v));
      const reach = squadReach(world, fit, cfg.reach);
      const foe = b.foes.filter((f) => f.hp > 0 && dist(f, s) <= reach).sort((p, q) => p.hp - q.hp || p.id - q.id)[0];
      if (!foe) continue;
      foe.hp -= squadPower(world, s) * hitRate;
      gainXp(world, fit, world.config.troops.xpPerFightTick);
    }
    // Squads sent here with nobody left standing fall back to their post.
    for (const s of realm.squads) {
      if (s.order.kind !== 'attack' || s.order.denId !== b.denId || squadMembers(world, s).some((v) => isFit(world, v))) continue;
      log(world, realm.id, 'squad', `${s.name} has nobody left fit to fight and falls back.`, s);
      goHome(world, realm, s);
    }
    b.foes = b.foes.filter((f) => f.hp > 0);
    if (b.foes.length === 0 && den) {
      const cfgM = world.config.monsters;
      const strength = denStrength(world, den);
      const got = dropsText(world, realm, den, strength * 1.5);
      den.threat = 0;
      den.quietUntil = dayNumber(world) + cfgM.quietDays;
      den.nextRaidDay = Math.max(den.nextRaidDay, den.quietUntil + randomInt(world, 0, cfgM.raidJitter));
      den.warnedFor = -1;
      den.raidAt = null;
      realm.grievance -= 3;
      log(world, realm.id, 'squad', `You cleared ${denLabel(world, den)}! No raids from it for ${cfgM.quietDays} days.${got.text}`, { x: den.x, y: den.y, denId: den.id });
      if (got.text) world.incidents.push({ kind: 'loot', realmId: realm.id, x: den.x, y: den.y, tick: world.tick, text: got.short });
      for (const s of realm.squads) {
        if (s.order.kind !== 'attack' || s.order.denId !== den.id) continue;
        gainXp(world, squadMembers(world, s).filter((v) => isFit(world, v)), world.config.troops.xpForWin);
        goHome(world, realm, s);
      }
    } else if (world.tick - b.lastContact > cfg.giveUpTicks && den) {
      den.threat = Math.min(world.config.monsters.maxThreat, den.threat + 1);
      log(world, realm.id, 'squad', `Your soldiers left ${denLabel(world, den)}: the ${b.foes.length} monsters still standing went back in and are angrier than before.`, { x: den.x, y: den.y, denId: den.id });
      b.foes = [];
    }
  }
  world.battles = world.battles.filter((b) => b.foes.length > 0);
}

function goHome(world: World, realm: Realm, s: Squad): void {
  const post = postOf(world, realm);
  s.order = { kind: 'post', x: post.x, y: post.y, by: '', tick: world.tick };
  s.path = findPath(world, s, post) ?? [];
  s.moveTicks = 0;
  s.state = s.path.length ? 'marching' : 'holding';
}
