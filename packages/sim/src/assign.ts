// The priority system: decide how many villagers do each job, then who works where.
// Players never pick individuals; this keeps the realm matching their priorities.
import { JOB_KINDS, Terrain, type Building, type Job, type JobKind, type Realm, type Villager } from '@game/shared';
import { distance, terrainAt, tilesWithin } from './map';
import { buildingsOf, hutOf, villagersOf, type World } from './world';

const PRODUCER: Record<'food' | 'wood' | 'stone', Building['type']> = {
  food: 'farm',
  wood: 'woodcutter',
  stone: 'quarry',
};

/** Split `total` workers by priority shares (largest remainder, ties in job order). */
export function targetCounts(priorities: Record<JobKind, number>, total: number, kinds: readonly JobKind[]): Record<JobKind, number> {
  const out: Record<JobKind, number> = { food: 0, wood: 0, stone: 0, build: 0 };
  const sum = kinds.reduce((s, k) => s + priorities[k], 0);
  if (sum <= 0 || total <= 0) return out;
  const remainders: { kind: JobKind; rem: number }[] = [];
  let given = 0;
  for (const kind of kinds) {
    const exact = (priorities[kind] / sum) * total;
    out[kind] = Math.floor(exact);
    given += out[kind];
    remainders.push({ kind, rem: exact - out[kind] });
  }
  remainders.sort((a, b) => b.rem - a.rem);
  for (let i = 0; given < total; i++, given++) out[remainders[i % remainders.length]!.kind] += 1;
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
  if (v.state === 'toWork' || v.state === 'working') {
    v.state = 'idle';
    v.path = [];
    v.moveTicks = 0;
  }
}

/** Hand-gathering tile terrain for each resource. */
function gatherTerrain(kind: 'food' | 'wood' | 'stone'): number[] {
  if (kind === 'food') return [Terrain.Grass, Terrain.Forest];
  if (kind === 'wood') return [Terrain.Forest];
  return [Terrain.Rock];
}

/** Find a workplace for a villager doing `kind`, or null if there is none. */
function findWorkplace(world: World, realm: Realm, v: Villager, kind: JobKind, villagers: Villager[]): Job | null {
  const buildings = buildingsOf(world, realm.id);
  if (kind === 'build') {
    const site = buildings.filter((b) => !b.built).sort((a, b) => a.placedAt - b.placedAt || a.id - b.id)[0];
    return site ? { kind, buildingId: site.id, x: site.x, y: site.y } : null;
  }
  const slots = world.config.buildings[PRODUCER[kind]].workers;
  const open = buildings
    .filter((b) => b.built && b.type === PRODUCER[kind])
    .filter((b) => villagers.filter((o) => o.job?.buildingId === b.id).length < slots)
    .sort((a, b) => distance(a, v) - distance(b, v) || a.id - b.id)[0];
  if (open) return { kind, buildingId: open.id, x: open.x, y: open.y };
  // Hand-gather: nearest free tile of the right terrain within reach of the hut.
  const hut = hutOf(world, realm);
  const taken = new Set(villagers.filter((o) => o.job && o.job.buildingId === null).map((o) => `${o.job!.x},${o.job!.y}`));
  const wanted = gatherTerrain(kind);
  const tile = tilesWithin(world, hut.x, hut.y, world.config.work.gatherRadius)
    .filter((t) => wanted.includes(terrainAt(world, t.x, t.y)))
    .filter((t) => !(t.x === hut.x && t.y === hut.y) && !taken.has(`${t.x},${t.y}`))
    .filter((t) => !world.buildings.some((b) => b.x === t.x && b.y === t.y))
    .sort((a, b) => distance(a, hut) - distance(b, hut))[0];
  return tile ? { kind, buildingId: null, x: tile.x, y: tile.y } : null;
}


/** Re-balance one realm's villagers against its priorities. */
export function assignJobs(world: World, realm: Realm): void {
  const villagers = villagersOf(world, realm.id);
  for (const v of villagers) if (v.job && !jobStillValid(world, v.job)) dropJob(v);

  const hasSites = buildingsOf(world, realm.id).some((b) => !b.built);
  // With nothing to build, builders' share goes to the other jobs.
  const kinds = JOB_KINDS.filter((k) => k !== 'build' || hasSites);
  const target = targetCounts(realm.priorities, villagers.length, kinds);
  const count = (kind: JobKind) => villagers.filter((v) => v.job?.kind === kind).length;

  // Release extra workers (newest villagers first, so long-serving ones stay put).
  for (const kind of JOB_KINDS) {
    const extra = count(kind) - target[kind];
    if (extra <= 0) continue;
    const doing = villagers.filter((v) => v.job?.kind === kind).sort((a, b) => b.id - a.id);
    for (const v of doing.slice(0, extra)) dropJob(v);
  }

  // Move hand-gatherers into free building slots when a building has room.
  for (const kind of ['food', 'wood', 'stone'] as const) {
    for (const v of villagers.filter((o) => o.job?.kind === kind && o.job.buildingId === null)) {
      const job = findWorkplace(world, realm, v, kind, villagers);
      if (job && job.buildingId !== null) {
        v.job = job;
        if (v.state === 'working' || v.state === 'toWork') v.state = 'idle';
      }
    }
  }

  // Give jobs to everyone without one, biggest shortfall first.
  const unfillable = new Set<JobKind>();
  for (const v of villagers.filter((o) => o.job === null)) {
    for (;;) {
      const kind = kinds
        .filter((k) => !unfillable.has(k) && count(k) < target[k])
        .sort((a, b) => target[b] - count(b) - (target[a] - count(a)))[0];
      if (!kind) break;
      const job = findWorkplace(world, realm, v, kind, villagers);
      if (job) {
        v.job = job;
        break;
      }
      unfillable.add(kind);
    }
  }
}

