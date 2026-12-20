// Living woods: forest tiles hold a stock of wood that woodcutters and wood gatherers use up. A felled tile
// becomes grass with a stump; stumps next to living forest slowly grow back. With a Woodcutter camp at level 2
// a village can mark forest for clearing: marked tiles are cut first and the ground stays open for building.
// Thick woods also block sight (sightFactor, used by fog.ts and by monsters noticing squads).
// Regrowth uses a hash of seed, tile and day, never the world's random stream, so it does not shift anything else.
import { Terrain, type Building, type ForestState, type Realm, type Tile } from '@game/shared';
import type { ForestConfig } from './configTypes';
import { dayNumber, seasonOf } from './economy';
import { covers, type World } from './world';

/** Newest terrain changes kept for clients to catch up on. */
const EDITS_KEPT = 64;

export function forestConfig(world: World): ForestConfig | undefined {
  return world.config.forest;
}

/** Do woods run out in this world? */
export function depletes(world: World): boolean {
  return (world.config.forest?.depletion ?? 0) > 0;
}

function stateOf(world: World): ForestState {
  if (!world.forest) world.forest = { wood: {}, felled: {}, marked: {}, rev: 0, edits: [] };
  return world.forest;
}

/** Wood left on a forest tile. */
export function woodLeft(world: World, i: number): number {
  const f = world.forest;
  const full = world.config.forest?.woodPerTile ?? 40;
  return f && f.wood[i] !== undefined ? f.wood[i]! : full;
}

function setTerrain(world: World, i: number, code: number): void {
  const f = stateOf(world);
  world.terrain[i] = code as World['terrain'][number];
  f.rev += 1;
  f.edits.push([f.rev, i, code]);
  if (f.edits.length > EDITS_KEPT) f.edits.splice(0, f.edits.length - EDITS_KEPT);
}

/** A den stands on this tile (never felled: the monsters live there). */
function denOn(world: World, x: number, y: number): boolean {
  return world.dens.some((d) => d.x === x && d.y === y);
}

/** Can wood be cut on this tile? */
export function cuttable(world: World, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= world.width || y >= world.height) return false;
  return world.terrain[y * world.width + x] === Terrain.Forest && !denOn(world, x, y);
}

/**
 * Take `amount` wood from the forest tile at x, y. When it runs out the tile becomes grass: with a stump that may
 * grow back, or as open cleared ground when it was marked for clearing.
 */
export function cutWood(world: World, x: number, y: number, amount: number): void {
  if (!depletes(world) || !cuttable(world, x, y)) return;
  const f = stateOf(world);
  const i = y * world.width + x;
  const left = woodLeft(world, i) - amount;
  if (left > 1e-9) {
    f.wood[i] = left;
    return;
  }
  delete f.wood[i];
  if (f.marked[i] !== undefined) delete f.marked[i];
  else f.felled[i] = dayNumber(world);
  setTerrain(world, i, Terrain.Grass);
}

/** Forest tiles within r of a spot, nearest first (ties by row, then column, so it is deterministic). */
function forestNear(world: World, cx: number, cy: number, r: number): { x: number; y: number; d: number }[] {
  const out: { x: number; y: number; d: number }[] = [];
  const x0 = Math.max(0, Math.floor(cx - r));
  const x1 = Math.min(world.width - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const y1 = Math.min(world.height - 1, Math.ceil(cy + r));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d <= r && cuttable(world, x, y)) out.push({ x, y, d });
    }
  }
  return out.sort((a, b) => a.d - b.d || a.y - b.y || a.x - b.x);
}

const campCache = new WeakMap<World, Map<number, { rev: number; pick: Tile | null }>>();

/**
 * The forest tile a Woodcutter camp's workers walk to: forest marked for clearing by its village first, then the
 * nearest forest, both within the camp's reach. Null when nothing is left in reach.
 */
export function campCut(world: World, b: Building): Tile | null {
  const c = world.config.forest;
  if (!c || !depletes(world)) return null;
  let cache = campCache.get(world);
  if (!cache) campCache.set(world, (cache = new Map()));
  const rev = world.forest?.rev ?? 0;
  const hit = cache.get(b.id);
  if (hit && hit.rev === rev) return hit.pick;
  const near = forestNear(world, b.x, b.y, c.campReach);
  const marks = world.forest?.marked ?? {};
  const t = near.find((n) => marks[n.y * world.width + n.x] === b.realmId) ?? near[0];
  const pick = t ? { x: t.x, y: t.y } : null;
  cache.set(b.id, { rev, pick });
  return pick;
}

/** Tiles this realm has marked for clearing. */
export function markedBy(world: World, realmId: number): number[] {
  const m = world.forest?.marked ?? {};
  return Object.keys(m)
    .map(Number)
    .filter((i) => m[i] === realmId);
}

