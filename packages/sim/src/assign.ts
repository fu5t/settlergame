// The priority system: decide how many villagers do each job, then who works where.
// Players never pick individuals; this keeps the realm matching their priorities.
import { Terrain, type Job, type JobKind, type Realm, type Tile, type Villager } from '@game/shared';
import { jobIds } from './config';
import { distributeTools } from './economy';
import { distance, isShore, terrainAt, tilesWithin } from './map';
import { buildingsOf, hutOf, villagersOf, type World } from './world';

const TERRAIN_CODE = { grass: Terrain.Grass, forest: Terrain.Forest, rock: Terrain.Rock, water: Terrain.Water } as const;

/**
 * Split `total` workers by priority, never giving a job more than it has room
 * for (its capacity); the surplus goes to the other jobs. Largest remainder
 * rounding, ties in job order.
 */
export function targetCounts(priorities: Record<JobKind, number>, total: number, capacity: Record<JobKind, number>): Record<JobKind, number> {
  const out: Record<JobKind, number> = {};
  const jobs = Object.keys(capacity);
  for (const j of jobs) out[j] = 0;
  let active = jobs.filter((j) => (priorities[j] ?? 0) > 0 && capacity[j]! > 0);
  let remaining = total;
  // Water-fill: jobs that would get more than their capacity are capped first.
  for (;;) {
    const sum = active.reduce((s, j) => s + priorities[j]!, 0);
    if (sum <= 0 || remaining <= 0) break;
    const capped = active.filter((j) => (priorities[j]! / sum) * remaining >= capacity[j]!);
    if (capped.length === 0) break;
    for (const j of capped) {
      out[j] = capacity[j]!;
      remaining -= capacity[j]!;
    }
    active = active.filter((j) => !capped.includes(j));
  }
  const sum = active.reduce((s, j) => s + priorities[j]!, 0);
  if (sum > 0 && remaining > 0) {
    const rems: { j: JobKind; rem: number }[] = [];
    let given = 0;
    for (const j of active) {
      const exact = (priorities[j]! / sum) * remaining;
      out[j] = Math.floor(exact);
      given += out[j]!;
      rems.push({ j, rem: exact - out[j]! });
    }
    rems.sort((a, b) => b.rem - a.rem);
    for (let i = 0; given < remaining && rems.length > 0; i++, given++) out[rems[i % rems.length]!.j]! += 1;
  }
  return out;
}

function jobStillValid(world: World, job: Job): boolean {
  if (job.buildingId === null) return true;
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

/** Tiles near the hut where a job can be done by hand, nearest first. */
export function gatherTiles(world: World, realm: Realm, job: JobKind): Tile[] {
  const gather = world.config.jobs[job]?.gather;
  if (!gather) return [];
  const hut = hutOf(world, realm);
  return tilesWithin(world, hut.x, hut.y, world.config.work.gatherRadius)
    .filter((t) => gather.terrain.some((g) => (g === 'shore' ? isShore(world, t.x, t.y) : terrainAt(world, t.x, t.y) === TERRAIN_CODE[g])))
    .filter((t) => !(t.x === hut.x && t.y === hut.y))
    .sort((a, b) => distance(a, hut) - distance(b, hut));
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
  // Duties (guards) with no free post stand watch by the hut.
  if (world.config.jobs[job]?.duty) {
    const hut = hutOf(world, realm);
    return { kind: job, buildingId: null, x: hut.x, y: hut.y };
  }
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
    if (world.config.jobs[job]!.duty) {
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

/** Re-balance one realm's villagers against its priorities. */
export function assignJobs(world: World, realm: Realm): void {
  const villagers = villagersOf(world, realm.id);
  // People who cannot work (sick, on strike) are left out of the split. (Used from M7.)
  const able = villagers.filter((v) => canWork(world, v));
  for (const v of villagers) {
    if (v.job && (!jobStillValid(world, v.job) || !able.includes(v))) dropJob(v);
  }
  const gatherCache = new Map<JobKind, Tile[]>();
  const capacity = jobCapacity(world, realm, gatherCache);
  const target = targetCounts(realm.priorities, able.length, capacity);
  const count = (job: JobKind) => able.filter((v) => v.job?.kind === job).length;

  // Release extra workers (newest villagers first, so long-serving ones stay put).
  for (const job of Object.keys(capacity)) {
    const extra = count(job) - (target[job] ?? 0);
    if (extra <= 0) continue;
    const doing = able.filter((v) => v.job?.kind === job).sort((a, b) => b.id - a.id);
    for (const v of doing.slice(0, extra)) dropJob(v);
  }

  // Move hand-gatherers into free building slots when a building has room.
  for (const v of able.filter((o) => o.job && o.job.kind !== 'build' && o.job.buildingId === null)) {
    const job = findWorkplace(world, realm, v, v.job!.kind, villagers, gatherCache);
    if (job && job.buildingId !== null && v.carryAmount === 0) {
      v.job = job;
      v.progress = 0;
      v.batchPaid = false;
      if (v.state === 'working' || v.state === 'toWork') v.state = 'idle';
    }
  }

  // Give jobs to everyone without one, biggest shortfall first.
  const unfillable = new Set<JobKind>();
  for (const v of able.filter((o) => o.job === null)) {
    for (;;) {
      const job = Object.keys(capacity)
        .filter((k) => !unfillable.has(k) && count(k) < (target[k] ?? 0))
        .sort((a, b) => (target[b] ?? 0) - count(b) - ((target[a] ?? 0) - count(a)))[0];
      if (!job) break;
      const place = findWorkplace(world, realm, v, job, villagers, gatherCache);
      if (place) {
        v.job = place;
        break;
      }
      unfillable.add(job);
    }
  }

  distributeTools(world, realm, able);
}

/** Can this villager be given work? Not while sick or on strike. */
export function canWork(_world: World, v: Villager): boolean {
  return v.sick === 0 && !v.striking;
}
