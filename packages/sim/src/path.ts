// A* pathfinding on the tile grid (4 directions; only water blocks movement).
import type { Tile, WorldState } from '@game/shared';
import { isWalkable } from './map';

/**
 * Shortest walkable path from `from` to `to`, excluding the start tile and
 * including the goal. Returns null if unreachable. Deterministic tie-breaking.
 */
export function findPath(world: WorldState, from: Tile, to: Tile, costs?: Float32Array, minCost = 1): Tile[] | null {
  if (from.x === to.x && from.y === to.y) return [];
  if (!isWalkable(world, to.x, to.y)) return null;
  const w = world.width;
  const size = w * world.height;
  const start = from.y * w + from.x;
  const goal = to.y * w + to.x;
  const g = new Float64Array(size).fill(Infinity);
  const cameFrom = new Int32Array(size).fill(-1);
  const closed = new Uint8Array(size);
  const h = (i: number) => (Math.abs((i % w) - to.x) + Math.abs(Math.floor(i / w) - to.y)) * minCost;

  // Binary heap of [f, order, index]; `order` makes ties deterministic.
  const heap: [number, number, number][] = [];
  let order = 0;
  const push = (item: [number, number, number]) => {
    heap.push(item);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (less(heap[i]!, heap[p]!)) {
        [heap[i], heap[p]] = [heap[p]!, heap[i]!];
        i = p;
      } else break;
    }
  };
  const pop = () => {
    const top = heap[0]!;
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && less(heap[l]!, heap[m]!)) m = l;
        if (r < heap.length && less(heap[r]!, heap[m]!)) m = r;
        if (m === i) break;
        [heap[i], heap[m]] = [heap[m]!, heap[i]!];
        i = m;
      }
    }
    return top;
  };

  g[start] = 0;
  push([h(start), order++, start]);
  const dirs = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ] as const;
  while (heap.length > 0) {
    const [, , current] = pop();
    if (current === goal) break;
    if (closed[current]) continue;
    closed[current] = 1;
    const cx = current % w;
    const cy = Math.floor(current / w);
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!isWalkable(world, nx, ny)) continue;
      const n = ny * w + nx;
      const cost = g[current]! + (costs ? costs[n]! : 1);
      if (cost < g[n]!) {
        g[n] = cost;
        cameFrom[n] = current;
        push([cost + h(n), order++, n]);
      }
    }
  }
  if (cameFrom[goal] === -1) return null;
  const path: Tile[] = [];
  for (let i = goal; i !== start; i = cameFrom[i]!) path.push({ x: i % w, y: Math.floor(i / w) });
  return path.reverse();
}

function less(a: [number, number, number], b: [number, number, number]): boolean {
  return a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
}
