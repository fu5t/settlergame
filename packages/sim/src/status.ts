// Building status: what each building is doing and why, for markers, tooltips and the log.
import type { Building, BuildingStatus, JobKind, Realm, Villager } from '@game/shared';
import { log } from './log';
import { buildingsOf, villagersOf, type World } from './world';

const JOB_NAME: Record<JobKind, string> = { food: 'Food', wood: 'Wood', stone: 'Stone', build: 'Build' };
const NAME: Record<Building['type'], string> = { hut: 'Hut', farm: 'Farm', woodcutter: 'Woodcutter camp', quarry: 'Quarry', house: 'House' };

export function buildingName(type: Building['type']): string {
  return NAME[type];
}

/** Work out a building's status and the reason, from who is assigned to it. */
export function computeStatus(world: World, realm: Realm, b: Building, people: Villager[]): { status: BuildingStatus; reason: string } {
  const assigned = people.filter((v) => v.job?.buildingId === b.id);
  if (!b.built) {
    const pct = b.workNeeded > 0 ? Math.floor((100 * b.workDone) / b.workNeeded) : 0;
    if (assigned.length === 0) {
      const why = realm.priorities.build === 0 ? 'the Build priority is 0' : 'builders are busy with an older site or the Build share is small';
      return { status: 'waiting', reason: `Waiting for builders (${pct}% done): ${why}.` };
    }
    return { status: 'construction', reason: `Being built by ${assigned.length}: ${pct}% done.` };
  }
  const def = world.config.buildings[b.type];
  if (def.workers === 0) {
    return { status: 'ok', reason: def.housing > 0 ? `Houses ${def.housing} people.` : 'Fine.' };
  }
  const job = def.produces as JobKind;
  if (assigned.length === 0) {
    const why = realm.priorities[job] === 0 ? `the ${JOB_NAME[job]} priority is 0` : `the ${JOB_NAME[job]} job has all the people its priority allows (raise ${JOB_NAME[job]})`;
    return { status: 'idle', reason: `No workers: ${why}.` };
  }
  return { status: 'working', reason: `${assigned.length} of ${def.workers} workers.` };
}

/** Refresh every building's status in a realm and log changes for the worse. */
export function updateStatuses(world: World, realm: Realm): void {
  const people = villagersOf(world, realm.id);
  for (const b of buildingsOf(world, realm.id)) {
    const { status, reason } = computeStatus(world, realm, b, people);
    const changed = status !== b.status;
    b.status = status;
    b.statusReason = reason;
    if (!changed) continue;
    if (status === 'idle') log(world, realm.id, 'idle', `${NAME[b.type]} idle. ${reason}`, { x: b.x, y: b.y, buildingId: b.id });
    if (status === 'waiting') log(world, realm.id, 'idle', `${NAME[b.type]} site: ${reason}`, { x: b.x, y: b.y, buildingId: b.id });
    if (status === 'noInput' || status === 'outputFull') log(world, realm.id, 'blocked', `${NAME[b.type]} blocked. ${reason}`, { x: b.x, y: b.y, buildingId: b.id });
  }
}
