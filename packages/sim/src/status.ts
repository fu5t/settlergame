// Building status: what each building is doing and why, for markers, tooltips and the log.
import type { Building, BuildingStatus, JobKind, Realm, Villager } from '@game/shared';
import { shouldWarn } from './economy';
import { log } from './log';
import { buildingsOf, villagersOf, type World } from './world';

export function buildingName(world: World, type: Building['type']): string {
  return world.config.buildings[type]?.name ?? type;
}

/** Work out a building's status and the reason, from who is assigned to it. */
export function computeStatus(world: World, realm: Realm, b: Building, people: Villager[]): { status: BuildingStatus; reason: string } {
  const assigned = people.filter((v) => v.job?.buildingId === b.id);
  if (!b.built) {
    const pct = b.workNeeded > 0 ? Math.floor((100 * b.workDone) / b.workNeeded) : 0;
    if (b.damaged) {
      if (assigned.length === 0) return { status: 'waiting', reason: `Damaged by ${b.damaged}: waiting for builders to repair it (${pct}%). It does nothing until then.` };
      return { status: 'construction', reason: `Damaged by ${b.damaged}: ${assigned.length} repairing, ${pct}% done.` };
    }
    if (assigned.length === 0) {
      const why = (realm.workforce.jobs.build ?? 0) === 0 ? 'nobody is assigned to Building (People tab)' : 'your builders are busy with an older site';
      return { status: 'waiting', reason: `Waiting for builders (${pct}% done): ${why}.` };
    }
    return { status: 'construction', reason: `Being built by ${assigned.length}: ${pct}% done.` };
  }
  const def = world.config.buildings[b.type]!;
  if (def.workers === 0 || !def.job) {
    const parts = [def.housing > 0 ? `Houses ${def.housing} people.` : '', def.storage.food ? `+${def.storage.food} storage for each food.` : '', def.storage.goods ? `+${def.storage.goods} storage for each good.` : '', def.upkeep ? `Upkeep ${def.upkeep} coin a day.` : ''];
    return { status: 'ok', reason: parts.filter(Boolean).join(' ') || 'Fine.' };
  }
  const job: JobKind = def.job;
  const jobName = world.config.jobs[job]?.name ?? job;
  if (assigned.length === 0) {
    const n = realm.workforce.jobs[job] ?? 0;
    const elsewhere = people.filter((v) => v.job?.kind === job && v.job.buildingId !== null).length;
    const why =
      n === 0
        ? `nobody is assigned to ${jobName} (People tab)`
        : elsewhere >= n
          ? `all ${n} ${jobName} workers are at other workplaces. Add more ${jobName} workers in the People tab`
          : `all ${n} ${jobName} workers are busy elsewhere, sick or resting`;
    return { status: 'idle', reason: `No workers: ${why}.` };
  }
  if (world.config.jobs[job]?.duty) return { status: 'working', reason: `${assigned.length} of ${def.workers} on duty.` };
  if (b.blocked) return { status: b.blocked.status, reason: b.blocked.reason };
  const tools = assigned.filter((v) => v.tool > 0).length;
  return { status: 'working', reason: `${assigned.length} of ${def.workers} workers${tools < assigned.length ? `, ${assigned.length - tools} without tools` : ''}.` };
}

/** Refresh every building's status in a realm and log changes for the worse. */
export function updateStatuses(world: World, realm: Realm): void {
  const people = villagersOf(world, realm.id);
  for (const b of buildingsOf(world, realm.id)) {
    const { status, reason } = computeStatus(world, realm, b, people);
    const changed = status !== b.status;
    b.status = status;
    b.statusReason = reason;
    b.blocked = null;
    if (!changed || b.type === 'road' || status === 'working' || status === 'ok' || status === 'construction') continue;
    // Do not repeat the same building's complaint more than every 2 days.
    if (!shouldWarn(world, realm, `b${b.id}-${status}`, 2)) continue;
    if (status === 'idle') log(world, realm.id, 'idle', `${buildingName(world, b.type)} idle. ${reason}`, { x: b.x, y: b.y, buildingId: b.id });
    if (status === 'waiting') log(world, realm.id, 'idle', `${buildingName(world, b.type)} site: ${reason}`, { x: b.x, y: b.y, buildingId: b.id });
    if (status === 'noInput' || status === 'outputFull' || status === 'noForest') log(world, realm.id, 'blocked', `${buildingName(world, b.type)} blocked. ${reason}`, { x: b.x, y: b.y, buildingId: b.id });
  }
}
