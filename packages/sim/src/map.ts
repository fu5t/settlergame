// Map generation and spawn placement. Pure and seeded.
import { Terrain, type TerrainCode, type Tile, type WorldState } from '@game/shared';
import type { GameConfig } from './config';
import { makeRng, random } from './rng';

/** Smooth random field in roughly 0..1 (value noise, a few octaves). */
function noiseField(width: number, height: number, rng: () => number): number[] {
  const out = new Array<number>(width * height).fill(0);
  const octaves = [
    { cell: 16, weight: 0.6 },
    { cell: 8, weight: 0.28 },
    { cell: 4, weight: 0.12 },
  ];
  for (const { cell, weight } of octaves) {
    const gw = Math.ceil(width / cell) + 2;
    const gh = Math.ceil(height / cell) + 2;
    const grid: number[] = [];
    for (let i = 0; i < gw * gh; i++) grid.push(rng());
    const at = (gx: number, gy: number) => grid[gy * gw + gx] ?? 0;
    const smooth = (t: number) => t * t * (3 - 2 * t);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const fx = x / cell;
        const fy = y / cell;
        const x0 = Math.floor(fx);
        const y0 = Math.floor(fy);
        const tx = smooth(fx - x0);
        const ty = smooth(fy - y0);
        const top = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx;
        const bottom = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
        out[y * width + x] = (out[y * width + x] ?? 0) + weight * (top * (1 - ty) + bottom * ty);
      }
    }
  }
  return out;
}

/** The value below which `share` of the field lies. */
function quantile(values: number[], share: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.floor(share * sorted.length)));
  return sorted[index] ?? 0;
}

export function generateTerrain(seed: number, config: GameConfig): TerrainCode[] {
  const { width, height, waterShare, forestShare, rockShare } = config.map;
  const rng = makeRng(seed);
  const elevation = noiseField(width, height, rng);
  const vegetation = noiseField(width, height, rng);
  const waterLevel = quantile(elevation, waterShare);
  const rockLevel = quantile(elevation, 1 - rockShare);
  const forestLevel = quantile(vegetation, 1 - forestShare);
  const terrain: TerrainCode[] = [];
  for (let i = 0; i < width * height; i++) {
    const e = elevation[i] ?? 0;
    const v = vegetation[i] ?? 0;
    if (e < waterLevel) terrain.push(Terrain.Water);
    else if (e >= rockLevel) terrain.push(Terrain.Rock);
    else if (v >= forestLevel) terrain.push(Terrain.Forest);
    else terrain.push(Terrain.Grass);
  }
  return terrain;
}

export function inBounds(world: Pick<WorldState, 'width' | 'height'>, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < world.width && y < world.height;
}

export function terrainAt(world: WorldState, x: number, y: number): TerrainCode {
  if (!inBounds(world, x, y)) return Terrain.Water;
  return world.terrain[y * world.width + x] ?? Terrain.Water;
}

export function isWalkable(world: WorldState, x: number, y: number): boolean {
  return terrainAt(world, x, y) !== Terrain.Water;
}

/** Chebyshev-free plain grid distance used for "within N tiles". */
export function distance(a: Tile, b: Tile): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** All tiles within `radius` of a centre, in a fixed order (row by row). */
export function tilesWithin(world: WorldState, cx: number, cy: number, radius: number): Tile[] {
  const out: Tile[] = [];
  const r = Math.ceil(radius);
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      if (inBounds(world, x, y) && Math.hypot(x - cx, y - cy) <= radius) out.push({ x, y });
    }
  }
  return out;
}

export function hasTerrainNear(world: WorldState, cx: number, cy: number, radius: number, code: TerrainCode): boolean {
  return tilesWithin(world, cx, cy, radius).some((t) => terrainAt(world, t.x, t.y) === code);
}

/** Paint a small blob of terrain (used when a spawn lacks forest or rock nearby). */
function stamp(world: WorldState, cx: number, cy: number, code: TerrainCode, radius: number): void {
  for (const t of tilesWithin(world, cx, cy, radius)) world.terrain[t.y * world.width + t.x] = code;
}

/**
 * Pick a spawn tile for a new realm: grass, away from the edge, at least
 * minSpawnDistance from other huts, with forest and rock nearby. If no such
 * tile exists, take the best distant grass tile and paint forest/rock near it.
 */
export function chooseSpawn(world: WorldState, config: GameConfig, others: Tile[]): Tile {
  const { minSpawnDistance, spawnResourceRadius } = config.map;
  const margin = 4;
  // Wide spacing first; if the map is crowded, ease off in steps (never below a third of the setting).
  for (let f = 1; f >= 0.34; f -= 0.11) {
    const spot = trySpawn(world, spawnResourceRadius, margin, minSpawnDistance * f, others, false);
    if (spot) return spot;
  }
  const spot = trySpawn(world, spawnResourceRadius, margin, minSpawnDistance * 0.34, others, true);
  if (!spot) throw new Error('No room on the map for another realm.');
  // Paint forest and rock a few tiles away so the realm can still work.
  stamp(world, Math.min(world.width - 2, spot.x + 6), spot.y, Terrain.Forest, 2);
  stamp(world, Math.max(1, spot.x - 6), spot.y, Terrain.Rock, 1.5);
  world.terrain[spot.y * world.width + spot.x] = Terrain.Grass;
  return spot;
}

/** One spawn attempt at a given minimum distance. Prefers spots with forest, rock and room; `any` takes the farthest grass. */
function trySpawn(world: WorldState, radius: number, margin: number, minDist: number, others: Tile[], any: boolean): Tile | undefined {
  const candidates: Tile[] = [];
  const fallback: Tile[] = [];
  for (let y = margin; y < world.height - margin; y++) {
    for (let x = margin; x < world.width - margin; x++) {
      if (terrainAt(world, x, y) !== Terrain.Grass || !others.every((o) => distance(o, { x, y }) >= minDist)) continue;
      fallback.push({ x, y });
      if (
        hasTerrainNear(world, x, y, radius, Terrain.Forest) &&
        hasTerrainNear(world, x, y, radius, Terrain.Rock) &&
        // room to build: most tiles close by are grass
        tilesWithin(world, x, y, 3).filter((t) => terrainAt(world, t.x, t.y) === Terrain.Grass).length >= 20
      ) {
        candidates.push({ x, y });
      }
    }
  }
  const pick = (list: Tile[]) => list[Math.floor(random(world) * list.length)];
  const chosen = pick(candidates);
  if (chosen) return chosen;
  return any ? pick(fallback) : undefined;
}

/** A land tile with water right next to it (4 directions). */
export function isShore(world: WorldState, x: number, y: number): boolean {
  if (!inBounds(world, x, y) || terrainAt(world, x, y) === Terrain.Water) return false;
  return [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ].some(([dx, dy]) => inBounds(world, x + dx!, y + dy!) && terrainAt(world, x + dx!, y + dy!) === Terrain.Water);
}
