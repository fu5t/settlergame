// Borders between province tile worlds. Each province's tile village has its own map, but the land along a side
// that faces a land neighbour is drawn from the border itself (the two provinces and the world seed), not from
// either map. So the east edge of one province and the west edge of the next show one continuous strip of
// forest, rocks and an open crossing: walk off one map and the land carries on in the next.
//
// A side is "joined" only when both provinces agree they face each other (A's east is B and B's west is A);
// other sides still lead to the neighbour, but the land does not line up. Sea neighbours lead nowhere.
// Nothing here draws from any random stream: the same world seed always gives the same borders.
import { Terrain, type GrandWorld } from '@game/shared';
import type { World } from '../world';
import { provincesAround } from './intel';
import type { VisitConfig } from './villageConfig';

export type Side = 'n' | 'e' | 's' | 'w';
export const SIDES: Side[] = ['n', 'e', 's', 'w'];
export const OPPOSITE: Record<Side, Side> = { n: 's', e: 'w', s: 'n', w: 'e' };

export interface SideLink {
  province: number;
  /** Both provinces face each other on this side: the land along it is shared. */
  joined: boolean;
}

/** Which land province lies past each side of a province's tile map (null: sea, map edge or nobody). */
export function sideLinks(grand: GrandWorld, province: number): Record<Side, SideLink | null> {
  const out: Record<Side, SideLink | null> = { n: null, e: null, s: null, w: null };
  const p = grand.provinces[province];
  if (!p || p.sea) return out;
  const around = provincesAround(grand, p);
  for (const side of SIDES) {
    const q = around[side];
    if (!q || q.sea) continue;
    out[side] = { province: q.id, joined: provincesAround(grand, q)[OPPOSITE[side]]?.id === province };
  }
  return out;
}

function hash(seed: number, a: number, b: number, x: number, y: number): number {
  let h = Math.imul(seed | 0, 0x27d4eb2d) ^ Math.imul(a + 1, 0x165667b1) ^ Math.imul(b + 7, 0x9e3779b1);
  h = Math.imul(h ^ Math.imul(x + 0x3c6e, 0x85ebca6b), 0xc2b2ae35) ^ Math.imul(y + 0x51ed, 0x27d4eb2d);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** Smooth noise (0..1) over the strip, on a coarse grid so forests come in clumps, not speckles. */
function noise(seed: number, a: number, b: number, i: number, g: number, cell: number): number {
  const fx = i / cell;
  const fy = g / cell;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const v = (x: number, y: number): number => hash(seed, a, b, x, y);
  const top = v(x0, y0) * (1 - tx) + v(x0 + 1, y0) * tx;
  const bottom = v(x0, y0 + 1) * (1 - tx) + v(x0 + 1, y0 + 1) * tx;
  return top * (1 - ty) + bottom * ty;
}

/**
 * The shared land of one border, as seen from `province`: the terrain `depth` tiles in from that side, at
 * position `along` the side (x for north/south, y for east/west). Both provinces get the same strip, mirrored,
 * so it runs straight across the line.
 */
export function borderTile(grand: GrandWorld, c: VisitConfig, province: number, other: number, along: number, depth: number): number {
  const lo = Math.min(province, other);
  const hi = Math.max(province, other);
  // One coordinate across the border: the lower province's side is negative, the higher one's is 0 and up.
  const g = province === lo ? -(depth + 1) : depth;
  const size = c.mapSize;
  const cross = Math.floor(size * 0.3 + hash(grand.seed, lo, hi, -1, -1) * size * 0.4);
  if (Math.abs(along - cross) <= 1) return Terrain.Grass; // the crossing: always open ground
  const land = (id: number) => c.land[grand.provinces[id]?.terrain ?? 'plains'] ?? c.land.plains ?? { water: 0, forest: 0.15, rock: 0.05 };
  const forest = (land(lo).forest + land(hi).forest) / 2;
  const rock = (land(lo).rock + land(hi).rock) / 2;
  const n = noise(grand.seed, lo, hi, along, g, 4);
  if (n < forest) return Terrain.Forest;
  if (n > 1 - rock) return Terrain.Rock;
  return Terrain.Grass;
}

/** Lays the shared border land along every joined side of a freshly made province map (before the village is placed). */
export function joinBorders(grand: GrandWorld, world: World, province: number, c: VisitConfig): void {
  const band = Math.max(0, Math.min(c.border ?? 0, Math.floor(world.width / 4), Math.floor(world.height / 4)));
  if (!band) return;
  const links = sideLinks(grand, province);
  for (const side of SIDES) {
    const link = links[side];
    if (!link?.joined) continue;
    const len = side === 'n' || side === 's' ? world.width : world.height;
    for (let along = 0; along < len; along++) {
      for (let depth = 0; depth < band; depth++) {
        const x = side === 'w' ? depth : side === 'e' ? world.width - 1 - depth : along;
        const y = side === 'n' ? depth : side === 's' ? world.height - 1 - depth : along;
        world.terrain[y * world.width + x] = borderTile(grand, c, province, link.province, along, depth) as World['terrain'][number];
      }
    }
  }
}
