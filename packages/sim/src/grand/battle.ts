// Battles. Each side forms up: a front line of foot (and monsters), shooters
// behind it, horse on the wings. Early in a battle the shooters do most of the
// killing; then the lines meet. Spare horsemen ride round the flanks, where they
// hurt more and frighten more, unless pikes stand in the way. Men rarely die to
// the last: regiments break when their morale runs out, and a side whose line
// breaks runs, with the enemy's horse cutting down the fleeing.
import type { GTerrain, Regiment } from '@game/shared';
import type { GrandConfig } from './config';
import type { UnitDef } from './content/units';

export interface BattleSide {
  regs: Regiment[];
  /** The general's war skill (0..6). */
  mil: number;
  /** Fighting on home ground in this terrain (the defender) gets its defence bonus. */
  defending: boolean;
  /** Regiments that have broken and left the field. */
  routed: Set<number>;
  /** Men lost so far. */
  lost: number;
  /** Gear and drill from the realm's knowledge: shares added to melee, ranged, defence and morale; enemyMorale (negative) frightens the foe. */
  mods?: { melee?: number; ranged?: number; defence?: number; morale?: number; enemyMorale?: number };
}

export interface RoundResult {
  /** Index of the side that broke (0 or 1), or null if the battle goes on. */
  broken: 0 | 1 | null;
  story: string[];
}

type Rand = () => number;

function unitOf(cfg: GrandConfig, r: Regiment): UnitDef {
  return cfg.units[r.unit] ?? cfg.units.levy!;
}

/** Who stands where. */
export function formation(cfg: GrandConfig, side: BattleSide): { front: Regiment[]; back: Regiment[]; horse: Regiment[] } {
  const live = side.regs.filter((r) => !side.routed.has(r.id) && r.men > 0);
  const front: Regiment[] = [];
  const back: Regiment[] = [];
  const horse: Regiment[] = [];
  for (const r of live) {
    const role = unitOf(cfg, r).role;
    if (role === 'ranged' || role === 'mage') back.push(r);
    else if (role === 'cavalry') horse.push(r);
    else front.push(r);
  }
  // Nobody to hold the line: the horse, then the shooters, step up.
  if (!front.length) front.push(...horse.splice(0), ...back.splice(0));
  front.sort((a, b) => b.men - a.men);
  const width = cfg.army.battleWidth;
  // Only so many fit in the line; the rest wait in reserve.
  return { front: front.slice(0, width), back: back.slice(0, width), horse };
}

export function sideMen(side: BattleSide): number {
  return side.regs.reduce((s, r) => s + (side.routed.has(r.id) ? 0 : r.men), 0);
}

function strength(r: Regiment): number {
  return (r.men / 1000) * (1 + r.xp / 200);
}

/**
 * Fight one day. Damage is spread over the enemy line; morale falls with losses,
 * with being flanked and with being shot at. Returns which side broke, if any.
 */
