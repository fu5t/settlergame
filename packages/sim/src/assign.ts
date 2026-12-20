// Who works where: each villager has a role (their job in the workforce plan);
// this finds them a workplace for it (a building slot, or land to gather on).
import { Terrain, type Job, type JobKind, type Realm, type Tile, type Villager } from '@game/shared';
import { jobIds } from './config';
import { distributeTools } from './economy';
import { cuttable, depletes } from './forest';
import { distance, isShore, terrainAt, tilesWithin } from './map';
import { buildingsOf, hutOf, villagersOf, type World } from './world';

const TERRAIN_CODE = { grass: Terrain.Grass, forest: Terrain.Forest, rock: Terrain.Rock, water: Terrain.Water } as const;

function jobStillValid(world: World, job: Job): boolean {
  // Hand wood-cutting stops when the tile has been felled.
  if (job.buildingId === null) return !(world.config.jobs[job.kind]?.gather?.output === 'wood' && depletes(world) && !cuttable(world, job.x, job.y));
  const b = world.buildings.find((x) => x.id === job.buildingId);
  if (!b) return false;
  return job.kind === 'build' ? !b.built : b.built;
}

function dropJob(v: Villager): void {
  v.job = null;
  v.progress = 0;
  v.batchPaid = false;
  if (v.state === 'toWork' || v.state === 'working') {
    v.state = 'idle';
    v.path = [];
    v.moveTicks = 0;
  }
}

/** Tiles near the hut where a job can be done by hand, nearest first. When the woods near the hut are cut down, wood gatherers walk further. */
export function gatherTiles(world: World, realm: Realm, job: JobKind): Tile[] {
  const gather = world.config.jobs[job]?.gather;
  if (!gather) return [];
  const hut = hutOf(world, realm);
  const within = (r: number) =>
    tilesWithin(world, hut.x, hut.y, r)
      .filter((t) => gather.terrain.some((g) => (g === 'shore' ? isShore(world, t.x, t.y) : terrainAt(world, t.x, t.y) === TERRAIN_CODE[g])))
      .filter((t) => !(t.x === hut.x && t.y === hut.y))
      .sort((a, b) => distance(a, hut) - distance(b, hut));
  const woodcut = gather.output === 'wood' && depletes(world);
  let tiles = within(world.config.work.gatherRadius);
  if (woodcut) tiles = tiles.filter((t) => cuttable(world, t.x, t.y));
  if (tiles.length === 0 && woodcut) tiles = within(world.config.forest!.gatherFarRadius).filter((t) => cuttable(world, t.x, t.y));
  if (!woodcut) return tiles;
  // Forest marked for clearing is cut first.
  const marks = world.forest?.marked ?? {};
  const marked = (t: Tile) => (marks[t.y * world.width + t.x] === realm.id ? 0 : 1);
  return tiles.sort((a, b) => marked(a) - marked(b));
}

/** Find a workplace for a villager doing `job`, or null if there is none. */
function findWorkplace(world: World, realm: Realm, v: Villager, job: JobKind, villagers: Villager[], gatherCache: Map<JobKind, Tile[]>): Job | null {
  const buildings = buildingsOf(world, realm.id);
  if (job === 'build') {
    const site = buildings.filter((b) => !b.built).sort((a, b) => a.placedAt - b.placedAt || a.id - b.id)[0];
    return site ? { kind: job, buildingId: site.id, x: site.x, y: site.y } : null;
  }
  const open = buildings
    .filter((b) => b.built && world.config.buildings[b.type]?.job === job)
    .filter((b) => villagers.filter((o) => o.job?.buildingId === b.id).length < world.config.buildings[b.type]!.workers)
    .sort((a, b) => distance(a, v) - distance(b, v) || a.id - b.id)[0];
  if (open) return { kind: job, buildingId: open.id, x: open.x, y: open.y };
  // Hand-gather: nearest free tile of the right terrain within reach of the hut.
  if (!gatherCache.has(job)) gatherCache.set(job, gatherTiles(world, realm, job));
  const taken = new Set(villagers.filter((o) => o.job && o.job.buildingId === null).map((o) => `${o.job!.x},${o.job!.y}`));
  const tile = gatherCache.get(job)!.find((t) => !taken.has(`${t.x},${t.y}`) && !world.buildings.some((b) => b.x === t.x && b.y === t.y));
  return tile ? { kind: job, buildingId: null, x: tile.x, y: tile.y } : null;
}

/** How many workers each job could use right now. */
export function jobCapacity(world: World, realm: Realm, gatherCache: Map<JobKind, Tile[]>): Record<JobKind, number> {
  const cap: Record<JobKind, number> = {};
  const buildings = buildingsOf(world, realm.id);
  for (const job of jobIds(world.config)) {
    if (job === 'build') {
      cap[job] = buildings.some((b) => !b.built) ? Infinity : 0;
      continue;
    }
    if (world.config.jobs[job]!.soldier) {
      cap[job] = Infinity;
      continue;
    }
    let n = 0;
    for (const b of buildings) if (b.built && world.config.buildings[b.type]?.job === job) n += world.config.buildings[b.type]!.workers;
    if (world.config.jobs[job]!.gather) {
      if (!gatherCache.has(job)) gatherCache.set(job, gatherTiles(world, realm, job));
      if (gatherCache.get(job)!.length > 0) n = Infinity;
    }
    cap[job] = n;
  }
  return cap;
}

/** Keep everyone working at a place for their assigned job. */
export function assignJobs(world: World, realm: Realm): void {
  const villagers = villagersOf(world, realm.id);
  const able = villagers.filter((v) => canWork(world, v));
  for (const v of villagers) {
    if (v.job && (!jobStillValid(world, v.job) || !able.includes(v) || v.job.kind !== v.role)) dropJob(v);
  }
  const gatherCache = new Map<JobKind, Tile[]>();
  for (const v of able) {
    if (!v.role || world.config.jobs[v.role]?.soldier) continue;
    if (v.job === null) {
      const place = findWorkplace(world, realm, v, v.role, villagers, gatherCache);
      if (place) v.job = place;
    } else if (v.job.buildingId === null && v.job.kind !== 'build' && v.carryAmount === 0) {
      // A hand-gatherer moves into a free building slot when one opens up.
      const place = findWorkplace(world, realm, v, v.role, villagers, gatherCache);
      if (place && place.buildingId !== null) {
        v.job = place;
        v.progress = 0;
        v.batchPaid = false;
        if (v.state === 'working' || v.state === 'toWork') v.state = 'idle';
      }
    }
  }
  distributeTools(world, realm, able);
}

/** Can this villager work? Not while sick, wounded or on strike. */
export function canWork(world: World, v: Villager): boolean {
  return v.sick === 0 && !v.striking && v.hp >= world.config.squads.fitHp;
}
