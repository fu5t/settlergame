// Paved lanes from the hall to each building: found round woods, rocks, water and other buildings, not straight across.
import { Terrain, type Tile } from '@game/shared';

export interface LaneGround {
  width: number;
  height: number;
  /** Cost of crossing this tile: 1 = open grass, Infinity = never. */
  cost: (x: number, y: number) => number;
}

/** Cheapest 4-way route from `a` to `b` (both included), or a straight L if nothing is found. */
export function laneRoute(g: LaneGround, a: Tile, b: Tile): Tile[] {
  const pad = 6;
  const x0 = Math.max(0, Math.min(a.x, b.x) - pad);
  const y0 = Math.max(0, Math.min(a.y, b.y) - pad);
  const x1 = Math.min(g.width - 1, Math.max(a.x, b.x) + pad);
  const y1 = Math.min(g.height - 1, Math.max(a.y, b.y) + pad);
  const w = x1 - x0 + 1;
  const n = w * (y1 - y0 + 1);
  const dist = new Float64Array(n).fill(Infinity);
  const from = new Int32Array(n).fill(-1);
  const done = new Uint8Array(n);
  const at = (x: number, y: number) => (y - y0) * w + (x - x0);
  const start = at(a.x, a.y);
  const goal = at(b.x, b.y);
  dist[start] = 0;
  for (;;) {
    let cur = -1;
    let best = Infinity;
    for (let i = 0; i < n; i++) if (!done[i] && dist[i]! < best) {
        best = dist[i]!;
        cur = i;
      }
    if (cur < 0 || cur === goal) break;
    done[cur] = 1;
    const cx = (cur % w) + x0;
    const cy = Math.floor(cur / w) + y0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < x0 || ny < y0 || nx > x1 || ny > y1) continue;
      const i = at(nx, ny);
      // The ends are always allowed (a door can sit on any ground).
      const c = i === goal || i === start ? 1 : g.cost(nx, ny);
      if (c === Infinity) continue;
      if (dist[cur]! + c < dist[i]!) {
        dist[i] = dist[cur]! + c;
        from[i] = cur;
      }
    }
  }
  if (from[goal]! < 0) return [a, b];
  const out: Tile[] = [];
  for (let i = goal; i >= 0; i = from[i]!) out.push({ x: (i % w) + x0, y: Math.floor(i / w) + y0 });
  return out.reverse();
}

/** Lane cost of a terrain code: lanes go round woods and rocks and never over water or off the map. */
export function laneCostOf(t: number | undefined): number {
  if (t === undefined || t === Terrain.Water) return Infinity;
  return t === Terrain.Forest || t === Terrain.Rock ? 14 : 1;
}
