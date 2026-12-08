// Walking costs: roads are quick, buildings are walked round. Cached per world until a building changes.
import type { World } from './world';
import { footprint } from './world';

interface Cache {
  key: string;
  cost: Float32Array;
  road: Uint8Array;
}
const caches = new WeakMap<World, Cache>();

function keyOf(world: World): string {
  let built = 0;
  for (const b of world.buildings) if (b.built) built += b.id;
  return `${world.buildings.length}:${built}:${world.width}`;
}

function build(world: World): Cache {
  const size = world.width * world.height;
  const cost = new Float32Array(size).fill(1);
  const road = new Uint8Array(size);
  const through = world.config.roads?.throughBuildingCost ?? 1;
  const fast = roadStepCost(world);
  for (const b of world.buildings) {
    if (b.type === 'road') {
      if (!b.built) continue;
      const i = b.y * world.width + b.x;
      road[i] = 1;
      cost[i] = fast;
      continue;
    }
    if ((b.size ?? 1) <= 1) continue;
    const f = footprint(b);
    for (let y = f.y0; y < f.y0 + f.s; y++) {
      for (let x = f.x0; x < f.x0 + f.s; x++) {
        if (x < 0 || y < 0 || x >= world.width || y >= world.height) continue;
        if (x === b.x && y === b.y) continue; // the door
        cost[y * world.width + x] = Math.max(cost[y * world.width + x]!, through);
      }
    }
  }
  return { key: keyOf(world), cost, road };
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

/** Cost of stepping onto each tile (1 = normal grass). */
export function tileCosts(world: World): Float32Array {
  return cache(world).cost;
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
