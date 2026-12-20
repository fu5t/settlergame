// The combat engine: every soldier is a unit with its own spot, health and target.
// A squad is still what you command (one path, one facing, one formation); its soldiers stand in
// formation slots around the squad's spot. Each soldier picks the nearest enemy in reach of where
// he stands and strikes it with his own power and weapon; an enemy's blow lands on one soldier
// (whoever is fresh in reach steps up to take it, so the front rank rotates). Den fights, hunts,
// raids, taking a hamlet and fights between villages all use these same rules (the facing, flank,
// charge and morale maths stay in tactics.ts). Units are stepped in id order: no dice here.
import type { Formation, Squad, Villager } from '@game/shared';
import type { CombatRole } from './configTypes';
import { isFit, soldierPower } from './squads';
import { isRanged, kitOf, weaponReach } from './troops';
import type { World } from './world';

type P = { x: number; y: number };

/** One soldier in a fight: where he stands now and how far he strikes from. */
export interface Unit {
  v: Villager;
  squad: Squad;
  x: number;
  y: number;
  /** How far he can strike from his spot (his weapon's reach plus the step he may take off his slot). */
  reach: number;
  ranged: boolean;
  power: number;
  /** What he is good at, from his weapon (config squads.roles), and whether he carries a shield. */
  role: CombatRole;
  shield: boolean;
}

export const engageCfg = (world: World) => world.config.squads.engage;
export const unitDist = (a: P, b: P): number => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Where soldier `i` of `n` stands, in tiles from the squad's spot, by formation and facing.
 * Pure geometry, shared with the page so soldiers are drawn where the sim has them.
 */
export function slotOffset(formation: Formation | undefined, facing: number | undefined, i: number, n: number): P {
  const f = facing ?? Math.PI / 2;
  const fx = Math.cos(f);
  const fy = Math.sin(f);
  // "Right" of the facing direction: soldiers spread along it.
  const rx = -fy;
  const ry = fx;
  // Each body keeps about two thirds of a tile to itself (people are drawn big): wide lines fold into ranks behind the first.
  let along = 0;
  let fwd = 0;
  const ranked = (gap: number, per: number, stagger: number) => {
    const rank = Math.floor(i / per);
    const inRank = Math.min(per, n - rank * per);
    along = (i % per - (inRank - 1) / 2) * gap + (rank % 2 ? stagger : 0);
    fwd = -rank * gap;
  };
  switch (formation ?? 'line') {
    case 'shieldwall':
      ranked(0.6, 6, 0);
      fwd += 0.06;
      break;
    case 'loose':
      ranked(0.95, 4, 0.45);
      fwd += i % 2 ? -0.2 : 0.1;
      break;
    case 'wedge': {
      if (i === 0) break;
      const rank = Math.ceil(i / 2);
      along = (i % 2 ? -1 : 1) * rank * 0.6;
      fwd = -rank * 0.6;
      break;
    }
    default:
      ranked(0.7, 5, 0.35);
  }
  return { x: rx * along + fx * fwd, y: ry * along + fy * fwd };
}

/** The squad's soldiers as units, in id order, standing in their slots around the squad's spot. Only the fit fight. */
export function unitsOf(world: World, squad: Squad, members: Villager[]): Unit[] {
  const fit = members.filter((v) => isFit(world, v)).sort((a, b) => a.id - b.id);
  const step = engageCfg(world).step;
  const base = world.config.squads.battle.reach;
  const roles = world.config.squads.roles.weapons;
  return fit.map((v, i) => {
    const o = slotOffset(squad.formation, squad.facing, i, fit.length);
    const k = kitOf(v);
    return { v, squad, x: squad.x + o.x + (v.fx?.ox ?? 0), y: squad.y + o.y + (v.fx?.oy ?? 0), reach: weaponReach(world, v, base) + step, ranged: isRanged(world, v), power: soldierPower(world, v), role: roles[k.weapon] ?? 'fighter', shield: !!k.shield };
  });
}

/**
 * Who takes a blow struck from `from` with this reach: the freshest soldier in reach steps up to meet
 * it (the front rank rotates, so one man is not cut down while the rest stand by); with nobody in
 * reach, the nearest. Ties: nearer, then lower id.
 */
export function frontUnit(from: P, units: Unit[], reach: number): Unit | undefined {
  let fresh: Unit | undefined;
  let freshD = Infinity;
  let near: Unit | undefined;
  let nearD = Infinity;
  for (const u of units) {
    const d = unitDist(u, from);
    if (d < nearD) {
      near = u;
      nearD = d;
    }
    if (d <= reach && (!fresh || u.v.hp > fresh.v.hp || (u.v.hp === fresh.v.hp && d < freshD))) {
      fresh = u;
      freshD = d;
    }
  }
  return fresh ?? near;
}

/** The nearest of `targets` this unit can strike from where it stands (a chosen focus first). Ties: weaker, then lower id. */
export function pickTarget<T extends P & { id: number; hp: number }>(u: Unit, targets: T[], focus?: number): T | undefined {
  let best: T | undefined;
  let bestD = Infinity;
  for (const t of targets) {
    const d = unitDist(u, t);
    if (d > u.reach) continue;
    if (focus !== undefined && t.id === focus) return t;
    if (!best || d < bestD || (d === bestD && (t.hp < best.hp || (t.hp === best.hp && t.id < best.id)))) {
      best = t;
      bestD = d;
    }
  }
  return best;
}

/**
 * Who takes a blow when fighters swing one by one (config squads.brawl): the soldier nearest the striker;
 * if he is badly hurt and a fresher mate stands right by him, the mate steps in and takes it (covered).
 * So men do fall during a fight, but a squad shields its wounded. Ties: lower id.
 */
export function nearUnit(from: P, units: Unit[], reach: number, cover: number, coverReach: number): { unit: Unit; covered: boolean } | undefined {
  let near: Unit | undefined;
  let nearD = Infinity;
  for (const u of units) {
    const d = unitDist(u, from);
    if (d < nearD || (d === nearD && near && u.v.id < near.v.id)) {
      near = u;
      nearD = d;
    }
  }
  if (!near) return undefined;
  if (nearD > reach) return { unit: frontUnit(from, units, reach) ?? near, covered: false };
  if (near.v.hp >= cover) return { unit: near, covered: false };
  let mate: Unit | undefined;
  for (const u of units) {
    if (u === near || unitDist(u, near) > coverReach || u.v.hp < near.v.hp + 0.3) continue;
    if (!mate || u.v.hp > mate.v.hp || (u.v.hp === mate.v.hp && u.v.id < mate.v.id)) mate = u;
  }
  return mate ? { unit: mate, covered: true } : { unit: near, covered: false };
}