/** Mark (or unmark) forest for clearing. Returns an error, or null. */
export function markClear(world: World, realm: Realm, x: number, y: number, w: number, h: number, on: boolean): string | null {
  const c = world.config.forest;
  if (!c || !depletes(world)) return 'Woods never run out in this world.';
  if (w < 1 || h < 1 || w > 24 || h > 24) return 'Mark a smaller area.';
  if (on && !world.buildings.some((b) => b.realmId === realm.id && b.type === 'woodcutter' && b.built && b.level >= c.clearLevel)) {
    return `Upgrade a Woodcutter camp to level ${c.clearLevel} first: its crew can clear forest for good.`;
  }
  const f = stateOf(world);
  const hut = world.buildings.find((b) => b.id === realm.hutId);
  const maxD = world.config.placement.maxDistanceFromHut;
  let count = markedBy(world, realm.id).length;
  let changed = 0;
  for (let ty = y; ty < y + h; ty++) {
    for (let tx = x; tx < x + w; tx++) {
      if (!cuttable(world, tx, ty)) continue;
      const i = ty * world.width + tx;
      if (!on) {
        if (f.marked[i] === realm.id) {
          delete f.marked[i];
          changed++;
        }
        continue;
      }
      if (f.marked[i] !== undefined) continue;
      if (hut && Math.hypot(tx - hut.x, ty - hut.y) > maxD) continue;
      if (count >= c.clearMaxMarked) break;
      f.marked[i] = realm.id;
      // Clearing is quick: only a little wood comes out, the brush is burnt.
      f.wood[i] = Math.min(woodLeft(world, i), c.clearWood);
      count++;
      changed++;
    }
  }
  if (changed === 0) return on ? (count >= c.clearMaxMarked ? `At most ${c.clearMaxMarked} tiles can wait for clearing at once.` : 'No forest you can reach there.') : 'Nothing marked there.';
  f.rev += 1;
  return null;
}

function hash(seed: number, i: number, day: number): number {
  let h = (seed ^ Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(day + 7, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Once a day: old stumps next to living forest may grow back. */
export function forestEndOfDay(world: World): void {
  const c = world.config.forest;
  const f = world.forest;
  if (!c || !f || !depletes(world)) return;
  const day = dayNumber(world);
  if (seasonOf(world, day).name === 'Winter') return;
  for (const key of Object.keys(f.felled)) {
    const i = Number(key);
    if (day - f.felled[i]! < c.regrowDays) continue;
    const x = i % world.width;
    const y = Math.floor(i / world.width);
    // Built over (or paved): the stump is gone for good.
    if (world.terrain[i] !== Terrain.Grass || world.buildings.some((b) => covers(b, x, y))) {
      delete f.felled[i];
      continue;
    }
    if (hash(world.seed, i, day) >= c.regrowChance) continue;
    let around = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && world.terrain[(y + dy) * world.width + (x + dx)] === Terrain.Forest && x + dx >= 0 && x + dx < world.width) around++;
    if (around < c.regrowNeighbours) continue;
    delete f.felled[i];
    setTerrain(world, i, Terrain.Forest);
  }
}

/** Forest thickness at a tile: living forest in the 3 by 3 around it (0 when the tile itself is not forest). */
export function thickness(terrain: ArrayLike<number>, width: number, height: number, x: number, y: number): number {
  if (x < 0 || y < 0 || x >= width || y >= height || terrain[y * width + x] !== Terrain.Forest) return 0;
  let n = 0;
  for (let dy = -1; dy <= 1; dy++) {
    const yy = y + dy;
    if (yy < 0 || yy >= height) continue;
    for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx;
      if (xx >= 0 && xx < width && terrain[yy * width + xx] === Terrain.Forest) n++;
    }
  }
  return n;
}

/** How much of normal sight reaches into this thickness of woods (1 = open ground). */
export function sightFactor(c: ForestConfig | undefined, thick: number): number {
  if (!c || thick <= 0) return 1;
  const s = c.sight;
  return thick >= s.denseAt ? s.dense : thick >= s.midAt ? s.mid : s.sparse;
}

/** How close a monster must come to notice someone standing here (share of its normal range). */
export function hiddenFactor(world: World, at: Tile): number {
  return sightFactor(world.config.forest, thickness(world.terrain, world.width, world.height, Math.round(at.x), Math.round(at.y)));
}

/** The woods as clients see them with each update. */
export function forestView(world: World): { rev: number; edits: [number, number, number][]; stumps: number[]; marked: number[] } | undefined {
  const f = world.forest;
  if (!f) return undefined;
  return {
    rev: f.rev,
    edits: f.edits,
    stumps: Object.keys(f.felled).map(Number),
    marked: Object.entries(f.marked).flatMap(([i, r]) => [Number(i), r]),
  };
}