export function fightRound(cfg: GrandConfig, sides: [BattleSide, BattleSide], round: number, terrain: GTerrain, rand: Rand, names: [string, string]): RoundResult {
  const story: string[] = [];
  const forms = [formation(cfg, sides[0]), formation(cfg, sides[1])] as const;
  const t = cfg.terrains[terrain];
  // Ranged rules the first two days, while the lines close; then melee does.
  const volley = round < 2;
  const hits: Map<Regiment, { men: number; morale: number }>[] = [new Map(), new Map()];
  const hit = (side: 0 | 1, r: Regiment, men: number, morale: number) => {
    const h = hits[side]!.get(r) ?? { men: 0, morale: 0 };
    h.men += men;
    h.morale += morale;
    hits[side]!.set(r, h);
  };
  for (const a of [0, 1] as const) {
    const b = (1 - a) as 0 | 1;
    const me = forms[a];
    const them = forms[b];
    if (!them.front.length && !them.back.length && !them.horse.length) continue;
    const roll = 0.7 + Math.floor(rand() * 6) * 0.1 + sides[a].mil * 0.05;
    const gear = sides[a].mods ?? {};
    const theirDefence = (sides[b].defending ? 1 + (t?.defence ?? 0) : 1) * (1 + (sides[b].mods?.defence ?? 0));
    const spread = (targets: Regiment[], dmg: number, moraleExtra: number) => {
      if (!targets.length) return;
      const total = targets.reduce((s, r) => s + r.men, 0) || 1;
      for (const r of targets) {
        const share = r.men / total;
        const u = unitOf(cfg, r);
        const men = (dmg * share * cfg.army.battleKill) / (u.defence * theirDefence);
        hit(b, r, men, moraleExtra * share);
      }
    };
    // Shooters fire at the enemy line (or at whatever is left).
    let ranged = 0;
    let mages = 0;
    for (const r of me.back) {
      const u = unitOf(cfg, r);
      ranged += strength(r) * u.ranged * (volley ? 1.4 : 0.6);
      if (u.role === 'mage') mages++;
    }
    for (const r of me.front) ranged += strength(r) * unitOf(cfg, r).ranged * 0.3;
    spread(them.front.length ? them.front : them.back.length ? them.back : them.horse, ranged * roll * (1 + (gear.ranged ?? 0)), volley ? 0.02 : 0);
    if (round === 0 && mages && rand() < 0.7) story.push(`The ${names[a]} battle mages open with fire and lightning.`);
    else if (round === 0 && me.back.length >= 2) story.push(`${names[a]} arrows darken the sky.`);
    // The lines meet.
    let melee = 0;
    for (const r of me.front) melee += strength(r) * unitOf(cfg, r).melee * (volley ? 0.35 : 1);
    spread(them.front.length ? them.front : them.back.length ? them.back : them.horse, melee * roll * (1 + (gear.melee ?? 0)), volley ? 0 : 0.01);
    // Horse against horse first; any spare horsemen ride round the flank.
    const myHorse = me.horse.reduce((s, r) => s + strength(r), 0);
    const theirHorse = them.horse.reduce((s, r) => s + strength(r), 0);
    if (myHorse > 0 && !volley) {
      let cav = 0;
      let flank = 0;
      for (const r of me.horse) {
        const u = unitOf(cfg, r);
        cav += strength(r) * u.melee * (1 + (gear.melee ?? 0));
        flank += u.flank;
      }
      flank /= me.horse.length;
      if (theirHorse > 0) spread(them.horse, cav * roll * 0.8, 0);
      const spare = Math.max(0, myHorse - theirHorse) / myHorse;
      if (spare > 0.2) {
        // Pikes in the line make flanking costly for the riders.
        const pikes = them.front.reduce((s, r) => s + strength(r) * unitOf(cfg, r).antiCav, 0);
        const line = them.front.reduce((s, r) => s + strength(r), 0) || 1;
        // A line full of spears blunts the charge.
        const blunt = 1 - 0.45 * Math.min(1, pikes / line);
        const targets = [...them.back, ...them.front];
        spread(targets, cav * spare * roll * (1 + flank) * blunt, 0.04 * spare * me.horse.length * blunt);
        // The pikes hit back at my riders.
        if (pikes > 0) for (const r of me.horse) hit(a, r, ((pikes * spare * 0.9 * cfg.army.battleKill) / unitOf(cfg, r).defence) * (r.men / Math.max(1, me.horse.reduce((s, x) => s + x.men, 0))), 0);
        if (round === 2) story.push(pikes > 0.5 ? `The ${names[a]} riders swing round the flank and find a hedge of pikes.` : `The ${names[a]} riders crash into the enemy flank.`);
      }
    }
  }
  // Apply losses and morale.
  let broken: 0 | 1 | null = null;
  for (const s of [0, 1] as const) {
    const side = sides[s];
    const priests = forms[s].back.filter((r) => unitOf(cfg, r).role === 'mage' && unitOf(cfg, r).morale > 1.2).length;
    const steady = 1 - Math.min(0.3, priests * 0.1);
    let firstRout = '';
    for (const [r, h] of hits[s]!) {
      const killed = Math.min(r.men, Math.round(h.men));
      const u = unitOf(cfg, r);
      const share = r.men > 0 ? killed / r.men : 1;
      r.men -= killed;
      side.lost += killed;
      const fear = 1 - (sides[1 - s]!.mods?.enemyMorale ?? 0);
      r.morale -= ((share * cfg.army.moraleLoss + h.morale + 0.015) * steady * fear) / (u.morale * (1 + (side.mods?.morale ?? 0)));
      if (r.morale <= 0 || r.men < 50) {
        r.morale = Math.max(0, r.morale);
        side.routed.add(r.id);
        firstRout ||= u.name;
      }
    }
    if (firstRout) story.push(`The ${names[s]} ${firstRout.toLowerCase()} break and run.`);
    const f = formation(cfg, side);
    const men = sideMen(side);
    const start = side.regs.reduce((t, r) => t + r.men, 0) + side.lost;
    const morale = side.regs.filter((r) => !side.routed.has(r.id)).reduce((t, r) => t + r.morale * r.men, 0) / Math.max(1, men);
    if (!f.front.length || men < start * 0.15 || morale < 0.12) broken = broken === null ? s : sideMen(sides[0]) < sideMen(sides[1]) ? 0 : 1;
  }
  return { broken, story };
}

/** The winner's horse cuts down the fleeing. */
export function pursue(cfg: GrandConfig, winner: BattleSide, loser: BattleSide): number {
  const horse = winner.regs.filter((r) => !winner.routed.has(r.id) && unitOf(cfg, r).role === 'cavalry').reduce((s, r) => s + strength(r) * (1 + unitOf(cfg, r).flank), 0);
  const total = winner.regs.reduce((s, r) => s + strength(r), 0) || 1;
  const share = cfg.army.pursuit * (0.3 + Math.min(1.5, (horse / total) * 3));
  let killed = 0;
  for (const r of loser.regs) {
    const k = Math.round(r.men * share);
    r.men -= k;
    killed += k;
  }
  loser.lost += killed;
  return killed;
}

/** Fight to the end in one go (monster lairs, tests). Returns the winning side. */
export function fightOut(cfg: GrandConfig, sides: [BattleSide, BattleSide], terrain: GTerrain, rand: Rand, names: [string, string]): { winner: 0 | 1; story: string[]; rounds: number } {
  const story: string[] = [];
  for (let round = 0; round < cfg.army.maxRounds; round++) {
    const r = fightRound(cfg, sides, round, terrain, rand, names);
    story.push(...r.story);
    if (r.broken !== null) {
      const winner = (1 - r.broken) as 0 | 1;
      pursue(cfg, sides[winner], sides[r.broken]);
      return { winner, story, rounds: round + 1 };
    }
  }
  // Nobody broke: the side with more men left holds the field.
  const winner = sideMen(sides[0]) >= sideMen(sides[1]) ? 0 : 1;
  story.push(`Neither side breaks; ${names[1 - winner]} withdraws at nightfall.`);
  return { winner, story, rounds: cfg.army.maxRounds };
}
