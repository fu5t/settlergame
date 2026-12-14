// Order feedback on the map: a pulse where you just clicked (white = walk, red = attack), a dotted
// line from each squad to where it is going with a flag at the end, numbered queued stops, and a small
// label over each squad saying what it is doing (Marching / Holding / Fighting / Routed).
import type { Snapshot, Squad } from '@game/shared';
import { groundRing, iso, pixelLine } from './iso';

/** Iso pixel x / y of tile position p, plus a pixel offset (as on the old square map: 8 = the middle, 12 = the feet). */
function sx(p: P, c: number): number {
  return iso(p.x, p.y).x - 8 + c;
}
function sy(p: P, c: number): number {
  return iso(p.x, p.y).y - 12 + c;
}
type P = { x: number; y: number };
type Ping = { x: number; y: number; red: boolean; at: number };
const pings: Ping[] = [];
const PING_MS = 700;

/** Called when an order is sent: a ring pulses on the clicked spot. */
export function pingOrder(x: number, y: number, attack = false): void {
  pings.push({ x, y, red: attack, at: performance.now() });
  if (pings.length > 12) pings.shift();
}

const STANCE_WORD: Record<string, string> = { hold: 'Hold', press: 'Press', skirmish: 'Skirmish', fallback: 'Fall back', rally: 'Rally' };

/** What a squad is doing, in a word or two (and its colour). */
export function squadActivity(sq: Squad, nowTick: number): { text: string; color: string } {
  if ((sq.routUntil ?? -1) > nowTick) return { text: 'Routed!', color: '#e8402a' };
  if (sq.act) return { text: sq.act.move.toUpperCase(), color: '#ffffff' };
  if (sq.state === 'fighting') return { text: `Fighting${sq.stance && sq.stance !== 'hold' ? ' · ' + (STANCE_WORD[sq.stance] ?? '') : ''}`, color: '#f08040' };
  if (sq.state === 'marching') {
    const attack = sq.order.kind === 'attack' || sq.order.kind === 'engage';
    return { text: attack ? 'Attacking' : sq.order.kind === 'scout' ? 'Scouting' : 'Marching', color: attack ? '#f09080' : '#e8e0c0' };
  }
  return { text: sq.order.kind === 'guard' ? 'Guarding' : 'Holding', color: '#a8c8a0' };
}

function flag(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void {
  ctx.fillStyle = '#000';
  ctx.fillRect(x, y - 8, 1, 9);
  ctx.fillStyle = color;
  ctx.fillRect(x + 1, y - 8, 5, 3);
}

/** Draw order lines, flags, labels and click pulses for the player's squads. */
export function drawOrderFx(ctx: CanvasRenderingContext2D, snap: Snapshot, squadAt: Map<number, P>, foeAt: Map<number, P>, myRealmId: number, selected: Set<number>, nowTick: number): void {
  const mine = snap.realms.find((r) => r.id === myRealmId);
  ctx.save();
  for (const sq of mine?.squads ?? []) {
    const at = squadAt.get(sq.id) ?? sq;
    const sel = selected.has(sq.id);
    const act = squadActivity(sq, nowTick);
    const o = sq.order;
    const attack = o.kind === 'attack' || o.kind === 'engage';
    const color = attack ? '#e8402a' : '#f0e8c0';
    const walking = sq.state === 'marching' || (o.queue?.length ?? 0) > 0;
    // Line to the goal (only while it still has a way to go), then on through queued stops.
    if (walking && (sel || sq.state === 'marching')) {
      let goal: P | null = null;
      const foe = o.kind === 'engage' && o.foeId !== undefined ? foeAt.get(o.foeId) : undefined;
      if (foe) goal = foe;
      else if (sq.path.length) goal = sq.path[sq.path.length - 1]!;
      else if (o.x !== undefined && o.y !== undefined && o.kind !== 'post') goal = { x: o.x, y: o.y };
      ctx.globalAlpha = sel ? 0.9 : 0.4;
      let prev: P = at;
      const pts: P[] = [];
      if (goal) pts.push(goal);
      (o.queue ?? []).forEach((w) => pts.push(w));
      for (const p of pts) {
        pixelLine(ctx, sx(prev, 8), sy(prev, 12), sx(p, 8), sy(p, 12), color, 2);
        prev = p;
      }
      pts.forEach((p, i) => {
        const isGoal = i === 0 && goal !== null;
        if (isGoal) {
          flag(ctx, sx(p, 7), sy(p, 12), color);
        } else if (sel) {
          const n = i - (goal ? 1 : 0) + 1;
          ctx.fillStyle = '#000';
          ctx.fillRect(Math.round(sx(p, 4)), Math.round(sy(p, 4)), 9, 9);
          ctx.fillStyle = '#f0e8c0';
          ctx.font = 'bold 7px ui-monospace, Menlo, Consolas, monospace';
          ctx.textAlign = 'center';
          ctx.fillText(String(n), Math.round(sx(p, 8)) + 0.5, Math.round(sy(p, 11)) + 0.5);
        }
      });
    }
    // Label over the squad: what it is doing. Selected squads always show it; others only when busy.
    if (sel || sq.state !== 'holding') {
      ctx.globalAlpha = sel ? 1 : 0.8;
      ctx.font = 'bold 5px ui-monospace, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      const x = sx(at, 8);
      const y = sy(at, -12);
      ctx.fillStyle = '#000';
      ctx.fillText(act.text, x + 1, y + 1);
      ctx.fillStyle = act.color;
      ctx.fillText(act.text, x, y);
    }
  }
  // Click pulses.
  const now = performance.now();
  for (let i = pings.length - 1; i >= 0; i--) {
    const p = pings[i]!;
    const t = (now - p.at) / PING_MS;
    if (t >= 1) {
      pings.splice(i, 1);
      continue;
    }
    ctx.globalAlpha = 1 - t;
    groundRing(ctx, p.x, p.y, (3 + t * 9) / 22, p.red ? '#e8402a' : '#ffffff');
  }
  ctx.restore();
}
