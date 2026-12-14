// Live-fight effects on the map: soldiers standing in their formation and facing the way the squad
// faces, lunging when they strike; arrows in flight; FLANK / BEHIND / CHARGE call-outs; a facing
// arrow and spirit bar under each squad in a fight; the right-drag facing preview.
import type { BattleHit, DenBattle, Formation, Snapshot, Squad } from '@game/shared';
import { slotOffset } from '@game/sim';
import { groundRing, iso, isoVec, pixelLine } from './iso';

const TILE = 16;
type P = { x: number; y: number };

/** Iso pixel x / y of tile position p, plus a pixel offset (written as on the old square map: c 8 = the middle, 12 = the feet). */
function sx(p: P, c: number): number {
  return iso(p.x, p.y).x - 8 + c;
}
function sy(p: P, c: number): number {
  return iso(p.x, p.y).y - 12 + c;
}
/** A direction on the ground (an angle on the tile grid) as a screen offset r pixels long, flattened by the iso view. */
function dir(a: number, r: number): P {
  const v = isoVec(Math.cos(a), Math.sin(a));
  return { x: (v.x / Math.SQRT2) * r, y: (v.y / Math.SQRT2) * r };
}

/** Pixel offsets (from the squad's tile corner) for soldier `i` of `n`: the sim's own formation slot, drawn. */
export function formationSlot(formation: Formation | undefined, facing: number | undefined, i: number, n: number): P {
  const o = slotOffset(formation, facing, i, n);
  return { x: 5 + o.x * TILE, y: 2 + o.y * TILE };
}

/** A soldier's lunge toward what its squad just hit (a couple of pixels, for a few ticks). */
export function lungeOf(battles: DenBattle[] | undefined, squad: Squad, foeAt: Map<number, P>, nowTick: number): P {
  for (const b of battles ?? []) {
    for (let k = (b.hits?.length ?? 0) - 1; k >= 0; k--) {
      const h = b.hits![k]!;
      if (h.by !== 'squad' || h.from !== squad.id || h.tag === 'shot' || h.tag === 'break') continue;
      const age = nowTick - h.tick;
      if (age < 0 || age > 4) continue;
      const to = foeAt.get(h.to);
      if (!to) continue;
      const a = Math.atan2(to.y - squad.y, to.x - squad.x);
      const k2 = (h.tag === 'charge' ? 4 : 2) * (1 - age / 4);
      return { x: Math.cos(a) * k2, y: Math.sin(a) * k2 };
    }
  }
  return { x: 0, y: 0 };
}

const CALL: Partial<Record<NonNullable<BattleHit['tag']>, [string, string]>> = {
  flank: ['FLANK', '#f0d060'],
  rear: ['BEHIND!', '#f08040'],
  charge: ['CHARGE!', '#ffffff'],
  break: ['BROKEN', '#e8402a'],
};

