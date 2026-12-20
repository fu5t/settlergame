// Blow-by-blow fights on screen (sim: sim/src/brawl.ts). Every soldier and monster raises his blow, lunges
// in as it lands and recoils when hit; blows shove (the sim's shove, smoothed here); a struck fighter
// flashes; misses, blocks, heavy blows and a mate stepping in are called out small; the fallen tumble
// over backwards and lie a while before they fade. Keys: 'v<id>' a soldier, 'f<id>' a monster.
import type { Blow, FightState, Snapshot } from '@game/shared';
import { iso, isoVec, lifted } from './iso';

type P = { x: number; y: number };
type Last = { tick: number; out: Blow['out']; other: string };

const STRUCK = new Map<string, Last>();
const TAKEN = new Map<string, Last>();
const SMOOTH = new Map<string, P>();
let ALL: Blow[] = [];

/** Read this frame's blows: who last swung and who was last hit. */
export function readBlows(snap: Snapshot): void {
  STRUCK.clear();
  TAKEN.clear();
  ALL = [];
  const add = (b: Blow, clash: boolean) => {
    ALL.push(b);
    const by = b.by === 'squad' ? `v${b.u}` : `f${b.u}`;
    const to = clash || b.by === 'foe' ? `v${b.to}` : `f${b.to}`;
    const s = STRUCK.get(by);
    if (!s || s.tick <= b.tick) STRUCK.set(by, { tick: b.tick, out: b.out, other: to });
    const t = TAKEN.get(to);
    if (!t || t.tick <= b.tick) TAKEN.set(to, { tick: b.tick, out: b.out, other: by });
  };
  for (const b of snap.battles ?? []) for (const x of b.blows ?? []) add(x, false);
  for (const x of snap.clashBlows ?? []) add(x, true);
}

/** The sim's shove (tiles), eased so a blow sends him back over a few frames instead of jumping. */
export function shoveOf(key: string, fx: FightState | undefined): P {
  const want = { x: fx?.ox ?? 0, y: fx?.oy ?? 0 };
  const cur = SMOOTH.get(key) ?? { x: 0, y: 0 };
  cur.x += (want.x - cur.x) * 0.3;
  cur.y += (want.y - cur.y) * 0.3;
  if (Math.abs(cur.x) < 0.005 && Math.abs(cur.y) < 0.005 && !fx) SMOOTH.delete(key);
  else SMOOTH.set(key, cur);
  return cur;
}

export type Phase = 'ready' | 'wind' | 'strike' | 'down';

/** Where his swing stands: knocked down, blow raised, just struck (4 ticks), or on guard. */
export function phaseOf(key: string, fx: FightState | undefined, nowTick: number): Phase {
  if (fx?.down !== undefined && fx.down > nowTick) return 'down';
  const s = STRUCK.get(key);
  if (s && nowTick - s.tick >= 0 && nowTick - s.tick <= 4) return 'strike';
  if (fx?.wind !== undefined && fx.wind >= nowTick - 1) return 'wind';
  return 'ready';
}

/** Tiles he leans: back while the blow is raised, in toward whom he hits as it lands (far in on a charge). */
export function lungeOf(key: string, fx: FightState | undefined, nowTick: number, at: P, posOf: (key: string) => P | undefined): P {
  const s = STRUCK.get(key);
  const to = s ? posOf(s.other) : undefined;
  if (!s || !to) return { x: 0, y: 0 };
  const a = Math.atan2(to.y - at.y, to.x - at.x);
  const age = nowTick - s.tick;
  let k = 0;
  if (age >= 0 && age <= 5) k = (s.out === 'charge' ? 0.45 : 0.22) * (1 - age / 6);
  else if (fx?.wind !== undefined && fx.wind >= nowTick - 1) k = -0.08;
  return { x: Math.cos(a) * k, y: Math.sin(a) * k };
}

/** Just hit (a frame or two of white). */
export function flashOf(key: string, nowTick: number): boolean {
  const t = TAKEN.get(key);
  return !!t && t.out !== 'miss' && nowTick - t.tick >= 0 && nowTick - t.tick <= 1.5;
}

const CALLS: Partial<Record<Blow['out'], [string, string]>> = {
  miss: ['miss', '#c8c8c8'],
  block: ['BLOCK', '#f0d060'],
  crit: ['CRUNCH!', '#ffffff'],
  cover: ['COVER', '#7cc0f0'],
  stagger: ['STAGGER', '#f0a040'],
};

/** Small call-outs and blood/sparks where blows land. posOf gives a fighter's tile spot now. */
export function drawBlowFx(ctx: CanvasRenderingContext2D, nowTick: number, posOf: (key: string) => P | undefined): void {
  ctx.font = 'bold 5px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  for (const b of ALL) {
    const age = nowTick - b.tick;
    if (age < 0 || age > 14) continue;
    const to = b.by === 'foe' ? posOf(`v${b.to}`) : (posOf(`f${b.to}`) ?? posOf(`v${b.to}`));
    const from = posOf(b.by === 'squad' ? `v${b.u}` : `f${b.u}`);
    if (!to) continue;
    const p = iso(to.x, to.y);
    // Bits flying off the struck one, away from the striker: red for flesh, yellow sparks off a shield.
    if (age <= 4 && b.out !== 'miss') {
      const a = from ? Math.atan2(to.y - from.y, to.x - from.x) : 0;
      const d = isoVec(Math.cos(a), Math.sin(a));
      const n = b.out === 'crit' || b.out === 'kill' || b.out === 'charge' ? 5 : 3;
      ctx.fillStyle = b.out === 'block' ? '#f0d060' : '#b02018';
      for (let i = 0; i < n; i++) {
        const spread = ((b.tick * 7 + i * 13 + b.u) % 7) - 3;
        const r = age * (1.5 + (i % 3) * 0.6);
        ctx.fillRect(Math.round(p.x + d.x * r * 0.7 + spread * 0.6), Math.round(p.y - 8 + d.y * r * 0.7 + age * age * 0.25 - (i % 2)), 1, 1);
      }
    }
    const call = CALLS[b.out];
    if (call && age <= 12) {
      ctx.globalAlpha = Math.max(0, 1 - age / 12);
      const y = Math.round(p.y - 22 - age * 0.6);
      ctx.fillStyle = '#000';
      ctx.fillText(call[0], Math.round(p.x) + 1, y + 1);
      ctx.fillStyle = call[1];
      ctx.fillText(call[0], Math.round(p.x), y);
      ctx.globalAlpha = 1;
    }
  }
}

