// Village walls: a square ring of solid tiles round the village, with a gate gap in the middle of each side.
// Shared by the pathfinder (monsters, raiders and soldiers cannot cross it except by a gate) and the client (draws it).
import type { Tile } from '@game/shared';

/** How far from the hut a building still counts as part of the village (same reach the drawing always used). */
export const WALL_REACH = 14;
/** Gate gap: this many tiles either side of the middle of each wall side stay open. */
export const GATE_HALF = 1;

interface Placed {
  x: number;
  y: number;
  built: boolean;
  type: string;
  realmId: number;
}

/** Wall tiles for a realm whose walls are built (level > 0), or [] when it has none. Pure: only tile positions in, tiles out. */
export function wallTiles(buildings: readonly Placed[], hut: Tile, realmId: number, level: number): Tile[] {
  if (level <= 0) return [];
  let far = 3;
  for (const b of buildings) {
    if (b.realmId !== realmId || !b.built) continue;
    const d = Math.hypot(b.x - hut.x, b.y - hut.y);
    if (d <= WALL_REACH && d > far) far = d;
  }
  const R = Math.ceil(far + 2);
  const out: Tile[] = [];
  for (let o = -R; o <= R; o++) {
    if (Math.abs(o) <= GATE_HALF) continue; // gate gap in the middle of every side
    out.push({ x: hut.x + o, y: hut.y - R }, { x: hut.x + o, y: hut.y + R });
    if (Math.abs(o) < R) out.push({ x: hut.x - R, y: hut.y + o }, { x: hut.x + R, y: hut.y + o });
  }
  return out;
}
