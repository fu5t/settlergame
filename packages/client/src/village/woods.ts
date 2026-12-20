// Living woods on the village map (client side): applies felled/regrown tiles from server updates to the
// terrain and repaints the ground now and then, draws stumps and the trees marked for clearing, and runs the
// "Clear forest" tool (click or drag over forest with a level-2 Woodcutter camp).
import { Terrain, type Snapshot } from '@game/shared';
import { diamond, diamondEdge, iso } from '../iso';
import { paintTerrain } from '../render';
import { resetSeasonImages } from './core';
import { S } from './state';

/** The newest terrain change already in S.welcome.terrain (-1: take the next update's as the start). */
let applied = -1;
let repaintAt = 0;
let lastPaint = 0;
/** Repaint the ground at most this often (painting it is slow); changes come a few a day. */
const REPAINT_MS = 2500;

/** A new game or village: the welcome terrain is current. */
export function resetWoods(snap: Snapshot): void {
  applied = snap.forest?.rev ?? 0;
}

/** Take the felled and regrown tiles from a server update. */
export function woodsFromSnapshot(snap: Snapshot): void {
  const f = snap.forest;
  if (!f || !S.welcome) return;
  if (applied < 0) applied = f.rev;
  let changed = false;
  for (const [rev, i, code] of f.edits) {
    if (rev <= applied) continue;
    if (S.welcome.terrain[i] !== code) {
      S.welcome.terrain[i] = code as (typeof S.welcome.terrain)[number];
      changed = true;
    }
  }
  if (f.rev > applied) applied = f.rev;
  if (changed && !repaintAt) repaintAt = Math.max(performance.now(), lastPaint + REPAINT_MS);
}

/** Called every frame: repaint the ground when a change is waiting and enough time has passed. */
export function woodsFrame(now: number): void {
  if (!repaintAt || now < repaintAt || !S.welcome) return;
  repaintAt = 0;
  lastPaint = now;
  S.terrainImage = paintTerrain(S.welcome.width, S.welcome.height, S.welcome.terrain);
  resetSeasonImages();
}

// ---- Clear forest tool ----
let tool = false;
let dragFrom: { x: number; y: number } | null = null;
let dragTo: { x: number; y: number } | null = null;

export const clearing = (): boolean => tool;
export function setClearing(on: boolean): void {
  tool = on;
  dragFrom = dragTo = null;
}

function markedByMe(i: number): boolean {
  const m = S.snap?.forest?.marked ?? [];
  for (let k = 0; k < m.length; k += 2) if (m[k] === i && m[k + 1] === S.welcome?.realmId) return true;
  return false;
}

export function clearDown(t: { x: number; y: number }): void {
  dragFrom = dragTo = t;
}
export function clearMove(t: { x: number; y: number }): void {
  if (dragFrom) dragTo = t;
}
/** Mouse up: the rectangle to mark (or unmark, when it started on a tree you had marked). */
export function clearUp(): { x: number; y: number; w: number; h: number; on: boolean } | null {
  if (!dragFrom || !dragTo || !S.welcome) return null;
  const x = Math.min(dragFrom.x, dragTo.x);
  const y = Math.min(dragFrom.y, dragTo.y);
  const w = Math.min(24, Math.abs(dragFrom.x - dragTo.x) + 1);
  const h = Math.min(24, Math.abs(dragFrom.y - dragTo.y) + 1);
  const on = !markedByMe(dragFrom.y * S.welcome.width + dragFrom.x);
  dragFrom = dragTo = null;
  return { x, y, w, h, on };
}

/** Stumps, your marked trees and the drag rectangle, drawn on the ground. */
export function drawWoods(ctx: CanvasRenderingContext2D): void {
  const f = S.snap?.forest;
  const w = S.welcome?.width ?? 0;
  if (f && w) {
    for (const i of f.stumps) {
      const p = iso(i % w, Math.floor(i / w));
      const x = Math.round(p.x);
      const y = Math.round(p.y);
      // A little cut stump: dark bark, a pale ring on top.
      ctx.fillStyle = '#4a3220';
      ctx.fillRect(x - 3, y - 2, 6, 4);
      ctx.fillStyle = '#c9a66b';
      ctx.fillRect(x - 2, y - 3, 4, 2);
      ctx.fillStyle = '#8a6a3e';
      ctx.fillRect(x - 1, y - 3, 2, 1);
    }
    const m = f.marked;
    for (let k = 0; k < m.length; k += 2) {
      if (m[k + 1] !== S.welcome?.realmId) continue;
      const i = m[k]!;
      const p = iso(i % w, Math.floor(i / w));
      diamondEdge(ctx, p.x, p.y, 16, '#f0a040', 2);
      // An axe cut mark: an orange X.
      ctx.fillStyle = '#f0a040';
      for (let d = -3; d <= 3; d++) {
        ctx.fillRect(Math.round(p.x) + d, Math.round(p.y) + d - 6, 1, 1);
        ctx.fillRect(Math.round(p.x) + d, Math.round(p.y) - d - 6, 1, 1);
      }
    }
  }
  if (tool && dragFrom && dragTo) {
    const x0 = Math.min(dragFrom.x, dragTo.x);
    const y0 = Math.min(dragFrom.y, dragTo.y);
    const x1 = Math.min(x0 + 23, Math.max(dragFrom.x, dragTo.x));
    const y1 = Math.min(y0 + 23, Math.max(dragFrom.y, dragTo.y));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        if (S.welcome?.terrain[y * w + x] !== Terrain.Forest) continue;
        const p = iso(x, y);
        diamond(ctx, p.x, p.y, 16, 'rgba(240,160,64,0.35)');
      }
  }
}