// ---- The fallen: bodies seen in a fight this frame; when one is gone from the game, it falls over. ----
type Body = { tile: P; foot: P; draw: (ctx: CanvasRenderingContext2D) => void; away: number };
type Corpse = Body & { t0: number; side: number };
let seenNow = new Map<string, Body>();
let seenBefore = new Map<string, Body>();
const corpses: Corpse[] = [];

/** A fighter drawn this frame: tile spot, foot pixel (square-map space), how to draw him, and the angle he would fall. */
export function noteBody(key: string, body: Body): void {
  seenNow.set(key, body);
}

/** The way a fighter falls: away from whoever last hit him. */
export function fallAngle(key: string, at: P, posOf: (key: string) => P | undefined): number {
  const t = TAKEN.get(key);
  const from = t ? posOf(t.other) : undefined;
  return from ? Math.atan2(at.y - from.y, at.x - from.x) : 0;
}

/** End of a frame: anyone seen fighting last frame who is now gone from the game (`alive` says no) falls. */
export function endBodies(alive: (key: string) => boolean, now: number): void {
  for (const [key, b] of seenBefore) {
    if (seenNow.has(key) || alive(key)) continue;
    // Monsters also leave when a fight is given up or they slip away: only the slain fall.
    if (key[0] === 'f' && TAKEN.get(key)?.out !== 'kill') continue;
    corpses.push({ ...b, t0: now, side: Math.cos(b.away) - Math.sin(b.away) >= 0 ? 1 : -1 });
  }
  seenBefore = seenNow;
  seenNow = new Map();
  while (corpses.length > 40 || (corpses[0] && now - corpses[0].t0 > 7000)) corpses.shift();
}

/** Bodies on the ground: thrown back with a little hop and a quarter turn, then lying still, then fading. */
export function drawCorpses(ctx: CanvasRenderingContext2D, now: number): void {
  for (const c of corpses) {
    const age = now - c.t0;
    const p = Math.min(1, age / 380);
    const d = isoVec(Math.cos(c.away), Math.sin(c.away));
    lifted(ctx, c.tile.x, c.tile.y, () => {
      ctx.save();
      ctx.globalAlpha = age > 5500 ? Math.max(0, 1 - (age - 5500) / 1500) : 1;
      // Whole pixels and a turn that ends square, so the art stays sharp once he lies still.
      ctx.translate(Math.round(c.foot.x + d.x * 5 * p), Math.round(c.foot.y + d.y * 5 * p - Math.sin(p * Math.PI) * 6));
      ctx.rotate(c.side * (Math.PI / 2) * (p < 1 ? Math.round(p * 4) / 4 : 1));
      ctx.translate(-c.foot.x, -c.foot.y);
      c.draw(ctx);
      ctx.restore();
    });
  }
}

/** The way a fighter turns: toward whom he last swung at, else whoever last hit him. */
export function aimOf(key: string, at: P, posOf: (key: string) => P | undefined): number | undefined {
  const s = STRUCK.get(key);
  const t = TAKEN.get(key);
  const other = s && (!t || s.tick >= t.tick - 10) ? s.other : t?.other;
  const to = other ? posOf(other) : undefined;
  return to ? Math.atan2(to.y - at.y, to.x - at.x) : undefined;
}

/**
 * Push drawn bodies apart so none stands on top of another (room in tiles; m = how hard to push). Only
 * bodies within a couple of tiles of each other are compared, through a coarse grid, so a big village stays cheap.
 */
export function relaxBodies(bodies: { x: number; y: number; m: number }[], room: number): void {
  if (bodies.length < 2) return;
  for (let pass = 0; pass < 3; pass++) {
    const grid = new Map<string, number[]>();
    bodies.forEach((b, i) => {
      const k = `${Math.floor(b.x)},${Math.floor(b.y)}`;
      (grid.get(k) ?? grid.set(k, []).get(k)!).push(i);
    });
    let moved = false;
    for (let i = 0; i < bodies.length; i++) {
      const p = bodies[i]!;
      const gx = Math.floor(p.x);
      const gy = Math.floor(p.y);
      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          for (const j of grid.get(`${gx + ox},${gy + oy}`) ?? []) {
            if (j <= i) continue;
            const q = bodies[j]!;
            let dx = q.x - p.x;
            let dy = q.y - p.y;
            let d = Math.hypot(dx, dy);
            if (d >= room) continue;
            if (d < 1e-6) {
              const a = (i * 2.39996 + j) % (Math.PI * 2);
              dx = Math.cos(a);
              dy = Math.sin(a);
              d = 0;
            } else {
              dx /= d;
              dy /= d;
            }
            const gap = room - d;
            const share = q.m / (p.m + q.m);
            p.x -= dx * gap * share;
            p.y -= dy * gap * share;
            q.x += dx * gap * (1 - share);
            q.y += dy * gap * (1 - share);
            moved = true;
          }
        }
      }
    }
    if (!moved) break;
  }
}
