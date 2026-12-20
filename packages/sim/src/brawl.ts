// Blow by blow: every fighter (soldier or monster) swings on his own rhythm (raise, land, recover),
// blows miss, land heavy or glance off shields, and shove the one they hit. The engine (battle.ts for
// monster fights, villagewar.ts for fights between villages) asks here when a fighter's blow lands and
// what it does; the average damage over a fight stays what config squads.battle gives.
// Rolls come from a hash of the fighters' ids and the tick, never from the world's random stream.
import type { Blow, FightState } from '@game/shared';
import type { BrawlConfig } from './configTypes';
import type { World } from './world';

type P = { x: number; y: number };

export const brawlCfg = (world: World): BrawlConfig => world.config.squads.brawl;
export const brawlOn = (world: World): boolean => !!world.config.squads.brawl?.on;

function hash(seed: number, a: number, b: number, salt: number): number {
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(a + 1, 0x85ebca6b) ^ Math.imul(b + 7, 0xc2b2ae35) ^ Math.imul(salt + 3, 0x27d4eb2f)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** The fighter's body state, made on first need. `key` offsets the first swing so a line does not swing as one. */
export function bodyOf(world: World, o: { fx?: FightState }, key: number): FightState {
  if (!o.fx) o.fx = { ox: 0, oy: 0, next: world.tick + Math.floor(hash(world.seed, key, 0, 11) * (brawlCfg(world).windup + brawlCfg(world).recover)) };
  return o.fx;
}

/** Ticks one blow is worth (windup + recover): a blow does that many ticks of the old steady damage. */
export const cycleTicks = (world: World): number => brawlCfg(world).windup + brawlCfg(world).recover;

/**
 * Where his swing stands this tick, given whether he has someone in reach: 'strike' = his raised blow
 * lands now; anything else = no blow this tick. He raises a blow only with someone in reach, and lowers it
 * if they slip away (a whiff costs him the recovery). Knocked down: nothing.
 */
export function swing(world: World, st: FightState, inReach: boolean, key: number): 'strike' | 'wait' {
  const c = brawlCfg(world);
  if ((st.down ?? -1) > world.tick) return 'wait';
  if (st.wind !== undefined) {
    if (world.tick < st.wind) return 'wait';
    // Raised long ago and never brought down (he was out of the fight): lower it.
    if (world.tick > st.wind + 2) {
      st.wind = undefined;
      return 'wait';
    }
    st.wind = undefined;
    st.next = world.tick + c.recover + Math.floor(hash(world.seed, key, world.tick, 12) * (c.jitter + 1));
    return inReach ? 'strike' : 'wait';
  }
  if (inReach && world.tick >= st.next) st.wind = world.tick + c.windup;
  return 'wait';
}

/** How a blow comes out: a damage multiplier (averaging 1 over many blows) and what it looked like. */
export function rollBlow(world: World, a: number, b: number, shield: boolean, front: boolean): { mult: number; out: Blow['out'] } {
  const c = brawlCfg(world);
  const r = hash(world.seed, a, b * 31 + world.tick, 13);
  const avg = (1 - c.miss - c.crit) + c.crit * c.critMult;
  if (r < c.miss) return { mult: 0, out: 'miss' };
  if (r < c.miss + c.crit) return { mult: c.critMult / avg, out: 'crit' };
  const spread = 1 + (hash(world.seed, a, b + world.tick, 14) * 2 - 1) * c.spread;
  if (shield && front && hash(world.seed, b, a + world.tick, 15) < c.block) return { mult: (spread * c.blockMult) / avg, out: 'block' };
  return { mult: spread / avg, out: 'hit' };
}

/**
 * A blow landed: shove the victim away from the striker (heavier strikers shove more), and if it took a
 * big enough bite while his own blow was raised, his swing breaks. Returns true when it staggered him.
 */
export function shove(world: World, st: FightState, from: P, to: P, share: number, mass: number): boolean {
  const c = brawlCfg(world);
  const a = Math.atan2(to.y - from.y, to.x - from.x);
  const k = Math.min(c.maxKnock, c.knock * share * Math.sqrt(Math.max(0.1, mass)));
  st.ox += Math.cos(a) * k;
  st.oy += Math.sin(a) * k;
  const off = Math.hypot(st.ox, st.oy);
  if (off > c.maxKnock) {
    st.ox *= c.maxKnock / off;
    st.oy *= c.maxKnock / off;
  }
  if (share >= c.stagger && st.wind !== undefined && st.wind > world.tick) {
    st.wind = undefined;
    st.next = world.tick + Math.ceil(c.recover / 2);
    return true;
  }
  return false;
}

/** Every tick: a shoved fighter walks back toward his spot. */
export function settle(world: World, st: FightState): void {
  const k = 1 - brawlCfg(world).spring;
  st.ox = Math.abs(st.ox * k) < 0.01 ? 0 : st.ox * k;
  st.oy = Math.abs(st.oy * k) < 0.01 ? 0 : st.oy * k;
}

/** Keep a blow for the screen (only the last showTicks of them). */
export function keepBlow(world: World, list: { blows?: Blow[] }, blow: Omit<Blow, 'tick'>): void {
  list.blows ??= [];
  list.blows.push({ tick: world.tick, ...blow, dmg: Math.round(blow.dmg * 1000) / 1000 });
}

export function pruneBlows(world: World, list: { blows?: Blow[] }): void {
  if (!list.blows?.length) return;
  const keep = brawlCfg(world).showTicks;
  list.blows = list.blows.filter((b) => world.tick - b.tick <= keep);
}

/** Every tick, after the fights: fighters who have not swung for a while and stand on their spot forget the fight. */
export function restIdle(world: World, bodies: { fx?: FightState }[]): void {
  for (const o of bodies) {
    const st = o.fx;
    if (!st) continue;
    if (st.wind === undefined && world.tick - st.next > 100) delete o.fx;
    else if (st.wind === undefined && world.tick - st.next > 20) settle(world, st);
  }
}

/** A body in the press: where it stands now (tiles), its fight state, and how hard it is to push (bigger = harder). */
export interface Body {
  x: number;
  y: number;
  st: FightState;
  mass: number;
}

/**
 * Bodies take up room: anyone closer than `room` tiles to another is pushed apart (the lighter one moves
 * more), so fighters never stand on top of each other. Works on the shove offsets, so they spring back to
 * their places once the press loosens. Pairs in a fixed order: same result every time.
 */
export function separate(world: World, bodies: Body[]): void {
  const room = brawlCfg(world).room;
  if (!(room > 0) || bodies.length < 2) return;
  for (let a = 0; a < bodies.length; a++) {
    const p = bodies[a]!;
    for (let b = a + 1; b < bodies.length; b++) {
      const q = bodies[b]!;
      let dx = q.x - p.x;
      let dy = q.y - p.y;
      if (Math.abs(dx) >= room || Math.abs(dy) >= room) continue;
      let d = Math.hypot(dx, dy);
      if (d >= room) continue;
      if (d < 1e-6) {
        // Exactly on top of each other: step apart along a fixed direction from their order.
        const ang = (a * 2.39996 + b) % (Math.PI * 2);
        dx = Math.cos(ang);
        dy = Math.sin(ang);
        d = 0;
      } else {
        dx /= d;
        dy /= d;
      }
      const gap = room - d;
      const share = q.mass / (p.mass + q.mass);
      p.st.ox -= dx * gap * share;
      p.st.oy -= dy * gap * share;
      p.x -= dx * gap * share;
      p.y -= dy * gap * share;
      q.st.ox += dx * gap * (1 - share);
      q.st.oy += dy * gap * (1 - share);
      q.x += dx * gap * (1 - share);
      q.y += dy * gap * (1 - share);
    }
  }
}
