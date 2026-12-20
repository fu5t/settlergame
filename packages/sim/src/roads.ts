// Walking costs: roads are quick, buildings are walked round. Cached per world until a building changes.
import type { World } from './world';
import type { Tile } from '@game/shared';
import { Terrain } from '@game/shared';
import { isWalkable } from './map';
import { findPath } from './path';
import { footprint, getBuilding } from './world';
import { wallTiles } from './walls';

interface Cache {
  key: string;
  /** Soldiers, monsters, raiders, visitors: solid walls, slow woods and rocks. */
  cost: Float32Array;
  /** Villagers in their own village: may cut across yards (see roads.villagersCutThrough). */
  walk: Float32Array;
  road: Uint8Array;
}
const caches = new WeakMap<World, Cache>();

function keyOf(world: World): string {
  let built = 0;
  for (const b of world.buildings) if (b.built) built += b.id;
  let walls = '';
  for (const r of world.realms) if ((r.works?.walls ?? 0) > 0) walls += `${r.id}w${r.works!.walls}`;
  return `${world.buildings.length}:${built}:${world.width}:${walls}:${world.forest?.rev ?? 0}`;
}

function build(world: World): Cache {
  const size = world.width * world.height;
  const cost = new Float32Array(size).fill(1);
  const road = new Uint8Array(size);
  // Woods and rocks are slower going, so walkers go round them when there is a clear way.
  const ground = world.config.squads.tactics.terrain;
  for (let i = 0; i < size; i++) {
    const t = world.terrain[i];
    if (t === Terrain.Forest) cost[i] = ground.forest.move;
    else if (t === Terrain.Rock) cost[i] = ground.rock.move;
  }
  const r = world.config.roads;
  const through = r?.solidBuildings ? Infinity : (r?.throughBuildingCost ?? 1);
  const cutThrough = !r?.solidBuildings || r.villagersCutThrough !== false;
  const walk = cutThrough ? new Float32Array(size).fill(1) : cost;
  const fast = roadStepCost(world);
  for (const b of world.buildings) {
    if (b.type === 'road') {
      if (!b.built) continue;
      const i = b.y * world.width + b.x;
      road[i] = 1;
      // Only villagers walk faster on roads; for everyone else a road is plain ground.
      if (walk !== cost) walk[i] = fast;
      else cost[i] = fast;
      continue;
    }
    if ((b.size ?? 1) <= 1) continue;
    const f = footprint(b);
    for (let y = f.y0; y < f.y0 + f.s; y++) {
      for (let x = f.x0; x < f.x0 + f.s; x++) {
        if (x < 0 || y < 0 || x >= world.width || y >= world.height) continue;
        if (x === b.x && y === b.y) continue; // the door
        const i = y * world.width + x;
        cost[i] = Math.max(cost[i]!, through);
        if (walk !== cost) walk[i] = Math.max(walk[i]!, r?.throughBuildingCost ?? 1);
      }
    }
  }
  // Village walls: solid for monsters, raiders and soldiers (not villagers at home); the gates in the middle of each side stay open.
  for (const realm of world.realms) {
    const hut = getBuilding(world, realm.hutId);
    if (!hut) continue;
    for (const t of wallTiles(world.buildings, hut, realm.id, realm.works?.walls ?? 0)) {
      if (t.x < 0 || t.y < 0 || t.x >= world.width || t.y >= world.height) continue;
      cost[t.y * world.width + t.x] = Infinity;
    }
  }
  return { key: keyOf(world), cost, walk, road };
}

function cache(world: World): Cache {
  const key = keyOf(world);
  let c = caches.get(world);
  if (!c || c.key !== key) {
    c = build(world);
    caches.set(world, c);
  }
  return c;
}

/** Cost of stepping onto each tile (1 = normal grass) for soldiers, monsters and strangers: walls are solid. */
export function tileCosts(world: World): Float32Array {
  return cache(world).cost;
}

/** Do villagers and everyone else share one cost grid (villagers do not cut through)? */
const walkIsCost = (world: World): boolean => cache(world).walk === cache(world).cost;

/** The same for villagers going about their work at home. */
export function villagerCosts(world: World): Float32Array {
  return cache(world).walk;
}

/** Is there a finished road on this tile? */
export function onRoad(world: World, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= world.width || y >= world.height) return false;
  return cache(world).road[y * world.width + x] === 1;
}

/** Route cost of one road tile (also the cheapest tile cost, for the pathfinder's guess). */
export function roadStepCost(world: World): number {
  const r = world.config.roads;
  return 1 / Math.max(r?.speed ?? 1, r?.preference ?? 1, 1);
}

/** A route that goes round buildings, prefers roads and avoids woods and rocks. A goal inside a building goes to the nearest open tile. */
export function routeFor(world: World, from: Tile, to: Tile, villager = false): Tile[] | null {
  if (villager) return findPath(world, from, to, villagerCosts(world), roadStepCost(world));
  return findPath(world, from, openNear(world, to), tileCosts(world), walkIsCost(world) ? roadStepCost(world) : 1);
}

/** This tile if it is open ground, else the nearest one that is (searching outward a few rings). */
export function openNear(world: World, at: Tile): Tile {
  const costs = tileCosts(world);
  const open = (x: number, y: number) => x >= 0 && y >= 0 && x < world.width && y < world.height && costs[y * world.width + x]! < Infinity && isWalkable(world, x, y);
  if (open(at.x, at.y)) return at;
  for (let r = 1; r <= 4; r++) {
    let best: Tile | null = null;
    let bestD = Infinity;
    for (let y = at.y - r; y <= at.y + r; y++) {
      for (let x = at.x - r; x <= at.x + r; x++) {
        if (Math.max(Math.abs(x - at.x), Math.abs(y - at.y)) !== r || !open(x, y)) continue;
        const d = Math.hypot(x - at.x, y - at.y);
        if (d < bestD) {
          bestD = d;
          best = { x, y };
        }
      }
    }
    if (best) return best;
  }
  return at;
}

/** Can every tile in `doors` still be reached from `from` if the tiles in `blocked` were built over? (Buildings are solid.) */
export function doorsReachable(world: World, from: Tile, doors: Tile[], blocked: Set<number>): boolean {
  const costs = tileCosts(world);
  const w = world.width;
  const want = new Set(doors.map((d) => d.y * w + d.x));
  const seen = new Uint8Array(w * world.height);
  const start = from.y * w + from.x;
  const queue = [start];
  seen[start] = 1;
  want.delete(start);
  // Breadth first, so nearby targets are found after only a few tiles.
  for (let head = 0; head < queue.length && want.size; head++) {
    const i = queue[head]!;
    const x = i % w;
    const y = (i - x) / w;
    for (let k = 0; k < 4; k++) {
      const nx = x + (k === 0 ? 1 : k === 1 ? -1 : 0);
      const ny = y + (k === 2 ? 1 : k === 3 ? -1 : 0);
      if (nx < 0 || ny < 0 || nx >= w || ny >= world.height) continue;
      const n = ny * w + nx;
      if (seen[n]) continue;
      seen[n] = 1;
      want.delete(n);
      if (costs[n]! < Infinity && !blocked.has(n) && isWalkable(world, nx, ny)) queue.push(n);
    }
  }
  return want.size === 0;
}