/** Arrows, sparks, call-outs, facing arrows and spirit bars for every live fight. */
export function drawBattleFx(ctx: CanvasRenderingContext2D, snap: Snapshot, squadAt: Map<number, P>, foeAt: Map<number, P>, nowTick: number, myRealmId: number, selected: Set<number>): void {
  const mine = snap.realms.find((r) => r.id === myRealmId);
  for (const b of snap.battles ?? []) {
    if (b.realmId !== myRealmId) continue;
    for (const h of b.hits ?? []) {
      const age = nowTick - h.tick;
      if (age < 0) continue;
      const from = h.by === 'squad' ? squadAt.get(h.from) : foeAt.get(h.from);
      const to = h.by === 'squad' ? foeAt.get(h.to) : squadAt.get(h.to);
      if (!from || !to) continue;
      const ranged = h.tag === 'shot' || Math.hypot(from.x - to.x, from.y - to.y) > 2.2;
      if (ranged && age < 8) {
        // An arrow in flight: a short dark line with a pale head, on an arc.
        const t = age / 8;
        const mid = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
        const x = sx(mid, 8);
        const y = sy(mid, 6) - Math.sin(t * Math.PI) * 10;
        const d = dir(Math.atan2(to.y - from.y, to.x - from.x), 4);
        pixelLine(ctx, x - d.x, y - d.y, x, y, '#3a2a1a');
        ctx.fillStyle = '#e8e8f0';
        ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
      } else if (!ranged && age < 3 && h.tag !== 'break') {
        // A blow landing: a white slash on the one struck.
        const x = sx(to, 8);
        const y = sy(to, 6);
        pixelLine(ctx, x - 3, y - 3 + age, x + 3, y + 3 - age, h.by === 'squad' ? 'rgba(255,255,255,0.9)' : 'rgba(232,64,42,0.9)');
      }
      const call = h.tag ? CALL[h.tag] : undefined;
      if (call && age < 24) {
        const at = h.tag === 'break' ? from : to;
        // Your blows call out in their colour; blows on your squads in red.
        const color = h.by === 'foe' && h.tag !== 'break' ? '#e8402a' : call[1];
        ctx.globalAlpha = Math.max(0, 1 - age / 24);
        ctx.font = 'bold 5px ui-monospace, Menlo, Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#000';
        ctx.fillText(call[0], sx(at, 9), sy(at, -9) - age * 0.5);
        ctx.fillStyle = color;
        ctx.fillText(call[0], sx(at, 8), sy(at, -10) - age * 0.5);
        ctx.globalAlpha = 1;
      }
    }
    // Monsters knocked down: little stars; running ones: a white flag of sorts.
    for (const f of b.foes) {
      const at = foeAt.get(f.id);
      if (!at) continue;
      if ((f.stunUntil ?? -1) > nowTick) {
        const a = nowTick * 0.4;
        for (let k = 0; k < 3; k++) {
          ctx.fillStyle = '#f0e060';
          ctx.fillRect(Math.round(sx(at, 8) + Math.cos(a + k * 2.1) * 4), Math.round(sy(at, 1) + Math.sin(a + k * 2.1) * 1.5), 1, 1);
        }
      }
      // Which way it looks: a small notch at its front.
      if (f.facing !== undefined && !f.fleeing) {
        ctx.fillStyle = 'rgba(232,64,42,0.8)';
        const d = dir(f.facing, 7);
        ctx.fillRect(Math.round(sx(at, 8) + d.x), Math.round(sy(at, 12) + d.y), 2, 1);
      }
    }
  }
  // Your squads near a fight (or selected): facing arrow on the ground and a spirit bar.
  const fighting = (snap.battles ?? []).filter((b) => b.realmId === myRealmId);
  for (const sq of mine?.squads ?? []) {
    const at = squadAt.get(sq.id);
    if (!at) continue;
    const near = fighting.some((b) => Math.hypot(b.x - at.x, b.y - at.y) <= 12 || b.foes.some((f) => Math.hypot(f.x - at.x, f.y - at.y) <= 8));
    if (!near && !selected.has(sq.id)) continue;
    const f = sq.facing ?? Math.PI / 2;
    const cx = sx(at, 8);
    const cy = sy(at, 12);
    // An arrowhead on the ground, plotted pixel by pixel.
    const col = selected.has(sq.id) ? 'rgba(240,232,192,0.9)' : 'rgba(240,232,192,0.5)';
    const tip = dir(f, 13);
    for (const side of [0.35, -0.35]) {
      const b = dir(f + side, 9);
      pixelLine(ctx, cx + tip.x, cy + tip.y, cx + b.x, cy + b.y, col);
    }
    if (near) {
      const m = sq.morale ?? 1;
      ctx.fillStyle = '#000';
      ctx.fillRect(Math.round(sx(at, -2)), Math.round(sy(at, -9)), 20, 2);
      ctx.fillStyle = (sq.routUntil ?? -1) > nowTick ? '#e8402a' : m < 0.45 ? '#e8a040' : '#e8d870';
      ctx.fillRect(Math.round(sx(at, -2)), Math.round(sy(at, -9)), Math.round(20 * m), 2);
    }
  }
}

/** While right-dragging: where the squads will stand (a line of rings) and which way they will face (an arrow). */
export function drawFacingDrag(ctx: CanvasRenderingContext2D, from: P, to: P, spots: P[]): void {
  for (const s of spots) groundRing(ctx, s.x, s.y, 0.45, '#f0e8c0');
  // `from` is a tile, `to` the exact spot under the mouse (its tile's corner on the old map).
  const a = iso(from.x, from.y);
  const b = iso(to.x - 0.5, to.y - 0.5);
  pixelLine(ctx, a.x, a.y, b.x, b.y, '#f0e8c0');
  const ang = Math.atan2(b.y - a.y, b.x - a.x);
  pixelLine(ctx, b.x, b.y, b.x - Math.cos(ang - 0.5) * 6, b.y - Math.sin(ang - 0.5) * 6, '#f0e8c0');
  pixelLine(ctx, b.x, b.y, b.x - Math.cos(ang + 0.5) * 6, b.y - Math.sin(ang + 0.5) * 6, '#f0e8c0');
}

/** Spots for several squads side by side, across the facing direction, centred on a tile. */
export function lineSpots(center: P, facing: number, count: number, gap = 2): P[] {
  const rx = -Math.sin(facing);
  const ry = Math.cos(facing);
  const out: P[] = [];
  for (let i = 0; i < count; i++) {
    const k = (i - (count - 1) / 2) * gap;
    out.push({ x: Math.round(center.x + rx * k), y: Math.round(center.y + ry * k) });
  }
  return out;
}
