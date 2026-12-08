// Live-fight effects on the map: soldiers standing in their formation and facing the way the squad
// faces, lunging when they strike; arrows in flight; FLANK / BEHIND / CHARGE call-outs; a facing
// arrow and spirit bar under each squad in a fight; the right-drag facing preview.
import type { BattleHit, DenBattle, Formation, Snapshot, Squad } from '@game/shared';

const TILE = 16;
type P = { x: number; y: number };

/** Pixel offsets (from the squad's tile corner) for soldier `i` of `n`, by formation and facing. */
export function formationSlot(formation: Formation | undefined, facing: number | undefined, i: number, n: number): P {
  const f = facing ?? Math.PI / 2;
  const fx = Math.cos(f);
  const fy = Math.sin(f);
  // "Right" of the facing direction: soldiers spread along it.
  const rx = -fy;
  const ry = fx;
  let along = 0;
  let fwd = 0;
  const mid = (n - 1) / 2;
  switch (formation ?? 'line') {
    case 'shieldwall':
      along = (i - mid) * 4;
      fwd = 1;
      break;
    case 'loose': {
      const row = i % 2;
      along = (i - mid) * 6;
      fwd = row ? -5 : 2;
      break;
    }
    case 'wedge': {
      if (i === 0) break;
      const rank = Math.ceil(i / 2);
      along = (i % 2 ? -1 : 1) * rank * 4;
      fwd = -rank * 4;
      break;
    }
    default:
      along = (i - mid) * 5;
  }
  // Seen from above at a slant: up-down gaps look shorter, so stretch them a little.
  return { x: 5 + rx * along + fx * fwd, y: 2 + (ry * along + fy * fwd) * 1.3 };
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
        const x = (from.x + (to.x - from.x) * t) * TILE + 8;
        const y = (from.y + (to.y - from.y) * t) * TILE + 6 - Math.sin(t * Math.PI) * 10;
        const a = Math.atan2(to.y - from.y, to.x - from.x);
        ctx.strokeStyle = '#3a2a1a';
        ctx.beginPath();
        ctx.moveTo(x - Math.cos(a) * 4, y - Math.sin(a) * 4);
        ctx.lineTo(x, y);
        ctx.stroke();
        ctx.fillStyle = '#e8e8f0';
        ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
      } else if (!ranged && age < 3 && h.tag !== 'break') {
        // A blow landing: a white slash on the one struck.
        const x = to.x * TILE + 8;
        const y = to.y * TILE + 6;
        ctx.strokeStyle = h.by === 'squad' ? 'rgba(255,255,255,0.9)' : 'rgba(232,64,42,0.9)';
        ctx.beginPath();
        ctx.moveTo(x - 3, y - 3 + age);
        ctx.lineTo(x + 3, y + 3 - age);
        ctx.stroke();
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
        ctx.fillText(call[0], at.x * TILE + 9, at.y * TILE - 9 - age * 0.5);
        ctx.fillStyle = color;
        ctx.fillText(call[0], at.x * TILE + 8, at.y * TILE - 10 - age * 0.5);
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
          ctx.fillRect(Math.round(at.x * TILE + 8 + Math.cos(a + k * 2.1) * 4), Math.round(at.y * TILE + 1 + Math.sin(a + k * 2.1) * 1.5), 1, 1);
        }
      }
      // Which way it looks: a small notch at its front.
      if (f.facing !== undefined && !f.fleeing) {
        ctx.fillStyle = 'rgba(232,64,42,0.8)';
        ctx.fillRect(Math.round(at.x * TILE + 8 + Math.cos(f.facing) * 7), Math.round(at.y * TILE + 9 + Math.sin(f.facing) * 4), 2, 1);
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
    const cx = at.x * TILE + 8;
    const cy = at.y * TILE + 11;
    ctx.fillStyle = selected.has(sq.id) ? 'rgba(240,232,192,0.9)' : 'rgba(240,232,192,0.5)';
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(f) * 13, cy + Math.sin(f) * 6.5);
    ctx.lineTo(cx + Math.cos(f + 0.35) * 9, cy + Math.sin(f + 0.35) * 4.5);
    ctx.lineTo(cx + Math.cos(f - 0.35) * 9, cy + Math.sin(f - 0.35) * 4.5);
    ctx.closePath();
    ctx.fill();
    if (near) {
      const m = sq.morale ?? 1;
      ctx.fillStyle = '#000';
      ctx.fillRect(Math.round(at.x * TILE - 2), Math.round(at.y * TILE - 5), 20, 2);
      ctx.fillStyle = (sq.routUntil ?? -1) > nowTick ? '#e8402a' : m < 0.45 ? '#e8a040' : '#e8d870';
      ctx.fillRect(Math.round(at.x * TILE - 2), Math.round(at.y * TILE - 5), Math.round(20 * m), 2);
    }
  }
}

/** While right-dragging: where the squads will stand (a line of rings) and which way they will face (an arrow). */
export function drawFacingDrag(ctx: CanvasRenderingContext2D, from: P, to: P, spots: P[]): void {
  ctx.strokeStyle = '#f0e8c0';
  ctx.lineWidth = 1.5;
  for (const s of spots) {
    ctx.beginPath();
    ctx.ellipse(s.x * TILE + 8, s.y * TILE + 11, 8, 3.5, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  const ax = from.x * TILE + 8;
  const ay = from.y * TILE + 8;
  const bx = to.x * TILE;
  const by = to.y * TILE;
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  const a = Math.atan2(by - ay, bx - ax);
  ctx.lineTo(bx - Math.cos(a - 0.5) * 6, by - Math.sin(a - 0.5) * 6);
  ctx.moveTo(bx, by);
  ctx.lineTo(bx - Math.cos(a + 0.5) * 6, by - Math.sin(a + 0.5) * 6);
  ctx.stroke();
  ctx.lineWidth = 1;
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
